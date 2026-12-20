(function (root) {
  'use strict';

  const id = (value) => Number.isSafeInteger(value) && value >= 0;
  const decimal = /^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/;

  function levels(rows) {
    return Array.isArray(rows) && rows.length <= 5000 && rows.every((row) =>
      Array.isArray(row) && row.length >= 2 && typeof row[0] === 'string' && typeof row[1] === 'string'
      && row[0].length <= 26 && row[1].length <= 26 && decimal.test(row[0]) && +row[0] > 0 && decimal.test(row[1]));
  }

  function apply(side, rows) {
    for (const [price, quantity] of rows) {
      const key = +price, size = +quantity;
      if (size === 0) side.delete(key);
      else side.set(key, size);
    }
  }

  class OrderBook {
    constructor(type, snapshot) {
      this.type = type;
      this.snapshot = snapshot;
      this.reset();
    }

    reset() {
      this.generation = (this.generation || 0) + 1;
      this.bids = new Map(); this.asks = new Map();
      this.queue = []; this.last = null;
      this.valid = false; this.pending = false;
      this.retryAt = 0;
    }

    update(event) {
      if (!id(event.U) || !id(event.u) || event.U > event.u || !levels(event.b) || !levels(event.a)
          || (this.type === 'usdm' && !id(event.pu))) {
        this.reset();
        return;
      }
      if (this.last !== null && this.append(event)) return;
      if (this.last !== null || this.queue.length >= 512) this.reset();
      this.queue.push(event);
      if (!this.pending && Date.now() >= this.retryAt) this.load();
    }

    append(event) {
      const future = this.type === 'usdm';
      if (event.u < this.last || (event.u === this.last && (!future || this.valid))) return true;
      const contiguous = future ? this.valid ? event.pu === this.last : event.U <= this.last && event.u >= this.last
        : event.U <= this.last + 1;
      if (!contiguous) return false;
      apply(this.bids, event.b);
      apply(this.asks, event.a);
      // Re-snapshot a drifting book rather than silently evict near-side levels.
      if (this.bids.size > 5000 || this.asks.size > 5000) return false;
      this.last = event.u;
      this.valid = true;
      this.timestamp = Number.isSafeInteger(event.E) ? event.E : Date.now();
      return true;
    }

    async load() {
      const generation = this.generation;
      this.pending = true;
      try {
        const data = await this.snapshot();
        if (generation !== this.generation) return;
        if (!id(data.lastUpdateId) || !levels(data.bids) || !levels(data.asks)) throw new Error('Invalid depth snapshot');
        this.last = data.lastUpdateId;
        apply(this.bids, data.bids);
        apply(this.asks, data.asks);
        for (const event of this.queue) if (!this.append(event)) throw new Error('Depth gap');
        this.queue = [];
      } catch (_) {
        if (generation === this.generation) {
          const newest = this.queue.at(-1);
          this.reset();
          if (newest) this.queue.push(newest);
          this.retryAt = Date.now() + 1500;
        }
      } finally {
        if (generation === this.generation) this.pending = false;
      }
    }

    view(want) {
      if (!this.valid) return { status: 'synchronizing', bids: [], asks: [], spread: 0, imbalance: 0 };
      const side = (rows, sign) => {
        let c = 0;
        return [...rows].sort(([a], [b]) => (a - b) * sign).slice(0, want)
          .map(([p, s]) => ({ p, s, c: (c += s) }));
      };
      const bids = side(this.bids, -1), asks = side(this.asks, 1);
      const bid = bids[0]?.p, ask = asks[0]?.p;
      const cb = bids.at(-1)?.c || 0, ca = asks.at(-1)?.c || 0;
      return { status: 'synchronized', timestamp: this.timestamp, bids, asks, bid, ask,
        spread: bid && ask ? ask - bid : 0, imbalance: cb + ca ? (cb - ca) / (cb + ca) : 0 };
    }
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { OrderBook };
  else root.OTBook = { OrderBook };
})(typeof window !== 'undefined' ? window : globalThis);
