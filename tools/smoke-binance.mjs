import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import engine from '../web/engine.js';

const requested = process.argv[2];
if (requested && !['spot', 'usdm'].includes(requested)) throw new Error('Use spot or usdm');

async function waitFor(check, timeout = 18000) {
  const until = performance.now() + timeout;
  do {
    const result = await check();
    if (result) return result;
    await delay(200);
  } while (performance.now() < until);
  throw new Error('Timed out waiting for Binance to publish data');
}

async function smoke(Backend) {
  const started = performance.now();
  const backend = await Backend.create();
  try {
    const m = backend.market(1);
    await waitFor(() => m.lastExecution);
    const websocketMs = Math.round(performance.now() - started);
    const liveTrade = m.lastExecution;
    assert.equal(liveTrade.marketType, backend.marketType);
    assert.equal(liveTrade.side, liveTrade.isBuyerMaker ? 'SELL' : 'BUY');
    const historyStarted = performance.now();
    await backend.watchExecutions(1);
    const flow = backend.getFootprint(1, '1m', 10);
    assert.ok(flow.coverage.trades.length > 0);
    const latest = flow.coverage.trades.at(-1);
    const candle = flow.chart.get(Math.floor(latest.timestamp / 60000) * 60000);
    assert.ok(candle?.levels.length);
    assert.ok(Math.abs(candle.totalVolume - candle.buyVolume - candle.sellVolume) < 1e-9);
    const historyMs = Math.round(performance.now() - historyStarted);
    const book = await waitFor(async () => {
      const view = await backend.dom(1);
      return view.status === 'synchronized' ? view : null;
    });
    assert.ok(book.bid > 0 && book.ask >= book.bid);
    const report = { market: liveTrade.marketId, websocketMs, historyMs, historyTrades: flow.coverage.trades.length,
      footprintLevels: candle.levels.length, depth: book.status };
    if (backend.getFuturesMetrics) {
      const metrics = await backend.getFuturesMetrics(1);
      assert.ok(metrics.markPrice > 0 && Number.isFinite(metrics.funding) && metrics.openInterest > 0);
      report.markFundingOpenInterest = true;
      report.openInterestHistory = metrics.openInterestHistory?.length || 0;
      report.liquidationEventsObserved = metrics.liquidations.length;
    }
    console.log(JSON.stringify(report));
  } finally { backend.close(); }
}

for (const [market, Backend] of [['spot', engine.LiveBackend], ['usdm', engine.FuturesBackend]]) {
  if (!requested || requested === market) await smoke(Backend);
}
