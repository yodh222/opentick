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
      : path.endsWith('/depth') ? { lastUpdateId: 10, bids: [['10', '1']], asks: [['11', '1']] } : [];
    return { ok: true, json: async () => body };
  };
  const futures = await engine.FuturesBackend.create({ fetch, WebSocket: Socket });
  try {
    assert.equal(sockets.length, 2);
    assert.match(sockets[0].url, /\/market\/stream.*btcusdt@aggTrade/);
    assert.match(sockets[1].url, /\/public\/stream.*btcusdt@bookTicker/);
    assert.ok(urls.every((url) => url.startsWith('https://fapi.binance.com/fapi/v1/')));
    const trade = { e: 'aggTrade', s: 'BTCUSDT', a: 1, T: now, p: '10', q: '1', m: false };
    sockets[0].emit({ ...trade, st: 2 });
    assert.deepEqual(futures.getTrades(1), []);
    sockets[0].emit({ ...trade, st: 1 });
    assert.equal(futures.markets[0].trades.latest.marketId, 'binance:usdm:BTCUSDT');
    await futures.dom(1);
    assert.deepEqual(sockets[1].command.params, ['btcusdt@depth@100ms']);
  } finally { futures.close(); }
  assert.ok(sockets.every((socket) => socket.closed));
});
