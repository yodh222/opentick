import test from 'node:test';
import assert from 'node:assert/strict';
import trades from '../market-data/trades.js';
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

test('rejects malformed trades before they can affect sequencing', () => {
  for (const bad of [{ p: '1e3' }, { p: ' 2' }, { q: '0' }, { a: -1 }, { m: 'false' },
    { s: 'ETHUSDT' }, { e: 'trade' }, { T: T + 60001 }, { T: null }]) {
    assert.equal(normalizeTrade({ ...payload, ...bad }, 'spot', 'BTCUSDT', T), null);
  }
  assert.throws(() => normalizeTrade(payload, 'spot', '../BTC', T), RangeError);
});
