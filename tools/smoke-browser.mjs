import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Optional test-only dependency. The terminal itself has no browser packages.
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.OPENTICK_PLAYWRIGHT || 'playwright');
const url = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1510, height: 930 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.addInitScript(() => {
    const fillRect = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      if (this.canvas.id === 'chart') {
        if (args[0] === 0 && args[1] === 0 && this.fillStyle === '#0c0e13') {
          window.priceTicks = [];
          window.priceGrid = [];
          window.timeGrid = [];
        }
        if (['#477b70', '#92585f'].includes(this.fillStyle)) window.drewFallbackCandle = true;
      }
      return fillRect.apply(this, args);
    };
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      if (this.canvas.id === 'chart' && this.fillStyle === '#7d8698' && Math.abs(x - (this.canvas.clientWidth - 68)) < 1) {
        window.priceTicks?.push(text);
        window.priceGrid?.push([text, y]);
      }
      if (this.canvas.id === 'chart' && this.fillStyle === '#7d8698' && Math.abs(y - (this.canvas.clientHeight - 12)) < 1) {
        window.timeGrid?.push([text, x]);
      }
      return fillText.call(this, text, x, y, ...rest);
    };
    const pairs = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'XAUUSDT'];
    const prices = ['100.01', '110.01', '120.01', '130.01', '100.02'];
    let sequence = 20;
    window.WebSocket = class {
      constructor(url) {
        this.readyState = 1;
        this.url = url;
        this.subscriptions = new Set();
        setTimeout(() => this.onopen?.(), 0);
        this.timer = setInterval(() => {
          const now = Date.now(), id = ++sequence;
          if (url.includes('aggTrade')) pairs.forEach((s, i) => {
            this.emit({ e: 'aggTrade', s, a: id, T: now, p: prices[i], q: '0.2', m: id % 2 === 0 });
          });
          for (const topic of this.subscriptions) {
            const [pair, stream] = topic.split('@'), s = pair.toUpperCase();
            if (stream === 'depth') {
              const U = (this.depthId || 10) + 1;
              this.depthId = U;
              this.emit({ e: 'depthUpdate', s, U, u: U, pu: U - 1, E: now, b: [], a: [] });
            }
            if (stream === 'trade') this.emit({ e: 'trade', s, t: id, T: now, p: '100.01', q: '0.1', m: false });
          }
        }, 100);
      }
      emit(data) { this.onmessage?.({ data: JSON.stringify({ data }) }); }
      send(text) {
        const { method, params } = JSON.parse(text);
        for (const param of params) {
          if (method === 'SUBSCRIBE') this.subscriptions.add(param);
          else this.subscriptions.delete(param);
        }
      }
      close() { clearInterval(this.timer); }
    };
  });
  const historicalStarts = [], continuations = new Map();
  const pagedStarts = new Set();
  await page.route(/^https:\/\/(?:data-api\.binance\.vision|fapi\.binance\.com)\//, async (route) => {
    const request = new URL(route.request().url());
    const path = request.pathname, now = Date.now();
    let json = [];
    if (path.endsWith('/klines')) {
      const minutes = { '1m': 1, '5m': 5, '15m': 15 }[request.searchParams.get('interval')] || 60;
      const step = minutes * 60000, end = Math.floor(now / step) * step;
      json = Array.from({ length: 60 }, (_, i) => {
        const t = end - (59 - i) * step;
        return [t, '100.00', '101.00', '99.00', '100.10', '12', t + step - 1, '1200', 40, '8', '800'];
      });
    } else if (path.endsWith('/aggTrades')) {
      const params = request.searchParams;
      const trade = (a, T) => ({ a, T, p: '100.01', q: '0.2', m: false });
      if (params.has('startTime')) {
        const start = Number(params.get('startTime')), stop = Number(params.get('endTime')) + 1;
        const base = Math.floor(start / 60000) * 2000;
        historicalStarts.push(start);
        continuations.set(base + 1000, { start, stop });
        json = Array.from({ length: 1000 }, (_, i) => trade(base + i, start));
      } else if (continuations.has(Number(params.get('fromId')))) {
        const from = Number(params.get('fromId'));
        const { start, stop } = continuations.get(from);
        pagedStarts.add(start);
        json = [trade(from, stop - 1), trade(from + 1, stop)];
      } else {
        json = Array.from({ length: 20 }, (_, i) => trade(i + 1, now - (20 - i) * 100));
      }
    } else if (path.endsWith('/depth')) {
      json = { lastUpdateId: 10, bids: [['100', '5']], asks: [['101', '6']] };
    } else if (path.endsWith('/openInterest')) {
      json = { openInterest: '110', time: now };
    } else if (path.endsWith('/premiumIndex')) {
      json = { markPrice: '100.1', lastFundingRate: '0.001', nextFundingTime: now + 3600000 };
    }
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json });
  });

  await page.goto(new URL('?data=binance-spot', url).href);
  await page.waitForFunction(() => document.querySelector('#mode').textContent === 'LIVE · BINANCE SPOT');
  await page.locator('#makerX').click();
  await page.locator('[data-tf="1m"]').click();
  await page.evaluate(() => {
    window.renderedFootprintVolumes = {};
    const original = OTFlowRender.footprint;
    OTFlowRender.footprint = (ctx, bar, ...args) => {
      window.renderedFootprintVolumes[bar.timestamp] = bar.totalVolume;
      original(ctx, bar, ...args);
    };
  });
  await page.locator('#flowBtn').click();
  const chartMode = page.locator('[data-flow="mode"]:checked');
  for (const mode of ['Sell × buy', 'Delta', 'Volume']) await page.locator('#flowPage-chart').getByText(mode, { exact: true }).click();
  assert.equal(await page.locator('[data-flow="body"]').isChecked(), false);
  await page.waitForFunction(() => window.drewFallbackCandle);
  await page.getByRole('tab', { name: 'Chart', exact: true }).press('ArrowRight');
  assert.equal(await page.getByRole('tab', { name: 'Analytics' }).getAttribute('aria-selected'), 'true');
  await page.locator('[data-flow="cvd"]').check();
  await page.locator('[data-flow="profile"]').selectOption('fixed');
  assert.ok(await page.locator('[data-flow="rangeStart"]').isVisible());
  await page.locator('[data-flow="profile"]').selectOption('off');
  assert.equal(await page.locator('[data-flow="rangeStart"]').isVisible(), false);
  await page.getByRole('tab', { name: 'Liquidity' }).click();
  await page.locator('[data-flow="heat"]').check();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#flowMenu').isVisible(), false);
  assert.equal(await page.locator('#flowBtn').getAttribute('aria-expanded'), 'false');
  assert.ok(await page.locator('#flowBtn').evaluate((button) => document.activeElement === button));
  await page.waitForFunction(() => Object.values(window.renderedFootprintVolumes).some((volume) => Math.abs(volume - 200.2) < 1e-6));
  const recentBar = await page.evaluate(() => Math.max(...Object.entries(window.renderedFootprintVolumes)
    .filter(([, volume]) => Math.abs(volume - 200.2) < 1e-6).map(([time]) => +time)));
  assert.ok(pagedStarts.has(recentBar), 'initial footprint loaded multiple pages');
  const beforePan = historicalStarts.length;
  const viewport = await page.locator('#chart').boundingBox();
  await page.mouse.move(viewport.x + 100, viewport.y + 130);
  await page.mouse.wheel(-850, 0);
  await page.waitForFunction((time) => Object.entries(window.renderedFootprintVolumes).some(([ts, volume]) =>
    +ts < time - 5 * 60000 && Math.abs(volume - 200.2) < 1e-6), recentBar);
  assert.ok(historicalStarts.slice(beforePan).some((time) => time < recentBar - 5 * 60000), 'pan requests older visible candles');
  await page.waitForFunction(() => window.priceTicks?.length > 1);
  const axes = await page.locator('#chart').boundingBox();
  const x = axes.x + axes.width - 25, y = axes.y + 110;
  const before = await page.evaluate(() => window.priceTicks.join('|'));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 140, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction((ticks) => window.priceTicks.join('|') !== ticks
    && document.querySelector('#priceAuto').getAttribute('aria-pressed') === 'false', before);
  await page.mouse.dblclick(x, y);
  await page.waitForFunction(() => document.querySelector('#priceAuto').getAttribute('aria-pressed') === 'true');
  await page.mouse.wheel(0, -200);
  await page.waitForFunction(() => document.querySelector('#priceAuto').getAttribute('aria-pressed') === 'false');
  await page.locator('#priceAuto').click();
  await page.waitForFunction(() => document.querySelector('#priceAuto').getAttribute('aria-pressed') === 'true');
  const marketPanel = page.locator('#marketPanel');
  const initialWidth = (await marketPanel.boundingBox()).width;
  const separator = await page.locator('#marketSplit').boundingBox();
  const splitX = separator.x + separator.width / 2, splitY = separator.y + separator.height / 2;
  await page.mouse.move(splitX, splitY);
  await page.mouse.down();
  await page.mouse.move(splitX - 100, splitY, { steps: 4 });
  await page.mouse.up();
  assert.ok((await marketPanel.boundingBox()).width >= initialWidth + 95);
  const accountPanel = page.locator('#accountPanel');
  const initialHeight = (await accountPanel.boundingBox()).height;
  const accountSplit = await page.locator('#accountSplit').boundingBox();
  const splitBottomX = accountSplit.x + accountSplit.width / 2;
  const splitBottomY = accountSplit.y + accountSplit.height / 2;
  await page.mouse.move(splitBottomX, splitBottomY);
  await page.mouse.down();
  await page.mouse.move(splitBottomX, splitBottomY - 55, { steps: 4 });
  await page.mouse.up();
  assert.ok((await accountPanel.boundingBox()).height >= initialHeight + 50);
  const resizedChart = await page.locator('#chart').boundingBox();
  assert.ok(resizedChart.height < axes.height, 'the chart is shorter after the panel is resized');
  await page.mouse.move(resizedChart.x + resizedChart.width - 24, resizedChart.y + 130);
  await page.mouse.wheel(0, -150);
  await page.waitForFunction(() => document.querySelector('#priceAuto').getAttribute('aria-pressed') === 'false');
  const { priceGrid, timeGrid } = await page.evaluate(() => ({ priceGrid: window.priceGrid, timeGrid: window.timeGrid }));
  const dragX = resizedChart.x + 280, dragY = resizedChart.y + 150;
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX + 115, dragY + 38, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(({ prices, times }) => {
    const moved = (before, after, delta) => before.some(([label, oldPosition]) =>
      after.some(([text, position]) => text === label && Math.abs(position - oldPosition - delta) <= 2));
    return moved(prices, window.priceGrid, 38) && moved(times, window.timeGrid, 115);
  }, { prices: priceGrid, times: timeGrid });
  assert.equal(await page.locator('#priceAuto').getAttribute('aria-pressed'), 'false', 'panning keeps the manual zoom');
  await page.locator('#priceAuto').click();
  await page.waitForFunction(() => document.querySelector('#priceAuto').getAttribute('aria-pressed') === 'true');
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX + 80, dragY, { steps: 3 });
  await page.mouse.up();
  assert.equal(await page.locator('#priceAuto').getAttribute('aria-pressed'), 'true', 'horizontal-only dragging keeps autoscale');
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX, dragY - 38, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('#priceAuto').getAttribute('aria-pressed') === 'false');
  await page.locator('#priceAuto').click();
  await page.waitForFunction(() => document.querySelector('#priceAuto').getAttribute('aria-pressed') === 'true');
  await page.locator('#tkSubmit').click();
  await page.locator('#chartRisk').waitFor({ state: 'visible' });
  const id = await page.locator('#riskPosition').inputValue();
  const sl = page.locator('#sl' + id), tp = page.locator('#tp' + id);
  const clickPrice = async (price) => {
    const priceY = await page.evaluate((value) => {
      const [[a, y0], [b, y1]] = window.priceGrid;
      const first = +a.replaceAll(',', ''), second = +b.replaceAll(',', '');
      return document.querySelector('#chart').getBoundingClientRect().top + y0 + (value - first) * (y1 - y0) / (second - first);
    }, price);
    await page.mouse.click(resizedChart.x + 230, priceY);
  };
  const waitForPrice = async (selector, price) => page.waitForFunction(
    ({ selector, price }) => Math.abs(+document.querySelector(selector)?.value - price) <= 0.02, { selector, price });
  await page.locator('#pickSl').click();
  await clickPrice(100.5);
  await page.waitForFunction(() => document.querySelector('#riskHint').textContent.includes('below the mark'));
  assert.equal(await sl.inputValue(), '');
  assert.equal(await page.locator('#pickSl').getAttribute('aria-pressed'), 'true');
  await clickPrice(99.5);
  await waitForPrice('#sl' + id, 99.5);
  await page.locator('#pickTp').click();
  await clickPrice(100.5);
  await waitForPrice('#tp' + id, 100.5);
  const previousSl = +(await sl.inputValue()), previousTp = await tp.inputValue();
  const handle = await page.locator('#dragSl').boundingBox();
  assert.ok(handle);
  const stopX = handle.x + handle.width / 2, stopY = handle.y + handle.height / 2;
  await page.mouse.move(stopX, stopY);
  await page.mouse.down();
  await page.mouse.move(stopX, stopY + 28, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction(({ id, earlier }) => +document.querySelector('#sl' + id).value < earlier - 0.02,
    { id, earlier: previousSl });
  assert.equal(await tp.inputValue(), previousTp);
  await page.locator('#pickTp').click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#pickTp').getAttribute('aria-pressed') === 'false');
  assert.equal(await tp.inputValue(), previousTp);
  await page.locator('#tkSell').click();
  await page.locator('#tkSubmit').click();
  const short = page.locator('#riskPosition option').filter({ hasText: 'SHORT' });
  await short.waitFor({ state: 'attached' });
  const shortId = await short.getAttribute('value');
  await page.locator('#riskPosition').selectOption(shortId);
  await page.locator('#pickSl').click();
  await clickPrice(100.5);
  await waitForPrice('#sl' + shortId, 100.5);
  await page.locator('#pickTp').click();
  await clickPrice(99.5);
  await waitForPrice('#tp' + shortId, 99.5);
  assert.equal(await tp.inputValue(), previousTp, 'editing the short preserves the long position');
  await page.locator('#sideTabs [data-p="domPane"]').click();
  await page.waitForFunction(() => document.querySelector('#dom').textContent.includes('Spread'));
  await page.locator('#tapeTab').click();
  await page.locator('#tapeRows .tape-grid').first().waitFor();
  await page.locator('#tapeRaw').check();
  await page.locator('#tapeRows .tape-grid').first().waitFor();
  await page.locator('#tapePause').click();
  const frozen = await page.locator('#tapeRows').textContent();
  await page.waitForTimeout(600);
  assert.equal(await page.locator('#tapeRows').textContent(), frozen);
  await page.locator('#symBtn').click();
  await page.locator('#symMenu [data-id="2"]').click();
  await page.waitForFunction(() => document.querySelector('#symName').textContent === 'ETHUSDT');
  await page.locator('[data-tf="5m"]').click();
  await page.locator('#replayBtn').click();
  const chart = await page.locator('#chart').boundingBox();
  await page.mouse.click(chart.x + chart.width / 2, chart.y + 100);
  await page.waitForFunction(() => document.querySelector('#replayBar').classList.contains('open'));
  await page.locator('#marketMode').selectOption('binance-futures');
  await page.waitForFunction(() => document.querySelector('#mode').textContent === 'LIVE · BINANCE USD-M');
  await page.locator('#symBtn').click();
  await page.locator('#symMenu [data-id="5"]').getByText('Gold perpetual').click();
  await page.waitForFunction(() => document.querySelector('#symName').textContent === 'XAUUSDT');
  await page.locator('#futuresTab').click();
  await page.waitForFunction(() => document.querySelector('#futuresMetrics').textContent.includes('110'));
  assert.equal(await page.locator('#tapeRawLabel').isVisible(), false);
  await page.locator('#marketMode').selectOption('binance-spot');
  await page.waitForFunction(() => document.querySelector('#mode').textContent === 'LIVE · BINANCE SPOT');
  assert.ok((await marketPanel.boundingBox()).width >= initialWidth + 95);
  assert.ok((await accountPanel.boundingBox()).height >= initialHeight + 11);
  await page.locator('#flowBtn').click();
  assert.equal(await chartMode.inputValue(), 'volume');
  await page.getByRole('tab', { name: 'Liquidity' }).click();
  assert.equal(await page.locator('[data-flow="heat"]').isChecked(), true);
  await page.getByRole('tab', { name: 'History' }).click();
  assert.ok(await page.getByRole('button', { name: 'Load earlier executions' }).isVisible());
  await page.setViewportSize({ width: 390, height: 680 });
  await page.waitForFunction(() => document.querySelector('#flowMenu').getBoundingClientRect().right <= innerWidth);
  const popover = await page.locator('#flowMenu').boundingBox();
  assert.ok(popover.x >= 0 && popover.x + popover.width <= 390 && popover.y + popover.height <= 680);
  await page.keyboard.press('Escape');
  await page.locator('#marketMode').selectOption('simulated');
  await page.waitForFunction(() => document.querySelector('#mode').textContent === 'DEMO · SIMULATED DATA');
  assert.equal(await page.locator('#flowControls').isVisible(), false);
  assert.equal(await page.locator('#tapeTab').isVisible(), false);
  assert.deepEqual(errors, []);
  console.log('Browser smoke passed: chart SL/TP, XAUUSDT, pan, paginated footprint history, depth, tape, replay and persisted settings');
} finally { await browser.close(); }
