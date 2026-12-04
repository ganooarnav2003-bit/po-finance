const express = require('express');
const router = express.Router();
const db = require('../db/db');
const { sendMail, getEmailSettings } = require('../utils/mailer');

router.get('/', (req, res) => {
  const settings = getEmailSettings();
  res.render('emailSettings', { settings, result: null, saved: req.query.saved });
});

router.post('/', (req, res) => {
  const { smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass, from_name, from_email, app_base_url, consent_purpose_text } = req.body;
  // keep the existing password if the field was left blank (so the form doesn't force re-entering it every time)
  const current = getEmailSettings();
  const newPass = smtp_pass && smtp_pass.trim() ? smtp_pass : current.smtp_pass;
  db.prepare(`
    UPDATE email_settings SET smtp_host=?, smtp_port=?, smtp_secure=?, smtp_user=?, smtp_pass=?, from_name=?, from_email=?, app_base_url=?, consent_purpose_text=?, updated_at=CURRENT_TIMESTAMP
    WHERE id = (SELECT id FROM email_settings ORDER BY id DESC LIMIT 1)
  `).run(smtp_host, parseInt(smtp_port, 10) || 587, smtp_secure ? 1 : 0, smtp_user, newPass, from_name, from_email, app_base_url, consent_purpose_text);
  res.redirect('/email-settings?saved=1');
});

router.post('/test', async (req, res) => {
  const { test_to } = req.body;
  const settings = getEmailSettings();
  try {
    await sendMail({ to: test_to, subject: 'Test email from PO & Bill Storage', html: '<p>This is a test email to confirm your SMTP settings work.</p>', text: 'This is a test email to confirm your SMTP settings work.' });
    res.render('emailSettings', { settings, result: { ok: true, message: `Test email sent to ${test_to}.` } });
  } catch (err) {
    res.render('emailSettings', { settings, result: { ok: false, message: err.message } });
  }
});

module.exports = router;
