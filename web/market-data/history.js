(function (root) {
  'use strict';

  async function pageTrades(fetchPage, accept, { fromId, toId, pages = 1 } = {}) {
    let cursor = fromId, added = 0;
    for (let index = 0; index < pages; index++) {
      const limit = toId == null ? 1000 : Math.min(1000, toId - cursor + 1);
      if (limit < 1) break;
      const batch = await fetchPage(cursor, limit);
      if (!Array.isArray(batch) || batch.length > limit) throw new Error('Invalid Binance trade page');
      let next = cursor;
      for (const row of batch) {
        if (!Number.isSafeInteger(row?.a) || (cursor != null && row.a < cursor)
            || (toId != null && row.a > toId)) continue;
        if (accept(row)) added++;
        next = Math.max(next ?? 0, row.a + 1);
      }
      if (next === cursor || batch.length < limit || cursor == null) break;
      cursor = next;
    }
    return added;
  }

  const PAGE_SIZE = 1000;
  const MAX_CANDLE_PAGES = 12;
  const MAX_QUERY_SPAN = 3600000;

  class CandleTradeHistory {
    constructor(market, start, end) {
      this.market = market;
      this.start = start;
      this.end = end;
      this.nextStart = start;
      this.nextId = null;
      this.trades = new Map();
      this.pages = 0;
      this.status = 'pending';
    }

    async load(fetchPage, normalize) {
      if (this.status !== 'pending') return [];
      const byTime = this.nextId == null;
      const end = Math.min(this.end, this.nextStart + MAX_QUERY_SPAN);
      const bounds = byTime ? { startTime: this.nextStart, endTime: end - 1 } : { fromId: this.nextId };
      const batch = await fetchPage({ limit: PAGE_SIZE, ...bounds });
      if (!Array.isArray(batch) || batch.length > PAGE_SIZE) throw new Error('Invalid Binance trade page');

      let lastId = (this.nextId ?? 0) - 1, crossedEnd = false;
      const added = [];
      for (const row of batch) {
        if (!Number.isSafeInteger(row?.a) || row.a < 0 || !Number.isSafeInteger(row.T)) {
          this.incomplete = true;
          continue;
        }
        if (!byTime && row.a < this.nextId) continue;
        if (lastId >= 0 && row.a > lastId + 1) this.incomplete = true;
        if (row.T >= this.end) { crossedEnd = true; break; }
        lastId = Math.max(lastId, row.a);
        if (row.T < this.start || this.trades.has(row.a)) continue;
        const trade = normalize(row);
        if (!trade) { this.incomplete = true; continue; }
        this.trades.set(trade.tradeId, trade);
        added.push(trade);
      }

      this.pages++;
      if (crossedEnd || (byTime && batch.length < PAGE_SIZE && end === this.end)) {
        this.status = this.incomplete ? 'partial' : 'complete';
      } else if (this.pages >= MAX_CANDLE_PAGES || (!byTime && batch.length < PAGE_SIZE)) {
        this.status = 'partial';
      } else if (batch.length === PAGE_SIZE && lastId >= (this.nextId ?? 0)) {
        this.nextId = lastId + 1;
      } else if (byTime && batch.length < PAGE_SIZE) {
        this.nextStart = end;
      } else {
        this.status = 'partial';
      }
      return added;
    }
  }

  const api = { pageTrades, CandleTradeHistory };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OTHistory = api;
})(typeof window !== 'undefined' ? window : globalThis);
