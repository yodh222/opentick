(function (root) {
  'use strict';

  const DAY = 86400000;
  const WEEK = 7 * DAY;
  const STEPS = { '1m': 60000, '5m': 300000, '15m': 900000, '30m': 1800000,
    '1h': 3600000, '4h': 14400000, '1d': DAY, '1w': WEEK };

  function candleStart(timestamp, timeframe) {
    const step = STEPS[timeframe];
    if (!step) throw new RangeError('Invalid timeframe');
    const origin = step === WEEK ? 4 * DAY : 0; // 1970-01-05, Monday UTC
    return Math.floor((timestamp - origin) / step) * step + origin;
  }

  function decimalUnits(text) {
    const match = /^(\d+)(?:\.(\d{1,12}))?$/.exec(text);
    if (!match) throw new RangeError('Invalid price precision');
    return BigInt(match[1] + (match[2] || '').padEnd(12, '0'));
  }

  function metrics(buyVolume, sellVolume) {
    const totalVolume = buyVolume + sellVolume;
    const delta = buyVolume - sellVolume;
    return { buyVolume, sellVolume, totalVolume, delta,
      deltaPercent: totalVolume ? delta / totalVolume * 100 : 0 };
  }

  function priceBucket(tickSize, ticksPerRow) {
    if (!Number.isSafeInteger(ticksPerRow) || ticksPerRow < 1 || ticksPerRow > 100000000) {
      throw new RangeError('Invalid ticks per row');
    }
    const width = decimalUnits(tickSize) * BigInt(ticksPerRow);
    if (width <= 0n) throw new RangeError('Invalid tick size');
    return {
      key: (price) => decimalUnits(price) / width,
      price: (key) => Number(key * width) / 1e12,
      width: Number(width) / 1e12,
    };
  }

  function addVolume(level, trade) {
    if (trade.side === 'BUY') {
      level.buy += trade.quantity;
      level.buyQuote += trade.quoteQuantity;
    } else {
      level.sell += trade.quantity;
      level.sellQuote += trade.quoteQuantity;
    }
  }

  const emptyLevel = () => ({ buy: 0, sell: 0, buyQuote: 0, sellQuote: 0 });
  const tradeOrder = (a, b) => a.timestamp - b.timestamp || a.tradeId - b.tradeId;

  class Footprint {
    constructor(marketId, timeframe, tickSize, ticksPerRow) {
      this.marketId = marketId;
      this.timeframe = timeframe;
      this.bucket = priceBucket(tickSize, ticksPerRow);
      this.candles = new Map();
      this.tradeIds = new Set();
    }

    add(trade) {
      if (trade.marketId !== this.marketId || this.tradeIds.has(trade.tradeId)) return;
      this.tradeIds.add(trade.tradeId);
      const timestamp = candleStart(trade.timestamp, this.timeframe);
      let candle = this.candles.get(timestamp);
      if (!candle) {
        candle = { first: trade, last: trade, high: trade.price, low: trade.price, levels: new Map() };
        this.candles.set(timestamp, candle);
      }
      if (tradeOrder(trade, candle.first) < 0) candle.first = trade;
      if (tradeOrder(trade, candle.last) > 0) candle.last = trade;
      candle.high = Math.max(candle.high, trade.price);
      candle.low = Math.min(candle.low, trade.price);
      const key = this.bucket.key(trade.priceText);
      if (!candle.levels.has(key)) candle.levels.set(key, emptyLevel());
      addVolume(candle.levels.get(key), trade);
      candle.result = null;
    }

    get(timestamp) {
      const candle = this.candles.get(timestamp);
      if (!candle || candle.result) return candle?.result;
      const levels = [...candle.levels].sort(([a], [b]) => a < b ? -1 : 1).map(([key, volume]) => ({
        key, price: this.bucket.price(key), ...metrics(volume.buy, volume.sell),
        quote: metrics(volume.buyQuote, volume.sellQuote),
      }));
      let buy = 0, sell = 0, buyQuote = 0, sellQuote = 0, poc = levels[0], quotePoc = levels[0];
      for (const level of levels) {
        buy += level.buyVolume;
        sell += level.sellVolume;
        buyQuote += level.quote.buyVolume;
        sellQuote += level.quote.sellVolume;
        if (level.totalVolume > poc.totalVolume) poc = level;
        if (level.quote.totalVolume > quotePoc.quote.totalVolume) quotePoc = level;
      }
      candle.result = { timestamp, open: candle.first.price, close: candle.last.price,
        high: candle.high, low: candle.low, ...metrics(buy, sell),
        quote: metrics(buyQuote, sellQuote), levels, poc: poc.price, quotePoc: quotePoc.price };
      return candle.result;
    }
  }

  // Closed klines provide candle delta, while footprints always use executions.
  function klineDelta(row, quote = false) {
    const rawTotal = row[quote ? 7 : 5], rawBuy = row[quote ? 10 : 9];
    if (typeof rawTotal !== 'string' || !rawTotal || typeof rawBuy !== 'string' || !rawBuy) return null;
    const total = Number(rawTotal), buy = Number(rawBuy);
    return Number.isFinite(total) && buy >= 0 && buy <= total ? metrics(buy, total - buy) : null;
  }

  function cumulativeDelta(points, { anchor = -Infinity, daily = false } = {}) {
    let total = 0, complete = true, session;
    return points.map((point) => {
      if (point.timestamp < anchor) return { ...point, cvd: null, complete: false };
      const day = candleStart(point.timestamp, '1d');
      if (daily && day !== session) { total = 0; complete = true; session = day; }
      if (!point.complete) complete = false;
      if (Number.isFinite(point.delta)) total += point.delta;
      return { ...point, cvd: Number.isFinite(point.delta) ? total : null, complete };
    });
  }

  const api = { STEPS, candleStart, Footprint, klineDelta, cumulativeDelta };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OTFootprint = api;
})(typeof window !== 'undefined' ? window : globalThis);
