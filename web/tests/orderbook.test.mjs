import test from 'node:test';
import assert from 'node:assert/strict';
import books from '../market-data/orderbook.js';
const { OrderBook } = books;
const snapshot = (lastUpdateId = 1) => ({ lastUpdateId, bids: [['10.00', '2'], ['9', '1']], asks: [['11', '3']] });
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('Spot bridges the snapshot, deletes zero quantities and resynchronizes on a gap', async () => {
  let current = 11;
  const book = new OrderBook('spot', async () => snapshot(current));
  book.update({ U: 10, u: 11, b: [], a: [] });
  book.update({ U: 12, u: 13, b: [['10', '0']], a: [] });
  await flush();
  assert.equal(book.view(10).bid, 9);
  assert.equal(book.view(10).ask, 11);
  current = 14;
  book.update({ U: 15, u: 16, b: [['10', '4']], a: [] });
  assert.equal(book.view(10).status, 'synchronizing');
  await flush();
  assert.equal(book.view(10).bid, 10);
});

test('USD-M bridges inclusive snapshot ID and requires the previous final update ID', async () => {
  let complete;
  const book = new OrderBook('usdm', () => new Promise((resolve) => { complete = resolve; }));
  book.update({ U: 9, u: 12, pu: 8, b: [], a: [] });
  complete(snapshot(10));
  await flush();
  assert.equal(book.view(10).status, 'synchronized');
  book.update({ U: 14, u: 15, pu: 12, b: [], a: [['11', '0'], ['12', '3']] });
  assert.equal(book.view(10).ask, 12);
  book.update({ U: 16, u: 17, pu: 14, b: [], a: [] });
  assert.equal(book.view(10).status, 'synchronizing');
  book.reset();
  complete(snapshot(16));
  await flush();
  assert.equal(book.view(10).status, 'synchronizing', 'old snapshot ignored after reset');
});
