import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { getConfig } from './config/env.js';
import { errorHandler, notFoundHandler } from './lib/errors.js';
import { createSupabaseProvider } from './lib/supabase.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { createGeminiService } from './services/geminiService.js';
import { createTutorService } from './services/tutorService.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createCatalogRouter } from './routes/catalog.js';
import { createSessionsRouter } from './routes/sessions.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createMathRouter } from './routes/math.js';
import { createAssistantRouter } from './routes/assistant.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../public');

export function createApp(overrides = {}) {
  const config = overrides.config || getConfig();
  const supabaseProvider = overrides.supabaseProvider || createSupabaseProvider(config);
  const geminiService = overrides.geminiService || createGeminiService(config, overrides.geminiClient || null);
  const tutorService =
    overrides.tutorService ||
    createTutorService({
      supabaseProvider,
      geminiService,
      config,
    });

  const { requireAuth, optionalAuth } = createAuthMiddleware(supabaseProvider);
  const { apiLimiter, authLimiter, aiLimiter } = createRateLimiters({
    disabled: Boolean(overrides.disableRateLimit),
  });

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
        },
      },
    })
  );

  const allowedOrigins = config.corsOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  for (const vercelHost of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    if (vercelHost) {
      allowedOrigins.push(`https://${vercelHost}`);
    }
  }

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '64kb' }));
  app.use('/api', apiLimiter);

  app.use('/api', createHealthRouter(config));
  app.use(
    '/api/auth',
    createAuthRouter({
      supabaseProvider,
      requireAuth,
      tutorService,
      authLimiter,
      config,
    })
  );
  app.use(
    '/api',
    createCatalogRouter({
      supabaseProvider,
      requireAuth,
      tutorService,
    })
  );
  app.use(
    '/api',
    createSessionsRouter({
      tutorService,
      requireAuth,
      aiLimiter,
    })
  );
  app.use(
    '/api',
    createDashboardRouter({
      requireAuth,
      tutorService,
    })
  );
  app.use('/api', createMathRouter({ apiLimiter }));
  app.use(
    '/api',
    createAssistantRouter({
      geminiService,
      optionalAuth,
      aiLimiter,
      config,
    })
  );

  app.use('/api/*', notFoundHandler);

  // Serve static frontend files
  app.use(express.static(PUBLIC_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  app.use(errorHandler);
  return app;
}
