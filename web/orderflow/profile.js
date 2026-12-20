(function (root) {
  'use strict';

  function imbalance(levels, { ratio = 3, minimum = 0, stack = 3, zero = false, quote = false } = {}) {
    const indexed = new Map(levels.map((level) => [level.key, quote ? level.quote : level]));
    const compare = (value, other) => value > 0 && value >= minimum
      && (other > 0 ? value >= ratio * other : zero);
    const flags = new Map(levels.map(({ key }) => {
      const v = indexed.get(key);
      return [key, { buy: compare(v.buyVolume, indexed.get(key - 1n)?.sellVolume || 0),
        sell: compare(v.sellVolume, indexed.get(key + 1n)?.buyVolume || 0) }];
    }));
    for (const side of ['buy', 'sell']) {
      let run = [], previous;
      for (const { key } of levels) {
        if (!flags.get(key)[side] || previous === undefined || key !== previous + 1n) run = [];
        if (flags.get(key)[side]) {
          run.push(key);
          if (run.length === stack) for (const member of run) flags.get(member)[side + 'Stack'] = true;
          else if (run.length > stack) flags.get(key)[side + 'Stack'] = true;
        }
        previous = key;
      }
    }
    return flags;
  }

  function volumeProfile(candles, { valueArea = 70, quote = false } = {}) {
    const indexed = new Map();
    for (const candle of candles) {
      if (!candle) continue;
      for (const level of candle.levels) {
        if (!indexed.has(level.key)) indexed.set(level.key, { key: level.key, price: level.price, buy: 0, sell: 0 });
        const row = indexed.get(level.key), volume = quote ? level.quote : level;
        row.buy += volume.buyVolume;
        row.sell += volume.sellVolume;
      }
    }
    const levels = [...indexed.values()].sort((a, b) => a.key < b.key ? -1 : 1);
    if (!levels.length) return null;
    let total = 0, peak = 0;
    levels.forEach((level, i) => {
      level.total = level.buy + level.sell;
      level.delta = level.buy - level.sell;
      total += level.total;
      if (level.total > levels[peak].total) peak = i;
    });
    let low = peak, high = peak, included = levels[peak].total;
    const target = total * Math.max(1, Math.min(100, valueArea)) / 100;
    while (included < target && (low > 0 || high < levels.length - 1)) {
      const lower = levels[low - 1], upper = levels[high + 1];
      // Compare immediate neighboring rows. Skip empty runs in one step when
      // both neighbors are empty. Equal volumes expand toward the lower price.
      const bid = lower?.key === levels[low].key - 1n ? lower.total : 0;
      const ask = upper?.key === levels[high].key + 1n ? upper.total : 0;
      if (lower && (!upper || bid >= ask)) included += levels[--low].total;
      else included += levels[++high].total;
    }
    return { levels, total, included, poc: levels[peak].price, val: levels[low].price, vah: levels[high].price };
  }

  const api = { imbalance, volumeProfile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OTProfile = api;
})(typeof window !== 'undefined' ? window : globalThis);
