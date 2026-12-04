const db = require('../db/db');
const { logAction } = require('./audit');
const { generatePoNumber } = require('./poNumber');
const { computeLineTax, round2 } = require('./tax');

/**
 * Creates one PO with its line items, computing the GST/VAT breakup.
 * @param {object} opts
 * @param {number} opts.vendorId
 * @param {string} opts.orderDate
 * @param {string} [opts.deliveryDate]
 * @param {string} [opts.department]
 * @param {string} [opts.tag]
 * @param {string} [opts.notes]
 * @param {Array}  opts.items - [{ item_name, description, quantity, unit, unit_price, hsn_sac_code, tax_type, tax_percent, tally_stock_item_name }]
 * @returns {{ poId: number, poNumber: string }}
 */
function createPurchaseOrder(opts) {
  const { vendorId, orderDate, deliveryDate, department, tag, notes, items } = opts;

  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(vendorId);
  if (!vendor) throw new Error(`Vendor id ${vendorId} not found`);
  if (!items || items.length === 0) throw new Error('At least one line item is required');

  const business = db.prepare('SELECT * FROM business_settings ORDER BY id DESC LIMIT 1').get();
  const isInterstate = !!(vendor.state && business.state && vendor.state !== business.state);

  let subtotal = 0, taxTotal = 0, taxableTotal = 0, cgstTotal = 0, sgstTotal = 0, igstTotal = 0, vatTotal = 0;
  const computed = items.map((it) => {
    const qty = parseFloat(it.quantity || 0);
    const price = parseFloat(it.unit_price || 0);
    const taxableAmount = qty * price;
    const type = it.tax_type || 'GST';
    const ratePct = parseFloat(it.tax_percent || 0);
    const tax = computeLineTax(taxableAmount, type, ratePct, isInterstate);

    subtotal += taxableAmount;
    taxableTotal += tax.taxableAmount;
    cgstTotal += tax.cgst;
    sgstTotal += tax.sgst;
    igstTotal += tax.igst;
    vatTotal += tax.vat;
    taxTotal += (tax.cgst + tax.sgst + tax.igst + tax.vat);

    return {
      item_name: it.item_name,
      description: it.description || '',
      quantity: qty,
      unit: it.unit || 'Nos',
      unit_price: price,
      hsn_sac_code: it.hsn_sac_code || '',
      tax_type: type,
      tax_percent: ratePct,
      taxable_amount: tax.taxableAmount,
      cgst_amount: tax.cgst,
      sgst_amount: tax.sgst,
      igst_amount: tax.igst,
      vat_amount: tax.vat,
      line_total: tax.lineTotal,
      tally_stock_item_name: it.tally_stock_item_name || it.item_name,
    };
  });

  const grandTotal = round2(subtotal + taxTotal);
  const poNumber = generatePoNumber();

  const insertPo = db.prepare(`
    INSERT INTO purchase_orders
      (po_number, vendor_id, order_date, delivery_date, status, notes, subtotal, tax_total, grand_total,
       department, tag, is_interstate, taxable_total, cgst_total, sgst_total, igst_total, vat_total)
    VALUES (?, ?, ?, ?, 'Draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = insertPo.run(
    poNumber, vendorId, orderDate, deliveryDate || null, notes || '', round2(subtotal), round2(taxTotal), grandTotal,
    department || '', tag || '', isInterstate ? 1 : 0, round2(taxableTotal), round2(cgstTotal), round2(sgstTotal), round2(igstTotal), round2(vatTotal)
  );
  const poId = info.lastInsertRowid;

  const insertItem = db.prepare(`
    INSERT INTO po_items (po_id, item_name, description, quantity, unit, unit_price, hsn_sac_code, tax_type, tax_percent,
                           taxable_amount, cgst_amount, sgst_amount, igst_amount, vat_amount, line_total, tally_stock_item_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const it of computed) {
    insertItem.run(
      poId, it.item_name, it.description, it.quantity, it.unit, it.unit_price, it.hsn_sac_code, it.tax_type, it.tax_percent,
      it.taxable_amount, it.cgst_amount, it.sgst_amount, it.igst_amount, it.vat_amount, it.line_total, it.tally_stock_item_name
    );
  }

  logAction('PO', poId, 'Created', `PO ${poNumber} created with ${computed.length} line items (${isInterstate ? 'inter-state, IGST' : 'intra-state, CGST+SGST'})`);
  return { poId, poNumber };
}

module.exports = { createPurchaseOrder };
