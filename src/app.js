'use strict';

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const { errorHandler, notFound } = require('./middleware/errorHandler');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const postRoutes = require('./routes/posts');
const storyRoutes = require('./routes/stories');
const destinationRoutes = require('./routes/destinations');
const tripRoutes = require('./routes/trips');
const itineraryRoutes = require('./routes/itineraries');
const notificationRoutes = require('./routes/notifications');
const adminRoutes = require('./routes/admin');

const app = express();

// Helmet defaults block what the Flutter web app needs, so the CSP is
// widened just enough: blob: in img-src (Flutter web renders bundle images
// through blob: URLs — without it every photo falls back to the gradient
// placeholder), Google Fonts (fetch + font files) and Google Sign-In
// (script + iframe + connect). Everything else stays at helmet defaults.
// India data round (Dec 2026): destination photos/videos are source URLs
// from across the web (Wikimedia Commons, Pexels, travel blogs), so
// img-src and media-src also allow any https: host. These are display-only
// (no scripts), and the URLs are curated in the catalog files, not
// user-supplied. When photos move to Roamly's own CDN, narrow this back
// to the CDN host.
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'img-src': ["'self'", 'data:', 'blob:', 'https:'],
        'media-src': ["'self'", 'blob:', 'data:', 'https:'],
        'script-src': [
          "'self'",
          'https://accounts.google.com',
          // Hash of the inline <script> in web/index.html (the branded
          // loading screen: flutter-first-frame listener + 15s note).
          // Without this, the CSP blocks that script and the splash never
          // goes away. If web/index.html's inline script changes, recompute:
          //   openssl dgst -sha256 -binary <script> | openssl base64 -A
          // and update this hash.
          "'sha256-V67BmGEP1wMs9Vc9VSfVSf0sTx6m4vlkLPAlF/Y1X6g='",
        ],
        'connect-src': [
          "'self'",
          'https://fonts.gstatic.com',
          'https://accounts.google.com',
        ],
        'frame-src': ["'self'", 'https://accounts.google.com'],
      },
    },
  })
);
app.use(
  cors({
    origin: process.env.CLIENT_URL || 'http://localhost:8080',
    credentials: true,
  })
);
// 5MB, not 1MB: a story photo picked from the device arrives as a
// base64 data URI (~2.8MB for a 2MB photo) and must fit the body.
app.use(express.json({ limit: '5mb' }));
app.use(morgan('dev'));

// Auth rate limiting: 100 requests / 15 min per IP on /api/v1/auth
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many auth attempts, please try again later' },
  },
});
app.use('/api/v1/auth', authLimiter);

app.get('/health', (req, res) => res.json({ success: true, data: { status: 'ok' } }));
app.get('/api/v1/health', (req, res) => res.json({ success: true, data: { status: 'ok' } }));

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/posts', postRoutes);
app.use('/api/v1/stories', storyRoutes);
app.use('/api/v1/destinations', destinationRoutes);
app.use('/api/v1/trips', tripRoutes);
app.use('/api/v1/itineraries', itineraryRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/admin', adminRoutes);

// Hosted web app (Flutter web build — iPhone/Safari + desktop browsers).
// Served from ./web at the site root, same origin as the API, so the web
// app needs no CORS change. Runs after the /api routes: existing files are
// served, any other non-API GET falls back to index.html. Skipped entirely
// when no web build is present (local dev), so the API still boots alone.
const path = require('path');
const fs = require('fs');
const webDir = path.join(__dirname, '..', 'web');
if (fs.existsSync(path.join(webDir, 'index.html'))) {
  app.use(express.static(webDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(webDir, 'index.html'));
  });
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
