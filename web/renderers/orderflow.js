(function (root) {
  'use strict';

  function footprint(ctx, bar, x, width, yOf, step, settings, marks) {
    if (!bar) return;
    const height = Math.abs(yOf(step) - yOf(0));
    const half = width * 0.46;
    const showText = settings.labels && width >= settings.labelWidth && height >= settings.labelHeight;
    const max = Math.max(...bar.levels.map((level) => (settings.quote ? level.quote : level).totalVolume), 1e-15);
    const compact = settings.compact;
    const number = (v) => compact && Math.abs(v) >= 1000 ? `${+(v / 1000).toPrecision(3)}k`
      : compact ? String(+v.toPrecision(3)) : String(+v.toFixed(12));
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '10px monospace';
    const fill = (left, top, w, h, color, v, label) => {
      ctx.globalAlpha = 0.13 + 0.77 * Math.sqrt(Math.abs(v) / max);
      ctx.fillStyle = color;
      ctx.fillRect(left, top, w, h);
      ctx.globalAlpha = 1;
      if (showText && label) {
        ctx.fillStyle = '#f0f3fa';
        ctx.fillText(label, left + w / 2, top + h / 2, Math.max(1, w - 3));
      }
    };
    for (const level of bar.levels) {
      const y = yOf(level.price + step), h = Math.max(1, height - 1);
      if (y + h < 0 || y > (settings.plotHeight || ctx.canvas.clientHeight)) continue;
      const volume = settings.quote ? level.quote : level;
      if (settings.mode === 'bidask') {
        fill(x - half, y, half, h, settings.sell, volume.sellVolume, showText && number(volume.sellVolume));
        fill(x, y, half, h, settings.buy, volume.buyVolume, showText && number(volume.buyVolume));
      } else {
        const v = settings.mode === 'delta' ? volume.delta : volume.totalVolume;
        const color = settings.mode === 'volume' || v === 0 ? settings.neutral : v > 0 ? settings.positive : settings.negative;
        const label = showText && (settings.mode === 'delta' && v > 0 ? '+' : '') + number(v);
        fill(x - half, y, half * 2, h, color, v, label);
      }
      if (settings.poc && level.price === (settings.quote ? bar.quotePoc : bar.poc)) {
        ctx.strokeStyle = '#eab660';
        ctx.strokeRect(x - half, y, half * 2, h);
      }
      const mark = marks?.get(level.key);
      if (mark) {
        if ((settings.imbalance && mark.sell) || (settings.stacks && mark.sellStack)) {
          ctx.fillStyle = settings.sell;
          ctx.fillRect(x - half, y, settings.stacks && mark.sellStack ? 4 : 2, h);
        }
        if ((settings.imbalance && mark.buy) || (settings.stacks && mark.buyStack)) {
          ctx.fillStyle = settings.buy;
          const markWidth = settings.stacks && mark.buyStack ? 4 : 2;
          ctx.fillRect(x + half - markWidth, y, markWidth, h);
        }
      }
    }
    ctx.restore();
  }

  function profile(ctx, data, width, yOf, step, priceLabel) {
    if (!data) return;
    const max = Math.max(...data.levels.map((level) => level.total));
    if (!max) return;
    const span = Math.min(115, width * 0.19);
    ctx.save();
    for (const level of data.levels) {
      const y = yOf(level.price + step), height = Math.max(1, yOf(level.price) - y);
      const buy = level.buy / max * span, sell = level.sell / max * span;
      const area = level.price >= data.val && level.price <= data.vah;
      ctx.fillStyle = area ? '#16c78470' : '#16c78430';
      ctx.fillRect(width - buy, y, buy, height);
      ctx.fillStyle = area ? '#ea394370' : '#ea394330';
      ctx.fillRect(width - buy - sell, y, sell, height);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.font = '10px monospace';
    for (const [label, price, color] of [['POC', data.poc, '#eab660'], ['VAL', data.val, '#7299db'], ['VAH', data.vah, '#7299db']]) {
      const y = yOf(price);
      ctx.fillStyle = color;
      ctx.fillRect(width - span - 20, y, span + 20, 1);
      ctx.fillText(`${label} ${priceLabel(price)}`, width - 4, y);
    }
    ctx.restore();
  }

  function heatmap(ctx, history, { step, min, opacity, palette, x, y, width }) {
    const colors = palette === 'warm' ? ['#edc662', '#df684e'] : ['#34bfa3', '#a183ef'];
    ctx.save();
    for (const sample of history.samples) {
      const left = x(sample.start), right = x(sample.start + history.step);
      if (right < 0 || left > width) continue;
      const bucketed = [sample.bids, sample.asks].map((side) => {
        const rows = new Map();
        for (const { p, s } of side) {
          const key = Math.floor(p / step + 1e-9);
          rows.set(key, (rows.get(key) || 0) + s);
        }
        return rows;
      });
      let max = 0;
      for (const rows of bucketed) for (const size of rows.values()) max = Math.max(max, size);
      if (!max) continue;
      bucketed.forEach((rows, side) => {
        ctx.fillStyle = colors[side];
        for (const [key, size] of rows) {
          if (size < min) continue;
          ctx.globalAlpha = opacity * Math.log1p(size) / Math.log1p(max);
          const top = y((key + 1) * step);
          ctx.fillRect(left, top, Math.max(1, right - left), Math.max(1, y(key * step) - top));
        }
      });
    }
    ctx.restore();
  }

  function indicator(ctx, points, pane, xOf, width, barWidth, kind, options) {
    const key = kind === 'cvd' ? 'cvd' : 'delta';
    const values = points.map((point) => point?.[key]).filter(Number.isFinite);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, pane.y, width, pane.h);
    ctx.clip();
    const label = points[options.legendIndex] || points.at(-1);
    ctx.fillStyle = '#a3acbd';
    ctx.font = '11px monospace';
    ctx.textBaseline = 'top';
    const status = !values.length ? ' · no coverage' : label?.complete ? '' : ' · partial';
    const value = Number.isFinite(label?.[key]) ? ` ${+label[key].toPrecision(6)} ${options.unit}` : '';
    ctx.fillText((kind === 'cvd' ? `CVD · ${options.baseline}` : 'Executed volume delta') + value + status, 10, pane.y + 4, width - 20);
    if (!values.length) { ctx.restore(); return; }
    const min = kind === 'cvd' ? Math.min(...values) : -Math.max(...values.map(Math.abs));
    const max = kind === 'cvd' ? Math.max(...values) : -min;
    const y = (v) => pane.y + 20 + (max - v) / (max - min || 1) * Math.max(1, pane.h - 25);
    let previous = null;
    points.forEach((point, i) => {
      const value = point?.[key], x = xOf(i);
      if (!Number.isFinite(value)) { previous = null; return; }
      if (kind === 'cvd') {
        ctx.strokeStyle = point.complete ? '#60a5fa' : '#c29358';
        ctx.setLineDash(point.complete ? [] : [3, 3]);
        ctx.beginPath();
        ctx.moveTo(previous?.x ?? x - 1, previous?.y ?? y(value));
        ctx.lineTo(x, y(value));
        ctx.stroke();
        previous = { x, y: y(value) };
      } else {
        ctx.fillStyle = value >= 0 ? '#16c784' : '#ea3943';
        ctx.globalAlpha = point.complete ? 0.9 : 0.4;
        ctx.fillRect(x - barWidth / 2, Math.min(y(0), y(value)), barWidth, Math.max(1, Math.abs(y(value) - y(0))));
      }
    });
    ctx.restore();
  }

  root.OTFlowRender = { footprint, indicator, profile, heatmap };
})(window);
