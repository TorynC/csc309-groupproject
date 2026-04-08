'use strict';

require('dotenv').config();

const express = require("express");
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const jwt = require('jsonwebtoken');
const cors = require('cors');

const prisma = new PrismaClient();

const { get_io } = require('./socket');

const tokenAuth = require('./middleware/tokenAuth');
const optionalAuth = require('./middleware/optionalAuth');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Global variables
let RESET_COOLDOWN_SECONDS = 1; // 1 second by default 
const authResetsTimestamps = new Map(); // Maps from IP addresses to the last time /auth/resets was called
let NEGOTIATION_WINDOW_SECONDS = 15 * 60 // 15 minutes by default
let JOB_START_WINDOW_HOURS = 7 * 24 // 1 week by default
let AVAILABILITY_TIMEOUT_SECONDS = 5 * 60 // 5 minutes by default

// File uploads
function getFileUploader(type) {
    let entityBase;
    let allowedFileTypes;
    let filenameBuild;

    if (type === 'user-avatar') {
        entityBase = path.join(__dirname, '..', 'uploads', 'users');
        allowedFileTypes = ['image/jpeg', 'image/png'];
        filenameBuild = (req, file) => {
            const extArray = file.mimetype.split("/");
            const fileType = extArray[extArray.length - 1];
            return { dir: path.join(entityBase, String(req.account.id)), name: `avatar.${fileType}`};
        };
    } else if (type === 'business-avatar') {
        entityBase = path.join(__dirname, '..', 'uploads', 'businesses');
        allowedFileTypes = ['image/jpeg', 'image/png'];
        filenameBuild = (req, file) => {
            const extArray = file.mimetype.split("/");
            const fileType = extArray[extArray.length - 1];
            return { dir: path.join(entityBase, String(req.account.id)), name: `avatar.${fileType}`};
        };
    } else if (type === 'user-resume') {
        entityBase = path.join(__dirname, '..', 'uploads', 'users');
        allowedFileTypes = ['application/pdf'];
        filenameBuild = (req, file) => {
            return { dir: path.join(entityBase, String(req.account.id)), name: 'resume.pdf'};
        };
    } else if (type === 'qualification-document') {
        entityBase = path.join(__dirname, '..', 'uploads', 'users');
        allowedFileTypes = ['application/pdf'];
        filenameBuild = (req, file) => {
            return { dir: path.join(entityBase, String(req.account.id), 'position_type', String(req.positionTypeIdForUpload || 'unknown')), 
                name: 'document.pdf'};
        };
    } else {
        throw new Error (`Unknown type of upload: ${type}`);
    }

    const storage = multer.diskStorage({
        destination: (req, file, cb) => {
            try {
                const { dir } = filenameBuild(req, file);
                fs.mkdirSync(dir, { recursive: true });
                cb(null, dir);
            } catch (e) {
                console.error('Could not create upload directory', e);
                return cb(e);
            }
            // cb(null, dir);
        },
        filename: (req, file, cb) => {
            try {
                const { name } = filenameBuild(req, file);
                cb(null, name);
            } catch (e) {
                return cb(e);
            }
        }
    });

    return multer({
        storage,
        fileFilter: (req, file, cb) => {
            if (!allowedFileTypes.includes(file.mimetype)) {
                return cb(new Error('Invalid file type'));
            }
            cb(null, true);
        }
    });
}

const imageUploadUser = getFileUploader('user-avatar');
const imageUploadBusiness = getFileUploader('business-avatar');
const pdfUploadUserResume = getFileUploader('user-resume');
const pdfUploadQualification = getFileUploader('qualification-document');


function formatNegotiationResponse(negotiation) {
    return {
        id: negotiation.id,
        status: negotiation.status,
        createdAt: negotiation.createdAt.toISOString(),
        expiresAt: negotiation.expiresAt.toISOString(),
        updatedAt: negotiation.updatedAt.toISOString(),
        
        job: {
            id: negotiation.job.id,
            status: negotiation.job.status,
            position_type: {
                id: negotiation.job.positionType.id,
                name: negotiation.job.positionType.name
            },
            business: {
                id: negotiation.job.business.id,
                business_name: negotiation.job.business.businessName
            },
            salary_min: negotiation.job.salaryMin,
            salary_max: negotiation.job.salaryMax,
            start_time: negotiation.job.startTime.toISOString(),
            end_time: negotiation.job.endTime.toISOString(),
            updatedAt: negotiation.job.updatedAt.toISOString()
        },
        user: {
            id: negotiation.user.id,
            first_name: negotiation.user.firstName,
            last_name: negotiation.user.lastName
        },
        decisions: {
            candidate: negotiation.candidateDecision,
            business: negotiation.businessDecision
        }
    };
}


function validatePassword(password) {
    if (password.length < 8 || password.length > 20) {
        return false;
    }

    if (!/[a-z]/.test(password)) {
        return false;
    }

    if (!/[A-Z]/.test(password)) {
        return false;
    }
    
    if (!/[0-9]/.test(password)) {
        return false;
    }

    if (!/[^A-Za-z0-9]/.test(password)) {
        return false;
    }

    return true;  
}

function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371.2;
    const toRad = x => x * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
    return R * 2 * Math.asin(Math.sqrt(a));
}

//-----------Helpers for discoverability logic ----- TODO: add more
function getEffectiveJobStatus(job, now) {
    if (job.status === 'open' && now >= job.startTime) {
        return 'expired';
    }
    return job.status;
}

function hasActiveNegotiationForJob(job, now) {
    return (job.negotiations || []).some(
        n => n.status === 'active' && n.expiresAt > now
    );
}



