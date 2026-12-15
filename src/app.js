import express from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { BASE_PATH } from './config/basePath.js';
import { openapiSpec } from './docs/openapi.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import categoryRoutes from './routes/categories.js';
import transactionRoutes from './routes/transactions.js';
import summaryRoutes, { getBalance } from './routes/summary.js';

const app = express();

// Behind Apache: trust X-Forwarded-* headers so req.ip / req.protocol are the client's, not the proxy's.
app.set('trust proxy', 'loopback');
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());

// Every route lives on this router, which is mounted at BASE_PATH (e.g. /pill).
const routes = express.Router();

routes.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

// API documentation
routes.get('/docs.json', (_req, res) => res.json(openapiSpec));
routes.use(
  '/docs',
  swaggerUi.serve,
  swaggerUi.setup(openapiSpec, { customSiteTitle: 'Expense App API Docs', swaggerOptions: { persistAuthorization: true } }),
);
routes.get('/decs', (_req, res) => res.redirect(`${BASE_PATH}/docs`));

routes.use('/api/auth', authRoutes);
routes.get('/api/balance', requireAuth, getBalance);
routes.use('/api/categories', requireAuth, categoryRoutes);
routes.use('/api/transactions', requireAuth, transactionRoutes);
routes.use('/api/summary', requireAuth, summaryRoutes);

app.use(BASE_PATH || '/', routes);

app.use(notFound);
app.use(errorHandler);

export default app;
