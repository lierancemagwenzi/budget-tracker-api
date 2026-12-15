import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();

const isoDate = z.iso.date(); // 'YYYY-MM-DD'
const idParam = z.object({ id: z.coerce.number().int().positive() });

const listQuery = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    category_id: z.coerce.number().int().positive().optional(),
    type: z.enum(['income', 'expense']).optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '"from" must be on or before "to"', path: ['from'] });

const txBody = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.coerce.number().positive().max(9_999_999_999.99).multipleOf(0.01, 'Max 2 decimal places'),
  category_id: z.number().int().positive().nullable().optional(),
  description: z.string().trim().max(255).nullable().optional(),
  transaction_date: isoDate,
});

const SELECT_TX = `
  SELECT t.id, t.type, t.amount, t.description, t.transaction_date,
         t.category_id, c.name AS category_name, t.created_at, t.updated_at
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id`;

// The category must belong to the user and match the transaction type.
async function assertCategory(userId, categoryId, type) {
  if (categoryId == null) return;
  const [rows] = await pool.query('SELECT type FROM categories WHERE id = ? AND user_id = ?', [categoryId, userId]);
  if (!rows.length) throw new HttpError(400, 'Category not found');
  if (rows[0].type !== type) throw new HttpError(400, `Category is for ${rows[0].type}, not ${type}`);
}

async function findTx(userId, id) {
  const [rows] = await pool.query(`${SELECT_TX} WHERE t.id = ? AND t.user_id = ?`, [id, userId]);
  if (!rows.length) throw new HttpError(404, 'Transaction not found');
  return rows[0];
}

// GET /api/transactions?from=2026-01-01&to=2026-01-31&category_id=3&type=expense&page=1&limit=20
router.get('/', validate(listQuery, 'query'), async (req, res) => {
  const { from, to, category_id, type, search, page, limit } = req.valid.query;

  const where = ['t.user_id = ?'];
  const params = [req.user.id];
  if (from) where.push('t.transaction_date >= ?'), params.push(from);
  if (to) where.push('t.transaction_date <= ?'), params.push(to);
  if (category_id) where.push('t.category_id = ?'), params.push(category_id);
  if (type) where.push('t.type = ?'), params.push(type);
  if (search) where.push('t.description LIKE ?'), params.push(`%${search}%`);
  const whereSql = where.join(' AND ');

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM transactions t WHERE ${whereSql}`, params);
  const [rows] = await pool.query(
    `${SELECT_TX} WHERE ${whereSql} ORDER BY t.transaction_date DESC, t.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );

  res.json({
    transactions: rows,
    pagination: { page, limit, total, total_pages: Math.ceil(total / limit) },
  });
});

// GET /api/transactions/:id
router.get('/:id', validate(idParam, 'params'), async (req, res) => {
  res.json({ transaction: await findTx(req.user.id, req.valid.params.id) });
});

// POST /api/transactions
router.post('/', validate(txBody), async (req, res) => {
  const { type, amount, category_id = null, description = null, transaction_date } = req.valid.body;
  await assertCategory(req.user.id, category_id, type);

  const [result] = await pool.query(
    `INSERT INTO transactions (user_id, category_id, type, amount, description, transaction_date)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [req.user.id, category_id, type, amount, description, transaction_date],
  );
  res.status(201).json({ transaction: await findTx(req.user.id, result.insertId) });
});

// PUT /api/transactions/:id  (full replace)
router.put('/:id', validate(idParam, 'params'), validate(txBody), async (req, res) => {
  const { id } = req.valid.params;
  const { type, amount, category_id = null, description = null, transaction_date } = req.valid.body;
  await assertCategory(req.user.id, category_id, type);

  const [result] = await pool.query(
    `UPDATE transactions SET category_id = ?, type = ?, amount = ?, description = ?, transaction_date = ?
     WHERE id = ? AND user_id = ?`,
    [category_id, type, amount, description, transaction_date, id, req.user.id],
  );
  if (!result.affectedRows) throw new HttpError(404, 'Transaction not found');
  res.json({ transaction: await findTx(req.user.id, id) });
});

// DELETE /api/transactions/:id
router.delete('/:id', validate(idParam, 'params'), async (req, res) => {
  const [result] = await pool.query('DELETE FROM transactions WHERE id = ? AND user_id = ?', [
    req.valid.params.id,
    req.user.id,
  ]);
  if (!result.affectedRows) throw new HttpError(404, 'Transaction not found');
  res.status(204).end();
});

export default router;
