(function (root) {
  'use strict';

  class Heatmap {
    constructor(resolution, duration) {
      if (![1, 2, 5, 10, 30, 60].includes(resolution) || ![60, 300, 900].includes(duration)) {
        throw new RangeError('Invalid heatmap interval');
      }
      this.step = resolution * 1000;
      this.duration = duration * 1000;
      this.samples = [];
    }

    collect(timestamp, view) {
      const start = Math.floor(timestamp / this.step) * this.step;
      // Keep the first synchronized observation in each bucket. Never forward-fill a gap.
      if (this.samples.at(-1)?.start === start || view.status !== 'synchronized') return;
      this.samples.push({ start, bids: view.bids.slice(0, 30), asks: view.asks.slice(0, 30) });
      this.prune(timestamp);
    }

    prune(timestamp) {
      const cutoff = timestamp - this.duration;
      const first = this.samples.findIndex((row) => row.start + this.step > cutoff);
      if (first < 0) this.samples.length = 0;
      else if (first) this.samples.splice(0, first);
    }
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { Heatmap };
  else root.OTHeatmap = { Heatmap };
})(typeof window !== 'undefined' ? window : globalThis);
