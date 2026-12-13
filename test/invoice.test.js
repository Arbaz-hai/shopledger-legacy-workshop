const { test } = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

// Checkout stores the HSN without a rate override.
function item(name, price, qty, hsn, gstRate = undefined) {
  return { name, price, qty, hsn, gstRate };
}

const orders = {
  1001: { items: [item('Dal', 165, 2, '0713'), item('Spices', 140, 2, '0904')], coupon: '' },
  1002: { items: [item('Rice', 640, 1, '1006'), item('Oil', 190, 2, '1512')], coupon: 'SAVE10' },
  1004: { items: [item('Oil', 1120, 2, '1508')], coupon: 'SAVE10' },
  1008: { items: [item('Tea', 140, 1, '0902'), item('Syrup', 180, 2, '2106')], coupon: '' }
};

function check(id, expectedCheckout, expectedInvoice, expectedRows) {
  const order = orders[id];
  const checkout = pricing.computeTotals(order.items, order.coupon);
  const printed = invoice.computeInvoiceFigures(order);
  const amounts = f => [f.subtotal, f.discount, f.tax, f.cgst, f.sgst, f.total];
  assert.deepEqual(amounts(checkout), expectedCheckout);
  assert.deepEqual(amounts(printed), expectedInvoice);
  assert.deepEqual(printed.rows.map(r => [r.gstPercent, r.lineTax]), expectedRows);
}

test('#1001 uses the 5% and 12% HSN slabs', () => {
  const expected = [610, 0, 50.1, 25.05, 25.05, 660.1];
  check(1001, expected, expected, [[5, 16.5], [12, 33.6]]);
});

test('#1002 SAVE10 reduces taxable value before GST', () => {
  const expected = [1020, 102, 45.9, 22.95, 22.95, 963.9];
  check(1002, expected, expected, [[5, 28.8], [5, 17.1]]);
});

test('#1004 SAVE10 is capped at 150 before GST', () => {
  const expected = [2240, 150, 104.5, 52.25, 52.25, 2194.5];
  check(1004, expected, expected, [[5, 104.5]]);
});

test('CURRENT BEHAVIOUR: #1008 18% without coupon matches', () => {
  const expected = [500, 0, 90, 45, 45, 590];
  check(1008, expected, expected, [[18, 25.2], [18, 64.8]]);
});

test('Mixed slabs with SAVE10 match checkout on every line and GST split', () => {
  const items = orders[1001].items;
  const coupon = 'SAVE10';
  const billed = pricing.computeTotals(items, coupon);
  const printed = invoice.computeInvoiceFigures({ items, coupon });
  const { lines, taxable, ...amounts } = billed;
  const { rows, ...figures } = printed;
  assert.deepEqual(figures, amounts);
  assert.deepEqual(rows.map(r => [r.hsn, r.line, r.gstPercent, r.lineTax]),
    lines.map(l => [l.hsn, l.gross, l.gstPercent, l.tax]));
});
