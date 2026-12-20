import test from 'node:test';
import assert from 'node:assert/strict';
import history from '../market-data/history.js';
import store from '../market-data/trade-store.js';
import storage from '../storage/trade-cache.js';

test('recovers consecutive REST pages and deduplicates overlapping live rows', async () => {
  const cache = new store.TradeStore('test');
  const add = ({ a }) => cache.add({ marketId: 'test', tradeId: a, timestamp: a });
  add({ a: 1 });
  add({ a: 1002 });
  add({ a: 1004 });
  const requests = [];
  const added = await history.pageTrades((from, limit) => {
    requests.push([from, limit]);
    return Array.from({ length: limit }, (_, i) => ({ a: from + i }));
  }, add, { fromId: 2, toId: 1003, pages: 2 });
  assert.deepEqual(requests, [[2, 1000], [1002, 2]]);
  assert.equal(added, 1001);
  assert.deepEqual(cache.read().gaps, []);
});

test('leaves missing IDs visible after short history and handles unavailable storage', async () => {
  const cache = new store.TradeStore('test');
  const add = ({ a }) => cache.add({ marketId: 'test', tradeId: a, timestamp: a });
  add({ a: 1 }); add({ a: 4 });
  await history.pageTrades(() => [{ a: 2 }], add, { fromId: 2, toId: 3, pages: 2 });
  assert.equal(cache.read().gaps[0].fromId, 3);
  const db = new storage.TradeCache(null);
  await db.write('test', []);
  assert.deepEqual(await db.read('test'), []);
});
