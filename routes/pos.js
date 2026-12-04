const express = require('express');
const router = express.Router();
const multer = require('multer');
const XLSX = require('xlsx');
const db = require('../db/db');
const { logAction } = require('../utils/audit');
const tally = require('../utils/tally');
const { GST_RATES } = require('../utils/tax');
const { createPurchaseOrder } = require('../utils/poCreate');
const { streamPOPdf } = require('../utils/poPdf');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// List POs with filters
router.get('/', (req, res) => {
  const { vendor_id, status, from, to, q } = req.query;
  let sql = `SELECT po.*, v.name as vendor_name FROM purchase_orders po
             JOIN vendors v ON v.id = po.vendor_id WHERE 1=1`;
  const params = [];
  if (vendor_id) { sql += ' AND po.vendor_id = ?'; params.push(vendor_id); }
  if (status) { sql += ' AND po.status = ?'; params.push(status); }
  if (from) { sql += ' AND po.order_date >= ?'; params.push(from); }
  if (to) { sql += ' AND po.order_date <= ?'; params.push(to); }
  if (q) { sql += ' AND (po.po_number LIKE ? OR v.name LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }
  sql += ' ORDER BY po.created_at DESC';
  const pos = db.prepare(sql).all(...params);
  const vendors = db.prepare('SELECT * FROM vendors ORDER BY name').all();
  res.render('pos/list', { pos, vendors, filters: req.query });
});

// New PO form
router.get('/new', (req, res) => {
  const vendors = db.prepare('SELECT * FROM vendors ORDER BY name').all();
  res.render('pos/form', { po: null, items: [], vendors, gstRates: GST_RATES });
});

// Create PO
router.post('/', (req, res) => {
  const { vendor_id, order_date, delivery_date, notes, department, tag } = req.body;
  let { item_name, description, quantity, unit, unit_price, hsn_sac_code, tax_type, tax_percent, tally_stock_item_name } = req.body;

  // normalize line items to arrays (single item form posts plain strings)
  item_name = Array.isArray(item_name) ? item_name : [item_name];
  description = Array.isArray(description) ? description : [description];
  quantity = Array.isArray(quantity) ? quantity : [quantity];
  unit = Array.isArray(unit) ? unit : [unit];
  unit_price = Array.isArray(unit_price) ? unit_price : [unit_price];
  hsn_sac_code = Array.isArray(hsn_sac_code) ? hsn_sac_code : [hsn_sac_code];
  tax_type = Array.isArray(tax_type) ? tax_type : [tax_type];
  tax_percent = Array.isArray(tax_percent) ? tax_percent : [tax_percent];
  tally_stock_item_name = Array.isArray(tally_stock_item_name) ? tally_stock_item_name : [tally_stock_item_name];

  const items = item_name.map((name, i) => name ? ({
    item_name: name, description: description[i], quantity: quantity[i], unit: unit[i],
    unit_price: unit_price[i], hsn_sac_code: hsn_sac_code[i], tax_type: tax_type[i],
    tax_percent: tax_percent[i], tally_stock_item_name: tally_stock_item_name[i],
  }) : null).filter(Boolean);

  try {
    const { poId } = createPurchaseOrder({ vendorId: vendor_id, orderDate: order_date, deliveryDate: delivery_date, department, tag, notes, items });
    res.redirect(`/pos/${poId}`);
  } catch (err) {
    res.status(400).send(`Could not create PO: ${err.message}`);
  }
});

// Download Excel template for bulk PO creation
router.get('/template.xlsx', (req, res) => {
  const headerRow = ['PO Group', 'Vendor Name', 'Order Date (YYYY-MM-DD)', 'Delivery Date (YYYY-MM-DD)', 'Department',
    'Tag', 'Item Name', 'HSN/SAC Code', 'Qty', 'Unit', 'Unit Price', 'Tax Type (GST/VAT/Exempt)', 'Tax Rate %', 'Tally Stock Item', 'Notes'];
  const exampleRows = [
    ['PO-GROUP-1', 'Shree Steel Traders', '2026-12-05', '2026-12-15', 'Fabrication', 'Raw Materials', 'MS Angle 50mm', '7308', 200, 'Kg', 48, 'GST', 18, 'MS Angle 50mm', 'Example row 1 of 2 for the same PO'],
    ['PO-GROUP-1', 'Shree Steel Traders', '2026-12-05', '2026-12-15', 'Fabrication', 'Raw Materials', 'MS Channel 75mm', '7308', 80, 'Kg', 55, 'GST', 18, 'MS Channel 75mm', 'Example row 2 of 2 - same PO Group+Vendor+Date = one PO'],
    ['', 'Bombay Packaging Co', '2026-12-06', '2026-12-16', 'Packaging', 'Consumables', 'Corrugated Boxes (L)', '4819', 500, 'Nos', 22, 'GST', 18, 'Corrugated Boxes (L)', 'Blank PO Group = its own single-item PO'],
  ];
  const ws = XLSX.utils.aoa_to_sheet([headerRow, ...exampleRows]);
  ws['!cols'] = headerRow.map(() => ({ wch: 20 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'PO Import');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="po_import_template.xlsx"');
  res.send(buf);
});

// Import form
router.get('/import', (req, res) => {
  res.render('pos/import', { result: null });
});

// Handle uploaded Excel file: group rows into POs and create them
router.post('/import', upload.single('file'), (req, res) => {
  if (!req.file) return res.render('pos/import', { result: { error: 'No file uploaded.' } });

  let rows;
  try {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: false });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  } catch (err) {
    return res.render('pos/import', { result: { error: `Could not read the file: ${err.message}` } });
  }

  // group rows into POs by (PO Group, Vendor Name, Order Date) - a blank PO Group makes each row its own PO
  const groups = new Map();
  rows.forEach((row, idx) => {
    const groupKey = (row['PO Group'] || `__row_${idx}`) + '|' + (row['Vendor Name'] || '') + '|' + (row['Order Date (YYYY-MM-DD)'] || '');
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(row);
  });

  const created = [];
  const errors = [];
  for (const [key, groupRows] of groups) {
    const first = groupRows[0];
    const vendorName = String(first['Vendor Name'] || '').trim();
    if (!vendorName) { errors.push(`Row(s) for group "${key}": missing Vendor Name, skipped.`); continue; }
    const vendor = db.prepare('SELECT * FROM vendors WHERE lower(name) = lower(?)').get(vendorName);
    if (!vendor) { errors.push(`Vendor "${vendorName}" not found (check spelling or add the vendor first) — skipped ${groupRows.length} row(s).`); continue; }

    const items = groupRows.filter(r => r['Item Name']).map(r => ({
      item_name: r['Item Name'],
      quantity: r['Qty'],
      unit: r['Unit'] || 'Nos',
      unit_price: r['Unit Price'],
      hsn_sac_code: r['HSN/SAC Code'],
      tax_type: r['Tax Type (GST/VAT/Exempt)'] || 'GST',
      tax_percent: r['Tax Rate %'],
      tally_stock_item_name: r['Tally Stock Item'],
    }));
    if (items.length === 0) { errors.push(`Group "${key}": no line items with an Item Name, skipped.`); continue; }

    try {
      const { poNumber } = createPurchaseOrder({
        vendorId: vendor.id,
        orderDate: first['Order Date (YYYY-MM-DD)'],
        deliveryDate: first['Delivery Date (YYYY-MM-DD)'],
        department: first['Department'],
        tag: first['Tag'],
        notes: first['Notes'],
        items,
      });
      created.push(poNumber);
    } catch (err) {
      errors.push(`Group "${key}" (vendor ${vendorName}): ${err.message}`);
    }
  }

  res.render('pos/import', { result: { created, errors } });
});

// PO data as JSON (used by the bill form to auto-fill tax figures)
router.get('/:id/json', (req, res) => {
  const po = db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(req.params.id);
  if (!po) return res.status(404).json({ error: 'not found' });
  res.json(po);
});

// PO detail
router.get('/:id', (req, res) => {
  const po = db.prepare(`SELECT po.*, v.name as vendor_name, v.tally_ledger_name FROM purchase_orders po
                          JOIN vendors v ON v.id = po.vendor_id WHERE po.id = ?`).get(req.params.id);
  if (!po) return res.status(404).send('PO not found');
  const items = db.prepare('SELECT * FROM po_items WHERE po_id = ?').all(req.params.id);
  const approvals = db.prepare('SELECT * FROM approvals WHERE po_id = ? ORDER BY acted_at DESC').all(req.params.id);
  const bills = db.prepare('SELECT * FROM bills WHERE po_id = ?').all(req.params.id);
  res.render('pos/detail', { po, items, approvals, bills, tallyMessage: req.query.tallyMessage, tallyError: req.query.tallyError });
});

// Download the PO as a formatted PDF document
router.get('/:id/pdf', (req, res) => {
  const po = db.prepare(`SELECT po.*, v.name as vendor_name, v.tally_ledger_name FROM purchase_orders po
                          JOIN vendors v ON v.id = po.vendor_id WHERE po.id = ?`).get(req.params.id);
  if (!po) return res.status(404).send('PO not found');
  const items = db.prepare('SELECT * FROM po_items WHERE po_id = ?').all(req.params.id);
  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(po.vendor_id);
  const business = db.prepare('SELECT * FROM business_settings ORDER BY id DESC LIMIT 1').get() || {};
  streamPOPdf({ po, items, vendor, business }, res);
});

// Change status (submit / approve / reject / mark ordered/received/closed)
router.post('/:id/status', (req, res) => {
  const { status, approver_name, comment } = req.body;
  db.prepare('UPDATE purchase_orders SET status = ? WHERE id = ?').run(status, req.params.id);
  if (approver_name) {
    db.prepare('INSERT INTO approvals (po_id, approver_name, action, comment) VALUES (?, ?, ?, ?)')
      .run(req.params.id, approver_name, status, comment || '');
  }
  logAction('PO', req.params.id, 'StatusChanged', `Status changed to ${status}`, approver_name || 'system');
  res.redirect(`/pos/${req.params.id}`);
});

// Sync this PO to Tally
router.post('/:id/sync-tally', async (req, res) => {
  const po = db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(req.params.id);
  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(po.vendor_id);
  const items = db.prepare('SELECT * FROM po_items WHERE po_id = ?').all(req.params.id);

  try {
    await tally.exportPOToTally(po, items, vendor);
    db.prepare(`UPDATE purchase_orders SET tally_synced = 1, tally_sync_date = CURRENT_TIMESTAMP WHERE id = ?`)
      .run(req.params.id);
    logAction('PO', req.params.id, 'Synced', 'Pushed to Tally Prime as Purchase Order voucher');
    res.redirect(`/pos/${req.params.id}?tallyMessage=${encodeURIComponent('Synced to Tally successfully')}`);
  } catch (err) {
    logAction('PO', req.params.id, 'SyncFailed', err.message);
    res.redirect(`/pos/${req.params.id}?tallyError=${encodeURIComponent(err.message)}`);
  }
});

// Delete PO
router.post('/:id/delete', (req, res) => {
  db.prepare('DELETE FROM purchase_orders WHERE id = ?').run(req.params.id);
  logAction('PO', req.params.id, 'Deleted', 'PO deleted');
  res.redirect('/pos');
});

module.exports = router;
