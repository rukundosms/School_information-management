// server/src/index.js
require('dotenv').config();

if (!process.env.JWT_SECRET) {
  console.error('❌ Missing JWT_SECRET in .env');
  process.exit(1);
}

const express = require('express');
const cors = require('cors');
const http = require('http');
const path = require('path');

const pool = require('./db');
const { attachSocket } = require('./socket');

async function runDatabaseMigrations() {
  console.log('Checking assessment database columns...');
  const requiredColumns = [
    { name: 'submit_reason', definition: 'VARCHAR(60) NULL' },
    { name: 'submitted_at', definition: 'DATETIME NULL' },
  ];
  for (const column of requiredColumns) {
    const [columns] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assessment_answer_drafts' AND COLUMN_NAME = ?`,
      [column.name]
    );
    if (columns.length === 0) {
      await pool.query(`ALTER TABLE assessment_answer_drafts ADD COLUMN ${column.name} ${column.definition}`);
    }
  }
  console.log('Assessment database migration completed.');
}

let pino = null, pinoHttp = null, Sentry = null;
try { pino = require('pino'); pinoHttp = require('pino-http'); } catch {}
try { Sentry = require('@sentry/node'); } catch {}

const publicRoutes = require('./routes/public');
const authRoutes = require('./routes/auth');
const studentRoutes = require('./routes/student');
const adminRoutes = require('./routes/admin');
const dodRoutes = require('./routes/dod');
const teacherRoutes = require('./routes/teacher');

const app = express();
const PORT = process.env.PORT || 4000;
const NODE_ENV = process.env.NODE_ENV || 'development';

// CORS — allows Vercel frontend + localhost + mobile clients
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  /\.vercel\.app$/,
  ...(process.env.CORS_ORIGINS || process.env.FRONTEND_URL || '')
    .split(',').map((s) => s.trim()).filter(Boolean),
];

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const ok = allowedOrigins.some((allowed) =>
      allowed instanceof RegExp ? allowed.test(origin) : allowed === origin
    );
    callback(ok ? null : new Error(`CORS blocked: ${origin}`), ok);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type', 'Authorization', 'X-Requested-With', 'Accept',
    'X-Client-Timezone', 'X-Approval-Token', 'If-Unmodified-Since',
  ],
  exposedHeaders: ['Content-Length', 'Content-Range', 'Retry-After'],
  optionsSuccessStatus: 204,
  maxAge: 86400,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

function healthHandler(_req, res) {
  res.json({
    ok: true, time: new Date().toISOString(), uptime: process.uptime(), env: NODE_ENV,
    has_jwt_secret: !!process.env.JWT_SECRET, has_io: !!app.get('io'),
  });
}
app.get('/api/health', healthHandler);
app.get('/api/__health', healthHandler);

app.use('/api/public', publicRoutes);
app.use('/api/auth/student', require('./routes/studentAuth'));
app.use('/api/auth', authRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/dod', dodRoutes);
app.use('/api/teacher', teacherRoutes);

app.use((req, res, next) => {
  if (req.method === 'OPTIONS') return next();
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

if (Sentry && process.env.SENTRY_DSN) app.use(Sentry.Handlers.errorHandler());
app.use((err, _req, res, _next) => {
  console.error('[ERROR]', err);
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

const server = http.createServer(app);

let io = null;
try {
  io = attachSocket(server, app);
  app.set('io', io);
  console.log('✅ Socket.IO signaling attached');
} catch (sigErr) {
  console.error('⚠️  Signaling failed to attach:', sigErr.message, sigErr.stack);
  io = {
    to: () => ({ emit: () => {} }), emit: () => {}, on: () => {}, close: () => {},
    emitClassStarted: () => {}, emitClassEnded: () => {}, kickStudent: () => {},
    sockets: { sockets: new Map(), adapter: { rooms: new Map() } },
  };
  app.set('io', io);
}

async function startServer() {
  try {
    await runDatabaseMigrations();
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`✅ School API + Socket.IO listening on http://localhost:${PORT}`);
      console.log(`   Signaling: ${io.emitClassStarted ? '✅ active' : '⚠️  fallback'}`);
    });
  } catch (error) {
    console.error('❌ Database migration failed:', error);
    process.exit(1);
  }
}
startServer();

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (io?.close) await new Promise((resolve) => io.close(resolve));
  await new Promise((resolve) => server.close(resolve));
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = { app, server, io };