/**
 * PostgreSQL Database Connection & Schema Management
 * Uses DB_URL environment variable for connection.
 */

const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DB_URL || 'postgresql://postgres:postgres@localhost:5432/autoposter',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('[DB] Unexpected pool error:', err.message);
});

/**
 * Initialize all database tables
 */
async function initDatabase() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Users table (dashboard login)
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(100) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Instagram accounts
    await client.query(`
      CREATE TABLE IF NOT EXISTS accounts (
        id SERIAL PRIMARY KEY,
        ig_username VARCHAR(100) NOT NULL,
        ig_password_encrypted TEXT NOT NULL,
        avatar_url TEXT DEFAULT '',
        bio TEXT DEFAULT '',
        group_name VARCHAR(100) DEFAULT 'default',
        session_data_encrypted TEXT,
        proxy VARCHAR(255) DEFAULT '',
        is_active BOOLEAN DEFAULT true,
        followers_count INTEGER DEFAULT 0,
        following_count INTEGER DEFAULT 0,
        posts_count INTEGER DEFAULT 0,
        last_login TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Account groups
    await client.query(`
      CREATE TABLE IF NOT EXISTS account_groups (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) UNIQUE NOT NULL,
        description TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Scheduled posts
    await client.query(`
      CREATE TABLE IF NOT EXISTS posts (
        id SERIAL PRIMARY KEY,
        account_id INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
        media_url TEXT NOT NULL,
        media_type VARCHAR(20) DEFAULT 'image',
        caption TEXT DEFAULT '',
        scheduled_at TIMESTAMPTZ NOT NULL,
        status VARCHAR(30) DEFAULT 'pending',
        error_message TEXT,
        ig_post_id VARCHAR(100),
        published_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Direct messages
    await client.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        account_id INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
        recipient_username VARCHAR(100) NOT NULL,
        message_text TEXT NOT NULL,
        direction VARCHAR(10) DEFAULT 'outgoing',
        status VARCHAR(30) DEFAULT 'pending',
        error_message TEXT,
        sent_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Metrics snapshots
    await client.query(`
      CREATE TABLE IF NOT EXISTS metrics (
        id SERIAL PRIMARY KEY,
        account_id INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
        followers INTEGER DEFAULT 0,
        following INTEGER DEFAULT 0,
        posts_count INTEGER DEFAULT 0,
        likes_total INTEGER DEFAULT 0,
        reels_views INTEGER DEFAULT 0,
        recorded_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Task log for worker tracking
    await client.query(`
      CREATE TABLE IF NOT EXISTS task_log (
        id SERIAL PRIMARY KEY,
        task_type VARCHAR(50) NOT NULL,
        task_data JSONB,
        status VARCHAR(30) DEFAULT 'queued',
        worker_id VARCHAR(50),
        error_message TEXT,
        started_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Create indexes
    await client.query(`CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_posts_scheduled ON posts(scheduled_at);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_metrics_account ON metrics(account_id, recorded_at);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_accounts_group ON accounts(group_name);`);

    await client.query('COMMIT');
    console.log('[DB] Database initialized successfully');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[DB] Initialization error:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Query helper
 */
async function query(text, params) {
  const start = Date.now();
  const result = await pool.query(text, params);
  const duration = Date.now() - start;
  if (duration > 1000) {
    console.warn(`[DB] Slow query (${duration}ms):`, text.substring(0, 80));
  }
  return result;
}

/**
 * Get a client from pool for transactions
 */
async function getClient() {
  return pool.connect();
}

/**
 * Seed default admin user
 */
async function seedAdminUser(bcrypt) {
  const existing = await query('SELECT id FROM users WHERE username = $1', ['keiron']);
  if (existing.rows.length === 0) {
    const hash = await bcrypt.hash('0000', 12);
    await query('INSERT INTO users (username, password_hash) VALUES ($1, $2)', ['keiron', hash]);
    console.log('[DB] Admin user "keiron" created');
  }
}

module.exports = { pool, initDatabase, query, getClient, seedAdminUser };