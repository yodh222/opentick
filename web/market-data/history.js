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

  if (typeof module !== 'undefined' && module.exports) module.exports = { pageTrades };
  else root.OTHistory = { pageTrades };
})(typeof window !== 'undefined' ? window : globalThis);
