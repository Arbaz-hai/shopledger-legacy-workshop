const { test } = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

const matchedOrder = {
  id: 1,
  date: '18/12/2026',
  items: [{ name: 'Oil', hsn: '1508', qty: 1, price: 100 }],
  subtotal: 100,
  tax: 5,
  discount: 0,
  total: 105
};

test('printed invoice flags a GST discrepancy even when the totals match', () => {
  const order = { ...matchedOrder, tax: 4 };
  const report = reports.getGstReconciliation({ orders: [order] });
  assert.equal(report.rows[0].delta, 0);
  assert.equal(report.rows[0].matched, false);
  const html = invoice.render(order);
  assert.match(html, /Accountant Reconciliation Notice/);
  assert.match(html, /Invoice computed GST \(₹5\.00\).*Order Ledger recorded GST \(₹4\.00\).*\+₹1\.00/);
  assert.doesNotMatch(html, /Invoice computed total/);
});

test('show both discrepancies, but omit the notice when the figures match', () => {
  const html = invoice.render({ ...matchedOrder, tax: 6, total: 106 });
  assert.match(html, /Invoice computed total \(₹105\.00\).*Order Ledger recorded total \(₹106\.00\).*-₹1\.00/);
  assert.match(html, /Invoice computed GST \(₹5\.00\).*Order Ledger recorded GST \(₹6\.00\).*-₹1\.00/);
  assert.doesNotMatch(invoice.render(matchedOrder), /Accountant Reconciliation Notice/);
});

test('retain the reconciliation notice when only the grand total differs', () => {
  const html = invoice.render({ ...matchedOrder, total: 104 });
  assert.match(html, /Accountant Reconciliation Notice/);
  assert.match(html, /Invoice computed total \(₹105\.00\).*Order Ledger recorded total \(₹104\.00\).*\+₹1\.00/);
  assert.doesNotMatch(html, /Invoice computed GST/);
});
