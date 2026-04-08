'use strict';

const { Server } = require('socket.io');
const { PrismaClient } = require('@prisma/client');
const jwt = require('jsonwebtoken');

const prisma = new PrismaClient();

let ioObject = null;

function attach_sockets(server) {
  const io = new Server(server, { cors: { origin: '*' } });
  ioObject = io;

  const jwtSecret = process.env.JWT_SECRET || 'testSecret';

  // Authenticate
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Unauthorized'));
      }
      const payload = jwt.verify(token, jwtSecret);
      socket.userId = payload.accountId;
      socket.role = payload.role;
      next();
      return;
    } catch (err) {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    // TODO: join rooms, handle events, etc.
    // console.log('connected:', socket.userId, socket.role);

    socket.on('negotiation:join', async (data) => {
      try {
        if (!data || typeof data.negotiation_id !== 'number') {
          return socket.emit('negotiation:error', { error: 'Invalid payload', message: 'Missing negotiation_id' });
        }

        const negotiationId = data.negotiation_id;
        const negotiation = await prisma.negotiation.findUnique({ where: { id: negotiationId }, include: { job: true } });
        if (!negotiation) {
          return socket.emit('negotiation:error', { error: 'Negotiation not found', message: 'Negotiation not found' });
        }

        const isCandidate = socket.userId === negotiation.userId;
        const isBusiness = socket.userId === negotiation.job.businessId;
        if (!isCandidate && !isBusiness) {
          return socket.emit('negotiation:error', { error: 'Not part of this negotiation', message: 'Not part of this negotiation' });
        }

        const room = `negotiation:${negotiation.id}`;
        socket.join(room);
      } catch (err) {
        console.error(err);
        socket.emit('negotiation:error', { error: 'Failed to join negotiation', message: 'Internal server error' });
      }
    });

    if (socket.userId !== undefined && socket.userId !== null) {
      const accountRoom = `account:${socket.userId}`;
      socket.join(accountRoom);
    } else {
      socket.emit('negotiation:error', { error: 'Not authenticated', message: 'Not authenticated' });
      socket.disconnect(true);
      return;
    }

    socket.on('negotiation:message', async (data) => {
      try {
        if (!data 
          || typeof data.negotiation_id !== 'number' 
          || typeof data.text !== 'string'
        ) {
          return socket.emit('negotiation:error', { error: 'Negotiation not found', message: 'Invalid payload' });
        }

        const negotiationId = data.negotiation_id;

        const negotiation = await prisma.negotiation.findUnique({ where: { id: negotiationId }, include: { job: true } });
        if (!negotiation || negotiation.status !== 'active') {
          return socket.emit('negotiation:error', { error: 'Negotiation not found', message: 'Negotiation not found or not active' });
        }

        const isCandidate = socket.userId === negotiation.userId;
        const isBusiness = socket.userId === negotiation.job.businessId;
        if (!isCandidate && !isBusiness) {
          return socket.emit('negotiation:error', { error: 'Not part of this negotiation', message: 'Not part of this negotiation' });
        }

        if (socket.role === 'regular') {
          const active = await prisma.negotiation.findFirst({ where: { userId: socket.userId, status: 'active' } });
          if (active && active.id !== negotiation.id) {
            return socket.emit('negotiation:error', { error: 'Negotiation mismatch', message: 'Negotiation mismatch' });
          }
        }

        const response = {
          negotiation_id: negotiation.id,
          sender: { role: socket.role, id: socket.userId },
          text: data.text,
          createdAt: (new Date()).toISOString()
        };

        const room = `negotiation:${negotiation.id}`;
        io.to(room).emit('negotiation:message', response);

      } catch (err) {
        console.error(err);
        socket.emit('negotiation:error', { error: 'Negotiation not found', message: 'Internal server error' });
      }
    });

  });

  return io;
}

function get_io() {
  return ioObject;
}

module.exports = { attach_sockets, get_io };