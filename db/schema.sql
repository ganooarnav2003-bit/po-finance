-- Vendors
CREATE TABLE IF NOT EXISTS vendors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  state TEXT,
  gstin TEXT,
  gst_registration_type TEXT DEFAULT 'Registered', -- Registered, Unregistered, Composition, SEZ, Overseas
  payment_terms TEXT,
  tally_ledger_name TEXT,
  default_tds_section TEXT,
  default_tds_rate REAL DEFAULT 0,
  consent_status TEXT DEFAULT 'Not Requested', -- Not Requested, Sent, Consented, Declined
  consent_responded_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Consent requests sent to vendors for permission to process their personal data
CREATE TABLE IF NOT EXISTS consent_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vendor_id INTEGER NOT NULL,
  token TEXT UNIQUE NOT NULL,
  purpose_text TEXT,
  status TEXT DEFAULT 'Pending', -- Pending, Consented, Declined, Expired
  sent_at TEXT DEFAULT CURRENT_TIMESTAMP,
  responded_at TEXT,
  response_ip TEXT,
  FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE
);

-- SMTP / email settings used to send consent requests (and any other notification email)
CREATE TABLE IF NOT EXISTS email_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  smtp_host TEXT,
  smtp_port INTEGER DEFAULT 587,
  smtp_secure INTEGER DEFAULT 0,
  smtp_user TEXT,
  smtp_pass TEXT,
  from_name TEXT,
  from_email TEXT,
  app_base_url TEXT,
  consent_purpose_text TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Business / company profile (used to work out intra-state vs inter-state GST)
CREATE TABLE IF NOT EXISTS app_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS business_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_name TEXT,
  gstin TEXT,
  state TEXT,
  address TEXT,
  phone TEXT,
  email TEXT,
  cgst_ledger_name TEXT DEFAULT 'CGST',
  sgst_ledger_name TEXT DEFAULT 'SGST',
  igst_ledger_name TEXT DEFAULT 'IGST',
  vat_ledger_name TEXT DEFAULT 'VAT',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Purchase Orders
CREATE TABLE IF NOT EXISTS purchase_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_number TEXT UNIQUE NOT NULL,
  vendor_id INTEGER NOT NULL,
  order_date TEXT NOT NULL,
  delivery_date TEXT,
  status TEXT DEFAULT 'Draft', -- Draft, Pending, Approved, Ordered, Received, Closed, Rejected
  notes TEXT,
  subtotal REAL DEFAULT 0,
  tax_total REAL DEFAULT 0,
  grand_total REAL DEFAULT 0,
  department TEXT,
  tag TEXT,
  is_interstate INTEGER DEFAULT 0,
  taxable_total REAL DEFAULT 0,
  cgst_total REAL DEFAULT 0,
  sgst_total REAL DEFAULT 0,
  igst_total REAL DEFAULT 0,
  vat_total REAL DEFAULT 0,
  tally_synced INTEGER DEFAULT 0,
  tally_sync_date TEXT,
  created_by TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (vendor_id) REFERENCES vendors(id)
);

-- PO Line Items
CREATE TABLE IF NOT EXISTS po_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_id INTEGER NOT NULL,
  item_name TEXT NOT NULL,
  description TEXT,
  quantity REAL NOT NULL,
  unit TEXT DEFAULT 'Nos',
  unit_price REAL NOT NULL,
  hsn_sac_code TEXT,
  tax_type TEXT DEFAULT 'GST', -- GST, VAT, Exempt
  tax_percent REAL DEFAULT 0, -- total GST% (e.g. 18) or VAT%
  taxable_amount REAL DEFAULT 0,
  cgst_amount REAL DEFAULT 0,
  sgst_amount REAL DEFAULT 0,
  igst_amount REAL DEFAULT 0,
  vat_amount REAL DEFAULT 0,
  line_total REAL NOT NULL,
  tally_stock_item_name TEXT,
  FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
);

-- Bills / Invoices
CREATE TABLE IF NOT EXISTS bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_id INTEGER,
  vendor_id INTEGER NOT NULL,
  bill_number TEXT,
  bill_date TEXT,
  amount REAL NOT NULL,
  taxable_amount REAL DEFAULT 0,
  cgst_amount REAL DEFAULT 0,
  sgst_amount REAL DEFAULT 0,
  igst_amount REAL DEFAULT 0,
  vat_amount REAL DEFAULT 0,
  tds_section TEXT,
  tds_rate REAL DEFAULT 0,
  tds_amount REAL DEFAULT 0,
  net_payable REAL DEFAULT 0,
  payment_status TEXT DEFAULT 'Unpaid', -- Unpaid, Partially Paid, Paid
  amount_paid REAL DEFAULT 0,
  due_date TEXT,
  file_path TEXT,
  category TEXT,
  department TEXT,
  notes TEXT,
  tally_synced INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (po_id) REFERENCES purchase_orders(id),
  FOREIGN KEY (vendor_id) REFERENCES vendors(id)
);

-- Scanned copies of a bill/invoice (supports multiple pages/documents per bill,
-- and lets scans be attached any time, not just when the bill is first created)
CREATE TABLE IF NOT EXISTS bill_attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_id INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  original_name TEXT,
  file_size INTEGER DEFAULT 0,
  uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE
);

-- Approval history
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_id INTEGER NOT NULL,
  approver_name TEXT,
  action TEXT, -- Approved, Rejected, Submitted
  comment TEXT,
  acted_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
);

-- Audit log
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT, -- PO, Bill, Vendor
  entity_id INTEGER,
  action TEXT, -- Created, Updated, Deleted, StatusChanged, Synced
  details TEXT,
  actor TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Tally connection settings
CREATE TABLE IF NOT EXISTS tally_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host TEXT DEFAULT 'localhost',
  port INTEGER DEFAULT 9000,
  company_name TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
