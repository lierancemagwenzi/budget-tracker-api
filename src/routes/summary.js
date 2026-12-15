import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const round = (n) => Math.round(Number(n) * 100) / 100;

// GET /api/balance  -> all-time income, expenses and available balance
export async function getBalance(req, res) {
  const [[row]] = await pool.query(
    `SELECT COALESCE(SUM(CASE WHEN type = 'income'  THEN amount END), 0) AS total_income,
            COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS total_expenses
     FROM transactions WHERE user_id = ?`,
    [req.user.id],
  );
  const total_income = round(row.total_income);
  const total_expenses = round(row.total_expenses);
  res.json({ balance: round(total_income - total_expenses), total_income, total_expenses });
}

// GET /api/summary/monthly?year=2026  -> income/expenses/net for each month of the year
router.get(
  '/monthly',
  validate(z.object({ year: z.coerce.number().int().min(1970).max(9999).default(new Date().getFullYear()) }), 'query'),
  async (req, res) => {
    const { year } = req.valid.query;
    const [rows] = await pool.query(
      `SELECT MONTH(transaction_date) AS m,
              COALESCE(SUM(CASE WHEN type = 'income'  THEN amount END), 0) AS income,
              COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS expenses,
              COUNT(*) AS transaction_count
       FROM transactions
       WHERE user_id = ? AND transaction_date >= ? AND transaction_date < ?
       GROUP BY m`,
      [req.user.id, `${year}-01-01`, `${year + 1}-01-01`],
    );

    const byMonth = new Map(rows.map((r) => [r.m, r]));
    const months = Array.from({ length: 12 }, (_, i) => {
      const r = byMonth.get(i + 1) || { income: 0, expenses: 0, transaction_count: 0 };
      return {
        month: `${year}-${String(i + 1).padStart(2, '0')}`,
        income: round(r.income),
        expenses: round(r.expenses),
        net: round(r.income - r.expenses),
        transaction_count: Number(r.transaction_count),
      };
    });

    const totals = months.reduce(
      (acc, m) => ({ income: acc.income + m.income, expenses: acc.expenses + m.expenses }),
      { income: 0, expenses: 0 },
    );
    res.json({
      year,
      months,
      totals: { income: round(totals.income), expenses: round(totals.expenses), net: round(totals.income - totals.expenses) },
    });
  },
);

// GET /api/summary/monthly/2026-12  -> one month's totals plus spending broken down by category
router.get(
  '/monthly/:month',
  validate(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM') }), 'params'),
  async (req, res) => {
    const { month } = req.valid.params;
    const [y, m] = month.split('-').map(Number);
    const start = `${month}-01`;
    const end = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;

    const [rows] = await pool.query(
      `SELECT t.type, t.category_id, COALESCE(c.name, 'Uncategorised') AS category_name,
              SUM(t.amount) AS total, COUNT(*) AS transaction_count
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? AND t.transaction_date >= ? AND t.transaction_date < ?
       GROUP BY t.type, t.category_id, c.name
       ORDER BY total DESC`,
      [req.user.id, start, end],
    );

    const income = round(rows.filter((r) => r.type === 'income').reduce((s, r) => s + Number(r.total), 0));
    const expenses = round(rows.filter((r) => r.type === 'expense').reduce((s, r) => s + Number(r.total), 0));
    const breakdown = (type, total) =>
      rows
        .filter((r) => r.type === type)
        .map((r) => ({
          category_id: r.category_id,
          category_name: r.category_name,
          total: round(r.total),
          transaction_count: Number(r.transaction_count),
          percentage: total ? round((Number(r.total) / total) * 100) : 0,
        }));

    res.json({
      month,
      income,
      expenses,
      net: round(income - expenses),
      expenses_by_category: breakdown('expense', expenses),
      income_by_category: breakdown('income', income),
    });
  },
);

export default router;
