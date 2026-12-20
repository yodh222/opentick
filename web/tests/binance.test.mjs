import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../engine.js';

test('USD-M separates routed streams and rejects coin-margined payloads', async () => {
  const sockets = [];
  const urls = [];
  class Socket {
    constructor(url) { this.url = url; this.readyState = 1; sockets.push(this); }
    send(body) { this.command = JSON.parse(body); }
    close() { this.closed = true; }
    emit(data) { this.onmessage({ data: JSON.stringify({ data }) }); }
  }
  const now = Date.now();
  const fetch = async (url) => {
    urls.push(url);
    const path = new URL(url).pathname;
    const body = path.endsWith('/klines')
      ? [[Math.floor(now / 60000) * 60000, '10', '11', '9', '10', '1']]
      : path.endsWith('/depth') ? { lastUpdateId: 10, bids: [['10', '1']], asks: [['11', '1']] }
        : path.endsWith('/openInterest') ? { openInterest: '110', time: now }
          : path.endsWith('/openInterestHist') ? [{ sumOpenInterest: '100', timestamp: now - 300000 }] : [];
    return { ok: true, json: async () => body };
  };
  const futures = await engine.FuturesBackend.create({ fetch, WebSocket: Socket });
  try {
    assert.equal(sockets.length, 2);
    assert.match(sockets[0].url, /\/market\/stream.*btcusdt@aggTrade/);
    assert.match(sockets[1].url, /\/public\/stream.*btcusdt@bookTicker/);
    assert.match(sockets[0].url, /xauusdt@aggTrade/);
    assert.match(sockets[1].url, /xauusdt@bookTicker/);
    const gold = (await futures.instruments()).find((item) => item.symbol === 'XAUUSDT');
    assert.deepEqual([gold.id, gold.name, gold.tick, gold.quantityStep], [5, 'Gold perpetual', 0.01, 0.001]);
    assert.ok(urls.every((url) => url.startsWith('https://fapi.binance.com/fapi/v1/')));
    const trade = { e: 'aggTrade', s: 'BTCUSDT', a: 1, T: now, p: '10', q: '1', m: false };
    sockets[0].emit({ ...trade, st: 2 });
    assert.deepEqual(futures.getTrades(1), []);
    sockets[0].emit({ ...trade, st: 1 });
    assert.equal(futures.markets[0].trades.latest.marketId, 'binance:usdm:BTCUSDT');
    sockets[0].emit({ ...trade, s: 'XAUUSDT', p: '10.02' });
    assert.equal(futures.getFootprint(5, '1m', 1).chart.get(Math.floor(now / 60000) * 60000).totalVolume, 1);
    assert.equal(futures.markets[4].trades.latest.marketId, 'binance:usdm:XAUUSDT');
    assert.equal((await futures.placeOrder({ symbol: 5, side: 'LONG', kind: 'MARKET', qty: 0.1 })).filled, true);
    await futures.dom(1);
    assert.deepEqual(sockets[1].command.params, ['btcusdt@depth@100ms']);
    sockets[0].emit({ e: 'markPriceUpdate', s: 'BTCUSDT', p: '12.5', r: '0.0001', T: now + 1000 });
    const liquidation = { e: 'forceOrder', o: { s: 'BTCUSDT', S: 'SELL', ap: '12.4', z: '2', T: now } };
    sockets[0].emit(liquidation);
    sockets[0].emit(liquidation);
    const metrics = await futures.getFuturesMetrics(1);
    assert.deepEqual([metrics.markPrice, metrics.funding, metrics.openInterest], [12.5, 0.0001, 110]);
    assert.equal(metrics.openInterestHistory[0].size, 100);
    assert.deepEqual(metrics.liquidations, [{ timestamp: now, side: 'SELL', price: 12.4, size: 2 }]);
  } finally { futures.close(); }
  assert.ok(sockets.every((socket) => socket.closed));
});
