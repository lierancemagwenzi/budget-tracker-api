import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../utils/httpError.js';
import { issueOtp, checkOtp } from '../utils/otp.js';

const router = Router();

const DEFAULT_CATEGORIES = [
  ['Salary', 'income'],
  ['Freelance', 'income'],
  ['Other Income', 'income'],
  ['Food', 'expense'],
  ['Transport', 'expense'],
  ['Rent', 'expense'],
  ['Utilities', 'expense'],
  ['Entertainment', 'expense'],
  ['Health', 'expense'],
  ['Shopping', 'expense'],
  ['Other', 'expense'],
];

const email = z.email().trim().toLowerCase();
const password = z.string().min(8, 'Password must be at least 8 characters').max(100);
const otp = z.string().regex(/^\d{6}$/, 'Code must be 6 digits');

const registerSchema = z.object({ name: z.string().trim().min(1).max(100).optional(), email, password });
const loginSchema = z.object({ email, password: z.string().min(1) });
const emailOnlySchema = z.object({ email });
const emailOtpSchema = z.object({ email, otp });
const resetSchema = z.object({ email, otp, password });

const CHECK_EMAIL_MSG = 'If that email can receive a code, one has been sent.';

const signToken = (userId) =>
  jwt.sign({ sub: userId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

const publicUser = (u) => ({ id: u.id, name: u.name ?? null, email: u.email, email_verified: Boolean(u.email_verified_at) });

// ---------- Register & verify email ----------

// POST /api/auth/register  { email, password, name? }
// Creates the account and emails a verification code. No token is issued until the email is verified.
router.post('/register', validate(registerSchema), async (req, res) => {
  const { name, email, password } = req.valid.body;
  const passwordHash = await bcrypt.hash(password, 10);

  const [existing] = await pool.query('SELECT id, email_verified_at FROM users WHERE email = ?', [email]);
  let userId;

  if (existing.length) {
    if (existing[0].email_verified_at) throw new HttpError(409, 'Email is already registered');
    // Unverified sign-up again (e.g. lost the code): update the details and send a fresh code.
    userId = existing[0].id;
    await pool.query('UPDATE users SET name = ?, password_hash = ? WHERE id = ?', [name ?? null, passwordHash, userId]);
  } else {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.query('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [
        name ?? null,
        email,
        passwordHash,
      ]);
      userId = result.insertId;
      await conn.query('INSERT INTO categories (user_id, name, type) VALUES ?', [
        DEFAULT_CATEGORIES.map(([n, t]) => [userId, n, t]),
      ]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Email is already registered');
      throw err;
    } finally {
      conn.release();
    }
  }

  await issueOtp(userId, email, 'verify_email');
  res.status(201).json({
    message: 'Account created. Enter the code sent to your email to verify it.',
    user: { id: userId, name: name ?? null, email, email_verified: false },
  });
});

// POST /api/auth/verify-email  { email, otp }  -> marks the email verified and logs the user in
router.post('/verify-email', validate(emailOtpSchema), async (req, res) => {
  const { email, otp } = req.valid.body;
  const user = await checkOtp(email, 'verify_email', otp, { consume: true });
  await pool.query('UPDATE users SET email_verified_at = NOW() WHERE id = ? AND email_verified_at IS NULL', [user.id]);
  res.json({ token: signToken(user.id), user: { ...publicUser(user), email_verified: true } });
});

// POST /api/auth/resend-verification  { email }
router.post('/resend-verification', validate(emailOnlySchema), async (req, res) => {
  const [rows] = await pool.query('SELECT id, email_verified_at FROM users WHERE email = ?', [req.valid.body.email]);
  if (rows.length && !rows[0].email_verified_at) await issueOtp(rows[0].id, req.valid.body.email, 'verify_email');
  res.json({ message: CHECK_EMAIL_MSG });
});

// ---------- Login ----------

// POST /api/auth/login  { email, password }
router.post('/login', validate(loginSchema), async (req, res) => {
  const { email, password } = req.valid.body;
  const [rows] = await pool.query(
    'SELECT id, name, email, password_hash, email_verified_at FROM users WHERE email = ?',
    [email],
  );
  const user = rows[0];

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  if (!user.email_verified_at) {
    await issueOtp(user.id, user.email, 'verify_email'); // send a fresh code (rate limited)
    throw new HttpError(403, 'Email not verified. A verification code has been sent to your email.', {
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  res.json({ token: signToken(user.id), user: publicUser(user) });
});

// ---------- Password recovery ----------

// POST /api/auth/forgot-password  { email }
// Same answer whether or not the email exists, so it can't be used to discover accounts.
router.post('/forgot-password', validate(emailOnlySchema), async (req, res) => {
  const [rows] = await pool.query('SELECT id FROM users WHERE email = ?', [req.valid.body.email]);
  if (rows.length) await issueOtp(rows[0].id, req.valid.body.email, 'reset_password');
  res.json({ message: CHECK_EMAIL_MSG });
});

// POST /api/auth/verify-otp  { email, otp }
// Optional: lets the app check the reset code before showing the new-password screen. Does not use up the code.
router.post('/verify-otp', validate(emailOtpSchema), async (req, res) => {
  await checkOtp(req.valid.body.email, 'reset_password', req.valid.body.otp);
  res.json({ valid: true });
});

// POST /api/auth/reset-password  { email, otp, password }
router.post('/reset-password', validate(resetSchema), async (req, res) => {
  const { email, otp, password } = req.valid.body;
  const user = await checkOtp(email, 'reset_password', otp, { consume: true });

  // Receiving the code proves the user owns the email, so this also verifies it.
  const passwordHash = await bcrypt.hash(password, 10);
  await pool.query('UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?', [
    passwordHash,
    user.id,
  ]);
  await pool.query("DELETE FROM otp_codes WHERE user_id = ? AND purpose = 'verify_email'", [user.id]);

  res.json({ message: 'Password has been reset. You can now log in.' });
});

// ---------- Current user ----------

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  const [rows] = await pool.query('SELECT id, name, email, email_verified_at, created_at FROM users WHERE id = ?', [
    req.user.id,
  ]);
  res.json({ user: { ...publicUser(rows[0]), created_at: rows[0].created_at } });
});

export default router;
