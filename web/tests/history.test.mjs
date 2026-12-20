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

test('seeds a historical candle by time, continues by ID and stops at the exclusive boundary', async () => {
  const start = 1766300000000, end = start + 900000;
  const candle = new history.CandleTradeHistory('test', start, end);
  const requests = [];
  const normalize = (row) => ({ marketId: 'test', tradeId: row.a, timestamp: row.T });
  const fetch = (query) => {
    requests.push(query);
    return requests.length === 1
      ? Array.from({ length: 1000 }, (_, i) => ({ a: 100 + i, T: start }))
      : [{ a: 1099, T: start }, { a: 1100, T: end - 1 }, { a: 1101, T: end }];
  };
  assert.equal((await candle.load(fetch, normalize)).length, 1000);
  assert.equal(candle.status, 'pending');
  assert.equal((await candle.load(fetch, normalize)).length, 1);
  assert.equal(candle.status, 'complete');
  assert.deepEqual(requests, [{ limit: 1000, startTime: start, endTime: end - 1 }, { limit: 1000, fromId: 1100 }]);
  assert.equal(candle.trades.size, 1001);
});

test('splits empty long windows into sub-hour queries and caps dense candles as partial', async () => {
  const hour = 3600000;
  const candle = new history.CandleTradeHistory('test', 0, hour + 1);
  const requests = [];
  const empty = (query) => { requests.push(query); return []; };
  await candle.load(empty);
  await candle.load(empty);
  assert.deepEqual(requests, [{ limit: 1000, startTime: 0, endTime: hour - 1 }, { limit: 1000, startTime: hour, endTime: hour }]);
  assert.equal(candle.status, 'complete');
  const dense = new history.CandleTradeHistory('test', 0, hour);
  const normalize = ({ a }) => ({ tradeId: a });
  for (let i = 0; i < 20; i++) {
    await dense.load(({ fromId = 1 }) => Array.from({ length: 1000 }, (_, n) => ({ a: fromId + n, T: 0 })), normalize);
  }
  assert.equal(dense.status, 'partial');
  assert.equal(dense.trades.size, 12000);
});
