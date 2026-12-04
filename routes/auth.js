const express = require('express');
const router = express.Router();
const { userCount, findUserByUsername, createUser, verifyPassword } = require('../utils/auth');

// Public auth routes only: /setup and /login. These must be reachable with no
// session, so this router is mounted BEFORE requireAuth in server.js.
// Account management (/account, /logout) lives in routes/account.js instead,
// mounted AFTER requireAuth, since those require req.session.userId to already
// be set - letting an unauthenticated request reach them would crash or leak state.

// --- First-run setup: create the one admin account ---
router.get('/setup', (req, res) => {
  if (userCount() > 0) return res.redirect('/login');
  res.render('auth/setup', { error: null });
});

router.post('/setup', (req, res) => {
  if (userCount() > 0) return res.redirect('/login');
  const { username, password, confirm_password } = req.body;
  if (!username || !password) {
    return res.render('auth/setup', { error: 'Username and password are required.' });
  }
  if (password.length < 8) {
    return res.render('auth/setup', { error: 'Password must be at least 8 characters.' });
  }
  if (password !== confirm_password) {
    return res.render('auth/setup', { error: 'Passwords do not match.' });
  }
  const userId = createUser(username.trim(), password);
  req.session.userId = userId;
  res.redirect('/');
});

// --- Login ---
router.get('/login', (req, res) => {
  if (userCount() === 0) return res.redirect('/setup');
  if (req.session && req.session.userId) return res.redirect('/');
  res.render('auth/login', { error: null, next: req.query.next || '/' });
});

router.post('/login', (req, res) => {
  const { username, password, next: nextUrl } = req.body;
  const user = findUserByUsername((username || '').trim());
  if (!user || !verifyPassword(password || '', user.password_hash)) {
    return res.render('auth/login', { error: 'Incorrect username or password.', next: nextUrl || '/' });
  }
  req.session.regenerate((err) => {
    if (err) return res.render('auth/login', { error: 'Could not start session. Please try again.', next: '/' });
    req.session.userId = user.id;
    res.redirect(nextUrl && nextUrl.startsWith('/') ? nextUrl : '/');
  });
});

module.exports = router;
