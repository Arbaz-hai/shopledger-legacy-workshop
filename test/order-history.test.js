const { test } = require('node:test');
const assert = require('node:assert/strict');
const orders = require('../lib/orders');
const dates = require('../lib/dates');

test('legacy date keys normalize without losing chronological order', () => {
  assert.equal(dates.normalizeDateKey('2/3/2022'), '2022-03-02');
  assert.equal(dates.normalizeDateKey('2022-3-2'), '2022-03-02');
  const db = { orders: [{ id: 1, date: '2/3/2022' }, { id: 2, date: '10/03/2022' }] };
  assert.deepEqual(orders.list(db).map(o => o.id), [2, 1]);
  assert.deepEqual(orders.list(db, { from: '2022-03-02', to: '2022-03-02' }).map(o => o.id), [1]);
});

test('newest orders appear first when placed on the same day', () => {
  const db = { orders: [{ id: 1, date: '12/12/2026' }, { id: 2, date: '2026-12-12' }, { id: 3, date: '12/12/2026' }] };
  assert.deepEqual(orders.list(db).map(o => o.id), [3, 2, 1]);
  assert.deepEqual(db.orders.map(o => o.id), [1, 2, 3]);
});
