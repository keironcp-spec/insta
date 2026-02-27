/**
 * Express Server - API Routes, Static Frontend, Healthcheck
 * Instagram Autoposter Backend
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const { initDatabase, query, seedAdminUser } = require('./db');
const { login, authenticate, getBcrypt } = require('./auth');
const { encrypt, decrypt } = require('./encryption');
const { startScheduler, enqueueTask, QUEUE_POSTS, QUEUE_MESSAGES } = require('./scheduler');
const { startWorkerPool, stopWorkerPool, getWorkerStatus } = require('./worker');

const app = express();
const HOST = process.env.SERVER_HOST || '0.0.0.0';
const PORT = parseInt(process.env.SERVER_PORT, 10) || 3000;

// Uploads directory
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Multer config for media uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|mp4|mov|avi|webm/;
    const ext = allowed.test(path.extname(file.originalname).toLowerCase());
    const mime = allowed.test(file.mimetype);
    cb(null, ext || mime);
  },
});

// Middleware
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(morgan('combined'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve uploaded files
app.use('/uploads', express.static(UPLOADS_DIR));

// Serve frontend static files
const FRONTEND_DIR = path.join(__dirname, '..', 'front1', 'dist');
app.use(express.static(FRONTEND_DIR));

// ==================== HEALTH CHECK ====================
app.get('/api/health', async (req, res) => {
  try {
    await query('SELECT 1');
    const workerStatus = getWorkerStatus();
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      workers: workerStatus,
    });
  } catch (err) {
    res.status(503).json({ status: 'unhealthy', error: err.message });
  }
});

// ==================== AUTH ====================
app.post('/api/auth/login', login);

app.get('/api/auth/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

// ==================== ACCOUNTS ====================
app.get('/api/accounts', authenticate, async (req, res) => {
  try {
    const { group, search } = req.query;
    let sql = 'SELECT id, ig_username, avatar_url, bio, group_name, is_active, followers_count, following_count, posts_count, last_login, created_at FROM accounts';
    const params = [];
    const conditions = [];

    if (group) {
      conditions.push(`group_name = $${params.length + 1}`);
      params.push(group);
    }
    if (search) {
      conditions.push(`ig_username ILIKE $${params.length + 1}`);
      params.push(`%${search}%`);
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }
    sql += ' ORDER BY created_at DESC';

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/accounts', authenticate, async (req, res) => {
  try {
    const { ig_username, ig_password, avatar_url, bio, group_name, proxy } = req.body;
    if (!ig_username || !ig_password) {
      return res.status(400).json({ error: 'ig_username and ig_password are required' });
    }

    const encryptedPassword = encrypt(ig_password);
    const result = await query(
      `INSERT INTO accounts (ig_username, ig_password_encrypted, avatar_url, bio, group_name, proxy)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, ig_username, avatar_url, bio, group_name, is_active, created_at`,
      [ig_username, encryptedPassword, avatar_url || '', bio || '', group_name || 'default', proxy || '']
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/accounts/:id', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const { ig_username, ig_password, avatar_url, bio, group_name, proxy, is_active } = req.body;

    let sql = 'UPDATE accounts SET updated_at = NOW()';
    const params = [];
    let paramIdx = 1;

    if (ig_username !== undefined) { sql += `, ig_username = $${paramIdx++}`; params.push(ig_username); }
    if (ig_password !== undefined) { sql += `, ig_password_encrypted = $${paramIdx++}`; params.push(encrypt(ig_password)); }
    if (avatar_url !== undefined) { sql += `, avatar_url = $${paramIdx++}`; params.push(avatar_url); }
    if (bio !== undefined) { sql += `, bio = $${paramIdx++}`; params.push(bio); }
    if (group_name !== undefined) { sql += `, group_name = $${paramIdx++}`; params.push(group_name); }
    if (proxy !== undefined) { sql += `, proxy = $${paramIdx++}`; params.push(proxy); }
    if (is_active !== undefined) { sql += `, is_active = $${paramIdx++}`; params.push(is_active); }

    sql += ` WHERE id = $${paramIdx} RETURNING id, ig_username, avatar_url, bio, group_name, is_active, followers_count, following_count, posts_count`;
    params.push(id);

    const result = await query(sql, params);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Account not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/accounts/:id', authenticate, async (req, res) => {
  try {
    const result = await query('DELETE FROM accounts WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Account not found' });
    }
    res.json({ message: 'Account deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== GROUPS ====================
app.get('/api/groups', authenticate, async (req, res) => {
  try {
    const result = await query(
      `SELECT group_name, COUNT(*) as account_count FROM accounts GROUP BY group_name ORDER BY group_name`,
      []
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== POSTS ====================
app.get('/api/posts', authenticate, async (req, res) => {
  try {
    const { account_id, status, limit = 50, offset = 0 } = req.query;
    let sql = `SELECT p.*, a.ig_username FROM posts p JOIN accounts a ON p.account_id = a.id`;
    const params = [];
    const conditions = [];

    if (account_id) {
      conditions.push(`p.account_id = $${params.length + 1}`);
      params.push(account_id);
    }
    if (status) {
      conditions.push(`p.status = $${params.length + 1}`);
      params.push(status);
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }
    sql += ` ORDER BY p.scheduled_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/posts', authenticate, upload.single('media'), async (req, res) => {
  try {
    const { account_id, caption, scheduled_at, media_type } = req.body;
    if (!account_id || !scheduled_at) {
      return res.status(400).json({ error: 'account_id and scheduled_at are required' });
    }

    let mediaUrl = '';
    if (req.file) {
      mediaUrl = `/uploads/${req.file.filename}`;
    } else if (req.body.media_url) {
      mediaUrl = req.body.media_url;
    }

    const result = await query(
      `INSERT INTO posts (account_id, media_url, media_type, caption, scheduled_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [account_id, mediaUrl, media_type || 'image', caption || '', scheduled_at]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/posts/:id', authenticate, async (req, res) => {
  try {
    const result = await query(
      'DELETE FROM posts WHERE id = $1 AND status IN ($2, $3) RETURNING id',
      [req.params.id, 'pending', 'failed']
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Post not found or cannot be deleted' });
    }
    res.json({ message: 'Post deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== MESSAGES ====================
app.get('/api/messages', authenticate, async (req, res) => {
  try {
    const { account_id, limit = 50, offset = 0 } = req.query;
    let sql = `SELECT m.*, a.ig_username FROM messages m JOIN accounts a ON m.account_id = a.id`;
    const params = [];

    if (account_id) {
      sql += ` WHERE m.account_id = $1`;
      params.push(account_id);
    }

    sql += ` ORDER BY m.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/messages', authenticate, async (req, res) => {
  try {
    const { account_id, recipient_username, message_text } = req.body;
    if (!account_id || !recipient_username || !message_text) {
      return res.status(400).json({ error: 'account_id, recipient_username, and message_text are required' });
    }

    const result = await query(
      `INSERT INTO messages (account_id, recipient_username, message_text, direction)
       VALUES ($1, $2, $3, 'outgoing')
       RETURNING *`,
      [account_id, recipient_username, message_text]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== METRICS ====================
app.get('/api/metrics', authenticate, async (req, res) => {
  try {
    const { account_id, days = 30 } = req.query;
    let sql = `SELECT m.*, a.ig_username FROM metrics m JOIN accounts a ON m.account_id = a.id
               WHERE m.recorded_at >= NOW() - INTERVAL '${parseInt(days)} days'`;
    const params = [];

    if (account_id) {
      sql += ` AND m.account_id = $1`;
      params.push(account_id);
    }

    sql += ' ORDER BY m.recorded_at ASC';

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Dashboard summary
app.get('/api/dashboard', authenticate, async (req, res) => {
  try {
    const [accountsRes, postsRes, messagesRes, recentMetrics] = await Promise.all([
      query('SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE is_active) as active FROM accounts'),
      query(`SELECT
               COUNT(*) as total,
               COUNT(*) FILTER (WHERE status = 'pending') as pending,
               COUNT(*) FILTER (WHERE status = 'published') as published,
               COUNT(*) FILTER (WHERE status = 'failed') as failed,
               COUNT(*) FILTER (WHERE status = 'processing' OR status = 'queued') as in_progress
             FROM posts`),
      query(`SELECT
               COUNT(*) as total,
               COUNT(*) FILTER (WHERE status = 'sent') as sent,
               COUNT(*) FILTER (WHERE status = 'failed') as failed,
               COUNT(*) FILTER (WHERE status = 'pending') as pending
             FROM messages`),
      query(`SELECT SUM(followers) as total_followers, SUM(likes_total) as total_likes, SUM(reels_views) as total_reels_views
             FROM (
               SELECT DISTINCT ON (account_id) account_id, followers, likes_total, reels_views
               FROM metrics ORDER BY account_id, recorded_at DESC
             ) latest`),
    ]);

    const workerStatus = getWorkerStatus();

    res.json({
      accounts: accountsRes.rows[0],
      posts: postsRes.rows[0],
      messages: messagesRes.rows[0],
      metrics: recentMetrics.rows[0],
      workers: workerStatus,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== WORKER STATUS ====================
app.get('/api/workers', authenticate, (req, res) => {
  res.json(getWorkerStatus());
});

// ==================== SPA FALLBACK ====================
app.get('*', (req, res) => {
  const indexPath = path.join(FRONTEND_DIR, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).json({ error: 'Frontend not built. Run build in front1/' });
  }
});

// ==================== STARTUP ====================
async function start() {
  try {
    // Initialize database
    await initDatabase();
    await seedAdminUser(getBcrypt());

    // Start scheduler
    startScheduler();

    // Start worker pool
    startWorkerPool();

    // Start Express server
    app.listen(PORT, HOST, () => {
      console.log(`\n========================================`);
      console.log(`  Instagram Autoposter Server`);
      console.log(`  Running on http://${HOST}:${PORT}`);
      console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`========================================\n`);
    });
  } catch (err) {
    console.error('[Server] Failed to start:', err.message);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM received, shutting down...');
  stopWorkerPool();
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('[Server] SIGINT received, shutting down...');
  stopWorkerPool();
  process.exit(0);
});

start();

module.exports = app;