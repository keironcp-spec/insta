/**
 * Scheduler Module
 * Runs every 60 seconds, checks for pending posts/messages,
 * and enqueues tasks into Redis for worker processing.
 */

const cron = require('node-cron');
const Redis = require('ioredis');
const { query } = require('./db');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const QUEUE_POSTS = 'queue:posts';
const QUEUE_MESSAGES = 'queue:messages';
const QUEUE_METRICS = 'queue:metrics';

let redis;

function getRedis() {
  if (!redis) {
    redis = new Redis(REDIS_URL, {
      maxRetriesPerRequest: 3,
      retryDelayOnFailover: 1000,
      lazyConnect: true,
    });
    redis.on('error', (err) => console.error('[Scheduler Redis] Error:', err.message));
  }
  return redis;
}

/**
 * Check for posts that are due and enqueue them
 */
async function enqueuePendingPosts() {
  try {
    const result = await query(
      `SELECT p.*, a.ig_username, a.ig_password_encrypted, a.session_data_encrypted, a.proxy
       FROM posts p
       JOIN accounts a ON p.account_id = a.id
       WHERE p.status = 'pending'
         AND p.scheduled_at <= NOW()
         AND a.is_active = true
       ORDER BY p.scheduled_at ASC
       LIMIT 50`,
      []
    );

    const r = getRedis();
    let enqueued = 0;

    for (const post of result.rows) {
      // Mark as queued to prevent re-enqueue
      await query('UPDATE posts SET status = $1, updated_at = NOW() WHERE id = $2', ['queued', post.id]);

      const taskPayload = JSON.stringify({
        type: 'publish_post',
        postId: post.id,
        accountId: post.account_id,
        mediaUrl: post.media_url,
        mediaType: post.media_type,
        caption: post.caption,
        timestamp: Date.now(),
      });

      await r.lpush(QUEUE_POSTS, taskPayload);
      enqueued++;
    }

    if (enqueued > 0) {
      console.log(`[Scheduler] Enqueued ${enqueued} posts`);
    }
  } catch (err) {
    console.error('[Scheduler] Error enqueuing posts:', err.message);
  }
}

/**
 * Check for pending DMs and enqueue them
 */
async function enqueuePendingMessages() {
  try {
    const result = await query(
      `SELECT m.*, a.ig_username, a.ig_password_encrypted, a.session_data_encrypted, a.proxy
       FROM messages m
       JOIN accounts a ON m.account_id = a.id
       WHERE m.status = 'pending'
         AND m.direction = 'outgoing'
         AND a.is_active = true
       ORDER BY m.created_at ASC
       LIMIT 50`,
      []
    );

    const r = getRedis();
    let enqueued = 0;

    for (const msg of result.rows) {
      await query('UPDATE messages SET status = $1 WHERE id = $2', ['queued', msg.id]);

      const taskPayload = JSON.stringify({
        type: 'send_dm',
        messageId: msg.id,
        accountId: msg.account_id,
        recipientUsername: msg.recipient_username,
        messageText: msg.message_text,
        timestamp: Date.now(),
      });

      await r.lpush(QUEUE_MESSAGES, taskPayload);
      enqueued++;
    }

    if (enqueued > 0) {
      console.log(`[Scheduler] Enqueued ${enqueued} messages`);
    }
  } catch (err) {
    console.error('[Scheduler] Error enqueuing messages:', err.message);
  }
}

/**
 * Enqueue metrics collection for all active accounts (every 30 min)
 */
async function enqueueMetricsCollection() {
  try {
    const result = await query(
      `SELECT id FROM accounts WHERE is_active = true`,
      []
    );

    const r = getRedis();
    for (const account of result.rows) {
      const taskPayload = JSON.stringify({
        type: 'fetch_metrics',
        accountId: account.id,
        timestamp: Date.now(),
      });
      await r.lpush(QUEUE_METRICS, taskPayload);
    }

    if (result.rows.length > 0) {
      console.log(`[Scheduler] Enqueued metrics for ${result.rows.length} accounts`);
    }
  } catch (err) {
    console.error('[Scheduler] Error enqueuing metrics:', err.message);
  }
}

/**
 * Start the scheduler
 */
function startScheduler() {
  // Every 60 seconds: check posts and messages
  cron.schedule('* * * * *', async () => {
    console.log(`[Scheduler] Tick at ${new Date().toISOString()}`);
    await enqueuePendingPosts();
    await enqueuePendingMessages();
  });

  // Every 30 minutes: collect metrics
  cron.schedule('*/30 * * * *', async () => {
    console.log(`[Scheduler] Metrics collection at ${new Date().toISOString()}`);
    await enqueueMetricsCollection();
  });

  console.log('[Scheduler] Started - checking every 60s for posts/messages, every 30min for metrics');
}

/**
 * Manually enqueue a task
 */
async function enqueueTask(queue, payload) {
  const r = getRedis();
  await r.lpush(queue, JSON.stringify(payload));
}

module.exports = {
  startScheduler,
  enqueueTask,
  QUEUE_POSTS,
  QUEUE_MESSAGES,
  QUEUE_METRICS,
};