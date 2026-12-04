const PDFDocument = require('pdfkit');

/**
 * Streams a formatted Purchase Order PDF document to the given writable stream (e.g. an HTTP response).
 * @param {object} opts - { po, items, vendor, business }
 */
function streamPOPdf({ po, items, vendor, business }, res) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, autoFirstPage: true, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${po.po_number}.pdf"`);
  doc.pipe(res);

  // Note: pdfkit's standard PDF fonts (Helvetica) don't include the ₹ glyph, so it
  // renders as a blank/missing character. "Rs." is the safe, universally-rendering choice.
  const inr = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  // bottomY is where pdfkit's own auto-pagination kicks in (height - margins.bottom).
  // contentBottomY reserves extra room above that for the footer line, so table rows
  // and other content never grow down far enough to collide with it.
  const bottomY = doc.page.height - doc.page.margins.bottom;
  const FOOTER_RESERVED = 20;
  const contentBottomY = bottomY - FOOTER_RESERVED;

  // pdfkit auto-breaks a page whenever a single .text() call's y would overflow the
  // bottom margin - but it does that per call, so a multi-column row (one .text() call
  // per column, all at the same y) gets scattered across several pages, one column each.
  // To keep rows intact we check remaining space ourselves and call addPage() before a
  // row would overflow, never letting pdfkit's own auto-break trigger mid-row.
  function ensureSpace(neededHeight) {
    if (doc.y + neededHeight > contentBottomY) {
      doc.addPage();
      return true;
    }
    return false;
  }

  // --- Letterhead ---
  doc.font('Helvetica-Bold').fontSize(16).text(business.company_name || 'Your Company', { continued: false });
  doc.font('Helvetica').fontSize(9).fillColor('#555');
  if (business.address) doc.text(business.address);
  const contactLine = [business.phone, business.email].filter(Boolean).join('   |   ');
  if (contactLine) doc.text(contactLine);
  if (business.gstin) doc.text(`GSTIN: ${business.gstin}`);
  doc.fillColor('#000');
  doc.moveDown(0.5);
  doc.moveTo(40, doc.y).lineTo(40 + pageWidth, doc.y).strokeColor('#dddddd').stroke();
  doc.moveDown(0.6);

  // --- Title + meta ---
  doc.font('Helvetica-Bold').fontSize(18).text('PURCHASE ORDER', { align: 'center' });
  doc.moveDown(0.6);

  const metaTop = doc.y;
  doc.font('Helvetica-Bold').fontSize(10).text('PO Number:', 40, metaTop, { continued: true }).font('Helvetica').text(' ' + po.po_number);
  doc.font('Helvetica-Bold').text('Order Date:', 40, doc.y, { continued: true }).font('Helvetica').text(' ' + (po.order_date || '-'));
  doc.font('Helvetica-Bold').text('Delivery Date:', 40, doc.y, { continued: true }).font('Helvetica').text(' ' + (po.delivery_date || '-'));
  doc.font('Helvetica-Bold').text('Status:', 40, doc.y, { continued: true }).font('Helvetica').text(' ' + po.status);
  const leftColBottom = doc.y;

  doc.font('Helvetica-Bold').fontSize(10).text('Vendor:', 320, metaTop, { continued: true }).font('Helvetica').text(' ' + vendor.name);
  if (vendor.address) doc.font('Helvetica').fontSize(9).text(vendor.address, 320, doc.y, { width: 230 });
  if (vendor.gstin) doc.font('Helvetica').fontSize(9).text('GSTIN: ' + vendor.gstin, 320);
  if (vendor.state) doc.font('Helvetica').fontSize(9).text('State: ' + vendor.state, 320);

  // The two columns (PO meta / vendor block) can end at different y - continue below the taller one.
  doc.y = Math.max(doc.y, leftColBottom);
  doc.moveDown(1);
  doc.font('Helvetica-Bold').fontSize(10).text('Department: ', 40, doc.y, { continued: true }).font('Helvetica').text(po.department || '-');
  doc.font('Helvetica-Bold').text('Tag: ', 40, doc.y, { continued: true }).font('Helvetica').text(po.tag || '-');
  doc.font('Helvetica-Bold').text('Tax Type: ', 40, doc.y, { continued: true }).font('Helvetica').text(po.is_interstate ? 'Inter-state (IGST)' : 'Intra-state (CGST + SGST)');
  doc.moveDown(0.8);

  // --- Line items table ---
  const colX = { item: 40, hsn: 170, qty: 220, price: 265, tax: 320, cgst: 365, sgst: 410, igst: 455, vat: 495, total: 530 };
  const ROW_HEIGHT = 16;

  function drawTableHeader() {
    const headerTop = doc.y;
    doc.font('Helvetica-Bold').fontSize(8);
    doc.text('Item', colX.item, headerTop, { width: 125 });
    doc.text('HSN/SAC', colX.hsn, headerTop, { width: 45 });
    doc.text('Qty', colX.qty, headerTop, { width: 40 });
    doc.text('Price', colX.price, headerTop, { width: 50 });
    doc.text('Tax', colX.tax, headerTop, { width: 40 });
    doc.text('CGST', colX.cgst, headerTop, { width: 40 });
    doc.text('SGST', colX.sgst, headerTop, { width: 40 });
    doc.text('IGST', colX.igst, headerTop, { width: 40 });
    doc.text('VAT', colX.vat, headerTop, { width: 35 });
    doc.text('Total', colX.total, headerTop, { width: 50, align: 'right' });
    doc.y = headerTop + 11;
    doc.moveDown(0.3);
    doc.moveTo(40, doc.y).lineTo(40 + pageWidth, doc.y).strokeColor('#333333').stroke();
    doc.moveDown(0.3);
  }
  drawTableHeader();

  doc.font('Helvetica').fontSize(8);
  items.forEach((it) => {
    if (ensureSpace(ROW_HEIGHT)) drawTableHeader();
    const rowTop = doc.y;
    doc.text(it.item_name || '-', colX.item, rowTop, { width: 125 });
    doc.text(it.hsn_sac_code || '-', colX.hsn, rowTop, { width: 45 });
    doc.text(`${it.quantity} ${it.unit || ''}`, colX.qty, rowTop, { width: 40 });
    doc.text(inr(it.unit_price), colX.price, rowTop, { width: 50 });
    doc.text(it.tax_type === 'Exempt' ? 'Exempt' : `${it.tax_type} ${it.tax_percent}%`, colX.tax, rowTop, { width: 40 });
    doc.text(inr(it.cgst_amount), colX.cgst, rowTop, { width: 40 });
    doc.text(inr(it.sgst_amount), colX.sgst, rowTop, { width: 40 });
    doc.text(inr(it.igst_amount), colX.igst, rowTop, { width: 40 });
    doc.text(inr(it.vat_amount), colX.vat, rowTop, { width: 35 });
    doc.text(inr(it.line_total), colX.total, rowTop, { width: 50, align: 'right' });
    doc.y = rowTop + ROW_HEIGHT;
  });
  doc.moveTo(40, doc.y).lineTo(40 + pageWidth, doc.y).strokeColor('#dddddd').stroke();
  doc.moveDown(0.6);

  // --- Totals (reserve space so the 6 lines always stay together) ---
  ensureSpace(6 * 14 + 10);
  const totalsX = 340;
  const totalsLine = (label, value, bold) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 9);
    const lineTop = doc.y;
    doc.text(label, totalsX, lineTop, { width: 120 });
    doc.text(value, totalsX + 120, lineTop, { width: pageWidth - (totalsX + 120 - 40), align: 'right' });
    doc.y = lineTop + (bold ? 15 : 13);
  };
  totalsLine('Taxable Value:', inr(po.taxable_total));
  totalsLine('CGST:', inr(po.cgst_total));
  totalsLine('SGST:', inr(po.sgst_total));
  totalsLine('IGST:', inr(po.igst_total));
  totalsLine('VAT:', inr(po.vat_total));
  doc.moveDown(0.2);
  totalsLine('Grand Total:', inr(po.grand_total), true);
  doc.moveDown(1.2);

  if (po.notes) {
    ensureSpace(40);
    doc.font('Helvetica-Bold').fontSize(9).text('Notes:', 40, doc.y);
    doc.font('Helvetica').fontSize(9).text(po.notes, 40, doc.y, { width: pageWidth });
    doc.moveDown(1);
  }

  // --- Signature block (always on the page it ends up on, with enough room reserved) ---
  ensureSpace(50);
  const sigY = doc.y + 20;
  doc.font('Helvetica').fontSize(9);
  doc.text('_______________________________', 40, sigY);
  doc.text('Authorized Signatory (Buyer)', 40, sigY + 14);
  doc.text('_______________________________', 320, sigY);
  doc.text('Vendor Acknowledgement', 320, sigY + 14);

  // --- Footer + page numbers on every page ---
  // Must stay within doc.page.margins.bottom (i.e. y <= bottomY): pdfkit silently triggers
  // its own addPage() for any .text() call whose y overflows that boundary, which would
  // otherwise tack on a spurious blank trailing page right here.
  const pageRange = doc.bufferedPageRange();
  for (let i = 0; i < pageRange.count; i++) {
    doc.switchToPage(pageRange.start + i);
    doc.font('Helvetica').fontSize(7).fillColor('#999').text(
      `This is a system-generated Purchase Order.   Page ${i + 1} of ${pageRange.count}`,
      40, bottomY - 12, { width: pageWidth, align: 'center', lineBreak: false }
    );
  }

  doc.end();
}

module.exports = { streamPOPdf };
