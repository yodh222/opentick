import assert from 'node:assert/strict';
import { cpus, platform } from 'node:os';
import trades from '../web/market-data/trades.js';
import store from '../web/market-data/trade-store.js';
import orderflow from '../web/orderflow/footprint.js';

const market = 'binance:spot:BTCUSDT', time = Date.UTC(2026, 0, 1), count = 120000;
const executions = new store.TradeStore(market);
const start = performance.now();
for (let i = 0; i < count; i++) {
  const trade = trades.normalizeTrade({
    a: i, T: time + i * 10, p: (92000 + (i % 2000) / 100).toFixed(2),
    q: '0.0013', m: i % 3 === 0,
  }, 'spot', 'BTCUSDT', time + count * 10);
  executions.add(trade);
}
const acceptedMs = performance.now() - start;
const flowStart = performance.now();
const rows = executions.read().trades;
const chart = new orderflow.Footprint(market, '1m', '0.01', 10);
for (const trade of rows) chart.add(trade);
const bars = [...chart.candles.keys()].map((timestamp) => chart.get(timestamp));
const footprintMs = performance.now() - flowStart;
assert.ok(rows.length <= 55000);
console.log(JSON.stringify({
  node: process.version, platform: platform(), cpu: cpus()[0]?.model, emitted: count, retained: rows.length,
  normalizationAndRetentionMs: Math.round(acceptedMs), snapshotAndFootprintMs: Math.round(footprintMs),
  candleCount: bars.length, priceLevels: bars.reduce((sum, bar) => sum + bar.levels.length, 0),
  heapMiB: +(process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(1),
}, null, 2));
