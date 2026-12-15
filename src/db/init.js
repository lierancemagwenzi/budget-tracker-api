// Creates the database (if missing) and all tables. Run with: npm run db:init
import '../config/env.js';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';

const { DB_HOST = 'localhost', DB_PORT = 3306, DB_USER = 'root', DB_PASSWORD = '', DB_NAME = 'expense_app' } =
  process.env;

const conn = await mysql.createConnection({
  host: DB_HOST,
  port: Number(DB_PORT),
  user: DB_USER,
  password: DB_PASSWORD,
  multipleStatements: true,
});

try {
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB_NAME}\``);
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await conn.query(schema);
  console.log(`Database "${DB_NAME}" is ready.`);
} finally {
  await conn.end();
}
