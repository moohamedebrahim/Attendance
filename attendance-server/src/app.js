const fs = require('fs');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const decisionsStore = require('./utils/decisions');
const remoteFails = require('./utils/remoteFails');
const salariesStore = require('./utils/salaries');
const app = express();
app.disable('x-powered-by');

// Behind a hosting proxy (Render, Railway, nginx...) the real visitor address comes in a header
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);

const isProd = process.env.NODE_ENV === 'production';

// Same-site pages only. Google Fonts is allowed for the Arabic font; the camera preview needs blob:
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

// A few safe browser headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (isProd) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains'); // 180 days, HTTPS only
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', CSP);
  }
  next();
});

// The check-in carries a small photo, so this one route accepts a bigger body
app.use('/api/attendance/check-in', express.json({ limit: '400kb' }));
app.use('/api/profile/avatar', express.json({ limit: '400kb' }));
app.use('/api/remote/report', express.json({ limit: '3mb' }));
app.use('/api/profile/files', express.json({ limit: '3mb' }));
app.use(express.json({ limit: '100kb' }));

// The built web pages (run "npm run build" in attendance-web). WEB_DIST can point somewhere else.
const webDir = process.env.WEB_DIST || path.join(__dirname, '..', '..', 'attendance-web', 'dist');
const hasWeb = fs.existsSync(path.join(webDir, 'index.html'));
if (hasWeb) app.use(express.static(webDir));

// Quick check: is the server up, and is the database connected?
app.get('/api/health', (req, res) => {
  const dbState = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.json({ ok: true, db: dbState });
});

// The saved decisions, the salaries and the remote work days are loaded before the first request is answered.
// These three lines must stay ABOVE the routes, otherwise the routes answer first.
app.use('/api', decisionsStore.ready);
app.use('/api', salariesStore.ready);
app.use('/api', remoteFails.ready);

app.use('/api/users', require('./routes/users.routes'));
app.use('/api/reports', require('./routes/reports.routes'));
app.use('/api/departments', require('./routes/departments.routes'));
app.use('/api/warnings', require('./routes/warnings.routes'));
app.use('/api/team', require('./routes/team.routes'));
app.use('/api/audit', require('./routes/audit.routes'));
app.use('/api/inbox', require('./routes/inbox.routes'));
app.use('/api/corrections', require('./routes/corrections.routes'));
app.use('/api/holidays', require('./routes/holidays.routes'));
app.use('/api/ratings', require('./routes/ratings.routes'));
app.use('/api/permissions', require('./routes/permissions.routes'));
app.use('/api/leaves', require('./routes/leaves.routes'));
app.use('/api/attendance', require('./routes/attendance.routes'));
app.use('/api/loans', require('./routes/loans.routes'));
app.use('/api/objections', require('./routes/objections.routes'));
app.use('/api/adjustments', require('./routes/adjustments.routes'));
app.use('/api/dashboard', require('./routes/dashboard.routes'));
app.use('/api/finance', require('./routes/finance.routes'));
app.use('/api/photos', require('./routes/photos.routes'));
app.use('/api/profile', require('./routes/profile.routes'));
app.use('/api/settings', require('./routes/settings.routes'));
app.use('/api/deductions', require('./routes/deductions.routes'));
app.use('/api/employees', require('./routes/employees.routes'));
app.use('/api/analytics', require('./routes/analytics.routes'));
app.use('/api/approvals', require('./routes/approvals.routes'));
app.use('/api/feedback', require('./routes/feedback.routes'));
app.use('/api/overtime', require('./routes/overtime.routes'));
app.use('/api/remote', require('./routes/remote.routes'));
app.use('/api/decisions', require('./routes/decisions.routes'));
app.use('/api/consent', require('./routes/consent.routes'));
app.use('/api/managers', require('./routes/managers.routes'));
app.use('/api/notes', require('./routes/notes.routes'));
app.use('/api/profile-sections', require('./routes/profileSections.routes'));
app.use('/api/projects', require('./routes/projects.routes'));

app.use('/api/auth', require('./routes/auth.routes'));

// Any unknown /api route
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Any other page address opens the web app (a refresh on /something still works)
if (hasWeb) {
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(webDir, 'index.html'));
  });
}

// Any unexpected error
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large' });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;