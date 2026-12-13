const { test } = require('node:test');
const assert = require('node:assert/strict');
const inventory = require('../lib/inventory');
const orders = require('../lib/orders');

function product(stock, reserved = 0) {
  return { id: 1, sku: 'R1', name: 'Rice', hsn: '1006', price: 50, stock, reserved };
}

function line({ id, sku, name, hsn, price }, qty) {
  return { id, sku, name, hsn, price, qty };
}

function check(p, qty) {
  return inventory.check([p], [line(p, qty)]).ok;
}

test('Last unit accepted', () => {
  assert.equal(check(product(1), 1), true);
});

test('CURRENT BEHAVIOUR: two exceed one', () => {
  assert.equal(check(product(1), 2), false);
});

test('CURRENT BEHAVIOUR: zero passes direct check', () => {
  assert.equal(check(product(1), 0), true);
});

test('Last sellable unit available beside reservations', () => {
  const p = product(4, 3);
  assert.equal(inventory.getSellableStock(p), 1);
  assert.equal(check(p, 1), true);
  assert.equal(check(p, 2), false);
});

test('Cancellation restores physical stock', () => {
  const p = product(7, 3);
  const counts = () => [p.stock, p.reserved];
  const order = { id: 10, status: 'pending', paymentMode: 'cash', items: [line(p, 2)] };
  const db = { products: [p], orders: [order] };
  assert.deepEqual(counts(), [7, 3]);
  inventory.reserve(db.products, order.items);
  assert.deepEqual(counts(), [5, 3]);
  assert.equal(orders.cancel(db, 10).ok, true);
  assert.equal(order.status, 'cancelled');
  assert.deepEqual(counts(), [7, 3]);
});

test('Combined quantities may equal sellable stock but never exceed it', () => {
  const p = product(5, 2);
  assert.equal(inventory.check([p], [line(p, 2), line(p, 2)]).ok, false);
  assert.equal(inventory.check([p], [line(p, 2), line(p, 1)]).ok, true);
  assert.equal(check(p, 3), true);
});

test('Cancelling twice restores every product exactly once', () => {
  const a = product(4, 3);
  const b = { ...product(6, 1), id: 2, sku: 'R2' };
  const items = [line(a, 1), line(b, 2)];
  const db = { products: [a, b], orders: [{ id: 9, status: 'pending', items }] };
  inventory.reserve(db.products, items);
  assert.equal(orders.cancel(db, 9).ok, true);
  assert.equal(orders.cancel(db, 9).ok, false);
  assert.deepEqual([a.stock, a.reserved, b.stock, b.reserved], [4, 3, 6, 1]);
});
