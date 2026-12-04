const express = require('express');
const router = express.Router();
const db = require('../db/db');
const tally = require('../utils/tally');

// Settings page
router.get('/settings', (req, res) => {
  const settings = tally.getSettings();
  res.render('tally/settings', { settings, result: null });
});

// Save settings
router.post('/settings', (req, res) => {
  const { host, port, company_name } = req.body;
  db.prepare('UPDATE tally_settings SET host=?, port=?, company_name=?, updated_at=CURRENT_TIMESTAMP WHERE id=1')
    .run(host, parseInt(port, 10), company_name);
  res.redirect('/tally/settings');
});

// Test connection
router.post('/test-connection', async (req, res) => {
  const result = await tally.testConnection();
  const settings = tally.getSettings();
  res.render('tally/settings', { settings, result });
});

// Import vendor ledgers from Tally
router.post('/import-ledgers', async (req, res) => {
  try {
    const ledgers = await tally.fetchLedgers();
    res.render('tally/import-result', { type: 'Ledgers', items: ledgers, error: null });
  } catch (err) {
    res.render('tally/import-result', { type: 'Ledgers', items: [], error: err.message });
  }
});

// Import stock items from Tally
router.post('/import-stock-items', async (req, res) => {
  try {
    const items = await tally.fetchStockItems();
    res.render('tally/import-result', { type: 'Stock Items', items, error: null });
  } catch (err) {
    res.render('tally/import-result', { type: 'Stock Items', items: [], error: err.message });
  }
});

module.exports = router;
