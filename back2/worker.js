/**
 * Worker Pool Module
 * Processes tasks from Redis queues using multiple concurrent workers.
 * Supports: post publishing, DM sending, metrics fetching.
 */

const Redis = require('ioredis');
const { query } = require('./db');
const { publishPost, sendDirectMessage, fetchAccountMetrics } = require('./playwright');
const { QUEUE_POSTS, QUEUE_MESSAGES, QUEUE_METRICS } = require('./scheduler');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const WORKER_COUNT = parseInt(process.env.WORKER_COUNT, 10) || 10;
const POLL_INTERVAL = 2000; // ms

let isRunning = false;
const activeWorkers = new Map();

/**
 * Get account data from DB
 */
async function getAccount(accountId) {
  const result = await query('SELECT * FROM accounts WHERE id = $1 AND is_active = true', [accountId]);
  return result.rows[0] || null;
}

/**
 * Process a post publishing task
 */
async function processPostTask(task, workerId) {
  const { postId, accountId, mediaUrl, caption } = task;

  await query('UPDATE posts SET status = $1, updated_at = NOW() WHERE id = $2', ['processing', postId]);
  await logTask('publish_post', task, 'processing', workerId);

  const account = await getAccount(accountId);
  if (!account) {
    await query('UPDATE posts SET status = $1, error_message = $2, updated_at = NOW() WHERE id = $3', [
      'failed', 'Account not found or inactive', postId,
    ]);
    return;
  }

  const result = await publishPost(account, { media_url: mediaUrl, caption });

  if (result.success) {
    await query(
      'UPDATE posts SET status = $1, published_at = NOW(), updated_at = NOW() WHERE id = $2',
      ['published', postId]
    );
    await logTask('publish_post', task, 'completed', workerId);
  } else {
    await query(
      'UPDATE posts SET status = $1, error_message = $2, updated_at = NOW() WHERE id = $3',
      ['failed', result.error, postId]
    );
    await logTask('publish_post', task, 'failed', workerId, result.error);
  }
}

/**
 * Process a DM sending task
 */
async function processDMTask(task, workerId) {
  const { messageId, accountId, recipientUsername, messageText } = task;

  await query('UPDATE messages SET status = $1 WHERE id = $2', ['processing', messageId]);
  await logTask('send_dm', task, 'processing', workerId);

  const account = await getAccount(accountId);
  if (!account) {
    await query('UPDATE messages SET status = $1, error_message = $2 WHERE id = $3', [
      'failed', 'Account not found or inactive', messageId,
    ]);
    return;
  }

  const result = await sendDirectMessage(account, recipientUsername, messageText);

  if (result.success) {
    await query('UPDATE messages SET status = $1, sent_at = NOW() WHERE id = $2', ['sent', messageId]);
    await logTask('send_dm', task, 'completed', workerId);
  } else {
    await query('UPDATE messages SET status = $1, error_message = $2 WHERE id = $3', [
      'failed', result.error, messageId,
    ]);
    await logTask('send_dm', task, 'failed', workerId, result.error);
  }
}

/**
 * Process a metrics fetching task
 */
async function processMetricsTask(task, workerId) {
  const { accountId } = task;

  const account = await getAccount(accountId);
  if (!account) return;

  await logTask('fetch_metrics', task, 'processing', workerId);
  const result = await fetchAccountMetrics(account);

  if (result.success) {
    await logTask('fetch_metrics', task, 'completed', workerId);
  } else {
    await logTask('fetch_metrics', task, 'failed', workerId, result.error);
  }
}

/**
 * Log task execution
 */
async function logTask(taskType, taskData, status, workerId, errorMessage = null) {
  try {
    await query(
      `INSERT INTO task_log (task_type, task_data, status, worker_id, error_message, started_at, completed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        taskType,
        JSON.stringify(taskData),
        status,
        workerId,
        errorMessage,
        status === 'processing' ? new Date() : null,
        ['completed', 'failed'].includes(status) ? new Date() : null,
      ]
    );
  } catch (err) {
    console.error(`[Worker ${workerId}] Log error:`, err.message);
  }
}

/**
 * Single worker loop - polls Redis queues
 */
async function workerLoop(workerId) {
  const redis = new Redis(REDIS_URL, {
    maxRetriesPerRequest: 3,
    lazyConnect: true,
  });

  await redis.connect();
  console.log(`[Worker ${workerId}] Started`);

  while (isRunning) {
    try {
      // Priority: posts > messages > metrics
      let taskJson = await redis.rpop(QUEUE_POSTS);
      let taskType = 'post';

      if (!taskJson) {
        taskJson = await redis.rpop(QUEUE_MESSAGES);
        taskType = 'dm';
      }

      if (!taskJson) {
        taskJson = await redis.rpop(QUEUE_METRICS);
        taskType = 'metrics';
      }

      if (!taskJson) {
        // No tasks, wait before polling again
        await sleep(POLL_INTERVAL);
        continue;
      }

      const task = JSON.parse(taskJson);
      activeWorkers.set(workerId, { task, startedAt: Date.now() });

      console.log(`[Worker ${workerId}] Processing ${taskType} task:`, task.type || taskType);

      switch (task.type || taskType) {
        case 'publish_post':
        case 'post':
          await processPostTask(task, workerId);
          break;
        case 'send_dm':
        case 'dm':
          await processDMTask(task, workerId);
          break;
        case 'fetch_metrics':
        case 'metrics':
          await processMetricsTask(task, workerId);
          break;
        default:
          console.warn(`[Worker ${workerId}] Unknown task type:`, task.type);
      }

      activeWorkers.delete(workerId);
    } catch (err) {
      console.error(`[Worker ${workerId}] Error:`, err.message);
      activeWorkers.delete(workerId);
      await sleep(5000); // Back off on error
    }
  }

  await redis.quit();
  console.log(`[Worker ${workerId}] Stopped`);
}

/**
 * Start the worker pool
 */
function startWorkerPool(count = WORKER_COUNT) {
  isRunning = true;
  console.log(`[WorkerPool] Starting ${count} workers...`);

  for (let i = 1; i <= count; i++) {
    workerLoop(`worker-${i}`).catch((err) => {
      console.error(`[WorkerPool] Worker ${i} crashed:`, err.message);
    });
  }
}

/**
 * Stop the worker pool
 */
function stopWorkerPool() {
  isRunning = false;
  console.log('[WorkerPool] Stopping all workers...');
}

/**
 * Get worker pool status
 */
function getWorkerStatus() {
  return {
    isRunning,
    totalWorkers: WORKER_COUNT,
    activeWorkers: activeWorkers.size,
    workers: Object.fromEntries(activeWorkers),
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// If run directly as standalone worker process
if (require.main === module) {
  require('dotenv').config();
  const { initDatabase } = require('./db');

  (async () => {
    await initDatabase();
    startWorkerPool();

    process.on('SIGTERM', () => {
      stopWorkerPool();
      process.exit(0);
    });
    process.on('SIGINT', () => {
      stopWorkerPool();
      process.exit(0);
    });
  })();
}

module.exports = { startWorkerPool, stopWorkerPool, getWorkerStatus };