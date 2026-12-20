# Order flow validation

Run these commands from the repository root with Node.js 22+ and Python 3.

```powershell
node web/engine.test.mjs
node --test web/tests/*.test.mjs
python tools/build_html.py
git diff --exit-code -- docs/index.html crates/server/src/assets/terminal.html
```

CI runs the engine, deterministic order-flow tests and generated-page check. The inherited 16 tests include the paper account, price alerts, replay and the remote API. The 15 new cases exercise normalization, aggressor side, identity and retention, UTC and tick precision, volume conservation, delta, CVD gaps and resets, pagination, profiles, imbalance, order book synchronization and market separation, heatmap retention, and the futures payloads.

## Browser and real exchange checks

Use the development server and optionally install Playwright in a temporary directory. Example for PowerShell:

```powershell
node tools/dev-server.mjs 8080 --data=binance-spot
# In a second shell
$verifyDir = Join-Path $env:TEMP 'opentick-browser-test'
npm install --prefix $verifyDir --no-audit --no-fund playwright
$env:OPENTICK_PLAYWRIGHT = Join-Path $verifyDir 'node_modules/playwright'
node (Join-Path $env:OPENTICK_PLAYWRIGHT 'cli.js') install chromium
node tools/smoke-browser.mjs http://127.0.0.1:8080
node tools/smoke-binance.mjs
```

The browser smoke test mocks the exchange, then switches chart modes, checks depth and tape controls, changes symbol and timeframe, starts replay, selects a different mode, reloads settings, and checks for page exceptions. The live smoke script contacts both markets by default. Pass `spot` or `usdm` to select one. It verifies live BTCUSDT aggregate trades and buy/sell classification, aggregate REST history, a computed footprint, synchronized DOM, and USD-M mark price, funding and current OI. A live run returned 24 open interest history points. It observed zero liquidation events during the short check, so liquidation handling was verified with fixtures.

A separate Chromium session used actual Spot and USD-M data to exercise pan, zoom, timeframe and symbol switching, synchronized DOM, aggregate and raw Spot Tape, account display, Futures, simulation labels and settings restoration. It reported zero page exceptions. On this machine the WSL2 native build could not start Ubuntu, so native execution remains unverified.

## Performance sample

Windows, Intel Core i7-12700H, Node 26.15.0 and headless Chromium at 1510 × 930. These are short local observations.

| Check | Observed |
| --- | --- |
| `node tools/benchmark-orderflow.mjs`, 120,000 synthetic aggregate trades | 83–87 ms to normalize and retain, 27–28 ms to snapshot and aggregate 54,987 retained trades, about 40.5–40.6 MiB Node heap at sample end |
| Live BTCUSDT from cold backend start to first stream trade | Spot 2.31 s, USD-M 2.94 s |
| Live selected-symbol history loading | Spot 110 ms, USD-M 523 ms in the recorded run |
| Spot browser startup with live feed | 1.99–5.75 s across two runs |
| Browser Canvas callbacks with active Spot footprint, CVD and heatmap | 120 callbacks, median 0.7 ms and p95 1.1 ms for the sampled viewport |
| Browser IndexedDB snapshot | 5,000 rows written in 15.3 ms and read in 1.6 ms on a fresh browser context |

The CPU benchmark exercises the bounded store and fresh footprint construction. The browser callback sample measures drawing and main-thread callback work, excluding compositor time. Network timings vary by exchange and location. Production-scale soak and multi-hour stability remain unmeasured.
