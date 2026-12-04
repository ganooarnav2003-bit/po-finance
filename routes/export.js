const express = require('express');
const router = express.Router();
const db = require('../db/db');

// Export POs as CSV
router.get('/pos.csv', (req, res) => {
  const rows = db.prepare(`
    SELECT po.po_number, v.name as vendor, po.order_date, po.status, po.is_interstate,
           po.subtotal, po.taxable_total, po.cgst_total, po.sgst_total, po.igst_total, po.vat_total,
           po.tax_total, po.grand_total, po.tally_synced
    FROM purchase_orders po JOIN vendors v ON v.id = po.vendor_id ORDER BY po.created_at DESC
  `).all();
  const header = 'PO Number,Vendor,Order Date,Status,Interstate,Taxable Amount,CGST,SGST,IGST,VAT,Total Tax,Grand Total,Synced to Tally\n';
  const csv = rows.map(r =>
    `${r.po_number},${r.vendor},${r.order_date},${r.status},${r.is_interstate ? 'Yes' : 'No'},${r.taxable_total},${r.cgst_total},${r.sgst_total},${r.igst_total},${r.vat_total},${r.tax_total},${r.grand_total},${r.tally_synced ? 'Yes' : 'No'}`
  ).join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="purchase_orders.csv"');
  res.send(header + csv + '\n');
});

// Export bills as CSV
router.get('/bills.csv', (req, res) => {
  const rows = db.prepare(`
    SELECT b.bill_number, v.name as vendor, b.bill_date, b.amount, b.taxable_amount, b.cgst_amount, b.sgst_amount,
           b.igst_amount, b.vat_amount, b.tds_section, b.tds_rate, b.tds_amount, b.net_payable,
           b.amount_paid, b.payment_status, b.due_date
    FROM bills b JOIN vendors v ON v.id = b.vendor_id ORDER BY b.created_at DESC
  `).all();
  const header = 'Bill Number,Vendor,Bill Date,Amount,Taxable Amount,CGST,SGST,IGST,VAT,TDS Section,TDS Rate,TDS Amount,Net Payable,Amount Paid,Payment Status,Due Date\n';
  const csv = rows.map(r =>
    `${r.bill_number || ''},${r.vendor},${r.bill_date || ''},${r.amount},${r.taxable_amount},${r.cgst_amount},${r.sgst_amount},${r.igst_amount},${r.vat_amount},${r.tds_section || ''},${r.tds_rate},${r.tds_amount},${r.net_payable},${r.amount_paid},${r.payment_status},${r.due_date || ''}`
  ).join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="bills.csv"');
  res.send(header + csv + '\n');
});

module.exports = router;
