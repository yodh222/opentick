import test from 'node:test';
import assert from 'node:assert/strict';
import footprint from '../orderflow/footprint.js';
import trades from '../market-data/trades.js';
const { candleStart, Footprint, klineDelta, cumulativeDelta } = footprint;
const time = Date.UTC(2026, 11, 21);

test('uses UTC boundaries including the Monday weekly open', () => {
  assert.equal(candleStart(time - 1, '1w'), time - 604800000);
  assert.equal(candleStart(time, '1w'), time);
  assert.equal(candleStart(time + 59999, '1m'), time);
  assert.equal(candleStart(time + 60000, '1m'), time + 60000);
});

test('groups exact integer price buckets and preserves volume identities', () => {
  const market = 'binance:spot:BTCUSDT';
  const chart = new Footprint(market, '1m', '0.01', 10);
  const add = (a, T, p, q, m, type = 'spot') =>
    chart.add(trades.normalizeTrade({ a, T, p, q, m }, type, 'BTCUSDT', time + 60000));
  add(2, time + 1, '95.19', '3', false);
  add(2, time + 1, '95.19', '3', false);
  add(1, time, '95.10', '2', true);
  add(3, time + 2, '95.20', '5', true);
  add(4, time + 60000, '95.20', '1', false);
  add(5, time, '95.20', '10', false, 'usdm');
  const bar = chart.get(time);
  assert.deepEqual(bar.levels.map((l) => [l.price, l.buyVolume, l.sellVolume]), [[95.1, 3, 2], [95.2, 0, 5]]);
  assert.equal(bar.poc, 95.1);
  assert.deepEqual([bar.open, bar.close, bar.totalVolume, bar.delta, bar.deltaPercent], [95.1, 95.2, 10, -4, -40]);
  assert.equal(bar.levels.reduce((sum, l) => sum + l.delta, 0), bar.delta);
  assert.equal(chart.get(time + 60000).delta, 1);
});

test('derives kline deltas and tracks incomplete CVD until the next reset', () => {
  const row = [time, '0', '0', '0', '0', '12', 0, '120', 0, '5', '60'];
  assert.equal(klineDelta(row).delta, -2);
  assert.equal(klineDelta(row, true).delta, 0);
  assert.equal(klineDelta([...row.slice(0, 9), '13']), null);
  const points = [2, -1, null, 5, 3].map((delta, i) => ({
    timestamp: time + (i === 4 ? 86400000 : i * 60000), complete: delta !== null, delta,
  }));
  assert.deepEqual(cumulativeDelta(points, { daily: true }).map((p) => [p.cvd, p.complete]),
    [[2, true], [1, true], [null, false], [6, false], [3, true]]);
});
