const express = require('express');
const router = express.Router();
const db = require('../db/db');
const { logAction } = require('../utils/audit');
const { INDIAN_STATES, TDS_SECTIONS } = require('../utils/tax');
const { sendConsentRequest } = require('../utils/consent');

// List vendors
router.get('/', (req, res) => {
  const vendors = db.prepare('SELECT * FROM vendors ORDER BY name').all();
  res.render('vendors/list', { vendors });
});

// New vendor form
router.get('/new', (req, res) => {
  res.render('vendors/form', { vendor: null, states: INDIAN_STATES, tdsSections: TDS_SECTIONS });
});

// Create vendor
router.post('/', (req, res) => {
  const { name, contact_person, phone, email, address, state, gstin, gst_registration_type,
          payment_terms, tally_ledger_name, default_tds_section, default_tds_rate } = req.body;
  const info = db
    .prepare(
      `INSERT INTO vendors (name, contact_person, phone, email, address, state, gstin, gst_registration_type, payment_terms, tally_ledger_name, default_tds_section, default_tds_rate)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(name, contact_person, phone, email, address, state, gstin, gst_registration_type, payment_terms, tally_ledger_name, default_tds_section, parseFloat(default_tds_rate || 0));
  logAction('Vendor', info.lastInsertRowid, 'Created', `Vendor ${name} created`);
  res.redirect('/vendors');
});

// Edit vendor form
router.get('/:id/edit', (req, res) => {
  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(req.params.id);
  if (!vendor) return res.status(404).send('Vendor not found');
  res.render('vendors/form', { vendor, states: INDIAN_STATES, tdsSections: TDS_SECTIONS });
});

// Update vendor
router.post('/:id', (req, res) => {
  const { name, contact_person, phone, email, address, state, gstin, gst_registration_type,
          payment_terms, tally_ledger_name, default_tds_section, default_tds_rate } = req.body;
  db.prepare(
    `UPDATE vendors SET name=?, contact_person=?, phone=?, email=?, address=?, state=?, gstin=?, gst_registration_type=?, payment_terms=?, tally_ledger_name=?, default_tds_section=?, default_tds_rate=? WHERE id=?`
  ).run(name, contact_person, phone, email, address, state, gstin, gst_registration_type, payment_terms, tally_ledger_name, default_tds_section, parseFloat(default_tds_rate || 0), req.params.id);
  logAction('Vendor', req.params.id, 'Updated', `Vendor ${name} updated`);
  res.redirect('/vendors');
});

// Vendor detail (history view)
router.get('/:id', (req, res) => {
  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(req.params.id);
  if (!vendor) return res.status(404).send('Vendor not found');
  const pos = db.prepare('SELECT * FROM purchase_orders WHERE vendor_id = ? ORDER BY created_at DESC').all(req.params.id);
  const bills = db.prepare('SELECT * FROM bills WHERE vendor_id = ? ORDER BY created_at DESC').all(req.params.id);
  const consentRequests = db.prepare('SELECT * FROM consent_requests WHERE vendor_id = ? ORDER BY sent_at DESC').all(req.params.id);
  res.render('vendors/detail', {
    vendor, pos, bills, consentRequests,
    consentMessage: req.query.consentMessage, consentError: req.query.consentError,
  });
});

// Send (or resend) a consent request email to this vendor
router.post('/:id/send-consent', async (req, res) => {
  try {
    await sendConsentRequest(req.params.id);
    res.redirect(`/vendors/${req.params.id}?consentMessage=${encodeURIComponent('Consent request emailed to the vendor.')}`);
  } catch (err) {
    res.redirect(`/vendors/${req.params.id}?consentError=${encodeURIComponent(err.message)}`);
  }
});

// Delete vendor
router.post('/:id/delete', (req, res) => {
  db.prepare('DELETE FROM vendors WHERE id = ?').run(req.params.id);
  logAction('Vendor', req.params.id, 'Deleted', 'Vendor deleted');
  res.redirect('/vendors');
});

module.exports = router;
