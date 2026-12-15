import './config/env.js';
import app from './app.js';
import { pool } from './config/db.js';

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const port = Number(process.env.PORT || 4000);

try {
  await pool.query('SELECT 1');
} catch (err) {
  console.error('Could not connect to MySQL:', err.message);
  process.exit(1);
}

app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
