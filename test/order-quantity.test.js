const { test } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server');
const store = require('../lib/store');

test('checkout rejects invalid quantities without saving, and accepts whole units', async (t) => {
  const fixture = {
    products: [{ id: 1, sku: 'R1', name: 'Rice', hsn: '1006', price: 50, stock: 5 }],
    orders: [], customers: [], settlements: [], auditLog: [], nextOrderId: 1
  };
  let saved = 0;
  t.mock.method(store, 'read', () => fixture);
  t.mock.method(store, 'write', () => { saved++; });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/orders';

  async function placeOrder(qty) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items: [{ id: 1, qty }] })
    });
    return { status: res.status, body: await res.json() };
  }

  for (const qty of [0, -1, 1.5, '1.5', '2 units', '', undefined, null, true, 9007199254740992]) {
    const res = await placeOrder(qty);
    assert.equal(res.status, 400, 'quantity ' + String(qty));
    assert.match(res.body.error, /positive whole number/);
  }
  assert.equal(fixture.products[0].stock, 5);
  assert.equal(fixture.orders.length, 0);
  assert.equal(saved, 0);

  const res = await placeOrder('2');
  assert.equal(res.status, 201);
  assert.equal(res.body.items[0].qty, 2);
  assert.equal(fixture.products[0].stock, 3);
  assert.equal(fixture.orders.length, 1);
  assert.equal(saved, 1);
});
