/**
 * Playwright Automation for Instagram
 * Persistent browser contexts, post publishing, DM sending.
 */

const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { decrypt, encryptSession, decryptSession } = require('./encryption');
const { query } = require('./db');

const SESSIONS_DIR = path.join(__dirname, 'sessions');
const INSTAGRAM_URL = 'https://www.instagram.com';

// Ensure sessions directory exists
if (!fs.existsSync(SESSIONS_DIR)) {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

/**
 * Get or create a persistent browser context for an account
 */
async function getBrowserContext(account) {
  const userDataDir = path.join(SESSIONS_DIR, `account_${account.id}`);

  if (!fs.existsSync(userDataDir)) {
    fs.mkdirSync(userDataDir, { recursive: true });
  }

  // Restore encrypted session cookies if available
  let storageState = undefined;
  if (account.session_data_encrypted) {
    try {
      storageState = decryptSession(account.session_data_encrypted);
    } catch (e) {
      console.warn(`[Playwright] Failed to decrypt session for account ${account.id}:`, e.message);
    }
  }

  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--single-process',
    ],
  });

  const contextOptions = {
    viewport: { width: 430, height: 932 },
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    locale: 'en-US',
    timezoneId: 'America/Los_Angeles',
    isMobile: true,
    hasTouch: true,
  };

  if (storageState) {
    contextOptions.storageState = storageState;
  }

  const context = await browser.newContext(contextOptions);
  context.setDefaultTimeout(30000);
  context.setDefaultNavigationTimeout(60000);

  return { browser, context };
}

/**
 * Save browser session (cookies, localStorage) encrypted to DB
 */
async function saveSession(context, accountId) {
  try {
    const storageState = await context.storageState();
    const encrypted = encryptSession(storageState);
    await query('UPDATE accounts SET session_data_encrypted = $1, last_login = NOW() WHERE id = $2', [
      encrypted,
      accountId,
    ]);
  } catch (err) {
    console.error(`[Playwright] Failed to save session for account ${accountId}:`, err.message);
  }
}

/**
 * Login to Instagram
 */
