const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const { createServer } = require('http');

// Load env
try { require('dotenv').config({ override: true }); } catch (_) {}

async function main() {
  const { initDatabase, getDb, flushRemoteSnapshot, isRemoteSnapshotEnabled } = require('./server/config/database');
  await initDatabase();

  const User = require('./server/models/User');
  const Product = require('./server/models/Product');
  const Order = require('./server/models/Order');
  const License = require('./server/models/License');
  const Cart = require('./server/models/Cart');
  const Ticket = require('./server/models/Ticket');
  const apiRoutes = require('./server/routes/api');
  const webhookRoutes = require('./server/routes/webhooks/stripe');
  const errorHandler = require('./server/middleware/errorHandler');
  const logger = require('./server/utils/logger');
  const { apiLimiter } = require('./server/middleware/rateLimiter');
  const { securityMiddleware } = require('./server/middleware/security');

  const { migrate } = require('./server/database/migrate');
  const { seed } = require('./server/database/seed');
  const { migrateSecureAdmin } = require('./server/database/secureAdmin');
  const { migrateSiteContent } = require('./server/database/siteContent');
  migrate();
  seed();
  migrateSecureAdmin();
  migrateSiteContent();
  await flushRemoteSnapshot();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const server = createServer(app);

  app.use(securityMiddleware);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "https://cdn.jsdelivr.net"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'", "https:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    xFrameOptions: { action: 'sameorigin' },
  }));

  const configuredOrigins = (process.env.CORS_ORIGIN || process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const productionOrigins = ['https://veyrionstudios.com', 'https://www.veyrionstudios.com'];
  const allowedOrigins = Array.from(new Set(configuredOrigins.concat(productionOrigins)));

  if (process.env.NODE_ENV === 'production' && configuredOrigins.length === 0) {
    throw new Error('CORS_ORIGIN or FRONTEND_URL must be configured in production.');
  }

  app.use(cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Origin is not allowed by CORS'));
    },
    credentials: true,
  }));

  app.use(compression());
  app.use(logger);

  // Stripe must receive the untouched request bytes for signature verification.
  app.use('/webhooks', webhookRoutes);

  app.use(express.json({ limit: '1mb', strict: true }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());

  // Do not report a successful API write until its persistent snapshot is stored.
  app.use((req, res, next) => {
    const sendJson = res.json.bind(res);
    res.json = (payload) => {
      if (!isRemoteSnapshotEnabled()) return sendJson(payload);
      return flushRemoteSnapshot().then(() => sendJson(payload)).catch((error) => {
        console.error('[DB] Refusing to confirm an API response before persistence:', error.message);
        if (res.headersSent) return res;
        res.statusCode = 503;
        return sendJson({
          success: false,
          error: {
            code: 'PERSISTENCE_UNAVAILABLE',
            message: 'We could not confirm that your changes were safely saved. Please retry shortly.',
          },
          requestId: req.id,
        });
      });
    };
    next();
  });

  app.use('/api/v1/', apiLimiter);
  app.use('/api/v1', apiRoutes);

  app.get('/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.get('/favicon.ico', (_req, res) => res.redirect(302, '/favicon.svg'));

  app.get('/.well-known/security.txt', (_req, res) => {
    res.type('text/plain').setHeader('Cache-Control', 'public, max-age=86400');
    res.send('Contact: mailto:contact.veyrion@gmail.com\nPreferred-Languages: en, ro\nCanonical: https://veyrionstudios.com/.well-known/security.txt\nPolicy: https://veyrionstudios.com/security.html\nExpires: 2027-11-11T00:00:00.000Z\n');
  });

  const errorCatalog = require('./server/config/errorCatalog');
  const errorPage = path.join(__dirname, 'client', 'errors', 'index.html');
  app.get('/errors', (_req, res) => res.redirect(302, '/errors/404'));
  app.get(/^\/errors\/(\d{3})\/?$/, (req, res) => {
    const code = String(req.params[0]);
    const entry = errorCatalog[code] || errorCatalog['404'];
    res.setHeader('Cache-Control', 'no-store');
    res.status(entry.httpStatus || Number(code) || 404).sendFile(errorPage);
  });

  app.use(express.static(path.join(__dirname, 'client'), {
    dotfiles: 'deny',
    index: 'index.html',
    etag: true,
    maxAge: 0,
    setHeaders(res, filePath) {
      if (/\.(?:html|js|css)$/i.test(filePath)) res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    },
  }));

  app.use('/admin', express.static(path.join(__dirname, 'server', 'admin'), {
    dotfiles: 'deny',
    index: 'index.html',
    setHeaders(res, filePath) {
      if (/\.(?:html|js|css)$/i.test(filePath)) res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    },
  }));

  // Only the admin root and real static assets are served; unknown paths reach the 404 handler.

  // Never turn an unknown URL or missing asset into a successful homepage response.
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/webhooks/')) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'The requested API route does not exist.' }, requestId: req.id });
    }
    return res.redirect(302, '/errors/404?from=' + encodeURIComponent(req.originalUrl));
  });

  app.use(errorHandler);

  async function shutdown(signal) {
    console.log(`\n[${signal}] Shutting down gracefully...`);
    const forceExit = setTimeout(() => process.exit(1), 18000);
    if (forceExit.unref) forceExit.unref();
    const { _save } = require('./server/config/database');
    _save();
    try {
      await flushRemoteSnapshot();
    } catch (error) {
      console.error('[DB] Final persistent snapshot failed:', error.message);
    }
    server.close(() => {
      clearTimeout(forceExit);
      console.log('[SERVER] Closed.');
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  const PORT = process.env.PORT || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log('\n=== Veyrion Studio ===');
    console.log(`Server:  http://localhost:${PORT}`);
    console.log(`Admin:   http://localhost:${PORT}/admin`);
    console.log(`API:     http://localhost:${PORT}/api/v1`);
    console.log(`Health:  http://localhost:${PORT}/health`);
    console.log('======================\n');
  });
}

main().catch((err) => {
  console.error('[FATAL] Failed to start:', err);
  process.exit(1);
});
