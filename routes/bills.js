const express = require('express');
const router = express.Router();
const multer = require('multer');
const XLSX = require('xlsx');
const path = require('path');
const fs = require('fs');
const db = require('../db/db');
const { logAction } = require('../utils/audit');
const { TDS_SECTIONS } = require('../utils/tax');
const { createBill } = require('../utils/billCreate');

const xlsxUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// See db/db.js for why this redirects to /tmp on Vercel: the deployed bundle
// itself is read-only there, and /tmp doesn't persist across cold starts.
const uploadDir = process.env.VERCEL ? '/tmp/uploads' : path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`;
    cb(null, unique);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'];
    if (allowed.includes(path.extname(file.originalname).toLowerCase())) cb(null, true);
    else cb(new Error('Only PDF and image files are allowed'));
  },
});

// List bills with filters
router.get('/', (req, res) => {
  const { vendor_id, payment_status, from, to, q } = req.query;
  let sql = `SELECT b.*, v.name as vendor_name, po.po_number,
                    (SELECT COUNT(*) FROM bill_attachments ba WHERE ba.bill_id = b.id) as attachment_count
             FROM bills b
             JOIN vendors v ON v.id = b.vendor_id
             LEFT JOIN purchase_orders po ON po.id = b.po_id WHERE 1=1`;
  const params = [];
  if (vendor_id) { sql += ' AND b.vendor_id = ?'; params.push(vendor_id); }
  if (payment_status) { sql += ' AND b.payment_status = ?'; params.push(payment_status); }
  if (from) { sql += ' AND b.bill_date >= ?'; params.push(from); }
  if (to) { sql += ' AND b.bill_date <= ?'; params.push(to); }
  if (q) { sql += ' AND (b.bill_number LIKE ? OR v.name LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }
  sql += ' ORDER BY b.created_at DESC';
  const bills = db.prepare(sql).all(...params);
  const vendors = db.prepare('SELECT * FROM vendors ORDER BY name').all();
  res.render('bills/list', { bills, vendors, filters: req.query });
});

// New bill form
router.get('/new', (req, res) => {
  const vendors = db.prepare('SELECT * FROM vendors ORDER BY name').all();
  const pos = db.prepare('SELECT * FROM purchase_orders ORDER BY created_at DESC').all();
  res.render('bills/form', { bill: null, vendors, pos, preselectPo: req.query.po_id || null, tdsSections: TDS_SECTIONS });
});

// Create bill
router.post('/', upload.single('bill_file'), (req, res) => {
  const { po_id, vendor_id, bill_number, bill_date, amount, taxable_amount, cgst_amount, sgst_amount,
          igst_amount, vat_amount, tds_section, tds_rate, due_date, category, department, notes } = req.body;
  const filePath = req.file ? `/uploads/${req.file.filename}` : null;

  try {
    const { billId } = createBill({
      poId: po_id, vendorId: vendor_id, billNumber: bill_number, billDate: bill_date, amount,
      taxableAmount: taxable_amount, cgst: cgst_amount, sgst: sgst_amount, igst: igst_amount, vat: vat_amount,
      tdsSection: tds_section, tdsRate: tds_rate, dueDate: due_date, category, department, notes, filePath,
    });
    // Also record the creation-time upload (if any) as the bill's first attachment,
    // so it shows up alongside anything added later from the bill's detail page.
    if (req.file) {
      db.prepare(`INSERT INTO bill_attachments (bill_id, file_path, original_name, file_size) VALUES (?, ?, ?, ?)`)
        .run(billId, filePath, req.file.originalname, req.file.size);
    }
    res.redirect(`/bills/${billId}`);
  } catch (err) {
    res.status(400).send(`Could not create bill: ${err.message}`);
  }
});

// Add one or more scanned attachments to an existing bill
router.post('/:id/attachments', upload.array('files', 10), (req, res) => {
  const bill = db.prepare('SELECT * FROM bills WHERE id = ?').get(req.params.id);
  if (!bill) return res.status(404).send('Bill not found');

  const files = req.files || [];
  if (files.length === 0) return res.redirect(`/bills/${req.params.id}`);

  const insert = db.prepare(`INSERT INTO bill_attachments (bill_id, file_path, original_name, file_size) VALUES (?, ?, ?, ?)`);
  files.forEach((f) => insert.run(req.params.id, `/uploads/${f.filename}`, f.originalname, f.size));

  logAction('Bill', req.params.id, 'AttachmentsAdded', `${files.length} file(s) attached`);
  res.redirect(`/bills/${req.params.id}`);
});

// Delete a single attachment from a bill
router.post('/:id/attachments/:attachmentId/delete', (req, res) => {
  const attachment = db.prepare('SELECT * FROM bill_attachments WHERE id = ? AND bill_id = ?')
    .get(req.params.attachmentId, req.params.id);
  if (attachment) {
    const fullPath = path.join(__dirname, '..', attachment.file_path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    db.prepare('DELETE FROM bill_attachments WHERE id = ?').run(attachment.id);
    logAction('Bill', req.params.id, 'AttachmentDeleted', attachment.original_name || attachment.file_path);
  }
  res.redirect(`/bills/${req.params.id}`);
});

// Download Excel template for bulk bill creation
router.get('/template.xlsx', (req, res) => {
  const headerRow = ['Vendor Name', 'PO Number (optional)', 'Bill Number', 'Bill Date (YYYY-MM-DD)', 'Amount (incl. tax)',
    'Taxable Amount', 'CGST', 'SGST', 'IGST', 'VAT', 'TDS Section', 'TDS Rate %', 'Due Date (YYYY-MM-DD)', 'Category', 'Department', 'Notes'];
  const exampleRows = [
    ['Shree Steel Traders', 'PO-2026-0001', 'INV-2026-0451', '2026-12-05', 16520, 14000, 1260, 1260, 0, 0, '194C', 1, '2026-12-20', 'Raw Materials', 'Fabrication', ''],
    ['Bombay Packaging Co', '', 'BPK-9981', '2026-12-06', 12980, 11000, 0, 0, 1980, 0, '194Q', 0.1, '2026-12-21', 'Consumables', 'Packaging', 'Not linked to a PO - leave PO Number blank'],
  ];
  const ws = XLSX.utils.aoa_to_sheet([headerRow, ...exampleRows]);
  ws['!cols'] = headerRow.map(() => ({ wch: 20 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Bill Import');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="bill_import_template.xlsx"');
  res.send(buf);
});

// Import form
router.get('/import', (req, res) => {
  res.render('bills/import', { result: null });
});

// Handle uploaded Excel file: create one bill per row
router.post('/import', xlsxUpload.single('file'), (req, res) => {
  if (!req.file) return res.render('bills/import', { result: { error: 'No file uploaded.' } });

  let rows;
  try {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: false });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  } catch (err) {
    return res.render('bills/import', { result: { error: `Could not read the file: ${err.message}` } });
  }

  const created = [];
  const errors = [];
  rows.forEach((row, idx) => {
    const vendorName = String(row['Vendor Name'] || '').trim();
    if (!vendorName) { errors.push(`Row ${idx + 2}: missing Vendor Name, skipped.`); return; }
    const vendor = db.prepare('SELECT * FROM vendors WHERE lower(name) = lower(?)').get(vendorName);
    if (!vendor) { errors.push(`Row ${idx + 2}: vendor "${vendorName}" not found, skipped.`); return; }

    let po = null;
    const poNumber = String(row['PO Number (optional)'] || '').trim();
    if (poNumber) {
      po = db.prepare('SELECT * FROM purchase_orders WHERE po_number = ?').get(poNumber);
      if (!po) errors.push(`Row ${idx + 2}: PO "${poNumber}" not found - bill created without a PO link.`);
    }

    try {
      createBill({
        poId: po ? po.id : null, vendorId: vendor.id, billNumber: row['Bill Number'],
        billDate: row['Bill Date (YYYY-MM-DD)'], amount: row['Amount (incl. tax)'], taxableAmount: row['Taxable Amount'],
        cgst: row['CGST'], sgst: row['SGST'], igst: row['IGST'], vat: row['VAT'],
        tdsSection: row['TDS Section'], tdsRate: row['TDS Rate %'], dueDate: row['Due Date (YYYY-MM-DD)'],
        category: row['Category'], department: row['Department'], notes: row['Notes'],
      });
      created.push(row['Bill Number'] || `Row ${idx + 2}`);
    } catch (err) {
      errors.push(`Row ${idx + 2} (vendor ${vendorName}): ${err.message}`);
    }
  });

  res.render('bills/import', { result: { created, errors } });
});

// Bill detail
router.get('/:id', (req, res) => {
  const bill = db.prepare(`SELECT b.*, v.name as vendor_name, po.po_number FROM bills b
                            JOIN vendors v ON v.id = b.vendor_id
                            LEFT JOIN purchase_orders po ON po.id = b.po_id
                            WHERE b.id = ?`).get(req.params.id);
  if (!bill) return res.status(404).send('Bill not found');
  const attachments = db.prepare('SELECT * FROM bill_attachments WHERE bill_id = ? ORDER BY uploaded_at DESC').all(req.params.id);
  res.render('bills/detail', { bill, attachments });
});

// Update payment status
router.post('/:id/payment', (req, res) => {
  const { payment_status, amount_paid } = req.body;
  db.prepare('UPDATE bills SET payment_status = ?, amount_paid = ? WHERE id = ?')
    .run(payment_status, parseFloat(amount_paid || 0), req.params.id);
  logAction('Bill', req.params.id, 'PaymentUpdated', `Status: ${payment_status}, Paid: ${amount_paid}`);
  res.redirect(`/bills/${req.params.id}`);
});

// Delete bill
router.post('/:id/delete', (req, res) => {
  const bill = db.prepare('SELECT * FROM bills WHERE id = ?').get(req.params.id);
  if (bill && bill.file_path) {
    const fullPath = path.join(__dirname, '..', bill.file_path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  }
  const attachments = db.prepare('SELECT * FROM bill_attachments WHERE bill_id = ?').all(req.params.id);
  attachments.forEach((a) => {
    const fullPath = path.join(__dirname, '..', a.file_path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  });
  db.prepare('DELETE FROM bill_attachments WHERE bill_id = ?').run(req.params.id);
  db.prepare('DELETE FROM bills WHERE id = ?').run(req.params.id);
  logAction('Bill', req.params.id, 'Deleted', 'Bill deleted');
  res.redirect('/bills');
});

module.exports = router;
