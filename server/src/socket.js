// server/src/socket.js
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

const rooms = new Map();
const socketRoom = new Map();

function getRoom(roomKey) {
  if (!rooms.has(roomKey)) rooms.set(roomKey, new Map());
  return rooms.get(roomKey);
}

function peerList(roomKey, excludeSocketId = null) {
  const room = getRoom(roomKey);
  const list = [];
  for (const [socketId, peer] of room.entries()) {
    if (socketId === excludeSocketId) continue;
    list.push({
      socketId: peer.socketId,
      name: peer.name,
      role: peer.role,
      sid: peer.sid ?? null,
      tid: peer.tid ?? null,
      micOn: peer.micOn ?? true,
      cameraOn: peer.cameraOn ?? true,
    });
  }
  return list;
}

function attachSocket(httpServer, app) {
  const allowedOrigins = [
    'http://localhost:5173',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    /\.vercel\.app$/,
    ...(process.env.CORS_ORIGINS || process.env.FRONTEND_URL || '')
      .split(',').map((s) => s.trim()).filter(Boolean),
  ];

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const ok = allowedOrigins.some((allowed) =>
          allowed instanceof RegExp ? allowed.test(origin) : allowed === origin
        );
        callback(ok ? null : new Error(`CORS blocked: ${origin}`), ok);
      },
      credentials: true,
      methods: ['GET', 'POST'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    },
    transports: ['polling', 'websocket'],
    allowUpgrades: true,
    pingTimeout: 60000,
    pingInterval: 25000,
    connectTimeout: 30000,
  });

  io.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.query?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (token) socket.request.user = jwt.verify(token, process.env.JWT_SECRET);
      next();
    } catch (err) {
      console.warn('[socket auth]', err.message);
      next();
    }
  });

  io.on('connection', (socket) => {
    const user = socket.request?.user || null;
    if (user?.sid) socket.join(`student-${user.sid}`);
    if (user?.tid) socket.join(`teacher-${user.tid}`);

    socket.on('join-room', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      if (!classId || !Number.isFinite(classId)) return;
      const roomKey = `class-${classId}`;

      const peer = {
        socketId: socket.id,
        name: String(payload.name || (payload.role === 'teacher' ? 'Teacher' : 'Student')),
        role: payload.role === 'teacher' ? 'teacher' : 'student',
        sid: payload.sid != null ? Number(payload.sid) : null,
        tid: payload.tid != null ? Number(payload.tid) : null,
        micOn: true,
        cameraOn: true,
      };

      const prev = socketRoom.get(socket.id);
      if (prev && prev !== roomKey) {
        socket.leave(prev);
        getRoom(prev).delete(socket.id);
        io.to(prev).emit('peer-left', { socketId: socket.id });
      }

      socket.join(roomKey);
      socketRoom.set(socket.id, roomKey);
      const room = getRoom(roomKey);

      const existing = peerList(roomKey, socket.id);
      room.set(socket.id, peer);

      socket.emit('existing-peers', existing);
      socket.to(roomKey).emit('peer-joined', peer);
      console.log(`[socket] join-room ${roomKey}: ${peer.role} ${peer.name} (${socket.id}) — ${existing.length} existing`);
    });

    socket.on('request-peers', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      if (classId) socket.emit('existing-peers', peerList(`class-${classId}`, socket.id));
    });

    socket.on('leave-room', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      const roomKey = classId ? `class-${classId}` : socketRoom.get(socket.id);
      if (!roomKey) return;
      socket.leave(roomKey);
      getRoom(roomKey).delete(socket.id);
      socketRoom.delete(socket.id);
      io.to(roomKey).emit('peer-left', { socketId: socket.id });
    });

    socket.on('offer', ({ to, sdp } = {}) => { if (to && sdp) io.to(to).emit('offer', { from: socket.id, sdp }); });
    socket.on('answer', ({ to, sdp } = {}) => { if (to && sdp) io.to(to).emit('answer', { from: socket.id, sdp }); });
    socket.on('ice-candidate', ({ to, candidate } = {}) => { if (to && candidate) io.to(to).emit('ice-candidate', { from: socket.id, candidate }); });

    socket.on('media-state', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      const roomKey = classId ? `class-${classId}` : socketRoom.get(socket.id);
      if (!roomKey) return;
      const peer = getRoom(roomKey).get(socket.id);
      if (peer) {
        if (typeof payload.micOn === 'boolean') peer.micOn = payload.micOn;
        if (typeof payload.cameraOn === 'boolean') peer.cameraOn = payload.cameraOn;
      }
      io.to(roomKey).emit('peer-media-state', {
        socketId: socket.id, sid: peer?.sid ?? null, tid: peer?.tid ?? null,
        micOn: peer?.micOn ?? true, cameraOn: peer?.cameraOn ?? true,
      });
    });

    socket.on('request-media-state', ({ to } = {}) => { if (to) io.to(to).emit('request-media-state', { from: socket.id }); });
    socket.on('reply-media-state', ({ to, classId, micOn, cameraOn } = {}) => {
      if (to) io.to(to).emit('reply-media-state', { from: socket.id, classId, micOn: !!micOn, cameraOn: !!cameraOn });
    });

    socket.on('presentation-mode', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      const roomKey = classId ? `class-${classId}` : socketRoom.get(socket.id);
      if (roomKey) io.to(roomKey).emit('presentation-mode', { socketId: socket.id, mode: payload.mode || 'camera' });
    });

    socket.on('force-media-state', ({ targetSocketId, micOn, cameraOn } = {}) => {
      if (!targetSocketId) return;
      const payload = {};
      if (typeof micOn === 'boolean') payload.micOn = micOn;
      if (typeof cameraOn === 'boolean') payload.cameraOn = cameraOn;
      io.to(targetSocketId).emit('force-media-state', payload);
    });

    socket.on('join-class', ({ classId } = {}) => { if (classId) socket.join(`class-${classId}`); });
    socket.on('leave-class', ({ classId } = {}) => { if (classId) socket.leave(`class-${classId}`); });

    socket.on('disconnect', () => {
      const roomKey = socketRoom.get(socket.id);
      if (roomKey) {
        getRoom(roomKey).delete(socket.id);
        io.to(roomKey).emit('peer-left', { socketId: socket.id });
        socketRoom.delete(socket.id);
      }
    });
  });

  io.emitClassStarted = (classId, payload = {}) => io.to(`class-${classId}`).emit('class-started', { classId, ...payload });
  io.emitClassEnded = (classId, payload = {}) => io.to(`class-${classId}`).emit('class-ended', { classId, ...payload });
  io.kickStudent = (classId, sid) => {
    const room = getRoom(`class-${classId}`);
    for (const [socketId, peer] of room.entries()) {
      if (peer.role === 'student' && peer.sid === sid) {
        io.to(socketId).emit('kicked-student', { sid });
        io.to(socketId).emit('admission-rejected', { sid });
      }
    }
  };

  return io;
}

module.exports = { attachSocket };