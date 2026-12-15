import crypto from 'node:crypto';
import { pool } from '../config/db.js';
import { HttpError } from './httpError.js';
import { sendOtpEmail } from './mailer.js';

export const OTP_MINUTES = Number(process.env.OTP_EXPIRES_MINUTES || 10);
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;

const hash = (code) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(code).digest('hex');

/**
 * Creates a new code for (userId, purpose) and emails it.
 * Does nothing if a code was sent less than RESEND_SECONDS ago (stops email spamming).
 */
export async function issueOtp(userId, email, purpose) {
  const [recent] = await pool.query(
    'SELECT 1 FROM otp_codes WHERE user_id = ? AND purpose = ? AND created_at > NOW() - INTERVAL ? SECOND',
    [userId, purpose, RESEND_SECONDS],
  );
  if (recent.length) return;

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await pool.query(
    `INSERT INTO otp_codes (user_id, purpose, code_hash, attempts, expires_at, created_at)
     VALUES (?, ?, ?, 0, NOW() + INTERVAL ? MINUTE, NOW())
     ON DUPLICATE KEY UPDATE code_hash = VALUES(code_hash), attempts = 0,
       expires_at = VALUES(expires_at), created_at = VALUES(created_at)`,
    [userId, purpose, hash(code), OTP_MINUTES],
  );

  try {
    await sendOtpEmail(email, code, purpose, OTP_MINUTES);
  } catch (err) {
    console.error('[mailer] Failed to send code:', err.message);
    await pool.query('DELETE FROM otp_codes WHERE user_id = ? AND purpose = ?', [userId, purpose]);
    throw new HttpError(502, 'Could not send the email. Please try again later.');
  }
}

/**
 * Checks a code for the user with this email. Wrong guesses count towards MAX_ATTEMPTS.
 * With consume=true the code is deleted on success so it can't be reused.
 * Returns the user row (id, name, email, email_verified_at).
 */
export async function checkOtp(email, purpose, code, { consume = false } = {}) {
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.email_verified_at, o.code_hash, o.attempts
     FROM users u JOIN otp_codes o ON o.user_id = u.id AND o.purpose = ?
     WHERE u.email = ? AND o.expires_at > NOW()`,
    [purpose, email],
  );
  const row = rows[0];
  if (!row) throw new HttpError(400, 'Invalid or expired code');
  if (row.attempts >= MAX_ATTEMPTS) throw new HttpError(429, 'Too many attempts. Request a new code.');

  if (!crypto.timingSafeEqual(Buffer.from(hash(code)), Buffer.from(row.code_hash))) {
    await pool.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE user_id = ? AND purpose = ?', [
      row.id,
      purpose,
    ]);
    throw new HttpError(400, 'Invalid or expired code');
  }

  if (consume) await pool.query('DELETE FROM otp_codes WHERE user_id = ? AND purpose = ?', [row.id, purpose]);
  const { code_hash, attempts, ...user } = row;
  return user;
}
