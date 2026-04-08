const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const jwt = require('jsonwebtoken');

const tokenAuth = async(req, res, next) => {
    const authHeader = req.headers['authorization']; 
    if (!authHeader) {
        return res.status(401).json({ error: 'No auth header' });
    }

    const splitHeader = authHeader.split(' ');
    if (splitHeader.length !== 2 || splitHeader[0] !== 'Bearer') {
        return res.status(401).json({ error: 'Not using bearer token' });
    }

    const token = splitHeader[1];
    const jwtSecret = process.env.JWT_SECRET || 'testSecret';

    try {
        const userData = jwt.verify(token, jwtSecret);
        if (!userData || !userData.accountId) {
            return res.status(401).json({ error: 'Invalid token' });
        }

        const account = await prisma.account.findUnique({ where: { id: userData.accountId }, include: { user: true, business: true, admin: true } });
        if (!account) {
            return res.status(401).json({ error: 'Account not found during authorization' });
        };
        req.account = account;
        return next();
    } catch (err) {
        return res.status(401).json({ error: 'Error occurred during authorization' });
    }
}

module.exports = tokenAuth;