async function loginToInstagram(page, account) {
  const igPassword = decrypt(account.ig_password_encrypted);

  await page.goto(`${INSTAGRAM_URL}/accounts/login/`, { waitUntil: 'networkidle' });
  await randomDelay(1000, 2000);

  // Accept cookies if dialog appears
  try {
    const cookieBtn = page.locator('button:has-text("Allow"), button:has-text("Accept")');
    if (await cookieBtn.isVisible({ timeout: 3000 })) {
      await cookieBtn.click();
      await randomDelay(500, 1000);
    }
  } catch (e) {
    // No cookie dialog
  }

  // Fill login form
  await page.fill('input[name="username"]', account.ig_username);
  await randomDelay(300, 700);
  await page.fill('input[name="password"]', igPassword);
  await randomDelay(300, 700);

  // Click login button
  await page.click('button[type="submit"]');
  await page.waitForNavigation({ waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
  await randomDelay(2000, 4000);

  // Handle "Save Your Login Info?" dialog
  try {
    const saveInfoBtn = page.locator('button:has-text("Save Info"), button:has-text("Save info")');
    if (await saveInfoBtn.isVisible({ timeout: 5000 })) {
      await saveInfoBtn.click();
      await randomDelay(1000, 2000);
    }
  } catch (e) {
    // No save info dialog
  }

  // Handle "Turn on Notifications?" dialog
  try {
    const notNowBtn = page.locator('button:has-text("Not Now"), button:has-text("not now")');
    if (await notNowBtn.isVisible({ timeout: 3000 })) {
      await notNowBtn.click();
      await randomDelay(500, 1000);
    }
  } catch (e) {
    // No notification dialog
  }

  // Verify login success
  const currentUrl = page.url();
  if (currentUrl.includes('/accounts/login') || currentUrl.includes('/challenge')) {
    throw new Error('Login failed - possibly blocked or 2FA required');
  }

  return true;
}

/**
 * Publish a post (image/video with caption)
 */
async function publishPost(account, postData) {
  let browser, context;
  try {
    ({ browser, context } = await getBrowserContext(account));
    const page = await context.newPage();

    // Check if already logged in
    await page.goto(INSTAGRAM_URL, { waitUntil: 'networkidle' });
    await randomDelay(1500, 3000);

    const isLoggedIn = !(page.url().includes('/accounts/login'));
    if (!isLoggedIn) {
      await loginToInstagram(page, account);
    }

    // Click "New Post" button (+ icon)
    await page.goto(`${INSTAGRAM_URL}/`, { waitUntil: 'networkidle' });
    await randomDelay(1000, 2000);

    // Try to find the create/new post button
    const createBtn = page.locator('[aria-label="New post"], [aria-label="New Post"], svg[aria-label="New post"]').first();
    if (await createBtn.isVisible({ timeout: 5000 })) {
      await createBtn.click();
    } else {
      // Fallback: navigate to create page
      await page.goto(`${INSTAGRAM_URL}/create/style/`, { waitUntil: 'networkidle' });
    }
    await randomDelay(1500, 3000);

    // Upload media file
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(postData.media_url);
    await randomDelay(2000, 4000);

    // Click "Next" buttons
    for (let i = 0; i < 2; i++) {
      try {
        const nextBtn = page.locator('button:has-text("Next"), div[role="button"]:has-text("Next")').first();
        if (await nextBtn.isVisible({ timeout: 5000 })) {
          await nextBtn.click();
          await randomDelay(1500, 2500);
        }
      } catch (e) {
        // May not need two "Next" clicks
      }
    }

    // Add caption
    if (postData.caption) {
      const captionInput = page.locator('[aria-label="Write a caption..."], textarea').first();
      if (await captionInput.isVisible({ timeout: 5000 })) {
        await captionInput.fill(postData.caption);
        await randomDelay(500, 1000);
      }
    }

    // Click "Share"
    const shareBtn = page.locator('button:has-text("Share"), div[role="button"]:has-text("Share")').first();
    await shareBtn.click();
    await randomDelay(3000, 6000);

    // Wait for post to be published
    await page.waitForSelector('text=Your post has been shared', { timeout: 30000 }).catch(() => {});

    // Save session
    await saveSession(context, account.id);

    return { success: true, message: 'Post published successfully' };
  } catch (err) {
    console.error(`[Playwright] Publish error for account ${account.id}:`, err.message);
    return { success: false, error: err.message };
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

/**
 * Send a Direct Message
 */
async function sendDirectMessage(account, recipientUsername, messageText) {
  let browser, context;
  try {
    ({ browser, context } = await getBrowserContext(account));
    const page = await context.newPage();

    await page.goto(INSTAGRAM_URL, { waitUntil: 'networkidle' });
    await randomDelay(1500, 3000);

    const isLoggedIn = !(page.url().includes('/accounts/login'));
    if (!isLoggedIn) {
      await loginToInstagram(page, account);
    }

    // Navigate to DM
    await page.goto(`${INSTAGRAM_URL}/direct/inbox/`, { waitUntil: 'networkidle' });
    await randomDelay(1500, 3000);

    // Click "New Message" / compose
    const newMsgBtn = page.locator('[aria-label="New message"], svg[aria-label="New message"]').first();
    if (await newMsgBtn.isVisible({ timeout: 5000 })) {
      await newMsgBtn.click();
      await randomDelay(1000, 2000);
    }

    // Search for recipient
    const searchInput = page.locator('input[name="queryBox"], input[placeholder="Search..."]').first();
    await searchInput.fill(recipientUsername);
    await randomDelay(1500, 3000);

    // Select user from results
    const userResult = page.locator(`text=${recipientUsername}`).first();
    if (await userResult.isVisible({ timeout: 5000 })) {
      await userResult.click();
      await randomDelay(500, 1000);
    }

    // Click "Chat" or "Next"
    const chatBtn = page.locator('button:has-text("Chat"), button:has-text("Next"), div[role="button"]:has-text("Next")').first();
    if (await chatBtn.isVisible({ timeout: 3000 })) {
      await chatBtn.click();
      await randomDelay(1000, 2000);
    }

    // Type and send message
    const msgInput = page.locator('textarea[placeholder="Message..."], textarea').first();
    await msgInput.fill(messageText);
    await randomDelay(300, 700);

    // Press Enter to send
    await msgInput.press('Enter');
    await randomDelay(2000, 3000);

    // Save session
    await saveSession(context, account.id);

    return { success: true, message: 'DM sent successfully' };
  } catch (err) {
    console.error(`[Playwright] DM error for account ${account.id}:`, err.message);
    return { success: false, error: err.message };
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

/**
 * Fetch account metrics from Instagram profile
 */
async function fetchAccountMetrics(account) {
  let browser, context;
  try {
    ({ browser, context } = await getBrowserContext(account));
    const page = await context.newPage();

    await page.goto(INSTAGRAM_URL, { waitUntil: 'networkidle' });
    await randomDelay(1500, 3000);

    const isLoggedIn = !(page.url().includes('/accounts/login'));
    if (!isLoggedIn) {
      await loginToInstagram(page, account);
    }

    // Go to own profile
    await page.goto(`${INSTAGRAM_URL}/${account.ig_username}/`, { waitUntil: 'networkidle' });
    await randomDelay(2000, 3000);

    // Extract metrics from profile page
    const metrics = await page.evaluate(() => {
      const metaElements = document.querySelectorAll('meta[property="og:description"]');
      let followers = 0, following = 0, posts = 0;

      metaElements.forEach((el) => {
        const content = el.getAttribute('content') || '';
        const match = content.match(/([\d,.]+[KkMm]?)\s+Followers?,\s+([\d,.]+[KkMm]?)\s+Following,\s+([\d,.]+[KkMm]?)\s+Posts?/i);
        if (match) {
          followers = parseMetricValue(match[1]);
          following = parseMetricValue(match[2]);
          posts = parseMetricValue(match[3]);
        }
      });

      function parseMetricValue(val) {
        val = val.replace(/,/g, '');
        if (val.match(/[Kk]$/)) return Math.round(parseFloat(val) * 1000);
        if (val.match(/[Mm]$/)) return Math.round(parseFloat(val) * 1000000);
        return parseInt(val, 10) || 0;
      }

      return { followers, following, posts };
    });

    // Update account in DB
    await query(
      'UPDATE accounts SET followers_count = $1, following_count = $2, posts_count = $3, updated_at = NOW() WHERE id = $4',
      [metrics.followers, metrics.following, metrics.posts, account.id]
    );

    // Record metrics snapshot
    await query(
      'INSERT INTO metrics (account_id, followers, following, posts_count) VALUES ($1, $2, $3, $4)',
      [account.id, metrics.followers, metrics.following, metrics.posts]
    );

    await saveSession(context, account.id);

    return { success: true, metrics };
  } catch (err) {
    console.error(`[Playwright] Metrics fetch error for account ${account.id}:`, err.message);
    return { success: false, error: err.message };
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

/**
 * Random delay to mimic human behavior
 */
function randomDelay(min, max) {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise((resolve) => setTimeout(resolve, delay));
}

module.exports = {
  publishPost,
  sendDirectMessage,
  fetchAccountMetrics,
  loginToInstagram,
  getBrowserContext,
  saveSession,
};