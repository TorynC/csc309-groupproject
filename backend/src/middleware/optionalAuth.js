const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const jwt = require('jsonwebtoken');

const optionalAuth = async(req, res, next) => {
    const authHeader = req.headers['authorization'];
    if (!authHeader) return next(); 
    const split = authHeader.split(' ');
    if (split.length !== 2 || split[0] !== 'Bearer') return next();
    try {
        const jwtSecret = process.env.JWT_SECRET || 'testSecret';
        const userData = jwt.verify(split[1], jwtSecret);
        if (userData?.accountId) {
            const account = await prisma.account.findUnique({
                where: {id: userData.accountId},
                include: {user: true, business: true, admin: true}
            });
            req.account = account;
        }
    } catch(e) {}
    next();
}

module.exports = optionalAuth;