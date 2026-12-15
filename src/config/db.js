import mysql from 'mysql2/promise';

export const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'expense_app',
  connectionLimit: 10,
  decimalNumbers: true, // return DECIMAL columns as numbers, not strings
  dateStrings: ['DATE'], // keep DATE columns as 'YYYY-MM-DD' (no timezone shifting)
});