function create_app() {
    const app = express();

    const allowedOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
    if (process.env.FRONTEND_URL) allowedOrigins.push(process.env.FRONTEND_URL);

    app.use(cors({
        origin: allowedOrigins,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        credentials: true,
    }));
    app.use(express.json());
    app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

    app.get("/businesses", optionalAuth, async(req, res) => {
        try{
            const {keyword, activated, verified, sort, order='asc', page=1, limit = 10} = req.query;
            const isAdmin = req.account?.role === 'administrator';

            //admin only
            if(!isAdmin && (activated!== undefined || verified !== undefined)) {
                return res.status(400).json({error: "Bad Request"});
            }

            const allowedSort = isAdmin ? ['business_name', 'email', 'owner_name'] : ['business_name', 'email'];
            if (sort && !allowedSort.includes(sort)) {
                return res.status(400).json({error: "Invalid sort field"});
            }

            if (!['asc', 'desc'].includes(order)) {
                return res.status(400).json({error: "Invalid order"});
            }

            const pageNum = parseInt(page);
            const limitNum = parseInt(limit);
            if (isNaN(pageNum) || pageNum < 1 || isNaN(limitNum) || limitNum < 1) {
                return res.status(400).json({error: "Invalid pagination"});
            }

            //filter
            const where = {}
            if (keyword) {
                const fields = [{businessName: {contains: keyword}}, {account: {email:{contains:keyword}}}, {postalAddress: {contains:keyword}},
                    {phoneNumber: {contains:keyword}}
                ];
                if (isAdmin) fields.push({ownerName: {contains:keyword}});
                where.OR = fields;
            }
            if (isAdmin && activated !== undefined) {
                where.account = {...where.account, activated: activated === 'true'};
            }
            if (isAdmin && verified !== undefined) {
                where.verified = verified === 'true';
            }
            // orderby
            let orderBy;
            if (sort === 'business_name') orderBy = {businessName:order};
            else if(sort === 'email') orderBy = {account: {email:order}};
            else if (sort === 'owner_name') orderBy = {ownerName: order};

            const [total, businesses] = await Promise.all([
                prisma.business.count({where}),
                prisma.business.findMany({
                    where, orderBy, skip: (pageNum - 1) * limitNum, take: limitNum, include:{account:true}
                })
            ]);
            const results = businesses.map(b => {
                const output = {id: b.id, business_name: b.businessName, email:b.account.email, role: b.account.role, phone_number: b.phoneNumber,
                    postal_address: b.postalAddress
                };
                if (isAdmin) {
                    output.owner_name = b.ownerName;
                    output.verified = b.verified;
                    output.activated = b.account.activated;
                }
                return output;
            })
            return res.status(200).json({count: total, results: results});
            
        } catch (error) {
            console.error(error);
            return res.status(500).json({error: error});
        };
    });

    app.post("/businesses", async(req, res) => {
        try{
            const {business_name, owner_name, email, password, phone_number, postal_address, location} = req.body;
            if (!business_name || !owner_name || !email || !password || !phone_number || !postal_address || !location
                || typeof location !== 'object' || Array.isArray(location)
                || typeof location.lon !== 'number' || typeof location.lat !== 'number'
                ) {
                return res.status(400).json({error: "Please enter all required fields"});
            } 
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(email)) {
                return res.status(400).json({ error: 'Invalid email format' });
            }

            // if (!validatePassword(password)) {
            //     return res.status(400).json({error: 'Invalid password format' });
            // }

            if (location.lon < (-180) || location.lon > 180
                || location.lat < (-90) || location.lat > 90
            ) {
                return res.status(400).json({error: 'Invalid longitude or latitude: longitude must be a value between -180 and 180, and latitude must be a value between -90 and 90' });
            }

            const existing = await prisma.account.findUnique({where: {email}})
            if (existing) {
                return res.status(409).json({error: "Account with this email already exists"});
            }

            const allowed = ['business_name','owner_name','email','password','phone_number','postal_address','location'];
            const extra = Object.keys(req.body).filter(k => !allowed.includes(k));
            if (extra.length > 0) return res.status(400).json({ error: 'Unexpected fields' });


            const hashedPassword = await bcrypt.hash(password, 10);
            const resetToken = uuidv4();
            const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
            const account = await prisma.account.create({
                data: {
                    email,
                    password: hashedPassword,
                    role: 'business',
                    activated: false, 
                    resetToken, 
                    expiresAt,
                    business: {
                        create: {
                            businessName: business_name,
                            ownerName: owner_name,
                            phoneNumber: phone_number,
                            postalAddress: postal_address,
                            lon: location.lon,
                            lat: location.lat,
                            
                        }
                    }
                },
                include: {
                    business: true
                }
            })

            return res.status(201).json({
                id: account.id,
                business_name: account.business.businessName,
                owner_name: account.business.ownerName,
                email: account.email,
                activated: account.activated,
                verified: account.business.verified,
                role: account.role,
                phone_number: account.business.phoneNumber, 
                postal_address: account.business.postalAddress,
                location: {
                    lon: account.business.lon,
                    lat: account.business.lat
                },
                createdAt: account.createdAt.toISOString(),
                resetToken: account.resetToken,
                expiresAt: account.expiresAt.toISOString()
            })

        } catch (err) {
            console.error(err);
            return res.status(500).json({error: "Internal Server Error"});
        }
    });

    app.get("/businesses/me", tokenAuth, async(req, res) => {
        try {
            if (req.account.role !== "business") {
                return res.status(403).json({error: "Forbidden"});
            }

            const account = await prisma.account.findUnique({
                                where: {
                                    id: req.account.id
                                },
                                include: {business: true}
                            })
           if (!account || !account.business || account.role !== 'business') {
                return res.status(404).json({error: "Business not found"});
           }

           const b = account.business;

           const output = {
            id: account.id,
            business_name: b.businessName,
            email: account.email,
            role: account.role,
            phone_number: b.phoneNumber,
            postal_address: b.postalAddress,
            location: {
                lon: b.lon,
                lat: b.lat,
            },
            owner_name: b.ownerName,
            avatar: b.avatar,
            biography: b.biography,
            activated: account.activated,
            verified: b.verified,
            createdAt: account.createdAt.toISOString()
           }
           return res.status(200).json(output);
        } catch (error) {
            console.error(error);
            return res.status(500).json({error: "Internal Server Error"});
        }
    })

    app.patch("/businesses/me", tokenAuth, async(req, res) => {
        try {
            if (req.account.role !== 'business') {
                return res.status(403).json({error: "Forbidden"});
            }

            const allowed_fields = ['business_name', 'owner_name', 'phone_number', 'postal_address', 'location', 'avatar', 'biography'];
            const extra = Object.keys(req.body).filter(k => !allowed_fields.includes(k));
            if (extra.length > 0) {
                return res.status(400).json({error: 'Unexpected fields'});
            }

            const { business_name, owner_name, phone_number, postal_address, location, avatar, biography} = req.body;
            if (business_name !== undefined && typeof business_name !== 'string' ||
                owner_name !== undefined && typeof owner_name !== 'string' ||
                phone_number !== undefined && typeof phone_number !== "string" ||
                postal_address !== undefined && typeof postal_address !== 'string' ||
                avatar !== undefined && !(typeof avatar === 'string' || avatar === null)||
                biography !== undefined && typeof biography !== 'string'
            ) {
                return res.status(400).json({error: "Invalid payload"});
            }

            if (location !== undefined) {
                if (typeof location !== 'object' || Array.isArray(location) ||
            typeof location.lon !== 'number' || typeof location.lat !== 'number') {
                return res.status(400).json({error: "Invalid location"});
            }
            }

            const data = {};
            if (business_name !== undefined) {
                data.businessName = business_name
            }
            if (owner_name !== undefined) {
                data.ownerName = owner_name
            }
            if (phone_number !== undefined) {
                data.phoneNumber = phone_number;
            }
            if (postal_address !== undefined) {
                data.postalAddress = postal_address;
            }
            if (avatar !== undefined) {
                data.avatar = avatar
            }
            if (biography !== undefined) {
                data.biography = biography;
            }
            if (location !== undefined) {
                data.lon = location.lon;
                data.lat = location.lat;
            }

            await prisma.business.update({ where: { id: req.account.id }, data });
            const response = {
                id: req.account.id
            };
            if (business_name !== undefined) response.business_name = business_name;
            if (owner_name !== undefined) response.owner_name = owner_name;
            if (phone_number !== undefined) response.phone_number = phone_number;
            if (postal_address !== undefined) response.postal_address = postal_address;
            if (location !== undefined) response.location = location;
            if (avatar !== undefined) response.avatar = avatar;
            if (biography !== undefined) response.biography = biography;

            return res.status(200).json(response);

        } catch (error) {
            console.error(error);
            return res.status(500).json({error: "Internal Server Error"});
        }
    })

    app.get('/businesses/me/jobs', tokenAuth, async(req, res) => {
        try{
            if (!req.account || req.account.role !== "business") {
                return res.status(403).json({error: "Forbidden"});
            }

            const {position_type_id, salary_min, salary_max, start_time, end_time, status,
                page = 1, limit = 10
            } = req.query;
            const statusOptions = ['open', 'expired', 'filled', 'canceled', 'completed']
            const pageNum = parseInt(page);
            const limitNum = parseInt(limit);
            if (isNaN(pageNum) || isNaN(limitNum) || pageNum < 1 || limitNum < 1) {
                return res.status(400).json({error: "Invalid pagination"});
            }

            const where = {businessId: req.account.id};
            let statusFilter = ['open', 'filled'];
            if (status !== undefined) {
                const rawStatuses = Array.isArray(status) ? status : [status];
                for (const s of rawStatuses) {
                    if (!statusOptions.includes(s)) {
                        return res.status(400).json({error: "Invalid status"})
                    }
                }
                statusFilter = rawStatuses; 
            }
            where.status = {in: statusFilter};

            if (position_type_id !== undefined) {
                const ptId = parseInt(position_type_id, 10);
                if (isNaN(ptId)) {
                    return res.status(400).json({error: "Invalid Position_type_id"})
                }
                where.positionTypeId = ptId;
            }

            if (salary_min !== undefined) {
                const minSal = parseFloat(salary_min);
                if (isNaN(minSal)) {
                    return res.status(400).json({error: "Invalid minimum salary "})
                }
                where.salaryMin = {gte: minSal}
            }
            if (salary_max !== undefined) {
                const maxSal = parseFloat(salary_max);
                if (isNaN(maxSal)) {
                    return res.status(400).json({error: "Invalid Max Salary"})
                }
                where.salaryMax = {gt: maxSal}
            }
            if (start_time !== undefined) {
                const start = new Date(start_time);
                if (isNaN(start.getTime())) {
                    return res.status(400).json({error: "Invalid start time"})
                }
                where.startTime = {gt: start}
            }

            if (end_time !== undefined) {
                const end = new Date(end_time);
                if (isNaN(end.getTime())) {
                    return res.status(400).json({error: "Invalid end time"})
                }
                where.endTime = {lt: end}
            }

            const [total, jobs] = await Promise.all([
                prisma.job.count({where}),
                prisma.job.findMany({
                    where,
                    skip: (pageNum -1) * limitNum,
                    take: limitNum,
                    orderBy: {updatedAt:"desc"},
                    include: {positionType: true, worker: true}
                })
            ])

            const results = jobs.map(j => ({
                id: j.id,
                status: j.status,
                position_type: {id: j.positionType.id, name: j.positionType.name},
                business_id: j.businessId,
                worker: j.worker ? {id: j.worker.id, first_name: j.worker.firstName, last_name: j.worker.lastName} : null,
                salary_min: j.salaryMin,
                salary_max: j.salaryMax,
                start_time: j.startTime.toISOString(),
                end_time: j.endTime.toISOString(),
                updatedAt: j.updatedAt.toISOString()
            }))

            return res.status(200).json({
                count: total,
                results: results
            });

        } catch (error) {
            console.error(error);
            return res.status(500).json({error: "Internal Server Error"});
        }
    })

    app.post('/businesses/me/jobs', tokenAuth, async(req, res) => {
        try {
            if (!req.account || req.account.role !== "business") {
                return res.status(403).json({error: "Forbidden"});
            }
            const allowed = ['position_type_id', 'salary_min', 'salary_max', 'start_time', 'end_time', 'note'];
            const extra = Object.keys(req.body).filter(k => !allowed.includes(k));
            if (extra.length > 0) return res.status(400).json({ error: 'Unexpected fields' });

            const {position_type_id, salary_min, salary_max, start_time, end_time, note} = req.body;

            if (position_type_id === undefined || salary_min === undefined || salary_max === undefined || !start_time || !end_time) {
                return res.status(400).json({error: "Enter all required fields"})
            }

            if (typeof position_type_id !== 'number' || typeof salary_min !== 'number' || typeof salary_max !== 'number' || typeof start_time !== 'string'
                || typeof end_time !== 'string'
            ) {
                return res.status(400).json({error: "Invalid required fields"});
            }

            if (note !== undefined && typeof note !== 'string') {
                return res.status(400).json({ error: 'Invalid note' });
            }
            const currentTime = new Date();    

            const business = await prisma.business.findUnique({where: {id:req.account.id}} );
            if (!business || !business.verified) {
                return res.status(403).json({error: "Business is not verified"})
            }

            const startTime = new Date(start_time);
            const endTime = new Date(end_time);

            if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) {
                return res.status(400).json({error: "Invalid date format"})
            }
            if (startTime <= currentTime || endTime <= currentTime) {
                return res.status(400).json({error: "Start or end time cannot be in the past"})
            }
            if (endTime <= startTime) {
                return res.status(400).json({error: "End Time must be after start time"})
            }
            if (salary_min < 0) {
                return res.status(400).json({error: "Minimum salary must be greater than 0"});
            }
            if (salary_max < salary_min) {
                return res.status(400).json({error: "Maximum salary must be greater than minimum salary"});
            }

            const maxStartTime = new Date(currentTime.getTime() + JOB_START_WINDOW_HOURS * 60 * 60 * 1000);
            if (startTime > maxStartTime) {
                return res.status(400).json({error: "Start time is too far in the future"});
            }

            const latestCreate = new Date(startTime.getTime() - NEGOTIATION_WINDOW_SECONDS * 1000);
            if (currentTime > latestCreate) {
                return res.status(400).json({error: "Not enough time before start for a negotiation window"});
            }

            const positionType = await prisma.positionType.findUnique({where: {id: position_type_id}});
            if (!positionType) {
                return res.status(400).json({error: "Invalid position type"});
            }

            const job = await prisma.job.create({
                data: {
                    businessId: req.account.id,
                    positionTypeId: position_type_id,
                    salaryMin: salary_min,
                    salaryMax: salary_max,
                    startTime: startTime,
                    endTime: endTime,
                    note: note || ''
                },
                include: {positionType: true, business: true}
            })

            return res.status(201).json({
                id: job.id,
                status: job.status,
                position_type: {id: job.positionType.id, name: job.positionType.name},
                business: {id: job.business.id, business_name: job.business.businessName},
                worker: null,
                note: job.note,
                salary_min: job.salaryMin,
                salary_max: job.salaryMax,
                start_time: job.startTime.toISOString(),
                end_time: job.endTime.toISOString(),
                updatedAt: job.updatedAt.toISOString()
            });

        } catch (error) {
            console.error(error);
            return res.status(500).json({error: "Internal Server Error"});
        }
    })

    app.patch('/businesses/me/jobs/:jobId', tokenAuth, async(req, res) => {
        try {
            if (!req.account || req.account.role !== 'business') {
                return res.status(403).json({error: "Forbidden"});
            }

            const jobId = parseInt(req.params.jobId, 10);
            if (isNaN(jobId)) {
                return res.status(404).json({error: "Job not found"});
            }

            const allowed = ['salary_min', 'salary_max', 'start_time', 'end_time', 'note'];
            const extra = Object.keys(req.body).filter(k => !allowed.includes(k));
            if (extra.length > 0) return res.status(400).json({ error: 'Unexpected fields' });

            const {salary_min, salary_max, start_time, end_time, note} = req.body;

            if (note !== undefined && typeof note !== 'string') {
                return res.status(400).json({ error: 'Invalid note' });
            }
            if (salary_min !== undefined && typeof salary_min !== 'number') {
                return res.status(400).json({error: "Invalid minimum salary"});
            }
            if (salary_max !== undefined && typeof salary_max !== "number") {
                return res.status(400).json({error: "Invalid maximum salary"});
            }
            if (start_time !== undefined && typeof start_time !== 'string') {
                return res.status(400).json({error: "Invalid start time"});
            }
            if (end_time !== undefined && typeof end_time !== 'string') {
                return res.status(400).json({error: "Invalid end time"});
            }

            const currentTime = new Date();

            let startTime, endTime;
            if (start_time !== undefined) {
                startTime = new Date(start_time);
                if (isNaN(startTime.getTime())) return res.status(400).json({error: "Invalid start_time format"});
                if (startTime <= currentTime) return res.status(400).json({error: "start_time must be in the future"});
                const maxStartTime = new Date(currentTime.getTime() + JOB_START_WINDOW_HOURS * 60 * 60 * 1000);
                if (startTime > maxStartTime) return res.status(400).json({error: "start_time is too far in the future"});
            }
            if (end_time !== undefined) {
                endTime = new Date(end_time);
                if (isNaN(endTime.getTime())) return res.status(400).json({error: "Invalid end_time format"});
                if (endTime <= currentTime) return res.status(400).json({error: "end_time must be in the future"});
            }
            if (startTime && endTime && endTime <= startTime) {
                return res.status(400).json({error: "end_time must be after start_time"});
            }
            if (salary_min !== undefined && salary_min < 0) {
                return res.status(400).json({error: "salary_min must be >= 0"});
            }
            if (salary_min !== undefined && salary_max !== undefined && salary_max < salary_min) {
                return res.status(400).json({error: "salary_max must be >= salary_min"});
            }

            const effectiveStartTime = startTime;
            if (effectiveStartTime) {
                const latestCreate = new Date(effectiveStartTime.getTime() - NEGOTIATION_WINDOW_SECONDS * 1000);
                if (currentTime > latestCreate) {
                    return res.status(400).json({error: "Not enough time before start for a negotiation window"});
                }
            }

            const job = await prisma.job.findUnique({
                where: { id: jobId },
                include: { negotiations: true}
            });
            if (!job || job.businessId !== req.account.id) {
                return res.status(404).json({error: "Job not found"});
            }
            if (getEffectiveJobStatus(job, currentTime) !== 'open') {
                return res.status(409).json({error: "Job cannot be modified"});
            }
            if (hasActiveNegotiationForJob(job, currentTime)) {
                return res.status(409).json({error: "Job has an active negotiation"});
            }

            const data = {};
            if (salary_min !== undefined) data.salaryMin = salary_min;
            if (salary_max !== undefined) data.salaryMax = salary_max;
            if (startTime !== undefined) data.startTime = startTime;
            if (endTime !== undefined) data.endTime = endTime;
            if (note !== undefined) data.note = note;

            const updated = await prisma.job.update({ where: { id: jobId }, data });

            const response = { id: updated.id, updatedAt: updated.updatedAt.toISOString() };
            if (salary_min !== undefined) response.salary_min = updated.salaryMin;
            if (salary_max !== undefined) response.salary_max = updated.salaryMax;
            if (start_time !== undefined) response.start_time = updated.startTime.toISOString();
            if (end_time !== undefined) response.end_time = updated.endTime.toISOString();
            if (note !== undefined) response.note = updated.note;

            return res.status(200).json(response);

        } catch (err) {
            console.error(err);
            return res.status(500).json({error: "Internal Server Error"});
        }
    });

    app.delete('/businesses/me/jobs/:jobId', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'business') {
                return res.status(403).json({ error:'Only businesses can access this endpoint' });
            }
            const jobId = parseInt(req.params.jobId, 10);
            if (isNaN(jobId)) {
                return res.status(404).json({ error:'Job not found' });
            }
            const now = new Date();

            const job = await prisma.job.findUnique({
                where: { id: jobId },
                include: { negotiations: true }
            });
            if (!job || job.businessId !== req.account.id) {
                return res.status(404).json({ error: 'Job not found' });
            }

            const effective = job.status === 'open' && now >= job.startTime ? 'expired' : job.status;
            if (!(effective === 'open' || effective === 'expired')) {
                return res.status(409).json({ error: 'Job cannot be deleted' });
            }

            const activeNegotiation = job.negotiations.some(
                n => n.status === 'active' && n.expiresAt > now
            );
            if (activeNegotiation) {
                return res.status(409).json({ error: 'Job has an active negotiation' });
            }

            await prisma.$transaction([
                prisma.negotiation.deleteMany({ where: { jobId } }),
                prisma.interest.deleteMany({ where: { jobId } }),
                prisma.job.delete({ where: { id: jobId } })
            ]);

            return res.status(204).send();

        } catch (err) {

            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/businesses/:businessId', optionalAuth, async(req, res) => {
        try {
            const businessId = parseInt(req.params.businessId, 10);
            if (isNaN(businessId)) return res.status(404).json({ error: 'Business not found' });

            const isAdmin = req.account?.role === 'administrator';
            const account = await prisma.account.findUnique({
                                where: {
                                    id: businessId
                                },
                                include: {business: true}
                            })
           if (!account || !account.business || account.role !== 'business') {
                return res.status(404).json({error: "Business not found"});
           }

           const b = account.business;

           const output = {
            id: account.id,
            business_name: b.businessName,
            email: account.email,
            role: account.role,
            phone_number: b.phoneNumber,
            postal_address: b.postalAddress,
            location: {
                lon: b.lon,
                lat: b.lat
            },
            avatar: b.avatar,
            biography: b.biography
           }

           if (isAdmin) {
            output.owner_name = b.ownerName;
            output.activated =account.activated;
            output.verified = b.verified;
            output.createdAt = account.createdAt.toISOString();
           }

           return res.status(200).json(output);
        } catch (error) {
            console.error(error);
            return res.status(500).json({error: "Internal Server Error"});
        }
    });

    app.put('/businesses/me/avatar', tokenAuth, async (req, res, next) => {
        if (!req.account || req.account.role !== 'business') {
            return res.status(403).json({ error: 'Only businesses can access this endpoint' });
        }

        imageUploadBusiness.single('file')(req, res, function(err) {
            if (err) {
                return res.status(400).json({ error: 'Invalid file upload' });
            }
            next();
        });
    }, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'business') {
                return res.status(403).json({ error: 'Only businesses can access this endpoint' });
            }
            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded' });
            }

            const extArray = req.file.mimetype.split('/');
            const fileType = extArray[extArray.length - 1];
            const avatarPath = `/uploads/businesses/${req.account.id}/avatar.${fileType}`;

            await prisma.business.update({
                where: { id: req.account.id },
                data: { avatar: avatarPath }
            });

            return res.status(200).json({ avatar: avatarPath });

        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.post("/users", async (req, res) => {
        try {
            const {first_name, last_name, email, password, phone_number = "", postal_address = "", birthday = "1970-01-01"} = req.body;

            if (!first_name || !last_name || !email || !password) {
                return res.status(400).json({ error: "Please enter all required fields"});
            }

            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(email)) {
                return res.status(400).json({ error: 'Invalid email format' });
            }
            
            // if (!validatePassword(password)) {
            //     return res.status(400).json({error: 'Invalid password format' });
            // }

            const allowed = ['first_name','last_name','email','password','phone_number','postal_address','birthday'];
            const extra = Object.keys(req.body).filter(k => !allowed.includes(k));
            if (extra.length > 0) return res.status(400).json({ error: 'Unexpected fields' });


            const existing = await prisma.account.findUnique({where: {email}})
            if (existing) {
                return res.status(409).json({error: "Account with this email already exists"});
            }

            if (req.body.birthday !== undefined) {
                const birthdayRegex = /^\d{4}-\d{2}-\d{2}$/;
                if (!birthdayRegex.test(birthday)) {
                    return res.status(400).json({ error: 'Invalid birthday format, expected YYYY-MM-DD' });
                }
            }

            const hashedPassword = await bcrypt.hash(password, 10);
            const resetToken = uuidv4();
            const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

            const account = await prisma.account.create({
                data: {
                    email,
                    password: hashedPassword,
                    role: 'regular',
                    activated: false, 
                    resetToken, 
                    expiresAt,
                    user: {
                        create: {
                            firstName: first_name,
                            lastName: last_name,
                            phoneNumber: phone_number,
                            postalAddress: postal_address,
                            birthday: birthday
                        }
                    }
                },
                include: {
                    user: true
                }
            })

            return res.status(201).json({
                id: account.id,
                first_name: account.user.firstName,
                last_name: account.user.lastName,
                email: account.email,
                activated: account.activated,
                role: account.role,
                phone_number: account.user.phoneNumber,
                postal_address: account.user.postalAddress,
                birthday: account.user.birthday,
                createdAt: account.createdAt.toISOString(),
                resetToken: account.resetToken,
                expiresAt: account.expiresAt.toISOString()
            })
        } catch (error) {
            console.error(error);
            return res.status(500).json({error: 'Internal Server Error'});
        }
    });

    app.get("/users", tokenAuth, async(req, res) => {
        try {
            const {keyword, activated, suspended, page=1, limit=10} = req.query;
            const isAdmin = req.account?.role === 'administrator';

            if (!isAdmin) {
                return res.status(403).json({error: "Forbidden"});
            }

            const pageNum = parseInt(page);
            const limitNum = parseInt(limit);
            if (isNaN(pageNum) || pageNum < 1 || isNaN(limitNum) || limitNum < 1) {
                return res.status(400).json({error: "Invalid pagination"});
            }

            //filter
            const where = {};
            if (keyword) {
                where.OR = [
                    { firstName: { contains: keyword } },
                    { lastName: { contains: keyword } },
                    { postalAddress: { contains: keyword } },
                    { phoneNumber: { contains: keyword } },
                    { account: { email: { contains: keyword } } }
                ];
            }
            if (suspended !== undefined) where.suspended = suspended === 'true';
            if (activated !== undefined) where.account = { activated: activated === 'true' };

            const [total, users] = await Promise.all([
                prisma.user.count({where}),
                prisma.user.findMany({
                    where, skip: (pageNum - 1) * limitNum, take: limitNum, include:{account:true}
                })
            ]);

            const results = users.map(u => ({
                id: u.id,
                first_name: u.firstName,
                last_name: u.lastName,
                email: u.account.email,
                activated: u.account.activated,
                suspended: u.suspended,
                role: u.account.role,
                phone_number: u.phoneNumber,
                postal_address: u.postalAddress
            }));
            return res.status(200).json({ count: total, results });
        } catch(err) {
            console.error(err);
            return res.status(500).json({error: "Internal Server Error"});
        }
    })

    app.patch('/users/:userId/suspended', tokenAuth, async (req, res) => {
        try {
            const { userId } = req.params;
            const { suspended } = req.body;

            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Forbidden' });
            }

            if (typeof suspended !== 'boolean') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const id = parseInt(userId);
            if (Number.isNaN(id)) {
                return res.status(400).json({ error: 'Invalid user id' })
            };

            const account = await prisma.account.findUnique({ where: { id }, include: { user: true } });
            if (!account || !account.user || account.role !== 'regular') {
                return res.status(404).json({ error: 'Invalid user' });
            }

            const updatedUser = await prisma.user.update({ where: { id }, data: { suspended } });

            return res.status(200).json({
                id: account.id,
                first_name: updatedUser.firstName,
                last_name: updatedUser.lastName,
                email: account.email,
                activated: account.activated,
                suspended: updatedUser.suspended,
                role: account.role,
                phone_number: updatedUser.phoneNumber,
                postal_address: updatedUser.postalAddress
            });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/users/me', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint' });
            }

            const account = await prisma.account.findUnique({ 
                where: { id: req.account.id }, 
                include: { 
                    user: {
                        include: {
                            qualifications: {
                                include: { positionType: true }
                            }
                        }
                    } 
                } 
            });
            if (!account || !account.user) {
                return res.status(404).json({ error: 'User not found' });
            }

            const user = account.user;
            let reportedAvailable = user.available;
            if (!user.lastActive) {
                reportedAvailable = false;
            } else {
                const lastActive = new Date(user.lastActive).getTime();
                const timeSinceLastActive = (Date.now() - lastActive) / 1000; // in seconds
                if (timeSinceLastActive > AVAILABILITY_TIMEOUT_SECONDS) reportedAvailable = false;
            }

            const response = {
                id: account.id,
                first_name: user.firstName,
                last_name: user.lastName,
                email: account.email,
                activated: account.activated,
                suspended: user.suspended,
                available: reportedAvailable,
                role: account.role,
                phone_number: user.phoneNumber,
                postal_address: user.postalAddress,
                birthday: user.birthday,
                createdAt: account.createdAt.toISOString(),
                avatar: user.avatar,
                resume: user.resume,
                biography: user.biography,
                qualifications: user.qualifications?.map(q => ({
                    id: q.id,
                    status: q.status,
                    document: q.document,
                    position_type: {
                        id: q.positionType.id,
                        name: q.positionType.name
                    },
                    updatedAt: q.updatedAt
                })) || []
            };
            return res.status(200).json(response);
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/users/me', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint' });
            }

            const allowed = ['first_name', 'last_name', 'phone_number', 'postal_address', 'birthday', 'avatar', 'biography'];
            const extra = Object.keys(req.body).filter(k => !allowed.includes(k));
            if (extra.length > 0) return res.status(400).json({ error: 'Unexpected fields' });

            const { first_name, last_name, phone_number, postal_address, birthday, avatar, biography } = req.body;

            if (first_name !== undefined && typeof first_name !== 'string' 
                || (last_name !== undefined && typeof last_name !== 'string') 
                || (phone_number !== undefined && typeof phone_number !== 'string') 
                || (postal_address !== undefined && typeof postal_address !== 'string') 
                || (birthday !== undefined && typeof birthday !== 'string') 
                || (biography !== undefined && typeof biography !== 'string') 
                || (avatar !== undefined && !(typeof avatar === 'string' || avatar === null))) {
                return res.status(400).json({ error: 'Invalid payload' })
            };

            if (birthday !== undefined) {
                const birthdayRegex = /^\d{4}-\d{2}-\d{2}$/;
                if (!birthdayRegex.test(birthday)) {
                    return res.status(400).json({ error: 'Invalid birthday format, expected YYYY-MM-DD' });
                }
            }

            const account = await prisma.account.findUnique({ where: { id: req.account.id }, include: { user: true } });
            if (!account || !account.user) {
                return res.status(404).json({ error: 'User not found' })
            };

            const data = {
                firstName: first_name,
                lastName: last_name,
                phoneNumber: phone_number,
                postalAddress: postal_address,
                birthday: birthday,
                biography: biography,
                avatar: avatar
            };

            const updated = await prisma.user.update({ where: { id: account.id }, data });

            const response = {
                id: updated.id
            };
            if (first_name !== undefined) response.first_name = updated.firstName;
            if (last_name !== undefined) response.last_name = updated.lastName;
            if (phone_number !== undefined) response.phone_number = updated.phoneNumber;
            if (postal_address !== undefined) response.postal_address = updated.postalAddress;
            if (birthday !== undefined) response.birthday = updated.birthday;
            if (avatar !== undefined) response.avatar = updated.avatar;
            if (biography !== undefined) response.biography = updated.biography;

            return res.status(200).json(response);
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/users/me/interests', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint' });
            }

            const { page = 1, limit = 10 } = req.query;
            const limitInt = parseInt(limit, 10);
            const pageInt = parseInt(page, 10);

            if (pageInt < 1 || isNaN(pageInt) || isNaN(limitInt) || limitInt < 1) {
                return res.status(400).json({ error: 'Invalid pagination' });
            }

            const where = {userId: req.account.id, candidateInterest: true};
            const [total, interests] = await Promise.all([
                prisma.interest.count({ where }),
                prisma.interest.findMany({
                    where,
                    skip: (pageInt - 1) * limitInt,
                    take: limitInt,
                    orderBy: { id: 'desc' },
                    include: {
                        negotiation: true,
                        job: {
                            include: {
                                positionType: true,
                                business: true
                            }
                        }
                    }
                })
            ]);
            const businessIds = [...new Set(interests.map(i => i.job.businessId))];
            let busyBusinessIds = new Set();
            if (businessIds.length > 0) {
                const activeBusinessNegotiations = await prisma.negotiation.findMany({
                    where: {
                        status: 'active',
                        job: { businessId: { in: businessIds } }
                    },
                    select: {
                        job: {
                            select: { businessId: true }
                        }
                    }
                });
                busyBusinessIds = new Set(activeBusinessNegotiations.map(n => n.job.businessId));
            }
            const results = interests.map(i => ({
                has_active_negotiation_for_interest: i.negotiation?.status === 'active',
                has_prior_negotiation_for_interest: !!i.negotiation && i.negotiation.status !== 'active',
                interest_id: i.id,
                mutual: i.candidateInterest === true && i.businessInterest === true,
                business_has_active_other_negotiation: busyBusinessIds.has(i.job.businessId) && i.negotiation?.status !== 'active',
                job: {
                    id: i.job.id,
                    status: i.job.status,
                    position_type: {
                        id: i.job.positionType.id,
                        name: i.job.positionType.name
                    },
                    business: {
                        id: i.job.business.id,
                        business_name: i.job.business.businessName
                    },
                    salary_min: i.job.salaryMin,
                    salary_max: i.job.salaryMax,
                    start_time: i.job.startTime.toISOString(),
                    end_time: i.job.endTime.toISOString(),
                    updatedAt: i.job.updatedAt.toISOString()
                }
            }));
            return res.status(200).json({ count: total, results });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.put('/users/me/avatar', tokenAuth, async (req, res, next) => {
        if (!req.account || req.account.role !== 'regular') {
            return res.status(403).json({ error: 'Only regular users can access this endpoint' });
        }

        const account = await prisma.account.findUnique({ where: { id: req.account.id }, include: { user: true } });
        if (!account || !account.user) {
            return res.status(404).json({ error: 'User not found' });
        }

        imageUploadUser.single('file')(req, res, function(err) {
            if (err) {
                return res.status(400).json({ error: 'Invalid file upload' });
            }
            next();
        });
    }, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint' });
            }

            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded' });
            }

            const account = await prisma.account.findUnique({ where: { id: req.account.id }, include: { user: true } });
            if (!account || !account.user) {
                return res.status(404).json({ error: 'User not found' });
            }

            const extArray = req.file.mimetype.split("/");
            const fileType = extArray[extArray.length - 1];
            const avatarPath = `/uploads/users/${req.account.id}/avatar.${fileType}`;
            await prisma.user.update({ where: { id: account.id }, data: { avatar: avatarPath } });

            return res.status(200).json({ avatar: avatarPath });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.put('/users/me/resume', tokenAuth, async (req, res, next) => {
        if (!req.account || req.account.role !== 'regular') {
            return res.status(403).json({ error: 'Only regular users can access this endpoint' });
        }

        const account = await prisma.account.findUnique({ where: { id: req.account.id }, include: { user: true } });
        if (!account || !account.user) {
            return res.status(404).json({ error: 'User not found' });
        }

        pdfUploadUserResume.single('file')(req, res, function(err) {
            if (err) {
                return res.status(400).json({ error: 'Invalid file upload' });
            }
            next();
        });
    }, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint' });
            }

            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded' });
            }

            const account = await prisma.account.findUnique({ where: { id: req.account.id }, include: { user: true } });
            if (!account || !account.user) {
                return res.status(404).json({ error: 'User not found' });
            }

            const extArray = req.file.mimetype.split("/");
            const fileType = extArray[extArray.length - 1];
            const resumePath = `/uploads/users/${req.account.id}/resume.${fileType}`;
            await prisma.user.update({ where: { id: account.id }, data: { resume: resumePath } });

            return res.status(200).json({ resume: resumePath });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/users/me/available', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint' });
            }

            const { available } = req.body;
            if (typeof available !== 'boolean') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const account = await prisma.account.findUnique({ where: { id: req.account.id }, include: { user: true } });
            if (!account || !account.user) {
                return res.status(404).json({ error: 'User not found' });
            }

            if (available === true) {
                if (account.user.suspended) {
                    return res.status(400).json({ error: 'Suspended account' });
                }
                const approvedCount = await prisma.qualification.count({ where: { userId: account.id, status: 'approved' } });
                if (approvedCount === 0) {
                    return res.status(400).json({ error: 'No approved qualifications' });
                }
            }

            const updated = await prisma.user.update({
                where: { id: account.id },
                data: available ? { available: true, lastActive: new Date() } : { available: false }
            });
            return res.status(200).json({ 
                available: updated.available
            });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/users/me/invitations', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint'})
            }

            const { page = 1, limit = 10 } = req.query;
            const pageNum = parseInt(page, 10);
            const limitNum = parseInt(limit, 10);
            if (pageNum < 1 || isNaN(pageNum) || isNaN(limitNum) || limitNum < 1) {
                return res.status(400).json({ error: 'Invalid pagination' });
            }

            const where = {userId: req.account.id, businessInterest: true, negotiation: null };

            const [total, interests] = await Promise.all([
                prisma.interest.count({ where }),
                prisma.interest.findMany({
                    where,
                    skip: (pageNum - 1) * limitNum,
                    take: limitNum,
                    orderBy: { id: 'desc' },
                    include: { job: {
                                include: {
                                positionType: true,
                                business: true
                            }}
                    }
                })
            ]);
            const results = interests.map(i => ({
                id: i.job.id,
                status: i.job.status,
                position_type: {
                    id: i.job.positionType.id,
                    name: i.job.positionType.name
                },
                business: {
                    id: i.job.business.id,
                    business_name: i.job.business.businessName
                },
                salary_min: i.job.salaryMin,
                salary_max: i.job.salaryMax,
                start_time: i.job.startTime.toISOString(),
                end_time: i.job.endTime.toISOString(),
                updatedAt: i.job.updatedAt.toISOString(),
                mutual: i.candidateInterest === true && i.businessInterest === true
            }));

            return res.status(200).json({ count: total, results });

        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/businesses/:businessId/verified', tokenAuth, async (req, res) => {
        try {
            const { businessId } = req.params;
            const { verified } = req.body;

            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Forbidden' });
            }

            if (typeof verified !== 'boolean') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const id = parseInt(businessId);
            if (Number.isNaN(id)) {
                return res.status(400).json({ error: 'Invalid business id' })
            };

            const account = await prisma.account.findUnique({ where: { id }, include: { business: true } });
            if (!account || !account.business || account.role !== 'business') {
                return res.status(404).json({ error: 'Invalid business' });
            }

            const updatedBusiness = await prisma.business.update({ where: { id }, data: { verified } });

            return res.status(200).json({
                id: account.id,
                business_name: updatedBusiness.businessName,
                owner_name: updatedBusiness.ownerName,
                email: account.email,
                activated: account.activated,
                verified: updatedBusiness.verified,
                role: account.role,
                phone_number: updatedBusiness.phoneNumber,
                postal_address: updatedBusiness.postalAddress
            });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.post('/auth/resets', async (req, res) => {
        try {
            const { email } = req.body;

            if (typeof email !== 'string') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const ip = req.ip;
            const lastTimestamp = authResetsTimestamps.get(ip) || 0;
            if (Date.now() < lastTimestamp + RESET_COOLDOWN_SECONDS * 1000) {
                return res.status(429).json({ error: `Too many requests within reset cooldown of ${RESET_COOLDOWN_SECONDS} seconds` });
            }

            const account = await prisma.account.findUnique({ where: { email } });
            if (!account) {
                return res.status(404).json({ error: 'Email not found' });
            }

            const resetToken = uuidv4();
            const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

            await prisma.account.update({ where: { id: account.id }, data: { resetToken, expiresAt } });

            authResetsTimestamps.set(ip, Date.now());

            return res.status(202).json({ 
                expiresAt: expiresAt.toISOString(),
                resetToken
            });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.post('/auth/resets/:resetToken', async (req, res) => {
        try {
            const { resetToken } = req.params;
            const { email, password } = req.body;

            if (typeof email !== 'string'
                || password !== undefined && typeof password !== 'string'
            ) {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const account = await prisma.account.findUnique({ where: { email } });
            if (!account) {
                return res.status(401).json({ error: 'Invalid email' });
            }

            if (account.resetToken !== resetToken) {
                return res.status(401).json({ error: 'Email does not match reset token' });
            }

            if (account.expiresAt && new Date() > account.expiresAt) {
                return res.status(410).json({ error: 'Reset token expired' });
            }

            // Remove token after use
            const updatedData = {
                resetToken: null,
                expiresAt: null,
                activated: account.activated
            };

            if (password !== undefined) {
                // if (!validatePassword(password)){ 
                //     return res.status(400).json({ error: 'Invalid password format' })
                // };
                const hashedPassword = await bcrypt.hash(password, 10);
                updatedData.password = hashedPassword;
            } 
            if (!account.activated) {
                updatedData.activated = true;
            }

            await prisma.account.update({ where: { id: account.id }, data: updatedData });
            return res.status(200).json({
                activated: updatedData.activated
            });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.post('/auth/tokens', async (req, res) => {
        try {
            const { email, password } = req.body;

            if (typeof email !== 'string' || typeof password !== 'string') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const account = await prisma.account.findUnique({ where: { email } });
            if (!account) {
                return res.status(401).json({ error: 'Invalid email' });
            }

            const match = await bcrypt.compare(password, account.password);
            if (!match) {
                return res.status(401).json({ error: 'Invalid password' });
            }

            if (!account.activated) {
                return res.status(403).json({ error: 'Account not activated' });
            }

            const jwtSecret = process.env.JWT_SECRET || 'testSecret';
            const tokenExpirationSeconds = 30 * 24 * 60 * 60;  // 30 days
            const expiresAt = new Date(Date.now() + tokenExpirationSeconds * 1000);

            const token = jwt.sign({ accountId: account.id, role: account.role }, jwtSecret, { expiresIn: tokenExpirationSeconds + 's' });

            return res.status(200).json({ token, expiresAt: expiresAt.toISOString() });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/system/reset-cooldown', tokenAuth, async (req, res) => {
        try {
            const { reset_cooldown } = req.body;

            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access system endpoints' });
            }

            if (typeof reset_cooldown !== 'number') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            if (reset_cooldown < 0) {
                return res.status(400).json({ error: 'reset_cooldown must be greater than or equal to 0' });
            }

            RESET_COOLDOWN_SECONDS = reset_cooldown;
            return res.status(200).json({ reset_cooldown: RESET_COOLDOWN_SECONDS });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/system/reset-cooldown', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access system endpoints' });
            }

            return res.status(200).json({ reset_cooldown: RESET_COOLDOWN_SECONDS });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get("/jobs", tokenAuth, async(req, res) => {
        try {
            const {lat, lon, position_type_id, business_id, sort = "start_time", order = "asc", page = 1, limit = 10} = req.query;
            const sortOptions = ["updatedAt", "start_time", "salary_min", "salary_max", "distance", "eta"]
            const orderOptions = ["asc", "desc"];
            const pageNum = parseInt(page);
            const limitNum = parseInt(limit);

            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({error: "Only Regular accounts can access jobs"});
            }
            if (sort === 'distance' || sort === 'eta') {
                if (!lat || !lon) {
                    return res.status(400).json({error: "Latitude and Longitude need to be specified"})
                }
            }

            const where = {status: 'open'};
            
            if (!sortOptions.includes(sort)) {
                return res.status(400).json({error: "Invalid sort field"})
            }

            if (!orderOptions.includes(order)) {
                return res.status(400).json({error: "Invalid order"});
            }

            if (isNaN(pageNum) || pageNum < 1 || isNaN(limitNum) || limitNum < 1) {
                return res.status(400).json({error: "Invalid pagination"});
            }
            
            const userAccount = await prisma.account.findUnique({
                where: { id: req.account.id },
                include: { user: { include: { qualifications: { where: { status: 'approved' }}}}}
            });
            const approvedTypeIds = userAccount.user.qualifications.map(q => q.positionTypeId);

            if (position_type_id) {
                const filtered = approvedTypeIds.filter(id => id === parseInt(position_type_id));
                where.positionTypeId = { in: filtered };
            } else {
                where.positionTypeId = { in: approvedTypeIds };
            }
            if (business_id) {
                const parsedBusinessId = parseInt(business_id);
                if (isNaN(parsedBusinessId)) {
                    return res.status(400).json({error: "Invalid business id"});
                }
                where.businessId = parsedBusinessId;
            }
            
            let orderBy;
            if (sort === "updatedAt") orderBy = {updatedAt: order};
            else if (sort === "start_time") orderBy = {startTime: order};
            else if (sort === "salary_min") orderBy = {salaryMin: order};
            else if(sort ==="salary_max") orderBy = {salaryMax: order};
            
            const [total, jobs] = await Promise.all([
                prisma.job.count({where}),
                prisma.job.findMany({
                    where,orderBy: (sort !== 'distance' && sort !== 'eta') ? orderBy : undefined,
                    include: {
                        positionType: true,
                        business: {include: {account: true}}
                    }
                })
            ])

            const latNum = lat ? parseFloat(lat) : null;
            const lonNum = lon ? parseFloat(lon) : null;

            let results = jobs.map(j => {
                const output = {
                    id: j.id,
                    status: j.status,
                    position_type: { id: j.positionType.id, name: j.positionType.name },
                    business: { id: j.business.id, business_name: j.business.businessName },
                    salary_min: j.salaryMin,
                    salary_max: j.salaryMax,
                    start_time: j.startTime.toISOString(),
                    end_time: j.endTime.toISOString(),
                    updatedAt: j.updatedAt.toISOString()
                }
                if (latNum !== null && lonNum !== null) {
                    const dist = haversine(latNum, lonNum, j.business.lat, j.business.lon);
                    output.distance = Math.round(dist*10) / 10;
                    output.eta = Math.round(dist/30 * 60);
                }
                return output;
            })

            if (sort === 'distance' || sort === 'eta') {
                const field = sort;
                results.sort((a,b) => order === 'asc' ? a[field] - b[field] : b[field] - a[field])
            }

            const paginated = results.slice((pageNum - 1) * limitNum, pageNum * limitNum);
            return res.status(200).json({ count: total, results: paginated });

        } catch (error) {
            console.error(error);
            return res.status(500).json({error: "Internal Server Error"});
        }
    });

    app.get("/jobs/:jobId(\\d+)", tokenAuth, async(req, res) => {
        try {
            const jobId = parseInt(req.params.jobId, 10);
            if (isNaN(jobId)) {
                return res.status(404).json({error: "Job not found"});
            }
            const {lat, lon} = req.query;
            if (req.account.role === 'business' && (lat !== undefined || lon !== undefined)) {
                return res.status(400).json({error: "Businesses should not specify latitude or longitude"});
            }
            if ((lat !== undefined) !== (lon !== undefined)) {
                return res.status(400).json({error: "Both lat and lon must be provided together"});
            }
            if (lat !== undefined && lon !== undefined) {
                const latNum = parseFloat(lat);
                const lonNum = parseFloat(lon);
                if (isNaN(latNum) || isNaN(lonNum)) {
                    return res.status(400).json({error: "Invalid coordinates"});
                }
            }
            const job = await prisma.job.findUnique({
                where:{id: jobId},
                include: { positionType: true, business: { include: { account: true } }, worker: { include: { account: true } } }
            })
            if (!job){
                return res.status(404).json({error: "Job not found"});
            }
            if (req.account.role ==='business') {
                if (job.businessId !== req.account.id) {
                    return res.status(404).json({error: "Job not found"});
                }
            } else {
                const isOwn = job.workerId === req.account.id;
                const allowedStatuses = ['filled', 'canceled', 'completed'];
                if (job.status !== 'open' && !(isOwn && allowedStatuses.includes(job.status))) {
                    return res.status(404).json({error: "Job not found"});
                }
                const qualified = await prisma.qualification.findFirst({
                    where: {userId: req.account.id, positionTypeId: job.positionTypeId, status: "approved"}
                })

                if (!qualified) {
                    return res.status(403).json({error: 'Not qualified for this job'});
                }
            }

            const output = {
                id: job.id,
                status: job.status,
                position_type: {
                    id: job.positionType.id,
                    name: job.positionType.name
                },
                business: {
                    id: job.business.id,
                    business_name: job.business.businessName,
                },
                worker: job.worker? {id: job.worker.id, first_name: job.worker.firstName,last_name: job.worker.lastName} : null,
                note: job.note,
                salary_min: job.salaryMin,
                salary_max: job.salaryMax,
                start_time: job.startTime.toISOString(),
                end_time: job.endTime.toISOString(),
                updatedAt: job.updatedAt.toISOString(),
            }
            if (lat && lon) {
                const latNum = parseFloat(lat);
                const lonNum = parseFloat(lon);
                const dist = haversine(latNum, lonNum, job.business.lat, job.business.lon);
                output.distance = Math.round(dist * 10) / 10;
                output.eta = Math.round(dist / 30 * 60);
            }

            return res.status(200).json(output);
            
        } catch (error) {
            console.error(error);
            return res.status(500).json({error: "Internal Server Error"});
        }
    });

    app.patch('/jobs/:jobId(\\d+)/no-show', tokenAuth, async(req, res) => {
        try {
            if (!req.account || req.account.role !== 'business') {
                return res.status(403).json({error: "Forbidden"});
            }
            const jobId = parseInt(req.params.jobId, 10);
            if (isNaN(jobId)) {
                return res.status(404).json({ error: 'Job not found' });
            }

            const job = await prisma.job.findUnique({where: {id: jobId}});
            if (!job) {
                return res.status(404).json({error: "Job not found"})
            }
            if (job.businessId !== req.account.id) {
                return res.status(403).json({error: "Forbidden"});
            }
            
            if (job.workerId === null|| job.status !== 'filled') {
                return res.status(409).json({error: "Job was not filled"});
            }
            const now = new Date();
            if (now < job.startTime || now >= job.endTime) {
                return res.status(409).json({error: "Time conflict with job"});
            }

            const updated = await prisma.job.update({
                    where: {
                        id: jobId 
                    },
                    data: {
                        status: 'cancelled',
                        updatedAt: now,
                    }
                });

            await prisma.user.update({
                where: {id: job.workerId},
                data: {suspended: true}
            })
            
            return res.status(200).json({
                id: jobId,
                status: 'cancelled',
                updatedAt: updated.updatedAt.toISOString()
            })

        } catch (error) {
            console.error(error);
            return res.status(500).json({error: "Internal Server Error"});
        }
    })

    app.get('/jobs/:jobId(\\d+)/candidates', tokenAuth, async(req, res)=> {
        try {
            if (!req.account || req.account.role !== 'business') {
                return res.status(403).json({error: "Forbidden"});
            }
            const jobId = parseInt(req.params.jobId, 10);
            if (isNaN(jobId)) {
                return res.status(404).json({ error: 'Job not found' });
            }

            const {page = 1,limit = 10} = req.query;
            const limitNum = parseInt(limit, 10);
            const pageNum = parseInt(page, 10);
            if (pageNum < 1 || isNaN(pageNum) || isNaN(limitNum) || limitNum < 1) {
                return res.status(400).json({ error: 'Invalid pagination' });
            }

            const job = await prisma.job.findUnique({ where: { id: jobId } });
            if (!job || job.businessId !== req.account.id) {
                return res.status(404).json({ error: 'Job not found' });
            }

            const now = new Date();
            const cutoff = new Date(now.getTime() - AVAILABILITY_TIMEOUT_SECONDS * 1000);

            const candidates = await prisma.user.findMany({
                where: {
                    account: {activated: true},
                    suspended: false,
                    available: true,
                    lastActive: {gt: cutoff},
                    qualifications: {
                        some: {
                            positionTypeId: job.positionTypeId,
                            status: 'approved'
                        }
                    },
                    filledJobs: {
                        none: {
                            status: 'filled',
                            startTime: {lt: job.endTime},
                            endTime: {gt: job.startTime}
                        }
                    }
                },
                orderBy: {id: 'asc'},
                include: {
                    interests: {
                        where: {jobId}
                    }
                }
            })

            const total = candidates.length;
            const paginated = candidates.slice((pageNum - 1) * limitNum, pageNum * limitNum);

            const results = paginated.map(u => ({
                id: u.id,
                first_name: u.firstName,
                last_name: u.lastName,
                invited: u.interests.length > 0 && u.interests[0].businessInterest === true
            }));

            return res.status(200).json({count: total, results})

        } catch (error) {
            console.error(error);
            return res.status(500).json({error: "Internal Server Error"});
        }
    })

    app.get('/jobs/:jobId(\\d+)/interests', tokenAuth, async(req, res) => {
        try {

            if (!req.account || req.account.role !== 'business') {
                return res.status(403).json({ error: 'Only businesses can access this endpoint' });
            }
            const jobId = parseInt(req.params.jobId, 10);
            if (isNaN(jobId)) {
                return res.status(404).json({ error: 'Job not found' });
            }

            const { page = 1, limit = 10 } = req.query;
            const limitNum = parseInt(limit, 10);
            const pageNum = parseInt(page, 10);
            if (pageNum < 1 || isNaN(pageNum) || isNaN(limitNum) || limitNum < 1) {
                return res.status(400).json({ error: 'Invalid pagination' });
            }

            const job = await prisma.job.findUnique({ where: { id: jobId } });
            if (!job || job.businessId !== req.account.id) {
                return res.status(404).json({ error: 'Job not found' });
            }

            const where = {jobId,candidateInterest: true };

            const [total, interests] = await Promise.all([
                prisma.interest.count({ where }),
                prisma.interest.findMany({
                    where,
                    skip: (pageNum - 1) * limitNum,
                    take: limitNum,
                    orderBy: { id: 'desc' },
                    include: {
                        user: true
                    }
                })
            ]);
            const results = interests.map(i => ({
                interest_id: i.id,
                id: i.user.id,
                first_name: i.user.firstName,
                last_name: i.user.lastName,
                avatar: i.user.avatar,
                mutual: i.candidateInterest === true && i.businessInterest === true
            }));

            return res.status(200).json({ count: total, results });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/jobs/:jobId(\\d+)/interested', tokenAuth, async(req, res) => {
        try {
            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint' });
            }
            const jobId = parseInt(req.params.jobId, 10);
            if (isNaN(jobId)) {
                return res.status(404).json({ error: 'Job not found' });
            }
            const { interested } = req.body;
            if (typeof interested !== 'boolean') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const job = await prisma.job.findUnique({
                where: { id: jobId },
                include: { positionType: true, business: true }
            });

            if (!job) {
                return res.status(404).json({ error: 'Job not found' });
            }
            if (job.status !== 'open') {
                return res.status(409).json({error: 'Job is no longer available'});
            }
            const now = new Date();
            const latestNegotiate = new Date(job.startTime.getTime() - NEGOTIATION_WINDOW_SECONDS * 1000);
            if (now > latestNegotiate) {
                return res.status(409).json({error: 'Job has expired'});
            }

            const qualification = await prisma.qualification.findFirst({
                where: {
                    userId: req.account.id,
                    positionTypeId: job.positionTypeId,
                    status: 'approved'
                }
            });
            if (!qualification) { return res.status(403).json({ error: 'Not qualified for this job' }); }

            const existing = await prisma.interest.findUnique({
                where: {
                    userId_jobId: {
                        userId: req.account.id,
                        jobId
                    }
                },
                include: {negotiation: true}
            });

            if (existing?.negotiation?.status === 'active') {
                return res.status(409).json({error: "Already in a negotiation for this job"});
            }

            let updated;
            if (interested) {
                if (existing) {
                    updated = await prisma.interest.update({
                        where: {
                            userId_jobId: {
                                userId: req.account.id,
                                jobId
                            }
                        },
                        data: {
                            candidateInterest: true
                        }
                    });
                } else {
                    updated = await prisma.interest.create({
                        data: {
                            userId: req.account.id,
                            jobId,
                            candidateInterest: true
                        }
                    });
                }

                await prisma.user.update({
                    where: {id: req.account.id},
                    data: {lastActive: new Date()}
                })
            
            } else {
                if (!existing || existing.candidateInterest !== true) {
                    return res.status(400).json({ error: 'Interest not found' });
                }
                updated = await prisma.interest.update({
                    where: {
                        userId_jobId: {
                            userId: req.account.id,
                            jobId
                        }
                    },
                    data: {
                        candidateInterest: false
                    }
                });
            }

            return res.status(200).json({
                id: updated.id,
                job_id: jobId,
                candidate: {
                    id: req.account.id,
                    interested: updated.candidateInterest === true ? true : (updated.candidateInterest === false ? false : null)
                },
                business: {
                    id: job.businessId,
                    interested: updated.businessInterest === true ? true : (updated.businessInterest === false ? false : null)
                }
            });


        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/jobs/:jobId(\\d+)/candidates/:userId(\\d+)', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'business') {
                return res.status(403).json({ error: 'Only businesses can access this endpoint' });
            }

            const jobId = parseInt(req.params.jobId, 10);
            const userId = parseInt(req.params.userId, 10);
            if (isNaN(jobId) || isNaN(userId)) {
                return res.status(404).json({ error: 'Not found' });
            }

            const job = await prisma.job.findUnique({
                where: { id: jobId },
                include: { positionType: true }
            });
            if (!job || (job.status !== 'open' && job.status !== 'filled') || job.businessId !== req.account.id) {
                return res.status(404).json({ error: 'Job not found' });
            }

            const userAccount = await prisma.account.findUnique({
                where: { id: userId },
                include: { user: true }
            });
            if (!userAccount || !userAccount.user || userAccount.role !== 'regular') {
                return res.status(404).json({ error: 'User not found' });
            }
            const user = userAccount.user;

            // Check discoverability
            const qualification = await prisma.qualification.findFirst({
                where: {
                    userId,
                    positionTypeId: job.positionTypeId,
                    status: 'approved'
                }
            });
            if (!qualification) {
                return res.status(403).json({ error: 'User not qualified for this job' });
            }

            const filledJob = userId === job.workerId && job.status === 'filled';

            const cutoff = new Date((new Date()).getTime() - AVAILABILITY_TIMEOUT_SECONDS * 1000);
            const isDiscoverable = userAccount.activated && !user.suspended && user.available
            && user.lastActive && user.lastActive >= cutoff;
            if (!isDiscoverable && !filledJob) {
                return res.status(403).json({error: "Candidate is not discoverable"});
            }

            const hoursConflict = await prisma.user.findFirst({
                where: {
                    id: userId,
                    filledJobs: {
                        some: {
                            status: 'filled',
                            startTime: {lt: job.endTime},
                            endTime: {gt: job.startTime}
                        }
                    }
                }
            });
            if (hoursConflict && !filledJob) {
                return res.status(403).json({error: "Candidate is not discoverable"});
            }

            const userData = {
                id: userId,
                first_name: user.firstName,
                last_name: user.lastName,
                avatar: user.avatar,
                resume: user.resume,
                biography: user.biography,
                qualification: {
                    id: qualification.id,
                    position_type_id: qualification.positionTypeId,
                    document: qualification.document,
                    note: qualification.note,
                    updatedAt: qualification.updatedAt
                }
            }
            if (filledJob) {
                userData.email = userAccount.email;
                userData.phone_number = user.phoneNumber;
            }

            const jobData = {
                id: job.id,
                status: job.status,
                position_type: {
                    id: job.positionType.id,
                    name: job.positionType.name,
                    description: job.positionType.description
                },
                start_time: job.startTime,
                end_time: job.endTime
            };

            return res.status(200).json({
                user: userData,
                job: jobData
            });
        
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/jobs/:jobId(\\d+)/candidates/:userId(\\d+)/interested', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'business') {
                return res.status(403).json({ error: 'Only businesses can access this endpoint' });
            }

            const jobId = parseInt(req.params.jobId, 10);
            const userId = parseInt(req.params.userId, 10);
            if (isNaN(jobId) || isNaN(userId)) {
                return res.status(404).json({ error: 'Not found' });
            }
            const { interested } = req.body;
            if (typeof interested !== 'boolean') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const job = await prisma.job.findUnique({
                where: { id: jobId }
            });
            if (!job || job.status !== 'open' || job.businessId !== req.account.id) {
                return res.status(404).json({ error: 'Job not found' });
            }

            const userAccount = await prisma.account.findUnique({
                where: { id: userId },
                include: { user: true }
            });
            if (!userAccount || !userAccount.user || userAccount.role !== 'regular') {
                return res.status(404).json({ error: 'User not found' });
            }

            const qualification = await prisma.qualification.findFirst({
                where: {
                    userId,
                    positionTypeId: job.positionTypeId,
                    status: 'approved'
                }
            });
            if (!qualification) {
                return res.status(403).json({ error: 'User not qualified for this job' });
            }

            const existing = await prisma.interest.findUnique({
                where: {
                    userId_jobId: {
                        userId,
                        jobId
                    }
                }
            });

            let updated;
            if (interested) {
                if (existing) {
                    updated = await prisma.interest.update({
                        where: {
                            userId_jobId: {
                                userId,
                                jobId
                            }
                        },
                        data: {
                            businessInterest: true
                        }
                    });
                } else {
                    updated = await prisma.interest.create({
                        data: {
                            userId,
                            jobId,
                            businessInterest: true
                        }
                    });
                }
            
            } else {
                if (!existing || existing.businessInterest !== true) {
                    return res.status(404).json({ error: 'Interest not found' });
                }
                updated = await prisma.interest.update({
                    where: {
                        userId_jobId: {
                            userId,
                            jobId
                        }
                    },
                    data: {
                        businessInterest: false
                    }
                });
            }

            return res.status(200).json({
                id: updated.id,
                job_id: updated.jobId,
                candidate: {
                    id: updated.userId,
                    interested: updated.candidateInterest === true
                },
                business: {
                    id: job.businessId,
                    interested: updated.businessInterest === true
                }
            });
            // return res.status(200).json({
            //     interested: updated.businessInterest === true,
            //     mutual: updated.candidateInterest === true && updated.businessInterest === true
            // });
        
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/system/negotiation-window', tokenAuth, async (req, res) => {
        try {
            const { negotiation_window } = req.body;

            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access system endpoints' });
            }

            if (typeof negotiation_window !== 'number') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            if (negotiation_window <= 0) {
                return res.status(400).json({ error: 'negotiation_window must be greater than 0' });
            }

            NEGOTIATION_WINDOW_SECONDS = negotiation_window;
            return res.status(200).json({ negotiation_window: NEGOTIATION_WINDOW_SECONDS });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/system/negotiation-window', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access system endpoints' });
            }

            return res.status(200).json({ negotiation_window: NEGOTIATION_WINDOW_SECONDS });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

        app.patch('/system/job-start-window', tokenAuth, async (req, res) => {
        try {
            const { job_start_window } = req.body;

            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access system endpoints' });
            }

            if (typeof job_start_window !== 'number') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            if (job_start_window <= 0) {
                return res.status(400).json({ error: 'job_start_window must be greater than 0' });
            }

            JOB_START_WINDOW_HOURS = job_start_window;
            return res.status(200).json({ job_start_window: JOB_START_WINDOW_HOURS });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/system/job-start-window', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access system endpoints' });
            }

            return res.status(200).json({ job_start_window: JOB_START_WINDOW_HOURS });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/system/availability-timeout', tokenAuth, async (req, res) => {
        try {
            const { availability_timeout } = req.body;

            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access system endpoints' });
            }

            if (typeof availability_timeout !== 'number') {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            if (availability_timeout <= 0) {
                return res.status(400).json({ error: 'availability_timeout must be greater than 0' });
            }

            AVAILABILITY_TIMEOUT_SECONDS = availability_timeout;
            return res.status(200).json({ availability_timeout: AVAILABILITY_TIMEOUT_SECONDS });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/system/availability-timeout', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access system endpoints' });
            }

            return res.status(200).json({ availability_timeout: AVAILABILITY_TIMEOUT_SECONDS });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.post('/position-types', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access this endpoint' });
            }

            const { name, description, hidden } = req.body;

            if (typeof name !== 'string' 
                || typeof description !== 'string' 
                || (hidden !== undefined && typeof hidden !== 'boolean')) {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const allowed = ['name', 'description', 'hidden'];
            const extra = Object.keys(req.body).filter(k => !allowed.includes(k));
            if (extra.length > 0) return res.status(400).json({ error: 'Unexpected fields' });

            const data = { name, description };
            if (hidden !== undefined) {
                data.hidden = hidden
            };

            const positionType = await prisma.positionType.create({ data });

            const numQualified = await prisma.qualification.count({ where: { positionTypeId: positionType.id } });

            return res.status(201).json({
                id: positionType.id,
                name: positionType.name,
                description: positionType.description,
                hidden: positionType.hidden,
                num_qualified: numQualified
            });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/position-types', tokenAuth, async (req, res) => {
        try {
            const { keyword, name = 'asc', hidden, num_qualified, page = 1, limit = 10 } = req.query;
            const isAdmin = req.account?.role === 'administrator';

            if (!isAdmin && (hidden !== undefined || num_qualified !== undefined)) {
                return res.status(400).json({ error: 'Bad Request' });
            }

            if (!['asc', 'desc'].includes(name) 
                || (num_qualified !== undefined && !['asc', 'desc'].includes(num_qualified))) {
                return res.status(400).json({ error: 'Invalid sort order' });
            }

            if (hidden !== undefined && hidden !== 'true' && hidden !== 'false') {
                return res.status(400).json({ error: 'Invalid hidden filter' });
            }

            const pageNum = parseInt(page);
            const limitNum = parseInt(limit);
            if (isNaN(pageNum) || pageNum < 1 || isNaN(limitNum) || limitNum < 1) {
                return res.status(400).json({ error: 'Invalid pagination' });
            }

            // filter
            const where = {};
            if (keyword) {
                where.OR = [
                    { name: { contains: keyword } },
                    { description: { contains: keyword } }
                ];
            }
            if (!isAdmin) {
                where.hidden = false;
            } else if (hidden !== undefined) {
                where.hidden = hidden === 'true';
            }

            // orderby
            let orderBy;
            if (isAdmin) {
                const numQualifiedOrder = num_qualified === 'asc' || num_qualified === 'desc' ? num_qualified : 'asc';
                const nameOrder = name === 'desc' ? 'desc' : 'asc';
                orderBy = [{ qualifications: { _count: numQualifiedOrder } }, { name: nameOrder }];
            } else {
                const nameOrder = name === 'desc' ? 'desc' : 'asc';
                orderBy = { name: nameOrder };
            }

            const [total, positionTypes] = await Promise.all([
                prisma.positionType.count({ where }),
                prisma.positionType.findMany({
                    where,
                    orderBy,
                    skip: (pageNum - 1) * limitNum,
                    take: limitNum,
                    include: { _count: { select: { qualifications: true } } }
                })
            ]);
            const results = positionTypes.map(pt => {
                const obj = { id: pt.id, name: pt.name, description: pt.description };
                if (isAdmin) {
                    obj.hidden = pt.hidden;
                    obj.num_qualified = pt._count.qualifications;
                }
                return obj;
            });
            return res.status(200).json({ count: total, results: results });

        } catch (error) {
            console.error(error);
            return res.status(500).json({error: error});
        }
    });

    app.patch('/position-types/:positionTypeId', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access this endpoint' });
            }

            const { positionTypeId } = req.params;
            const id = parseInt(positionTypeId);
            if (Number.isNaN(id)) {
                return res.status(400).json({ error: 'Invalid position type id' });
            }

            const { name, description, hidden } = req.body;

            if ((name !== undefined && typeof name !== 'string')
                || (description !== undefined && typeof description !== 'string')
                || (hidden !== undefined && typeof hidden !== 'boolean')) {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const allowed = ['name', 'description', 'hidden'];
            const extra = Object.keys(req.body).filter(k => !allowed.includes(k));
            if (extra.length > 0) return res.status(400).json({ error: 'Unexpected fields' });

            const existing = await prisma.positionType.findUnique({ where: { id } });
            if (!existing) return res.status(404).json({ error: 'No position type with the given id' });

            const data = {};
            if (name !== undefined) data.name = name;
            if (description !== undefined) data.description = description;
            if (hidden !== undefined) data.hidden = hidden;

            await prisma.positionType.update({ where: { id }, data });

            const responsePayload = { id: id, ...data };
            return res.status(200).json(responsePayload);
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    }); 

    app.delete('/position-types/:positionTypeId', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access this endpoint' });
            }

            const { positionTypeId } = req.params;
            const id = parseInt(positionTypeId);
            if (Number.isNaN(id)) {
                return res.status(400).json({ error: 'Invalid position type id' });
            }

            const existing = await prisma.positionType.findUnique({ where: { id } });
            if (!existing) return res.status(404).json({ error: 'No position type with the given id' });


            const qualifiedCount = await prisma.qualification.count({
                where: { positionTypeId: id }
            });

            if (qualifiedCount > 0) {
                return res.status(409).json({ error: 'The position has a non-zero number of qualified regular users' });
            }

            await prisma.positionType.delete({ where: { id } });
            return res.status(204).send();
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.post('/qualifications', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint' });
            }

            const { position_type_id, note } = req.body;

            if (typeof position_type_id !== 'number' 
                || (note !== undefined && typeof note !== 'string')) {
                return res.status(400).json({ error: 'Invalid payload' });
            }

            const allowed = ['position_type_id', 'note'];
            const extra = Object.keys(req.body).filter(k => !allowed.includes(k));
            if (extra.length > 0) return res.status(400).json({ error: 'Unexpected fields' });

            const positionType = await prisma.positionType.findUnique({ where: { id: position_type_id } });
            if (!positionType || positionType.hidden) {
                return res.status(404).json({ error: 'Invalid or hidden position type' });
            }

            const userId = req.account.id;

            const existing = await prisma.qualification.findUnique({ where: { userId_positionTypeId: { userId, positionTypeId: position_type_id } } })
            if (existing) {
                return res.status(409).json({ error: 'Qualification already exists' });
            }

            const qualification = await prisma.qualification.create({
                data: {
                    userId,
                    positionTypeId: position_type_id,
                    note: note || ''
                },
                include: { user: true, positionType: true }
            });

            return res.status(201).json({
                id: qualification.id,
                status: qualification.status,
                note: qualification.note,
                document: qualification.document,
                user: {
                    id: qualification.user.id,
                    first_name: qualification.user.firstName,
                    last_name: qualification.user.lastName
                },
                position_type: {
                    id: qualification.positionType.id,
                    name: qualification.positionType.name
                },
                updatedAt: qualification.updatedAt
            });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/qualifications', tokenAuth, async (req, res) => {
        try {
            if (!req.account || req.account.role !== 'administrator') {
                return res.status(403).json({ error: 'Only admins can access this endpoint' });
            }

            const { keyword, page = 1, limit = 10 } = req.query;
            if (keyword !== undefined && typeof keyword !== 'string') {
                return res.status(400).json({ error: 'Invalid keyword' });
            }

            const pageNum = parseInt(page);
            const limitNum = parseInt(limit);
            if (isNaN(pageNum) || pageNum < 1 || isNaN(limitNum) || limitNum < 1) {
                return res.status(400).json({ error: 'Invalid pagination' });
            }

            // const where = { status: { in: ['submitted', 'revised'] } };
            const where = {};
            if (keyword) {
                where.OR = [
                    { user: { firstName: { contains: keyword } } },
                    { user: { lastName: { contains: keyword } } },
                    { user: { phoneNumber: { contains: keyword } } },
                    { user: { account: { email: { contains: keyword } } } }
                ];
            }

            const [total, qualifications] = await Promise.all([
                prisma.qualification.count({ where }),
                prisma.qualification.findMany({
                    where,
                    skip: (pageNum - 1) * limitNum,
                    take: limitNum,
                    include: { user: true, positionType: true }
                })
            ]);

            const results = qualifications.map(q => ({
                id: q.id,
                status: q.status,
                user: {
                    id: q.user.id,
                    first_name: q.user.firstName,
                    last_name: q.user.lastName
                },
                position_type: {
                    id: q.positionType.id,
                    name: q.positionType.name
                },
                updatedAt: q.updatedAt
            }));

            return res.status(200).json({ count: total, results });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/qualifications/:qualificationId', tokenAuth, async (req, res) => {
        try {
            const { qualificationId } = req.params;
            const id = parseInt(qualificationId);
            if (Number.isNaN(id)) {
                return res.status(400).json({ error: 'Invalid qualification id' })
            };

            const qualification = await prisma.qualification.findUnique({ where: { id }, include: { user: { include: { account: true } }, positionType: true } });
            if (!qualification) {
                return res.status(404).json({ error: 'Qualification not found' })
            };

            const role = req.account.role;
            if (role === 'regular') {
                if (qualification.userId !== req.account.id) {
                    return res.status(404).json({ error: 'Qualification does not belong to this user' })
                };
            } else if (role === 'business') {
                if (qualification.status !== 'approved') {
                    return res.status(403).json({ error: 'Qualification not approved, business cannot view' });
                }
                const interest = await prisma.interest.findFirst({
                    where: {
                        userId: qualification.userId,
                        job: {
                            businessId: req.account.id,
                            status: 'open'
                        }
                    },
                    include: { job: true }
                });
                if (!interest || !interest.candidateInterest) {
                    return res.status(403).json({ error: "Qualification belongs to someone who did not express interest to any of the business's active job postings" });
                }
            }

            const q = qualification;
            const response = {
                id: q.id,
                document: q.document,
                note: q.note,
                updatedAt: q.updatedAt,
                position_type: {
                    id: q.positionType.id,
                    name: q.positionType.name,
                    description: q.positionType.description
                }
            };

            let user = {
                id: q.user.id,
                first_name: q.user.firstName,
                last_name: q.user.lastName,
                role: q.user.account.role,
                avatar: q.user.avatar,
                resume: q.user.resume,
                biography: q.user.biography
            };
            if (role !== 'business') {
                user = { 
                    ...user,
                    email: q.user.account.email,
                    phone_number: q.user.phoneNumber,
                    postal_address: q.user.postalAddress,
                    birthday: q.user.birthday,
                    activated: q.user.account.activated,
                    suspended: q.user.suspended,
                    createdAt: q.user.account.createdAt
                };
                response.status = q.status;
            }
            response.user = user;

            return res.status(200).json(response);
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/qualifications/:qualificationId', tokenAuth, async (req, res) => {
        try {
            const { qualificationId } = req.params;
            const id = parseInt(qualificationId);
            if (Number.isNaN(id)) {
                return res.status(400).json({ error: 'Invalid qualification id' })
            };

            const { status, note } = req.body;
            if (status !== undefined && typeof status !== 'string' 
                || (note !== undefined && typeof note !== 'string')) {
                return res.status(400).json({ error: 'Invalid payload' })
            };

            const allowed = ['status', 'note'];
            const extra = Object.keys(req.body).filter(k => !allowed.includes(k));
            if (extra.length > 0) return res.status(400).json({ error: 'Unexpected fields' });

            const qualification = await prisma.qualification.findUnique({ where: { id }, include: { user: true } });
            if (!qualification) {
                return res.status(404).json({ error: 'Qualification not found' })
            };

            const role = req.account.role;
            if (role === 'regular' && qualification.user.id !== req.account.id) {
                return res.status(403).json({ error: 'User cannot update qualification that does not belong to them' });
            }
            if (role === 'business') {
                return res.status(403).json({ error: 'Invalid role' });
            }
            const from = qualification.status;
            const to = status;
            if (status !== undefined) {
                if (role === 'administrator') {
                    if (!(from == 'submitted' || from == 'revised') || !(to == 'approved' || to == 'rejected')) {
                        return res.status(403).json({ error: 'Invalid status transition' });
                    }
                } else if (role === 'regular') {
                    const userSubmit = (from === 'created' && to === 'submitted');
                    const userRevise = ((from === 'approved' || from === 'rejected') && to === 'revised');
                    if (!(userSubmit || userRevise)) {
                        return res.status(403).json({ error: 'Invalid status transition' });
                    }
                }
            }

            const updated = await prisma.qualification.update({ where: { id }, data: req.body, include: { user: true, positionType: true } });

            return res.status(200).json({
                id: updated.id,
                status: updated.status,
                document: updated.document,
                note: updated.note,
                user: {
                    id: updated.user.id,
                    first_name: updated.user.firstName,
                    last_name: updated.user.lastName,
                },
                position_type: {
                    id: updated.positionType.id,
                    name: updated.positionType.name
                },
                updatedAt: updated.updatedAt,
            });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.put('/qualifications/:qualificationId/document', tokenAuth,
        async (req, res, next) => {
        try {
            const { qualificationId } = req.params;
            const id = parseInt(qualificationId);

            if (Number.isNaN(id)) {
                req.resume();
                next();
                return;
            }

            if (!req.account || req.account.role !== 'regular') {
                req.resume();
                next();
                return;
            }

            const qualification = await prisma.qualification.findUnique({ where: { id } });
            if (!qualification) {
                req.resume();
                next();
                return;
            }
            if (qualification.userId !== req.account.id) {
                req.resume();
                next();
                return;
            }
            req.positionTypeIdForUpload = qualification.positionTypeId;

            next();
        } catch (err) {
            next(err);
        }
    }, async (req, res, next) => {
        pdfUploadQualification.single('file')(req, res, function(err) {
            if (err) {
                return res.status(400).json({ error: 'Invalid file upload' });
            }
            next();
        });
    }, async (req, res) => {
        try {
            const { qualificationId } = req.params;
            const id = parseInt(qualificationId);
            if (Number.isNaN(id)) {
                return res.status(400).json({ error: 'Invalid qualification id' });
            }

            if (!req.account || req.account.role !== 'regular') {
                return res.status(403).json({ error: 'Only regular users can access this endpoint' });
            }

            const qualification = await prisma.qualification.findUnique({ where: { id } });
            if (!qualification) {
                return res.status(404).json({ error: 'Qualification not found' });
            }

            if (qualification.userId !== req.account.id) {
                return res.status(403).json({ error: 'User cannot update qualification that does not belong to them' });
            }

            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded' });
            }

            const extArray = req.file.mimetype.split("/");
            const fileType = extArray[extArray.length - 1];
            const documentPath = `/uploads/users/${req.account.id}/position_type/${req.positionTypeIdForUpload}/document.${fileType}`;
            await prisma.qualification.update({ where: { id }, data: { document: documentPath } });

            return res.status(200).json({ document: documentPath });
        } catch (err) {
            console.error(err);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.post('/negotiations', tokenAuth, async (req, res) => {
        try {
            if (!req.account || (req.account.role !== 'business' && req.account.role !== 'regular')) {
                return res.status(403).json({error: "Forbidden"});
            }
            const {interest_id} = req.body;
            if (interest_id === undefined || interest_id === null) {
                return res.status(400).json({error: "Missing required fields"});
            }
            if (typeof interest_id !== 'number') {
                return res.status(400).json({error: "Invalid Payloard"});
            }

            const interest = await prisma.interest.findUnique({
                where: {
                    id: interest_id
                },
                include: {
                    job: {include: {positionType: true, business: true}},
                    user: true,
                    negotiation: true
                }
            })

            if (!interest) {
                return res.status(404).json({error: "Interest not found "})
            }
            const isBusiness = req.account.role === 'business' && interest.job.businessId === req.account.id;
            const isCandidate = req.account.role === 'regular' && interest.userId === req.account.id;
            if (!isBusiness && !isCandidate) {
                return res.status(404).json({error: "Authenticated user is neither a business nor the candidate "})
            }
            if (interest.negotiation && interest.negotiation.status === 'active' ) {
                const existing = await prisma.negotiation.findUnique({
                    where: { id: interest.negotiation.id },
                    include: {
                        job: { include: { positionType: true, business: true } },
                        user: true
                    }
                });
                return res.status(200).json(formatNegotiationResponse(existing));
            }

            if (interest.candidateInterest !== true || interest.businessInterest !== true) {
                return res.status(403).json({ error: 'Interest is not mutual' });
            }

            const now = new Date();
            const job = interest.job;
            const latestNegotiate = new Date(job.startTime.getTime() - NEGOTIATION_WINDOW_SECONDS * 1000);

            if (job.status !== 'open' || now > latestNegotiate) {
                return res.status(409).json({ error: 'Job is no longer available for negotiation' });
            }

            const cutoff = new Date(now.getTime() - AVAILABILITY_TIMEOUT_SECONDS * 1000);
            const candidate = await prisma.user.findUnique({
                where: { id: interest.userId },
                include: { account: true }
            });

            const isDiscoverable =
                candidate &&
                candidate.account.activated &&
                !candidate.suspended &&
                candidate.available &&
                candidate.lastActive &&
                candidate.lastActive >= cutoff;

            if (!isDiscoverable) {
                return res.status(403).json({ error: 'Candidate is not discoverable' });
            }

            const candidateActiveNegotiation = await prisma.negotiation.findFirst({
                where: {
                    userId: interest.userId,
                    status: 'active'
                }
            });

            if (candidateActiveNegotiation) {
                return res.status(409).json({ error: 'Candidate is already in negotiation' });
            }

            const businessActiveNegotiation = await prisma.negotiation.findFirst({
                where: {
                    status: 'active',
                    job: {
                        businessId: interest.job.businessId
                    }
                }
            });

            if (businessActiveNegotiation) {
                return res.status(409).json({ error: 'Business is already in negotiation' });
            }

            const expiresAt = new Date(now.getTime() + NEGOTIATION_WINDOW_SECONDS * 1000);

            const negotiation = await prisma.negotiation.create({
                data: {
                    interestId: interest.id,
                    jobId: job.id,
                    userId: interest.userId,
                    expiresAt,
                    status: 'active'
                }
            });

            const created = await prisma.negotiation.findUnique({
                where: { id: negotiation.id },
                include: {
                    job: { include: { positionType: true, business: true } },
                    user: true
                }
            });

            const io = get_io();
            if (io) {
                const businessAccountId = job.business.id;
                const userAccountId = interest.user.id;
                const payload = { negotiation_id: negotiation.id };

                io.to(`account:${businessAccountId}`).emit('negotiation:started', payload);
                io.to(`account:${userAccountId}`).emit('negotiation:started', payload);

                const negotiationRoom = `negotiation:${negotiation.id}`;
                const businessSockets = await io.in(`account:${businessAccountId}`).fetchSockets();
                const userSockets = await io.in(`account:${userAccountId}`).fetchSockets();

                for (const s of businessSockets) {
                    await s.join(negotiationRoom);
                }
                for (const s of userSockets) {
                    await s.join(negotiationRoom);
                }
            }

            return res.status(201).json(formatNegotiationResponse(created));
        } catch (error) {
            console.error(error);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/negotiations/me', tokenAuth, async (req, res) => {
        try {
            if (!req.account || (req.account.role !== 'regular' && req.account.role !== 'business')) {
                return res.status(403).json({ error: 'Forbidden' });
            }

            const now = new Date();
            let negotiation;
            if (req.account.role === 'regular') {
                negotiation = await prisma.negotiation.findFirst({
                    where: {
                        userId: req.account.id,
                        status: 'active'
                    },
                    include: {
                        job: { include: {
                                positionType: true,
                                business: true
                            }},
                        user: true
                    },
                    orderBy: {
                        createdAt: 'desc'
                    }
                });
            } else {
                negotiation = await prisma.negotiation.findFirst({
                    where: {
                        job: {
                            businessId: req.account.id
                        },
                        status: 'active'
                    },
                    include: {
                        job: {
                            include: {
                                positionType: true,
                                business: true
                            }
                        },
                        user: true
                    },
                    orderBy: {
                        createdAt: 'desc'
                    }
                });
            }

            if (!negotiation) {
                return res.status(404).json({ error: 'Negotiation not found' });
            }
            return res.status(200).json(formatNegotiationResponse(negotiation));
        } catch (error) {
            console.error(error);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.get('/negotiations/:negotiationId(\\d+)', tokenAuth, async (req, res) => {
        try {
            if (!req.account || (req.account.role !== 'regular' && req.account.role !== 'business')) {
                return res.status(403).json({ error: 'Forbidden' });
            }

            const negotiationId = parseInt(req.params.negotiationId, 10);
            if (isNaN(negotiationId)) {
                return res.status(404).json({ error: 'Negotiation not found' });
            }

            const now = new Date();
            const negotiation = await prisma.negotiation.findUnique({
                where: { id: negotiationId },
                include: {
                    job: {
                        include: {
                            positionType: true,
                            business: true
                        }
                    },
                    user: true
                }
            });
            if (!negotiation) {
                return res.status(404).json({ error: 'Negotiation not found' });
            }
            if (negotiation.status !== 'active' || now > negotiation.expiresAt) {
                return res.status(404).json({ error: 'Negotiation not found' });
            }

            const isValidCandidate = req.account.role === 'regular' && negotiation.userId === req.account.id;
            const isBusiness = req.account.role === 'business' && negotiation.job.businessId === req.account.id;
            if (!isValidCandidate && !isBusiness) {
                return res.status(404).json({ error: 'Negotiation not found' });
            }

            return res.status(200).json({
                id: negotiation.id,
                status: negotiation.status,
                createdAt: negotiation.createdAt.toISOString(),
                expiresAt: negotiation.expiresAt.toISOString(),
                updatedAt: negotiation.updatedAt.toISOString(),
                job: {
                    id: negotiation.job.id,
                    status: negotiation.job.status,
                    position_type: {
                        id: negotiation.job.positionType.id,
                        name: negotiation.job.positionType.name
                    },
                    business: {
                        id: negotiation.job.business.id,
                        business_name: negotiation.job.business.businessName
                    },
                    salary_min: negotiation.job.salaryMin,
                    salary_max: negotiation.job.salaryMax,
                    start_time: negotiation.job.startTime.toISOString(),
                    end_time: negotiation.job.endTime.toISOString(),
                    updatedAt: negotiation.job.updatedAt.toISOString()
                },
                user: {
                    id: negotiation.user.id,
                    first_name: negotiation.user.firstName,
                    last_name: negotiation.user.lastName
                },
                decisions: {
                    candidate: negotiation.candidateDecision,
                    business: negotiation.businessDecision
                }
            });
        } catch (error) {
            console.error(error);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    app.patch('/negotiations/me/decision', tokenAuth, async(req, res) => {
        try {
            if (!req.account || (req.account.role !== 'business' && req.account.role !== 'regular')) {
                return res.status(403).json({error: "Forbidden"});
            }
            const {decision, negotiation_id} = req.body;
            const allowedDecision = ['accept', 'decline'];
            if (decision === undefined || negotiation_id === undefined) {
                return res.status(400).json({error: "Please enter all required fields"});
            }
            if (typeof decision !== 'string') {
                return res.status(400).json({error: "Invalid field type"})
            }
            const negId = typeof negotiation_id === 'string' ? parseInt(negotiation_id, 10) : negotiation_id;
            if (typeof negId !== 'number' || isNaN(negId)) {
                return res.status(400).json({error: "Invalid negotiation_id"});
            }
            if (!allowedDecision.includes(decision) ) {
                return res.status(400).json({error: "Invalid decision"});
            }
            let activeNegotiation;
            if (req.account.role === 'regular') {
                activeNegotiation = await prisma.negotiation.findFirst({
                    where: {userId: req.account.id, status: 'active'},
                    include: {job: {include: {positionType: true, business: true}},user: true, interest:true}
                })
            } else {
                activeNegotiation = await prisma.negotiation.findFirst({
                    where: {job: {businessId: req.account.id}, status: "active"},
                    include: {job: {include: {positionType: true, business: true}}, user: true, interest: true}
                });
            }

            if (!activeNegotiation) {
                return res.status(404).json({error: "Authenticated user is not involved in the negotiation"})
            }
            
            const requestedNegotiation = await prisma.negotiation.findUnique({
                where: { id: negId }
            });

            if (!requestedNegotiation) {
                return res.status(404).json({ error: 'Negotiation not found' });
            }

            if (negId !== activeNegotiation.id) {
                return res.status(409).json({ error: 'Negotiation mismatch' });
            }

            if (new Date() > activeNegotiation.expiresAt || activeNegotiation.status !== 'active') {
                return res.status(409).json({ error: 'Negotiation has expired' });
            }

            const now = new Date();
            let updatedNegotiation;

            if (decision === 'decline') {
                updatedNegotiation = await prisma.negotiation.update({
                    where: { id: activeNegotiation.id },
                    data: {
                        status: 'failed',
                        ...(req.account.role === 'regular'
                            ? { candidateDecision: 'decline' }
                            : { businessDecision: 'decline' })
                    }
                });

                await prisma.interest.update({
                    where: { id: activeNegotiation.interestId },
                    data: {
                        candidateInterest: null,
                        businessInterest: null
                    }
                });

                await prisma.user.update({
                    where: { id: activeNegotiation.userId },
                    data: {
                        lastActive: now,
                        available: true
                    }
                });
            } else {
                updatedNegotiation = await prisma.negotiation.update({
                    where: { id: activeNegotiation.id },
                    data: req.account.role === 'regular'
                        ? { candidateDecision: 'accept' }
                        : { businessDecision: 'accept' }
                });

                const otherSideAlreadyAccepted =
                    req.account.role === 'regular'
                        ? activeNegotiation.businessDecision === 'accept'
                        : activeNegotiation.candidateDecision === 'accept';

                if (otherSideAlreadyAccepted) {
                    updatedNegotiation = await prisma.negotiation.update({
                        where: { id: activeNegotiation.id },
                        data: { status: 'success' }
                    });

                    await prisma.job.update({
                        where: { id: activeNegotiation.jobId },
                        data: {
                            status: 'filled',
                            workerId: activeNegotiation.userId
                        }
                    });

                    await prisma.user.update({
                        where: { id: activeNegotiation.userId },
                        data: {
                            lastActive: now,
                            available: true
                        }
                    });
                }
            }

            return res.status(200).json({
                id: updatedNegotiation.id,
                status: updatedNegotiation.status,
                createdAt: activeNegotiation.createdAt.toISOString(),
                expiresAt: activeNegotiation.expiresAt.toISOString(),
                updatedAt: updatedNegotiation.updatedAt.toISOString(),
                decisions: {
                    candidate: updatedNegotiation.candidateDecision,
                    business: updatedNegotiation.businessDecision
                }
            });
        } catch (error) {
            console.error(error);
            return res.status(500).json({ error: 'Internal Server Error' });
        }
    });

    // 405 Method Not Allowed handlers
    const routePaths = [
        '/users',
        '/users/me',
        '/users/me/available',
        '/users/me/avatar',
        '/users/me/resume',
        '/users/me/invitations',
        '/users/me/interests',
        '/users/:userId/suspended',
        '/businesses',
        '/businesses/me',
        '/businesses/me/avatar',
        '/businesses/me/jobs',
        '/businesses/me/jobs/:jobId',
        '/businesses/:businessId',
        '/businesses/:businessId/verified',
        '/jobs',
        '/jobs/:jobId(\\d+)',
        '/jobs/:jobId(\\d+)/no-show',
        '/jobs/:jobId(\\d+)/interested',
        '/jobs/:jobId(\\d+)/candidates',
        '/jobs/:jobId(\\d+)/candidates/:userId(\\d+)',
        '/jobs/:jobId(\\d+)/candidates/:userId(\\d+)/interested',
        '/jobs/:jobId(\\d+)/interests',
        '/auth/tokens',
        '/auth/resets',
        '/auth/resets/:resetToken',
        '/position-types',
        '/position-types/:positionTypeId',
        '/qualifications',
        '/qualifications/:qualificationId',
        '/qualifications/:qualificationId/document',
        '/system/reset-cooldown',
        '/system/negotiation-window',
        '/system/job-start-window',
        '/system/availability-timeout',
        '/negotiations',
        '/negotiations/me',
        '/negotiations/:negotiationId(\\d+)',
        '/negotiations/me/decision',
    ];
    routePaths.forEach(path => {
        app.all(path, (req, res) => res.status(405).json({ error: 'Method Not Allowed' }));
    });

    // 404 catch-all
    app.use((req, res) => res.status(404).json({ error: 'Not Found' }));

    return app;
}

module.exports = { create_app };