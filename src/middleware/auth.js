import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';

// Requires a valid Bearer token for an existing user whose email has been verified.
export async function requireAuth(req, _res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return next(new HttpError(401, 'Missing or invalid Authorization header'));

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return next(new HttpError(401, 'Invalid or expired token'));
  }

  const [rows] = await pool.query('SELECT id, email_verified_at FROM users WHERE id = ?', [payload.sub]);
  if (!rows.length) return next(new HttpError(401, 'Invalid or expired token'));
  if (!rows[0].email_verified_at) return next(new HttpError(403, 'Email not verified', { code: 'EMAIL_NOT_VERIFIED' }));

  req.user = { id: rows[0].id };
  next();
}
