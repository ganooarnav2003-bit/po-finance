const nodemailer = require('nodemailer');
const db = require('../db/db');

function getEmailSettings() {
  return db.prepare('SELECT * FROM email_settings ORDER BY id DESC LIMIT 1').get();
}

function getTransporter() {
  const s = getEmailSettings();
  if (!s.smtp_host || !s.smtp_user) {
    throw new Error('Email is not configured yet. Go to Email Settings and enter your SMTP details first.');
  }
  return nodemailer.createTransport({
    host: s.smtp_host,
    port: s.smtp_port || 587,
    secure: !!s.smtp_secure, // true for port 465, false for other ports (STARTTLS)
    auth: { user: s.smtp_user, pass: s.smtp_pass },
  });
}

async function sendMail({ to, subject, html, text }) {
  const s = getEmailSettings();
  const transporter = getTransporter();
  const fromAddr = s.from_email || s.smtp_user;
  const fromName = s.from_name || 'PO & Bill Storage';
  return transporter.sendMail({
    from: `"${fromName}" <${fromAddr}>`,
    to,
    subject,
    html,
    text: text || undefined,
  });
}

module.exports = { getEmailSettings, getTransporter, sendMail };
