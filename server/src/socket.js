// server/src/socket.js
//
// Socket.IO signaling + presence for online classes.
// Wire this into your Express server with:
//   const { attachSocket } = require('./socket');
//   const io = attachSocket(httpServer, app);
//   app.set('io', io);

const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

// roomKey -> Map<socketId, { socketId, name, role, sid, tid, micOn, cameraOn }>
const rooms = new Map();
// socketId -> roomKey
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
  const io = new Server(httpServer, {
    cors: { origin: true, credentials: true },
    transports: ['polling', 'websocket'],
    pingTimeout: 30000,
    pingInterval: 25000,
  });

  // ============================================================
  // SOCKET AUTH MIDDLEWARE (from signaling.js — optional but correct)
  // Accepts JWT from auth.token, query.token, or Authorization header.
  // Populates socket.request.user. Anonymous sockets are allowed.
  // ============================================================
  io.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.query?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');

      if (token) {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        socket.request.user = decoded;
      }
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

    // ── join-room ──────────────────────────────────────────────────
    // Payload: { classId, role: 'teacher'|'student', sid?, tid?, name }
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

      // Leave any previous room this socket was in
      const prev = socketRoom.get(socket.id);
      if (prev && prev !== roomKey) {
        socket.leave(prev);
        getRoom(prev).delete(socket.id);
        io.to(prev).emit('peer-left', { socketId: socket.id });
      }

      // Add to room + index
      socket.join(roomKey);
      socketRoom.set(socket.id, roomKey);
      const room = getRoom(roomKey);

      // Snapshot peers *before* adding this one
      const existing = peerList(roomKey, socket.id);
      room.set(socket.id, peer);

      // 1. Tell the joiner who is already here
      socket.emit('existing-peers', existing);

      // 2. Tell everyone else someone joined
      socket.to(roomKey).emit('peer-joined', {
        socketId: peer.socketId,
        name: peer.name,
        role: peer.role,
        sid: peer.sid,
        tid: peer.tid,
        micOn: peer.micOn,
        cameraOn: peer.cameraOn,
      });

      // 3. Debug log
      console.log(
        `[socket] join-room ${roomKey}: ${peer.role} ${peer.name} (${socket.id}) ` +
        `— ${existing.length} existing peer(s)`
      );
    });

    // Fallback aliases the client emits
    socket.on('request-peers', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      if (!classId) return;
      socket.emit('existing-peers', peerList(`class-${classId}`, socket.id));
    });
    socket.on('who-is-here', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      if (!classId) return;
      socket.emit('existing-peers', peerList(`class-${classId}`, socket.id));
    });

    // ── leave-room ─────────────────────────────────────────────────
    socket.on('leave-room', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      const roomKey = classId ? `class-${classId}` : socketRoom.get(socket.id);
      if (!roomKey) return;
      socket.leave(roomKey);
      getRoom(roomKey).delete(socket.id);
      socketRoom.delete(socket.id);
      io.to(roomKey).emit('peer-left', { socketId: socket.id });
    });

    // ── Signaling relay ────────────────────────────────────────────
    socket.on('offer', ({ to, sdp } = {}) => {
      if (!to || !sdp) return;
      io.to(to).emit('offer', { from: socket.id, sdp });
    });

    socket.on('answer', ({ to, sdp } = {}) => {
      if (!to || !sdp) return;
      io.to(to).emit('answer', { from: socket.id, sdp });
    });

    socket.on('ice-candidate', ({ to, candidate } = {}) => {
      if (!to || !candidate) return;
      io.to(to).emit('ice-candidate', { from: socket.id, candidate });
    });

    // ── Media state ───────────────────────────────────────────────
    socket.on('media-state', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      const roomKey = classId ? `class-${classId}` : socketRoom.get(socket.id);
      if (!roomKey) return;
      const room = getRoom(roomKey);
      const peer = room.get(socket.id);
      if (peer) {
        if (typeof payload.micOn === 'boolean') peer.micOn = payload.micOn;
        if (typeof payload.cameraOn === 'boolean') peer.cameraOn = payload.cameraOn;
      }
      io.to(roomKey).emit('peer-media-state', {
        socketId: socket.id,
        sid: peer?.sid ?? null,
        tid: peer?.tid ?? null,
        micOn: peer?.micOn ?? true,
        cameraOn: peer?.cameraOn ?? true,
      });
    });

    socket.on('request-media-state', ({ to } = {}) => {
      if (!to) return;
      io.to(to).emit('request-media-state', { from: socket.id });
    });
    socket.on('reply-media-state', ({ to, classId, micOn, cameraOn } = {}) => {
      if (!to) return;
      io.to(to).emit('reply-media-state', {
        from: socket.id,
        classId,
        micOn: !!micOn,
        cameraOn: !!cameraOn,
      });
    });

    // ── Presentation mode ─────────────────────────────────────────
    socket.on('presentation-mode', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      const roomKey = classId ? `class-${classId}` : socketRoom.get(socket.id);
      if (!roomKey) return;
      io.to(roomKey).emit('presentation-mode', {
        socketId: socket.id,
        mode: payload.mode || 'camera',
      });
    });

    // ── Force a student's media state ─────────────────────────────
    socket.on('force-media-state', ({ targetSocketId, micOn, cameraOn } = {}) => {
      if (!targetSocketId) return;
      const payload = {};
      if (typeof micOn === 'boolean') payload.micOn = micOn;
      if (typeof cameraOn === 'boolean') payload.cameraOn = cameraOn;
      io.to(targetSocketId).emit('force-media-state', payload);
    });

    // ── Legacy compatibility (from signaling.js) ──────────────────
    socket.on('join-class', ({ classId } = {}) => {
      if (classId) socket.join(`class-${classId}`);
    });
    socket.on('leave-class', ({ classId } = {}) => {
      if (classId) socket.leave(`class-${classId}`);
    });

    // ── Disconnect cleanup ────────────────────────────────────────
    socket.on('disconnect', () => {
      const roomKey = socketRoom.get(socket.id);
      if (roomKey) {
        getRoom(roomKey).delete(socket.id);
        io.to(roomKey).emit('peer-left', { socketId: socket.id });
        socketRoom.delete(socket.id);
        console.log(`[socket] left ${roomKey}: ${socket.id}`);
      }
    });
  });

  // ============================================================
  // OUTBOUND HELPERS (called from routes/teacher.js)
  // ============================================================
  io.emitClassStarted = (classId, payload = {}) => {
    io.to(`class-${classId}`).emit('class-started', { classId, ...payload });
  };
  io.emitClassEnded = (classId, payload = {}) => {
    io.to(`class-${classId}`).emit('class-ended', { classId, ...payload });
  };
  io.kickStudent = (classId, sid) => {
    const roomKey = `class-${classId}`;
    const room = getRoom(roomKey);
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