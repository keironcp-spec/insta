/**
 * AES-256-GCM Encryption/Decryption Module
 * Uses environment variable ENCRYPTION_KEY for key derivation.
 */

const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const TAG_LENGTH = 16;
const SALT_LENGTH = 32;
const KEY_LENGTH = 32;
const ITERATIONS = 100000;

function getEncryptionKey() {
  const key = process.env.ENCRYPTION_KEY;
  if (!key) {
    throw new Error('ENCRYPTION_KEY environment variable is required');
  }
  return key;
}

function deriveKey(salt) {
  const password = getEncryptionKey();
  return crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, 'sha512');
}

/**
 * Encrypt plaintext using AES-256-GCM
 * @param {string} plaintext
 * @returns {string} base64 encoded: salt + iv + tag + ciphertext
 */
function encrypt(plaintext) {
  if (!plaintext) return null;

  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = deriveKey(salt);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  const result = Buffer.concat([salt, iv, tag, encrypted]);
  return result.toString('base64');
}

/**
 * Decrypt AES-256-GCM encrypted text
 * @param {string} encryptedBase64
 * @returns {string} plaintext
 */
function decrypt(encryptedBase64) {
  if (!encryptedBase64) return null;

  const data = Buffer.from(encryptedBase64, 'base64');

  const salt = data.subarray(0, SALT_LENGTH);
  const iv = data.subarray(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const tag = data.subarray(SALT_LENGTH + IV_LENGTH, SALT_LENGTH + IV_LENGTH + TAG_LENGTH);
  const ciphertext = data.subarray(SALT_LENGTH + IV_LENGTH + TAG_LENGTH);

  const key = deriveKey(salt);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

/**
 * Encrypt session data (JSON object)
 */
function encryptSession(sessionData) {
  return encrypt(JSON.stringify(sessionData));
}

/**
 * Decrypt session data back to JSON object
 */
function decryptSession(encryptedSession) {
  const json = decrypt(encryptedSession);
  return json ? JSON.parse(json) : null;
}

module.exports = { encrypt, decrypt, encryptSession, decryptSession };