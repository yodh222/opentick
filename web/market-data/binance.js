(function (root) {
  'use strict';

  const SPOT = {
    type: 'spot', rest: 'https://data-api.binance.vision', version: '/api/v3',
    marketStream: 'wss://data-stream.binance.vision/stream?streams=',
    marketTopics: ['aggTrade', 'bookTicker', 'miniTicker'],
    stats: '/ticker/24hr', quotes: '/ticker/bookTicker', symbolFilter: true,
  };
  const USDM = {
    type: 'usdm', rest: 'https://fapi.binance.com', version: '/fapi/v1',
    marketStream: 'wss://fstream.binance.com/market/stream?streams=',
    publicStream: 'wss://fstream.binance.com/public/stream?streams=',
    marketTopics: ['aggTrade', 'miniTicker', 'markPrice@1s', 'forceOrder'],
    stats: '/ticker/24hr', quotes: '/ticker/bookTicker', symbolFilter: false,
    extraInstruments: [{ id: 5, symbol: 'XAUUSDT', name: 'Gold perpetual', base: 'XAU', quote: 'USDT',
      tick: 0.01, quantityStep: 0.001 }],
  };

  function topics(markets, suffixes) {
    return markets.flatMap((market) => suffixes.map((suffix) => `${market.pair.toLowerCase()}@${suffix}`)).join('/');
  }

  const api = { SPOT, USDM, topics };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OTBinance = api;
})(typeof window !== 'undefined' ? window : globalThis);
