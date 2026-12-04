const express = require('express');
const router = express.Router();
const db = require('../db/db');
const { logAction } = require('../utils/audit');

// Public consent page - no sidebar, standalone layout. A vendor opens this from the email link.
router.get('/:token', (req, res) => {
  const request = db.prepare('SELECT * FROM consent_requests WHERE token = ?').get(req.params.token);
  if (!request) return res.status(404).render('consent/notfound', {});
  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(request.vendor_id);
  const business = db.prepare('SELECT * FROM business_settings ORDER BY id DESC LIMIT 1').get();
  res.render('consent/form', { request, vendor, business });
});

// Record the vendor's response
router.post('/:token', (req, res) => {
  const request = db.prepare('SELECT * FROM consent_requests WHERE token = ?').get(req.params.token);
  if (!request) return res.status(404).render('consent/notfound', {});
  const { decision } = req.body; // 'Consented' or 'Declined'
  if (!['Consented', 'Declined'].includes(decision)) return res.status(400).send('Invalid decision');

  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
  db.prepare(`UPDATE consent_requests SET status = ?, responded_at = CURRENT_TIMESTAMP, response_ip = ? WHERE id = ?`)
    .run(decision, ip, request.id);
  db.prepare(`UPDATE vendors SET consent_status = ?, consent_responded_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .run(decision, request.vendor_id);
  logAction('Vendor', request.vendor_id, 'ConsentResponded', `Vendor responded: ${decision}`);

  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(request.vendor_id);
  res.render('consent/thankyou', { decision, vendor });
});

module.exports = router;
