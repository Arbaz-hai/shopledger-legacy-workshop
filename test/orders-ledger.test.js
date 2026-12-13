const { test } = require('node:test');
const assert = require('node:assert/strict');
const orders = require('../lib/orders');
const dates = require('../lib/dates');
const ledger = require('../lib/ledger');

const march = '15/03/2022';
const jan = '30/01/2022';
const dec = '28/12/2021';

function history(filters) {
  const db = { orders: [dec, march, jan].map(date => ({ date })) };
  return orders.list(db, filters).map(o => o.date);
}

function account() {
  return {
    customers: [{ id: 1, name: 'Meera', openingBalance: 0, totalBilled: 2432.01,
      totalSettled: 1200, balance: 1232.01 }],
    settlements: [], nextSettlementId: 1
  };
}

test('Newest first', () => {
  assert.deepEqual(history(), [march, jan, dec]);
});

test('Inclusive picker bounds', () => {
  assert.deepEqual(history({ from: '2022-01-30' }), [march, jan]);
  assert.deepEqual(history({ to: '2022-01-30' }), [jan, dec]);
  assert.deepEqual(history({ from: '2022-01-30', to: '2022-03-15' }), [march, jan]);
});

test('Year-first date keys', () => {
  assert.equal(dates.normalizeDateKey('2022-03-15'), '2022-03-15');
  assert.equal(dates.normalizeDateKey(march), '2022-03-15');
  assert.equal(dates.normalizeDateKey(''), '');
});

test('CURRENT BEHAVIOUR: numeric 500', () => {
  const r = ledger.recordSettlement(account(), 1, 500);
  assert.equal(r.ok, true);
  assert.equal(r.customer.totalSettled, 1700);
  assert.equal(r.customer.balance, 732.01);
  assert.equal(r.settlement.amount, 500);
});

test('String 500 adds numerically', () => {
  const r = ledger.recordSettlement(account(), 1, '500');
  assert.equal(r.ok, true);
  assert.equal(r.customer.totalSettled, 1700);
  assert.equal(r.customer.balance, 732.01);
  assert.equal(r.settlement.amount, 500);
});

test('CURRENT BEHAVIOUR: zero and negative rejected', () => {
  for (const amount of [0, -1, '0', '-1']) {
    const db = account();
    assert.equal(ledger.recordSettlement(db, 1, amount).ok, false);
    assert.deepEqual(db, account());
  }
});

test('Non-numeric text rejected', () => {
  const db = account();
  assert.equal(ledger.recordSettlement(db, 1, 'abc').ok, false);
  assert.deepEqual(db, account());
});

test('Inclusive dates across years preserve newest first', () => {
  assert.deepEqual(history({ from: '2021-12-28', to: '2022-01-30' }), [jan, dec]);
  assert.deepEqual(history({ from: '2021-12-28', to: '2022-03-15' }), [march, jan, dec]);
  assert.equal(dates.getFiscalYear('2022-03-15'), 'FY21-22');
  assert.equal(dates.getFiscalYear('01/04/2022'), 'FY22-23');
});

test('JSON payments add numerically and invalid inputs leave no trace', () => {
  const db = account();
  ledger.recordSettlement(db, 1, '500');
  assert.equal(db.customers[0].balance, 732.01);
  for (const value of ['abc', ' ', 'Infinity', Infinity, true, [500], null, '500x']) {
    const before = structuredClone(db);
    assert.equal(ledger.recordSettlement(db, 1, value).ok, false);
    assert.deepEqual(db, before);
  }
});
