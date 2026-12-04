const db = require('../db/db');
const { logAction } = require('./audit');
const { computeTds, round2 } = require('./tax');

/**
 * Creates one bill, computing TDS and net payable.
 * @param {object} opts - { poId, vendorId, billNumber, billDate, amount, taxableAmount, cgst, sgst, igst, vat,
 *                           tdsSection, tdsRate, dueDate, category, department, notes, filePath }
 */
function createBill(opts) {
  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(opts.vendorId);
  if (!vendor) throw new Error(`Vendor id ${opts.vendorId} not found`);

  const amount = round2(parseFloat(opts.amount || 0));
  const taxableAmount = round2(parseFloat(opts.taxableAmount || 0)) || amount;
  const tdsRate = parseFloat(opts.tdsRate || 0);
  const tdsAmount = computeTds(taxableAmount, tdsRate);
  const netPayable = round2(amount - tdsAmount);

  const info = db.prepare(`
    INSERT INTO bills (po_id, vendor_id, bill_number, bill_date, amount, taxable_amount, cgst_amount, sgst_amount,
                        igst_amount, vat_amount, tds_section, tds_rate, tds_amount, net_payable,
                        due_date, file_path, category, department, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    opts.poId || null, opts.vendorId, opts.billNumber || '', opts.billDate || null, amount, taxableAmount,
    round2(parseFloat(opts.cgst || 0)), round2(parseFloat(opts.sgst || 0)), round2(parseFloat(opts.igst || 0)), round2(parseFloat(opts.vat || 0)),
    opts.tdsSection || null, tdsRate, tdsAmount, netPayable,
    opts.dueDate || null, opts.filePath || null, opts.category || '', opts.department || '', opts.notes || ''
  );

  logAction('Bill', info.lastInsertRowid, 'Created', `Bill ${opts.billNumber || ''} created (TDS ₹${tdsAmount}, net payable ₹${netPayable})`);
  return { billId: info.lastInsertRowid };
}

module.exports = { createBill };
