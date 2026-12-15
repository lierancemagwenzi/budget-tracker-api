// OpenAPI 3 description of the API, served as interactive docs at /docs (raw JSON at /docs.json).
// Keep this in step with src/routes when endpoints change.
import { BASE_PATH } from '../config/basePath.js';

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema, example) => ({ content: { 'application/json': { schema, ...(example && { example }) } } });
const body = (schema, example) => ({ required: true, ...json(schema, example) });
const ok = (description, schema, example) => ({ description, ...json(schema, example) });
const err = (description) => ({ description, ...json(ref('Error')) });
const idParam = (what) => ({ name: 'id', in: 'path', required: true, description: `${what} id`, schema: { type: 'integer' } });

const AUTH_ERRORS = {
  401: err('Missing, invalid or expired token'),
  403: err('Email not verified (`code: EMAIL_NOT_VERIFIED`)'),
};
const secured = { security: [{ bearerAuth: [] }] };

const message = { type: 'object', properties: { message: { type: 'string' } } };

export const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Expense App API',
    version: '1.0.0',
    description: `Backend for the expense tracker app.

**Auth flow**
1. \`POST /api/auth/register\` emails a 6-digit code. No token is returned yet.
2. \`POST /api/auth/verify-email\` with that code returns a token.
3. Click **Authorize** above and paste the token to try the protected endpoints.

Until the email is verified, login and all protected endpoints return **403** with \`"code": "EMAIL_NOT_VERIFIED"\`.

Codes expire after 10 minutes, lock after 5 wrong attempts, and can be resent once a minute.

All errors have the shape \`{ "error": string, "code"?: string, "details"?: [{ field, message }] }\`.`,
  },
  servers: [{ url: BASE_PATH || '/', description: 'This server' }],
  tags: [
    { name: 'Auth', description: 'Registration, email verification, login and password recovery' },
    { name: 'Balance & Summaries' },
    { name: 'Categories' },
    { name: 'Transactions' },
    { name: 'System' },
  ],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: { type: 'string', example: 'Validation failed' },
          code: { type: 'string', example: 'EMAIL_NOT_VERIFIED' },
          details: {
            type: 'array',
            items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          name: { type: 'string', nullable: true, example: 'Jane' },
          email: { type: 'string', format: 'email', example: 'jane@example.com' },
          email_verified: { type: 'boolean', example: true },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: { token: { type: 'string', description: 'JWT. Send as `Authorization: Bearer <token>`' }, user: ref('User') },
      },
      TxType: { type: 'string', enum: ['income', 'expense'] },
      Category: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 4 },
          name: { type: 'string', example: 'Food' },
          type: ref('TxType'),
          created_at: { type: 'string', format: 'date-time' },
        },
      },
      Transaction: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 12 },
          type: ref('TxType'),
          amount: { type: 'number', example: 19.99 },
          description: { type: 'string', nullable: true, example: 'Lunch' },
          transaction_date: { type: 'string', format: 'date', example: '2026-12-03' },
          category_id: { type: 'integer', nullable: true, example: 4 },
          category_name: { type: 'string', nullable: true, example: 'Food' },
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
        },
      },
      TransactionInput: {
        type: 'object',
        required: ['type', 'amount', 'transaction_date'],
        properties: {
          type: ref('TxType'),
          amount: { type: 'number', minimum: 0.01, description: 'Always positive, max 2 decimal places. `type` decides income vs expense.' },
          transaction_date: { type: 'string', format: 'date', description: 'YYYY-MM-DD' },
          category_id: { type: 'integer', nullable: true, description: 'Must be your own category of the same type' },
          description: { type: 'string', nullable: true, maxLength: 255 },
        },
      },
      CategoryBreakdown: {
        type: 'object',
        properties: {
          category_id: { type: 'integer', nullable: true },
          category_name: { type: 'string', example: 'Food' },
          total: { type: 'number', example: 19.99 },
          transaction_count: { type: 'integer', example: 1 },
          percentage: { type: 'number', example: 16.65, description: 'Share of that month\'s income or expenses' },
        },
      },
    },
  },
  paths: {
    // ---------- System ----------
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        responses: { 200: ok('Server is up', { type: 'object', properties: { status: { type: 'string' } } }, { status: 'ok' }) },
      },
    },

    // ---------- Auth ----------
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Create an account and email a verification code',
        description:
          'No token is returned. If the email is registered but not yet verified, the details are updated and a new code is sent.',
        requestBody: body(
          {
            type: 'object',
            required: ['email', 'password'],
            properties: {
              email: { type: 'string', format: 'email' },
              password: { type: 'string', minLength: 8, maxLength: 100 },
              name: { type: 'string', maxLength: 100, description: 'Optional' },
            },
          },
          { email: 'jane@example.com', password: 'secret123', name: 'Jane' },
        ),
        responses: {
          201: ok('Account created, code sent', { type: 'object', properties: { message: { type: 'string' }, user: ref('User') } }),
          400: err('Validation failed'),
          409: err('Email is already registered and verified'),
          502: err('Could not send the email'),
        },
      },
    },
    '/api/auth/verify-email': {
      post: {
        tags: ['Auth'],
        summary: 'Verify the email with the 6-digit code and log in',
        requestBody: body(
          { type: 'object', required: ['email', 'otp'], properties: { email: { type: 'string', format: 'email' }, otp: { type: 'string', pattern: '^\\d{6}$' } } },
          { email: 'jane@example.com', otp: '123456' },
        ),
        responses: {
          200: ok('Verified', ref('AuthResponse')),
          400: err('Invalid or expired code'),
          429: err('Too many wrong attempts, request a new code'),
        },
      },
    },
    '/api/auth/resend-verification': {
      post: {
        tags: ['Auth'],
        summary: 'Send a new verification code',
        description: 'Always returns the same message, whether or not the email exists.',
        requestBody: body({ type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } }, { email: 'jane@example.com' }),
        responses: { 200: ok('Done', message) },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in with email and password',
        requestBody: body(
          { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } } },
          { email: 'jane@example.com', password: 'secret123' },
        ),
        responses: {
          200: ok('Logged in', ref('AuthResponse')),
          401: err('Invalid email or password'),
          403: err('Email not verified (`code: EMAIL_NOT_VERIFIED`); a new code has been emailed'),
        },
      },
    },
    '/api/auth/forgot-password': {
      post: {
        tags: ['Auth'],
        summary: 'Email a password reset code',
        description: 'Always returns the same message, whether or not the email exists.',
        requestBody: body({ type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } }, { email: 'jane@example.com' }),
        responses: { 200: ok('Done', message), 502: err('Could not send the email') },
      },
    },
    '/api/auth/verify-otp': {
      post: {
        tags: ['Auth'],
        summary: 'Check a password reset code (optional step)',
        description: 'Lets the app check the code before showing the new-password screen. The code stays valid for reset-password.',
        requestBody: body(
          { type: 'object', required: ['email', 'otp'], properties: { email: { type: 'string', format: 'email' }, otp: { type: 'string', pattern: '^\\d{6}$' } } },
          { email: 'jane@example.com', otp: '123456' },
        ),
        responses: {
          200: ok('Code is valid', { type: 'object', properties: { valid: { type: 'boolean' } } }, { valid: true }),
          400: err('Invalid or expired code'),
          429: err('Too many wrong attempts'),
        },
      },
    },
    '/api/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Set a new password using the reset code',
        description: 'Also marks the email as verified.',
        requestBody: body(
          {
            type: 'object',
            required: ['email', 'otp', 'password'],
            properties: {
              email: { type: 'string', format: 'email' },
              otp: { type: 'string', pattern: '^\\d{6}$' },
              password: { type: 'string', minLength: 8, maxLength: 100 },
            },
          },
          { email: 'jane@example.com', otp: '123456', password: 'newSecret123' },
        ),
        responses: { 200: ok('Password changed', message), 400: err('Invalid or expired code'), 429: err('Too many wrong attempts') },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Current user',
        ...secured,
        responses: { 200: ok('The logged-in user', { type: 'object', properties: { user: ref('User') } }), ...AUTH_ERRORS },
      },
    },

    // ---------- Balance & summaries ----------
    '/api/balance': {
      get: {
        tags: ['Balance & Summaries'],
        summary: 'Available balance (all-time income minus expenses)',
        ...secured,
        responses: {
          200: ok(
            'Balance',
            { type: 'object', properties: { balance: { type: 'number' }, total_income: { type: 'number' }, total_expenses: { type: 'number' } } },
            { balance: 2379.91, total_income: 2500, total_expenses: 120.09 },
          ),
          ...AUTH_ERRORS,
        },
      },
    },
    '/api/summary/monthly': {
      get: {
        tags: ['Balance & Summaries'],
        summary: 'Income, expenses and net for each month of a year',
        ...secured,
        parameters: [{ name: 'year', in: 'query', schema: { type: 'integer', example: 2026 }, description: 'Defaults to the current year' }],
        responses: {
          200: ok(
            'Always 12 months, including empty ones',
            {
              type: 'object',
              properties: {
                year: { type: 'integer' },
                months: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      month: { type: 'string', example: '2026-12' },
                      income: { type: 'number' },
                      expenses: { type: 'number' },
                      net: { type: 'number' },
                      transaction_count: { type: 'integer' },
                    },
                  },
                },
                totals: { type: 'object', properties: { income: { type: 'number' }, expenses: { type: 'number' }, net: { type: 'number' } } },
              },
            },
          ),
          ...AUTH_ERRORS,
        },
      },
    },
    '/api/summary/monthly/{month}': {
      get: {
        tags: ['Balance & Summaries'],
        summary: "One month's totals with a breakdown by category",
        ...secured,
        parameters: [{ name: 'month', in: 'path', required: true, schema: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$', example: '2026-12' }, description: 'YYYY-MM' }],
        responses: {
          200: ok('Monthly summary', {
            type: 'object',
            properties: {
              month: { type: 'string', example: '2026-12' },
              income: { type: 'number' },
              expenses: { type: 'number' },
              net: { type: 'number' },
              expenses_by_category: { type: 'array', items: ref('CategoryBreakdown') },
              income_by_category: { type: 'array', items: ref('CategoryBreakdown') },
            },
          }),
          400: err('Invalid month'),
          ...AUTH_ERRORS,
        },
      },
    },

    // ---------- Categories ----------
    '/api/categories': {
      get: {
        tags: ['Categories'],
        summary: 'List your categories',
        description: 'New users start with default categories (Salary, Food, Rent, ...).',
        ...secured,
        parameters: [{ name: 'type', in: 'query', schema: ref('TxType') }],
        responses: { 200: ok('Categories', { type: 'object', properties: { categories: { type: 'array', items: ref('Category') } } }), ...AUTH_ERRORS },
      },
      post: {
        tags: ['Categories'],
        summary: 'Create a category',
        ...secured,
        requestBody: body(
          { type: 'object', required: ['name', 'type'], properties: { name: { type: 'string', maxLength: 50 }, type: ref('TxType') } },
          { name: 'Gym', type: 'expense' },
        ),
        responses: {
          201: ok('Created', { type: 'object', properties: { category: ref('Category') } }),
          400: err('Validation failed'),
          409: err('Category already exists'),
          ...AUTH_ERRORS,
        },
      },
    },
    '/api/categories/{id}': {
      put: {
        tags: ['Categories'],
        summary: 'Rename a category',
        description: "The type can't be changed, because existing transactions depend on it.",
        ...secured,
        parameters: [idParam('Category')],
        requestBody: body({ type: 'object', required: ['name'], properties: { name: { type: 'string', maxLength: 50 } } }, { name: 'Groceries' }),
        responses: {
          200: ok('Updated', { type: 'object', properties: { category: ref('Category') } }),
          404: err('Category not found'),
          409: err('Category already exists'),
          ...AUTH_ERRORS,
        },
      },
      delete: {
        tags: ['Categories'],
        summary: 'Delete a category',
        description: 'Its transactions are kept and become uncategorised.',
        ...secured,
        parameters: [idParam('Category')],
        responses: { 204: { description: 'Deleted' }, 404: err('Category not found'), ...AUTH_ERRORS },
      },
    },

    // ---------- Transactions ----------
    '/api/transactions': {
      get: {
        tags: ['Transactions'],
        summary: 'Transaction history, with filters and pagination',
        description: 'Newest first.',
        ...secured,
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' }, description: 'On or after (YYYY-MM-DD)' },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' }, description: 'On or before (YYYY-MM-DD)' },
          { name: 'category_id', in: 'query', schema: { type: 'integer' } },
          { name: 'type', in: 'query', schema: ref('TxType') },
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Text in the description' },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, minimum: 1, maximum: 100 } },
        ],
        responses: {
          200: ok('A page of transactions', {
            type: 'object',
            properties: {
              transactions: { type: 'array', items: ref('Transaction') },
              pagination: {
                type: 'object',
                properties: { page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, total_pages: { type: 'integer' } },
              },
            },
          }),
          400: err('Invalid filters'),
          ...AUTH_ERRORS,
        },
      },
      post: {
        tags: ['Transactions'],
        summary: 'Record income or an expense',
        ...secured,
        requestBody: body(ref('TransactionInput'), { type: 'expense', amount: 19.99, transaction_date: '2026-12-03', category_id: 4, description: 'Lunch' }),
        responses: {
          201: ok('Created', { type: 'object', properties: { transaction: ref('Transaction') } }),
          400: err('Validation failed, or the category is missing or has the wrong type'),
          ...AUTH_ERRORS,
        },
      },
    },
    '/api/transactions/{id}': {
      get: {
        tags: ['Transactions'],
        summary: 'Get one transaction',
        ...secured,
        parameters: [idParam('Transaction')],
        responses: { 200: ok('Transaction', { type: 'object', properties: { transaction: ref('Transaction') } }), 404: err('Transaction not found'), ...AUTH_ERRORS },
      },
      put: {
        tags: ['Transactions'],
        summary: 'Update a transaction (send all fields)',
        ...secured,
        parameters: [idParam('Transaction')],
        requestBody: body(ref('TransactionInput'), { type: 'expense', amount: 25, transaction_date: '2026-12-03', category_id: 4, description: 'Lunch with tip' }),
        responses: {
          200: ok('Updated', { type: 'object', properties: { transaction: ref('Transaction') } }),
          400: err('Validation failed'),
          404: err('Transaction not found'),
          ...AUTH_ERRORS,
        },
      },
      delete: {
        tags: ['Transactions'],
        summary: 'Delete a transaction',
        ...secured,
        parameters: [idParam('Transaction')],
        responses: { 204: { description: 'Deleted' }, 404: err('Transaction not found'), ...AUTH_ERRORS },
      },
    },
  },
};
