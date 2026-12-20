(function (root) {
  'use strict';

  const decimal = /^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/;
  function positiveDecimal(value) {
    return typeof value === 'string' && value.length <= 26 && decimal.test(value) && +value > 0;
  }

  function marketId(type, symbol) {
    if (!['spot', 'usdm'].includes(type) || typeof symbol !== 'string' || !/^[A-Z0-9]{2,24}$/.test(symbol)) {
      throw new RangeError('Invalid Binance market');
    }
    return `binance:${type}:${symbol}`;
  }

  // REST aggregate trades omit the symbol and event type carried by the stream.
  function normalizeTrade(data, type, symbol, now = Date.now()) {
    const id = marketId(type, symbol);
    if (!data || (data.s !== undefined && data.s !== symbol)
        || (data.e !== undefined && data.e !== 'aggTrade')
        || !Number.isSafeInteger(data.a) || data.a < 0
        || !Number.isSafeInteger(data.T) || data.T < 1230768000000 || data.T > now + 60000
        || typeof data.m !== 'boolean' || !positiveDecimal(data.p) || !positiveDecimal(data.q)) return null;
    const price = +data.p, quantity = +data.q;
    return {
      exchange: 'binance', marketType: type, marketId: id, symbol, tradeId: data.a,
      timestamp: data.T, price, priceText: data.p, quantity, quantityText: data.q, quoteQuantity: price * quantity,
      side: data.m ? 'SELL' : 'BUY', isBuyerMaker: data.m,
    };
  }

  function normalizeSpotExecution(data, symbol, now = Date.now()) {
    if (data?.e !== 'trade' || data.s !== symbol) return null;
    return normalizeTrade({ ...data, e: 'aggTrade', a: data.t }, 'spot', symbol, now);
  }

  const api = { marketId, normalizeTrade, normalizeSpotExecution, positiveDecimal };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OTTrades = api;
})(typeof window !== 'undefined' ? window : globalThis);
