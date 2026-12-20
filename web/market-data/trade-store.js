(function (root) {
  'use strict';

  class TradeStore {
    constructor(marketId, limit = 50000) {
      this.marketId = marketId;
      this.limit = limit;
      this.rows = new Map();
      this.floor = -1;
      this.latest = null;
      this.revision = 0;
      this.snapshot = null;
    }

    add(trade) {
      if (!trade || trade.marketId !== this.marketId || trade.tradeId <= this.floor
          || this.rows.has(trade.tradeId)) return false;
      this.rows.set(trade.tradeId, trade);
      if (!this.latest || trade.tradeId > this.latest.tradeId) this.latest = trade;
      if (this.rows.size > this.limit + Math.max(1, Math.floor(this.limit / 10))) this.trim();
      this.revision++;
      return true;
    }

    trim() {
      const ids = [...this.rows.keys()].sort((a, b) => a - b);
      for (let i = 0; i < ids.length - this.limit; i++) {
        this.floor = ids[i];
        this.rows.delete(ids[i]);
      }
    }

    read() {
      if (this.snapshot?.revision === this.revision) return this.snapshot;
      const trades = [...this.rows.values()].sort((a, b) => a.tradeId - b.tradeId);
      const gaps = [];
      for (let i = 1; i < trades.length; i++) {
        const a = trades[i - 1], b = trades[i];
        if (a.tradeId + 1 !== b.tradeId) {
          gaps.push({ fromId: a.tradeId + 1, toId: b.tradeId - 1,
            start: Math.min(a.timestamp, b.timestamp), end: Math.max(a.timestamp, b.timestamp) });
        }
      }
      this.snapshot = { revision: this.revision, trades, gaps,
        start: trades[0]?.timestamp, end: this.latest?.timestamp };
      return this.snapshot;
    }
  }

  const api = { TradeStore };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OTTradeStore = api;
})(typeof window !== 'undefined' ? window : globalThis);
