# OpenTick Order Flow Terminal — implementation plan

## Baseline and constraints

The upstream baseline is `5ca2a77` (11 original commits). On Windows, Node
26.15.0 passes all 16 existing `web/engine.test.mjs` tests, including the mocked
Binance backend, paper trading, alerts and replay. Development runs on
`feature/orderflow-terminal`; upstream history, MIT license and attribution must
remain intact. All orders remain paper trades.

- `web/engine.js` exports `LocalBackend`, `LiveBackend`, `RemoteBackend`, the
  trading engine, indicators and candle utilities. The live backend subscribes
  to Binance Spot combined aggregate-trade, book-ticker and mini-ticker streams.
  It currently reduces trades to the latest price and pending volume, uses a
  high-water trade ID and updates candles on the local engine tick. It discards
  execution-side and price-level history. REST kline refreshes can overlap live
  volume, and DOM snapshots are not sequence-synchronized.
- `web/terminal.src.html` is a single Canvas UI with animation-frame scheduling,
  viewport pan/zoom, replay, drawings, and preferences in localStorage.
- `tools/dev-server.mjs` serves `LocalBackend` over HTTP; the GitHub Pages demo
  uses browser-direct live data. `tools/build_html.py` embeds the engine into
  `docs/index.html` and `crates/server/src/assets/terminal.html`.
- `crates/adapters`, `crates/types`, `crates/series` and `crates/server` implement
  the native backend using synthetic `SeedProvider` data; native parity is a
  separate concern requiring the Linux Rattle toolchain. Keep its API and
  security contracts unchanged; unsupported order-flow controls must be absent.

## Market data and correctness

Use one live connection per active market set, reusing the existing Spot stream
where possible. Verify current endpoint contracts against Binance's official
documentation before implementing Spot/Futures adapters. Inject transport and
clock dependencies for offline tests. Normalize REST and WebSocket aggregate
trades to exchange timestamp (milliseconds), market ID, aggregate ID, decimal
price/quantity, notional, and aggressor side (`buyer maker` means aggressive
sell). Validate fields before updating trade sequence state. Never infer side
from price direction or mix Spot, USD-M Futures or simulated executions.

Keep a bounded deduplicated trade cache per market, accept late arrivals within
retention, track discontinuities, and attempt bounded `fromId` recovery with
limited retries, cancellation and rate-limit handling. Retain explicit coverage
intervals, including unknown and failed recovery periods. A newly connected feed
does not establish complete historical coverage. Persist trades and coverage in
batched IndexedDB writes, with retention, schema versioning and graceful storage
failure. Use localStorage only for settings. Do not reconstruct footprint or
resting liquidity from OHLCV. For candle delta, use actual kline taker-buy volume
on closed candles; choose a single source per interval rather than summing
overlapping live and historical data.

Aggregate by market, UTC timeframe (weeks start Monday) and integer tick bucket.
Represent exchange decimal prices exactly for bucket selection; use documented
volume precision and test conservation. Each level and candle stores buy/sell,
total and signed delta. Track coverage separately from zero volume. Derive CVD
from a defined anchor and explicitly display interrupted/incomplete coverage.
Volume profile uses observed executed levels, deterministic POC ties and adjacent
value-area expansion. Diagonal and stacked imbalance use actual adjacent buckets,
minimum volume, explicit zero-denominator policy and same-direction continuity.

For depth, buffer updates during snapshot loading; validate Spot and Futures
sequence rules independently and resnapshot on gaps. Depth is resting liquidity,
not executed volume. Heatmap history starts only from synchronized collected
snapshots, with configurable retention and bounded sampling. Label the exchange's
limited public liquidation stream; never present it as the full liquidation tape.

## File boundaries and milestones

File names below are planned, not promises of existing functionality. Combine
small cohesive modules where appropriate; keep browser-compatible modules and
Node test imports dependency-free. Update the HTML bundler and dev server in the
same logical change whenever a runtime module is introduced; regenerate assets
from source, never by editing generated HTML directly.

| Milestone | Planned code and tests | Verification gate |
| --- | --- | --- |
| 1. Foundation | `web/market-data/` normalization and adapter contracts, `web/engine.js` integration, `web/tests/` | Valid payloads, side, market isolation, duplicate/late trades, existing tests |
| 2. Core flow | `web/orderflow/` price/time aggregation, delta, CVD; `web/renderers/`, `web/terminal.src.html` | Conservation, UTC/week boundaries, chart modes, zoom and paper/replay compatibility |
| 3. History | Market-data history/recovery, `web/storage/`, coverage UI | Pagination, overlap, gaps, bounded storage, no fabricated history |
| 4. Advanced flow | Profile, POC/value area, imbalance and displays | Deterministic ties, adjacency, zero/minimum-volume rules |
| 5. Panels | Tape, large aggregates, synchronized DOM | Filter/row bounds, sequence gaps and resync |
| 6. Futures | Separate USD-M adapter, market selector, funding/OI/liquidations | No cross-market state, transport lifecycle, correct endpoint contracts |
| 7. Heatmap | Bounded depth samples and Canvas renderer | Missing history, retention and disabled-render cost |
| 8. Release | README, architecture/market-data/calculation/testing docs, CI, generated assets | Full regression, browser smoke, reproducible build and limitations report |

## UI and performance

Reuse the existing chart coordinates, high-DPI canvas, clipping and animation
frame scheduling. Render only visible bars and price cells; omit text when
there is insufficient space. Expose only functional settings; persist them by
market where needed. Guard asynchronous responses on symbol/timeframe changes.
Keep the paper account, order ticket, drawings, alerts and existing indicators
working. Explicitly disable order-flow replay when execution history cannot
support it. Browser-direct and simulated modes must be unambiguous even when
served via the development server.

Prefer incremental dirty-candle aggregation and bounded queues over global
recomputation. Benchmark normalization, aggregation, rendering, memory usage,
historical retrieval and storage in a documented environment. Do not claim
real-world throughput or live availability from mocked tests. Geographic
availability, CORS, API rate limits, incomplete history, browser storage quotas,
high-volume instruments and unavailable Rattle tooling are known risks.

## Validation and Git workflow

Run `node web/engine.test.mjs` plus new deterministic tests on every relevant
change. Add tests for the failure cases above and a separate opt-in live smoke
test. Check generated HTML, run browser workflows where available, and record
native parity limitations. Each coherent step is independently reviewed and
tested, then staged explicitly and committed using English Conventional Commits.
Do not reconstruct commit history after implementation. Stop before continuing
if commits cannot be made under the current workspace permissions. Push only the
verified development branch to the user's origin after all release gates pass;
never push upstream, force-push, or merge main without approval.
