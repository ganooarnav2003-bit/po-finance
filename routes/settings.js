const express = require('express');
const router = express.Router();
const db = require('../db/db');
const { INDIAN_STATES } = require('../utils/tax');

router.get('/', (req, res) => {
  const settings = db.prepare('SELECT * FROM business_settings ORDER BY id DESC LIMIT 1').get();
  res.render('settings', { settings, states: INDIAN_STATES, saved: req.query.saved });
});

router.post('/', (req, res) => {
  const { company_name, gstin, state, address, phone, email,
          cgst_ledger_name, sgst_ledger_name, igst_ledger_name, vat_ledger_name } = req.body;
  db.prepare(`
    UPDATE business_settings SET company_name=?, gstin=?, state=?, address=?, phone=?, email=?,
           cgst_ledger_name=?, sgst_ledger_name=?, igst_ledger_name=?, vat_ledger_name=?, updated_at=CURRENT_TIMESTAMP
    WHERE id = (SELECT id FROM business_settings ORDER BY id DESC LIMIT 1)
  `).run(company_name, gstin, state, address, phone, email, cgst_ledger_name, sgst_ledger_name, igst_ledger_name, vat_ledger_name);
  res.redirect('/settings?saved=1');
});

module.exports = router;
