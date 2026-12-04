const db = require('../db/db');
const dayjs = require('dayjs');

// Generates sequential PO numbers like PO-2026-0001
function generatePoNumber() {
  const year = dayjs().format('YYYY');
  const prefix = `PO-${year}-`;
  const row = db
    .prepare(
      `SELECT po_number FROM purchase_orders WHERE po_number LIKE ? ORDER BY id DESC LIMIT 1`
    )
    .get(`${prefix}%`);

  let next = 1;
  if (row) {
    const lastSeq = parseInt(row.po_number.split('-').pop(), 10);
    next = lastSeq + 1;
  }
  return `${prefix}${String(next).padStart(4, '0')}`;
}

module.exports = { generatePoNumber };
