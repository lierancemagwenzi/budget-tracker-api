# Expense App API

Node.js + Express 5 + MySQL backend for the expense tracker app.

## Setup

```bash
cd api
npm install
cp .env.example .env     # then fill in DB, JWT_SECRET and Gmail SMTP details
npm run db:init          # creates the database and tables
npm run dev              # starts on http://localhost:4000 and restarts on file changes
```

Interactive API docs: **http://localhost:4000/docs** (`/decs` redirects there; raw OpenAPI JSON at `/docs.json`).
When you add or change an endpoint, update `src/docs/openapi.js` too.

### Behind Apache under a sub-path (e.g. `/pill`)

Set `BASE_PATH=/pill` in `.env`. Every route is then served under it: `/pill/api/...`, `/pill/docs`.
Apache should pass the path through unchanged (don't strip `/pill`):

```apache
# sudo a2enmod proxy proxy_http && sudo systemctl reload apache2
ProxyPreserveHost On
ProxyPass        /pill http://127.0.0.1:4000/pill
ProxyPassReverse /pill http://127.0.0.1:4000/pill
```

### Gmail SMTP

Codes (OTPs) for email verification and password reset are sent through Gmail:

1. Turn on 2-Step Verification on the Gmail account.
2. Create an **App Password** (Google Account → Security → App passwords).
3. In `.env`, set `SMTP_USER=you@gmail.com`, `SMTP_PASS=<the 16-character app password>` and `MAIL_FROM`.

If `SMTP_USER`/`SMTP_PASS` are empty, emails are printed to the server console instead. This is useful in development.

## Auth flow

1. `POST /api/auth/register` sends a 6-digit code to the email. **No token yet.**
2. `POST /api/auth/verify-email` with that code returns `{ token, user }`.
3. Send the token as `Authorization: Bearer <token>` on every other request.

Until the email is verified, `login` and every protected endpoint return `403` with `"code": "EMAIL_NOT_VERIFIED"`. When that happens, show the code-entry screen (login also sends a fresh code).

Codes expire after `OTP_EXPIRES_MINUTES` (default 10). A code is locked after 5 wrong attempts. A new code can be requested at most once a minute.

## Endpoints

All responses are JSON. Errors look like `{ "error": "...", "code"?: "...", "details"?: [...] }`.

### Auth (public)

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | `{ email, password, name? }` | Password is at least 8 characters. Sends a verification code. |
| POST | `/api/auth/verify-email` | `{ email, otp }` | Returns `{ token, user }` |
| POST | `/api/auth/resend-verification` | `{ email }` | |
| POST | `/api/auth/login` | `{ email, password }` | Returns `{ token, user }` |
| POST | `/api/auth/forgot-password` | `{ email }` | Sends a reset code. The response is the same whether or not the email exists. |
| POST | `/api/auth/verify-otp` | `{ email, otp }` | Optional check of the reset code before showing the new-password screen |
| POST | `/api/auth/reset-password` | `{ email, otp, password }` | |
| GET | `/api/auth/me` | | Requires a token |

### Balance & summaries (token required)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/balance` | `{ balance, total_income, total_expenses }` |
| GET | `/api/summary/monthly?year=2026` | Income, expenses and net for all 12 months, plus yearly totals |
| GET | `/api/summary/monthly/2026-12` | One month's totals plus spending and income by category, with percentages |

### Categories (token required)

New users get default categories (Salary, Food, Rent, …).

| Method | Path | Body / Query |
|---|---|---|
| GET | `/api/categories` | `?type=income\|expense` |
| POST | `/api/categories` | `{ name, type }` |
| PUT | `/api/categories/:id` | `{ name }` |
| DELETE | `/api/categories/:id` | Its transactions become uncategorised |

### Transactions (token required)

| Method | Path | Body / Query |
|---|---|---|
| GET | `/api/transactions` | `?from=YYYY-MM-DD&to=YYYY-MM-DD&category_id=&type=&search=&page=1&limit=20` |
| GET | `/api/transactions/:id` | |
| POST | `/api/transactions` | `{ type, amount, transaction_date, category_id?, description? }` |
| PUT | `/api/transactions/:id` | Same body as POST |
| DELETE | `/api/transactions/:id` | |

`amount` is always positive; `type` decides whether it's income or an expense. A category must match the transaction's type.
