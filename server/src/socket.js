// server/src/socket.js

const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

const rooms = new Map();
const socketRoom = new Map();

/**
 * Get or create a live-class room.
 */
function getRoom(roomKey) {
  if (!rooms.has(roomKey)) {
    rooms.set(roomKey, new Map());
  }
  return rooms.get(roomKey);
}

/**
 * Remove an empty room from memory.
 */
function cleanupRoom(roomKey) {
  const room = rooms.get(roomKey);
  if (room && room.size === 0) {
    rooms.delete(roomKey);
  }
}

/**
 * Get all participants except the requesting socket.
 */
function peerList(roomKey, excludeSocketId = null) {
  const room = rooms.get(roomKey);
  if (!room) return [];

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

/**
 * Check whether two sockets belong to the same managed class room.
 */
function areInSameRoom(socketId, targetSocketId) {
  const roomKey = socketRoom.get(socketId);
  if (!roomKey) return false;
  return socketRoom.get(targetSocketId) === roomKey;
}

/**
 * Remove one socket from its managed live-class room.
 */
function removeFromManagedRoom(socket, notify = true) {
  const roomKey = socketRoom.get(socket.id);
  if (!roomKey) return;

  // ✅ FIX: leave the actual Socket.IO room too (was missing).
  socket.leave(roomKey);

  const room = rooms.get(roomKey);
  if (room) room.delete(socket.id);

  socketRoom.delete(socket.id);

  if (notify) {
    socket.to(roomKey).emit('peer-left', { socketId: socket.id });
  }

  cleanupRoom(roomKey);
  console.log(`[socket] left ${roomKey}: ${socket.id}`);
}

function attachSocket(httpServer, app) {
  const allowedOrigins = [
    'http://localhost:5173',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    /\.vercel\.app$/,
    ...(process.env.CORS_ORIGINS || process.env.FRONTEND_URL || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ];

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const allowed = allowedOrigins.some((item) =>
          item instanceof RegExp ? item.test(origin) : item === origin
        );
        callback(allowed ? null : new Error(`CORS blocked: ${origin}`), allowed);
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

      if (token) {
        socket.request.user = jwt.verify(token, process.env.JWT_SECRET);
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

    console.log(`[socket] connected: ${socket.id}`);

    /**
     * JOIN LIVE CLASS
     */
    socket.on('join-room', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      if (!Number.isInteger(classId) || classId <= 0) {
        console.warn('[socket] invalid classId:', payload.classId);
        return;
      }

      const roomKey = `class-${classId}`;
      const previousRoomKey = socketRoom.get(socket.id);
      const previousPeer = rooms.get(roomKey)?.get(socket.id);

      const peer = {
        socketId: socket.id,
        name: String(payload.name || (payload.role === 'teacher' ? 'Teacher' : 'Student')),
        role: payload.role === 'teacher' ? 'teacher' : 'student',
        sid: payload.sid != null ? Number(payload.sid) : previousPeer?.sid ?? null,
        tid: payload.tid != null ? Number(payload.tid) : previousPeer?.tid ?? null,
        micOn: previousPeer?.micOn ?? true,
        cameraOn: previousPeer?.cameraOn ?? true,
      };

      /**
       * Same socket rejoining the same class: update metadata,
       * ✅ ensure it is in the Socket.IO room, and ✅ re-sync peers.
       */
      if (previousRoomKey === roomKey) {
        // ✅ FIX: make sure the socket is actually in the room
        // (it may have been evicted on a transient disconnect).
        socket.join(roomKey);

        const room = getRoom(roomKey);
        const oldPeer = room.get(socket.id);
        room.set(socket.id, {
          ...oldPeer,
          ...peer,
          micOn: oldPeer?.micOn ?? peer.micOn,
          cameraOn: oldPeer?.cameraOn ?? peer.cameraOn,
        });

        // ✅ FIX: re-emit existing peers so a reconnecting teacher
        // (whose first emit fired before identity resolved) is
        // discovered by students already in the room.
        socket.emit('existing-peers', peerList(roomKey, socket.id));

        console.log(`[socket] duplicate join re-synced: ${roomKey} (${socket.id})`);
        return;
      }

      if (previousRoomKey) {
        removeFromManagedRoom(socket);
      }

      // ✅ FIX: THIS WAS THE MISSING LINE. Without it, every
      // `io.to(roomKey).emit(...)` and `socket.to(roomKey).emit(...)`
      // went to an empty Socket.IO room, so `peer-joined`,
      // `chat-message`, `board-updated`, `force-media-state-room`,
      // `class-ended`, `kicked-student`, `admission-approved` all
      // silently went nowhere.
      socket.join(roomKey);

      socketRoom.set(socket.id, roomKey);

      const room = getRoom(roomKey);
      const existing = peerList(roomKey, socket.id);
      room.set(socket.id, peer);

      socket.emit('existing-peers', existing);
      socket.to(roomKey).emit('peer-joined', peer);

      console.log(
        `[socket] join-room ${roomKey}: ${peer.role} ${peer.name} (${socket.id}) — ${existing.length} existing`
      );
    });

    /**
     * REQUEST CURRENT PARTICIPANTS
     */
    socket.on('request-peers', (payload = {}) => {
      const classId = Number(payload.classId ?? payload.class_id);
      if (!Number.isInteger(classId) || classId <= 0) return;

      const roomKey = `class-${classId}`;
      if (socketRoom.get(socket.id) !== roomKey) return;

      socket.emit('existing-peers', peerList(roomKey, socket.id));
    });

    /**
     * LEAVE LIVE CLASS
     */
    socket.on('leave-room', (payload = {}) => {
      const currentRoomKey = socketRoom.get(socket.id);
      if (!currentRoomKey) return;

      const requestedClassId = Number(payload.classId ?? payload.class_id);
      if (requestedClassId && currentRoomKey !== `class-${requestedClassId}`) {
        console.warn(`[socket] ignored incorrect leave-room request: ${socket.id}`);
        return;
      }

      removeFromManagedRoom(socket);
    });

    /**
     * WEBRTC SIGNALING
     */
    socket.on('offer', ({ to, sdp } = {}) => {
      if (!to || !sdp) return;
      if (!areInSameRoom(socket.id, to)) return;
      io.to(to).emit('offer', { from: socket.id, sdp });
    });

    socket.on('answer', ({ to, sdp } = {}) => {
      if (!to || !sdp) return;
      if (!areInSameRoom(socket.id, to)) return;
      io.to(to).emit('answer', { from: socket.id, sdp });
    });

    socket.on('ice-candidate', ({ to, candidate } = {}) => {
      if (!to || !candidate) return;
      if (!areInSameRoom(socket.id, to)) return;
      io.to(to).emit('ice-candidate', { from: socket.id, candidate });
    });

    /**
     * MICROPHONE AND CAMERA STATUS
     */
    socket.on('media-state', (payload = {}) => {
      const roomKey = socketRoom.get(socket.id);
      if (!roomKey) return;

      const room = rooms.get(roomKey);
      const peer = room?.get(socket.id);
      if (!peer) return;

      if (typeof payload.micOn === 'boolean') peer.micOn = payload.micOn;
      if (typeof payload.cameraOn === 'boolean') peer.cameraOn = payload.cameraOn;

      io.to(roomKey).emit('peer-media-state', {
        socketId: socket.id,
        sid: peer.sid ?? null,
        tid: peer.tid ?? null,
        micOn: peer.micOn,
        cameraOn: peer.cameraOn,
      });
    });

    /**
     * REQUEST / REPLY MEDIA STATE
     */
    socket.on('request-media-state', ({ to } = {}) => {
      if (!to) return;
      if (!areInSameRoom(socket.id, to)) return;
      io.to(to).emit('request-media-state', { from: socket.id });
    });

    socket.on('reply-media-state', ({ to, micOn, cameraOn } = {}) => {
      if (!to) return;
      if (!areInSameRoom(socket.id, to)) return;
      io.to(to).emit('reply-media-state', {
        from: socket.id,
        micOn: !!micOn,
        cameraOn: !!cameraOn,
      });
    });

    /**
     * SCREEN PRESENTATION MODE
     */
    socket.on('presentation-mode', (payload = {}) => {
      const roomKey = socketRoom.get(socket.id);
      if (!roomKey) return;
      io.to(roomKey).emit('presentation-mode', {
        socketId: socket.id,
        mode: payload.mode || 'camera',
      });
    });

    /**
     * FORCE MICROPHONE / CAMERA
     */
    socket.on('force-media-state', ({ targetSocketId, micOn, cameraOn } = {}) => {
      if (!targetSocketId) return;
      if (!areInSameRoom(socket.id, targetSocketId)) return;

      const payload = {};
      if (typeof micOn === 'boolean') payload.micOn = micOn;
      if (typeof cameraOn === 'boolean') payload.cameraOn = cameraOn;

      io.to(targetSocketId).emit('force-media-state', payload);
    });

    /**
     * LEGACY CLASS ROOM EVENTS
     */
    socket.on('join-class', ({ classId } = {}) => {
      const id = Number(classId);
      if (Number.isInteger(id) && id > 0) socket.join(`class-${id}`);
    });

    socket.on('leave-class', ({ classId } = {}) => {
      const id = Number(classId);
      if (Number.isInteger(id) && id > 0) socket.leave(`class-${id}`);
    });

    /**
     * DISCONNECT
     */
    socket.on('disconnect', (reason) => {
      removeFromManagedRoom(socket);
      console.log(`[socket] disconnected: ${socket.id} (${reason})`);
    });
  });

  /**
   * SERVER-SIDE CLASS EVENTS
   */
  io.emitClassStarted = (classId, payload = {}) => {
    io.to(`class-${classId}`).emit('class-started', { classId, ...payload });
  };

  io.emitClassEnded = (classId, payload = {}) => {
    io.to(`class-${classId}`).emit('class-ended', { classId, ...payload });
  };

  io.kickStudent = (classId, sid) => {
    const roomKey = `class-${classId}`;
    const room = rooms.get(roomKey);
    if (!room) return;

    for (const [socketId, peer] of room.entries()) {
      if (peer.role === 'student' && Number(peer.sid) === Number(sid)) {
        io.to(socketId).emit('kicked-student', { sid });
        io.to(socketId).emit('admission-rejected', { sid });
      }
    }
  };

  return io;
}

module.exports = { attachSocket };