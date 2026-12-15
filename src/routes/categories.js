import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({ type: z.enum(['income', 'expense']).optional() });
const createSchema = z.object({
  name: z.string().trim().min(1).max(50),
  type: z.enum(['income', 'expense']),
});
const updateSchema = z.object({ name: z.string().trim().min(1).max(50) });

// GET /api/categories?type=expense
router.get('/', validate(listQuery, 'query'), async (req, res) => {
  const { type } = req.valid.query;
  const params = [req.user.id];
  let sql = 'SELECT id, name, type, created_at FROM categories WHERE user_id = ?';
  if (type) {
    sql += ' AND type = ?';
    params.push(type);
  }
  const [rows] = await pool.query(`${sql} ORDER BY type, name`, params);
  res.json({ categories: rows });
});

// POST /api/categories
router.post('/', validate(createSchema), async (req, res) => {
  const { name, type } = req.valid.body;
  try {
    const [result] = await pool.query('INSERT INTO categories (user_id, name, type) VALUES (?, ?, ?)', [
      req.user.id,
      name,
      type,
    ]);
    res.status(201).json({ category: { id: result.insertId, name, type } });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Category already exists');
    throw err;
  }
});

// PUT /api/categories/:id  (rename only; changing type would break existing transactions)
router.put('/:id', validate(idParam, 'params'), validate(updateSchema), async (req, res) => {
  const { id } = req.valid.params;
  try {
    const [result] = await pool.query('UPDATE categories SET name = ? WHERE id = ? AND user_id = ?', [
      req.valid.body.name,
      id,
      req.user.id,
    ]);
    if (!result.affectedRows) throw new HttpError(404, 'Category not found');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Category already exists');
    throw err;
  }
  const [rows] = await pool.query('SELECT id, name, type, created_at FROM categories WHERE id = ?', [id]);
  res.json({ category: rows[0] });
});

// DELETE /api/categories/:id  (transactions in it become uncategorised)
router.delete('/:id', validate(idParam, 'params'), async (req, res) => {
  const [result] = await pool.query('DELETE FROM categories WHERE id = ? AND user_id = ?', [
    req.valid.params.id,
    req.user.id,
  ]);
  if (!result.affectedRows) throw new HttpError(404, 'Category not found');
  res.status(204).end();
});

export default router;
