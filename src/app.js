import express from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { openapiSpec } from './docs/openapi.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import categoryRoutes from './routes/categories.js';
import transactionRoutes from './routes/transactions.js';
import summaryRoutes, { getBalance } from './routes/summary.js';

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

// API documentation
app.get('/docs.json', (_req, res) => res.json(openapiSpec));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec, { customSiteTitle: 'Expense App API Docs', swaggerOptions: { persistAuthorization: true } }));
app.get('/decs', (_req, res) => res.redirect('/docs'));

app.use('/api/auth', authRoutes);
app.get('/api/balance', requireAuth, getBalance);
app.use('/api/categories', requireAuth, categoryRoutes);
app.use('/api/transactions', requireAuth, transactionRoutes);
app.use('/api/summary', requireAuth, summaryRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
