import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { DemoApiError } from './domain/paper-trading.js';
import { authRouter } from './routes/auth.js';
import { demoRouter } from './routes/demo.js';
import { config } from './config.js';
import { checkDatabase } from './models/User.js';
import { fileURLToPath } from 'node:url';

export const app = express();
const frontendRoot = fileURLToPath(
  new URL('../../tslaxainvestment.pro/', import.meta.url),
);

app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        fontSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", 'https:', 'wss:'],
        mediaSrc: ["'self'", 'data:', 'blob:', 'https:'],
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);

app.use(
  (req, res, next) => {
    const origin = req.get('origin');
    const currentOrigin = `${req.protocol}://${req.get('host')}`;
    if (origin && origin === currentOrigin) {
      return next();
    }

    return cors({
      origin(requestOrigin, callback) {
        if (!requestOrigin || config.clientOrigins.includes(requestOrigin)) {
          return callback(null, true);
        }
        return callback(
          new DemoApiError(403, 'Origin is not allowed by CORS.'),
        );
      },
      methods: ['GET', 'POST', 'PATCH'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })(req, res, next);
  },
);

app.use(express.json({ limit: '16kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Demo-Mode', 'paper-trading-only');
  return next();
});

// This middleware makes the D1 database available as req.db
// On Cloudflare you will set req.db = env.DB before calling the app
app.use((req, res, next) => {
  if (!req.db) {
    return res.status(500).json({ error: 'Database not available on this request.' });
  }
  return next();
});

app.use(
  '/api/auth',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  }),
);

app.use(
  '/api',
  rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  }),
);

app.get('/api/health', async (req, res) => {
  await checkDatabase(req.db);
  return res.json({
    ok: true,
    demoMode: true,
    database: 'connected',
  });
});

app.get('/api', (req, res) => {
  return res.json({
    demoMode: true,
    description:
      'Paper-trading API with synthetic demo assets and virtual credits only.',
    endpoints: [
      'POST /api/auth/register',
      'POST /api/auth/login',
      'GET /api/auth/me',
      'GET /api/markets',
      'GET /api/portfolio',
      'GET /api/trades',
      'POST /api/trades',
    ],
  });
});

app.use('/api/auth', authRouter);
app.use('/api', demoRouter);

app.use('/api', (req, res) => {
  return res.status(404).json({ error: 'API route not found.' });
});

app.get('/', (req, res) => {
  return res.redirect('/index.html');
});

app.use(express.static(frontendRoot, { fallthrough: true }));

app.use((req, res) => {
  return res.status(404).json({ error: 'Route not found.' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof DemoApiError) {
    return res.status(error.status).json({ error: error.message });
  }
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body contains invalid JSON.' });
  }
  if (error?.name === 'ValidationError') {
    return res.status(400).json({ error: 'Request data failed validation.' });
  }
  console.error(error);
  return res.status(500).json({ error: 'Internal server error.' });
});
