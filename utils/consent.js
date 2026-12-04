const crypto = require('crypto');
const db = require('../db/db');
const { sendMail, getEmailSettings } = require('./mailer');
const { logAction } = require('./audit');

function generateToken() {
  return crypto.randomBytes(24).toString('hex');
}

function buildConsentUrl(token) {
  const s = getEmailSettings();
  const base = (s.app_base_url || 'http://localhost:3000').replace(/\/$/, '');
  return `${base}/consent/${token}`;
}

function consentEmailHtml({ vendorName, companyName, link, purposeText }) {
  return `
  <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color:#1a2238;">
    <h2 style="color:#2954b3;">Request for consent to process your data</h2>
    <p>Dear ${escapeHtml(vendorName)},</p>
    <p><strong>${escapeHtml(companyName || 'We')}</strong> would like your consent to collect and process certain personal/business data associated with your account as our vendor.</p>
    <p style="background:#f5f7fb; border-left:3px solid #3b6fe0; padding:12px 16px; border-radius:4px;">${escapeHtml(purposeText)}</p>
    <p>Please click the button below to review and respond to this request:</p>
    <p style="text-align:center; margin:28px 0;">
      <a href="${link}" style="background:#3b6fe0; color:#fff; padding:12px 28px; border-radius:6px; text-decoration:none; font-weight:bold;">Review &amp; Respond</a>
    </p>
    <p style="font-size:12px; color:#5b6478;">If the button doesn't work, copy and paste this link into your browser:<br>${link}</p>
  </div>`;
}
function escapeHtml(s=''){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/**
 * Creates a new consent request for a vendor and emails them the link.
 * Throws if the vendor has no email on file, or if SMTP isn't configured.
 */
async function sendConsentRequest(vendorId) {
  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(vendorId);
  if (!vendor) throw new Error('Vendor not found');
  if (!vendor.email) throw new Error(`${vendor.name} has no email address on file - add one before sending a consent request.`);

  const business = db.prepare('SELECT * FROM business_settings ORDER BY id DESC LIMIT 1').get();
  const emailSettings = getEmailSettings();
  const token = generateToken();
  const purposeText = emailSettings.consent_purpose_text || 'We need your consent to process your personal and business data for procurement and compliance purposes.';
  const link = buildConsentUrl(token);
  const html = consentEmailHtml({ vendorName: vendor.name, companyName: business.company_name, link, purposeText });

  // Send first - only record the request once the email has actually gone out, so a failed send doesn't
  // leave a dangling "Pending" request the vendor never received.
  await sendMail({
    to: vendor.email,
    subject: `Consent request: permission to process your data - ${business.company_name || 'Procurement'}`,
    html,
    text: `We would like your consent to process your data. Please visit this link to respond: ${link}\n\n${purposeText}`,
  });

  db.prepare(`INSERT INTO consent_requests (vendor_id, token, purpose_text, status) VALUES (?, ?, ?, 'Pending')`)
    .run(vendorId, token, purposeText);
  db.prepare(`UPDATE vendors SET consent_status = 'Sent' WHERE id = ?`).run(vendorId);
  logAction('Vendor', vendorId, 'ConsentRequestSent', `Consent request emailed to ${vendor.email}`);
  return { token, link };
}

module.exports = { generateToken, buildConsentUrl, sendConsentRequest };
