const express = require('express');
const router = express.Router();
const { findUserById, verifyPassword, hashPassword } = require('../utils/auth');
const db = require('../db/db');

// Mounted AFTER requireAuth in server.js, so req.session.userId is always set here.

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

router.get('/account', (req, res) => {
  res.render('auth/account', { error: null, message: req.query.saved ? 'Password updated.' : null });
});

router.post('/account/password', (req, res) => {
  const { current_password, new_password, confirm_password } = req.body;
  const user = findUserById(req.session.userId);
  if (!verifyPassword(current_password || '', user.password_hash)) {
    return res.render('auth/account', { error: 'Current password is incorrect.', message: null });
  }
  if (!new_password || new_password.length < 8) {
    return res.render('auth/account', { error: 'New password must be at least 8 characters.', message: null });
  }
  if (new_password !== confirm_password) {
    return res.render('auth/account', { error: 'New passwords do not match.', message: null });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), user.id);
  res.redirect('/account?saved=1');
});

module.exports = router;
