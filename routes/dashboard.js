const express = require('express');
const router = express.Router();
const db = require('../db/db');

router.get('/', (req, res) => {
  const totalPOs = db.prepare('SELECT COUNT(*) c FROM purchase_orders').get().c;
  const pendingApprovals = db.prepare("SELECT COUNT(*) c FROM purchase_orders WHERE status = 'Pending'").get().c;
  const totalSpend = db.prepare("SELECT COALESCE(SUM(grand_total),0) s FROM purchase_orders WHERE status != 'Rejected'").get().s;
  const unpaidBills = db.prepare("SELECT COALESCE(SUM(amount - amount_paid),0) s FROM bills WHERE payment_status != 'Paid'").get().s;
  const overdueBills = db.prepare("SELECT COUNT(*) c FROM bills WHERE payment_status != 'Paid' AND due_date < date('now')").get().c;
  const gstOnPOs = db.prepare("SELECT COALESCE(SUM(cgst_total + sgst_total + igst_total),0) s FROM purchase_orders WHERE status != 'Rejected'").get().s;
  const vatOnPOs = db.prepare("SELECT COALESCE(SUM(vat_total),0) s FROM purchase_orders WHERE status != 'Rejected'").get().s;
  const tdsDeducted = db.prepare("SELECT COALESCE(SUM(tds_amount),0) s FROM bills").get().s;

  const topVendors = db.prepare(`
    SELECT v.name, SUM(po.grand_total) as total
    FROM purchase_orders po JOIN vendors v ON v.id = po.vendor_id
    GROUP BY v.id ORDER BY total DESC LIMIT 5
  `).all();

  const monthlySpend = db.prepare(`
    SELECT strftime('%Y-%m', order_date) as month, SUM(grand_total) as total
    FROM purchase_orders GROUP BY month ORDER BY month DESC LIMIT 6
  `).all();

  const statusBreakdown = db.prepare(`
    SELECT status, COUNT(*) as count FROM purchase_orders GROUP BY status
  `).all();

  const recentActivity = db.prepare('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 15').all();

  res.render('dashboard', {
    totalPOs, pendingApprovals, totalSpend, unpaidBills, overdueBills,
    gstOnPOs, vatOnPOs, tdsDeducted,
    topVendors, monthlySpend, statusBreakdown, recentActivity,
  });
});

module.exports = router;
