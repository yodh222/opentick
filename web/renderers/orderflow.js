(function (root) {
  'use strict';

  function footprint(ctx, bar, x, width, yOf, step, settings) {
    if (!bar) return;
    const height = Math.abs(yOf(step) - yOf(0));
    const half = width * 0.46, showText = settings.labels && width >= 65 && height >= 13;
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
      if (settings.poc && level.price === bar.poc) {
        ctx.strokeStyle = '#eab660';
        ctx.strokeRect(x - half, y, half * 2, h);
      }
    }
    ctx.restore();
  }

  function indicator(ctx, points, pane, xOf, width, barWidth, kind) {
    const key = kind === 'cvd' ? 'cvd' : 'delta';
    const values = points.map((point) => point?.[key]).filter(Number.isFinite);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, pane.y, width, pane.h);
    ctx.clip();
    const label = points.at(-1);
    ctx.fillStyle = '#a3acbd';
    ctx.font = '11px monospace';
    ctx.textBaseline = 'top';
    const status = !values.length ? ' · no coverage' : label?.complete ? '' : ' · partial';
    ctx.fillText((kind === 'cvd' ? 'CVD' : 'Executed volume delta') + status, 10, pane.y + 4);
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

  root.OTFlowRender = { footprint, indicator };
})(window);
