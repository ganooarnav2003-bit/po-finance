const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

// On Vercel (and other read-only serverless filesystems) the deployment bundle
// itself isn't writable, and only /tmp is - but /tmp is wiped on every cold
// start and isn't shared across instances, so data entered there won't persist
// reliably. This keeps the app from crashing in that environment; it does not
// make it a durable production database there. See README's Deployment section.
const dbPath = process.env.VERCEL ? '/tmp/app.db' : path.join(__dirname, 'app.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// seed a default tally_settings row if none exists
const row = db.prepare('SELECT COUNT(*) as c FROM tally_settings').get();
if (row.c === 0) {
  db.prepare('INSERT INTO tally_settings (host, port, company_name) VALUES (?, ?, ?)')
    .run('localhost', 9000, '');
}

// seed a default business_settings row if none exists (used for GST interstate/intrastate logic)
const bizRow = db.prepare('SELECT COUNT(*) as c FROM business_settings').get();
if (bizRow.c === 0) {
  db.prepare(`INSERT INTO business_settings (company_name, gstin, state, cgst_ledger_name, sgst_ledger_name, igst_ledger_name, vat_ledger_name)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run('', '', '', 'CGST', 'SGST', 'IGST', 'VAT');
}

// seed a default email_settings row if none exists
const emailRow = db.prepare('SELECT COUNT(*) as c FROM email_settings').get();
if (emailRow.c === 0) {
  const defaultPurpose = `We collect and process your organization's contact details, GSTIN, banking/payment information and related business data solely to raise, approve and pay purchase orders and invoices with us, and to meet our tax and regulatory record-keeping obligations (including under GST and the Income Tax Act). We do not sell or share this data with third parties except where required by law or necessary to process payments. You may withdraw consent at any time by contacting us, which may affect our ability to continue transacting with you. By clicking "I Consent" below, you confirm you are authorized to provide this consent on behalf of your organization.`;
  db.prepare(`INSERT INTO email_settings (smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass, from_name, from_email, app_base_url, consent_purpose_text)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('', 587, 0, '', '', '', '', 'http://localhost:3000', defaultPurpose);
}

// --- lightweight migration: add any columns missing on an existing db.sqlite from a previous version ---
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
try {
  ensureColumn('vendors', 'state', 'TEXT');
  ensureColumn('vendors', 'gst_registration_type', "TEXT DEFAULT 'Registered'");
  ensureColumn('vendors', 'default_tds_section', 'TEXT');
  ensureColumn('vendors', 'default_tds_rate', 'REAL DEFAULT 0');

  ensureColumn('purchase_orders', 'is_interstate', 'INTEGER DEFAULT 0');
  ensureColumn('purchase_orders', 'taxable_total', 'REAL DEFAULT 0');
  ensureColumn('purchase_orders', 'cgst_total', 'REAL DEFAULT 0');
  ensureColumn('purchase_orders', 'sgst_total', 'REAL DEFAULT 0');
  ensureColumn('purchase_orders', 'igst_total', 'REAL DEFAULT 0');
  ensureColumn('purchase_orders', 'vat_total', 'REAL DEFAULT 0');

  ensureColumn('po_items', 'hsn_sac_code', 'TEXT');
  ensureColumn('po_items', 'tax_type', "TEXT DEFAULT 'GST'");
  ensureColumn('po_items', 'taxable_amount', 'REAL DEFAULT 0');
  ensureColumn('po_items', 'cgst_amount', 'REAL DEFAULT 0');
  ensureColumn('po_items', 'sgst_amount', 'REAL DEFAULT 0');
  ensureColumn('po_items', 'igst_amount', 'REAL DEFAULT 0');
  ensureColumn('po_items', 'vat_amount', 'REAL DEFAULT 0');

  ensureColumn('bills', 'taxable_amount', 'REAL DEFAULT 0');
  ensureColumn('bills', 'cgst_amount', 'REAL DEFAULT 0');
  ensureColumn('bills', 'sgst_amount', 'REAL DEFAULT 0');
  ensureColumn('bills', 'igst_amount', 'REAL DEFAULT 0');
  ensureColumn('bills', 'vat_amount', 'REAL DEFAULT 0');
  ensureColumn('bills', 'tds_section', 'TEXT');
  ensureColumn('bills', 'tds_rate', 'REAL DEFAULT 0');
  ensureColumn('bills', 'tds_amount', 'REAL DEFAULT 0');
  ensureColumn('bills', 'net_payable', 'REAL DEFAULT 0');

  ensureColumn('vendors', 'consent_status', "TEXT DEFAULT 'Not Requested'");
  ensureColumn('vendors', 'consent_responded_at', 'TEXT');

  ensureColumn('business_settings', 'address', 'TEXT');
  ensureColumn('business_settings', 'phone', 'TEXT');
  ensureColumn('business_settings', 'email', 'TEXT');
} catch (e) {
  console.error('Migration warning:', e.message);
}

module.exports = db;
