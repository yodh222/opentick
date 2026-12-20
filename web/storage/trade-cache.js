(function (root) {
  'use strict';

  const RETENTION_MS = 24 * 60 * 60 * 1000;
  const LIMIT = 5000;

  class TradeCache {
    constructor(indexedDB) {
      this.db = new Promise((resolve) => {
        if (!indexedDB) return resolve(null);
        const request = indexedDB.open('opentick-executions', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('markets');
        request.onsuccess = () => resolve(request.result);
        request.onerror = request.onblocked = () => resolve(null);
      }).catch(() => null);
    }

    async read(market) {
      try {
        const db = await this.db;
        if (!db) return [];
        const request = db.transaction('markets').objectStore('markets').get(market);
        return await new Promise((resolve, reject) => {
          request.onsuccess = () => resolve((request.result || []).filter((row) => row.T >= Date.now() - RETENTION_MS));
          request.onerror = () => reject(request.error);
        });
      } catch (_) { return []; }
    }

    async write(market, trades) {
      try {
        const db = await this.db;
        if (!db) return;
        const rows = trades.slice(-LIMIT).filter((trade) => trade.timestamp >= Date.now() - RETENTION_MS)
          .map((trade) => ({ a: trade.tradeId, T: trade.timestamp, p: trade.priceText,
            q: trade.quantityText, m: trade.isBuyerMaker }));
        await new Promise((resolve, reject) => {
          const tx = db.transaction('markets', 'readwrite');
          const store = tx.objectStore('markets');
          // Merge concurrent tab writes before trimming so an older tab cannot
          // replace the retained tail with a stale snapshot.
          const request = store.get(market);
          request.onsuccess = () => {
            const merged = new Map([...(request.result || []), ...rows].map((row) => [row.a, row]));
            const keep = [...merged.values()].filter((row) => row.T >= Date.now() - RETENTION_MS)
              .sort((a, b) => a.a - b.a).slice(-LIMIT);
            store.put(keep, market);
          };
          tx.oncomplete = resolve;
          tx.onabort = tx.onerror = () => reject(tx.error);
        });
      } catch (_) { /* Browser storage is optional. */ }
    }
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { TradeCache };
  else root.OTTradeCache = { TradeCache };
})(typeof window !== 'undefined' ? window : globalThis);
