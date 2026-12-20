import test from 'node:test';
import assert from 'node:assert/strict';
import trades from '../market-data/trades.js';
import store from '../market-data/trade-store.js';
const { normalizeTrade } = trades;

const T = 1766300000000;
const payload = { e: 'aggTrade', s: 'BTCUSDT', a: 42, T, p: '95000.01', q: '0.25', m: false };

test('normalizes exchange trade time, aggressor, exact price text and notional', () => {
  const buy = normalizeTrade(payload, 'spot', 'BTCUSDT', T);
  assert.equal(buy.timestamp, T);
  assert.equal(buy.tradeId, 42);
  assert.equal(buy.priceText, '95000.01');
  assert.equal(buy.side, 'BUY');
  assert.equal(buy.quoteQuantity, 23750.0025);
  const { e, s, ...rest } = payload;
  const sell = normalizeTrade({ ...rest, m: true }, 'usdm', 'BTCUSDT', T);
  assert.equal(sell.side, 'SELL');
  assert.notEqual(sell.marketId, buy.marketId);
});

test('deduplicates and isolates markets, accepts late fills and bounds retention', () => {
  const book = new store.TradeStore('binance:spot:BTCUSDT', 3);
  const trade = (a, type = 'spot') => normalizeTrade({ ...payload, a, T: T + a }, type, 'BTCUSDT', T);
  assert.equal(book.add(trade(1)), true);
  assert.equal(book.add(trade(3)), true);
  assert.deepEqual(book.read().gaps.map((gap) => gap.fromId), [2]);
  assert.equal(book.add(trade(2, 'usdm')), false);
  assert.equal(book.add(trade(2)), true);
  assert.equal(book.add(trade(2)), false);
  assert.equal(book.latest.tradeId, 3);
  assert.deepEqual(book.read().gaps, []);
  book.add(trade(4));
  book.add(trade(5));
  assert.deepEqual(book.read().trades.map((row) => row.tradeId), [3, 4, 5]);
  assert.equal(book.add(trade(1)), false);
});

test('rejects malformed trades before they can affect sequencing', () => {
  for (const bad of [{ p: '1e3' }, { p: ' 2' }, { q: '0' }, { a: -1 }, { m: 'false' },
    { s: 'ETHUSDT' }, { e: 'trade' }, { T: T + 60001 }, { T: null }]) {
    assert.equal(normalizeTrade({ ...payload, ...bad }, 'spot', 'BTCUSDT', T), null);
  }
  assert.throws(() => normalizeTrade(payload, 'spot', '../BTC', T), RangeError);
});

test('Spot raw trades use execution ID and cannot enter the aggregate stream normalizer', () => {
  const raw = { ...payload, e: 'trade', t: 500 };
  assert.equal(trades.normalizeSpotExecution(raw, 'BTCUSDT', T).tradeId, 500);
  assert.equal(normalizeTrade(raw, 'spot', 'BTCUSDT', T), null);
  assert.equal(trades.normalizeSpotExecution(payload, 'BTCUSDT', T), null);
});
