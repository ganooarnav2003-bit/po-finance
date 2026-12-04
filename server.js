const express = require('express');
const path = require('path');
const session = require('express-session');
const crypto = require('crypto');
const db = require('./db/db'); // initializes schema
const requireAuth = require('./middleware/requireAuth');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/public', express.static(path.join(__dirname, 'public')));

// Session secret persists across restarts (stored alongside the DB) so logins
// aren't invalidated every time the process restarts.
function getSessionSecret() {
  const row = db.prepare("SELECT value FROM app_secrets WHERE key = 'session_secret'").get();
  if (row) return row.value;
  const secret = crypto.randomBytes(32).toString('hex');
  db.prepare("INSERT INTO app_secrets (key, value) VALUES ('session_secret', ?)").run(secret);
  return secret;
}

app.use(session({
  secret: getSessionSecret(),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 24 * 7 }, // 7 days
}));

// Make current path + business settings available to all views (nav highlighting, branding)
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.business = db.prepare('SELECT * FROM business_settings ORDER BY id DESC LIMIT 1').get() || {};
  res.locals.currentUser = null; // overwritten by requireAuth once logged in
  next();
});

app.use('/', require('./routes/auth'));
app.use(requireAuth);

// Mounted after requireAuth: these rely on req.session.userId already being set.
app.use('/', require('./routes/account'));

// Scanned bills can contain sensitive vendor/financial data, so they're served
// behind the login gate too, not as plain unauthenticated static files.
// (uploadsDir below mirrors the /tmp redirect in routes/bills.js - see the note there.)
const uploadsDir = process.env.VERCEL ? '/tmp/uploads' : path.join(__dirname, 'uploads');
app.use('/uploads', express.static(uploadsDir));

app.use('/', require('./routes/dashboard'));
app.use('/vendors', require('./routes/vendors'));
app.use('/pos', require('./routes/pos'));
app.use('/bills', require('./routes/bills'));
app.use('/tally', require('./routes/tally'));
app.use('/settings', require('./routes/settings'));
app.use('/email-settings', require('./routes/emailSettings'));
app.use('/consent', require('./routes/consent'));
app.use('/export', require('./routes/export'));

app.use((req, res) => res.status(404).render('errors/404'));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('errors/500', { message: err.message });
});

// Vercel (and similar serverless hosts) import this file for its exported app
// and handle listening themselves; app.listen() would just be ignored there,
// so it's skipped to avoid a pointless open port in that environment.
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`PO & Bill Storage app running at http://localhost:${PORT}`);
  });
}

module.exports = app;
