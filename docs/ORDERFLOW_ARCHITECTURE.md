# Order flow architecture

OpenTick retains its Vanilla JavaScript Canvas UI, Rattle API and existing paper engine. The development server can run the original simulated HTTP API or launch a browser-local data mode. The native server still uses the adapter trait and `SeedProvider` with the original routes.

## Browser data path

1. The browser selects the simulated, Spot or USD-M backend. The Binance adapters configure endpoint roots, stream routing and market type. The watchlist and paper engine retain four instrument slots. Exchange metadata fills each instrument's price tick, asset codes and quantity step when available.
2. Spot uses a combined WebSocket. USD-M uses one market socket and one public socket. DOM and heatmap share a selected-symbol depth subscription. Individual Spot Tape uses its own topic on the existing Spot socket while enabled. All aggregate analytics use the aggregate trade topic.
3. REST and stream trades pass through the same validation and deduplicate in memory by Binance market and aggregate trade ID. A selected-symbol maintenance task attempts bounded gap recovery. Snapshot and diff depth state live alongside executions in a separate order book.
4. The chart creates one active footprint index for the selected market, timeframe and tick grouping. Accepted executions update that index. A retention trim or grouping change rebuilds it from the bounded store. Each candle caches sorted levels until a late or new trade changes it.
5. Canvas reuses the existing viewport, clipping, high-DPI setup and animation-frame queue. Delta and CVD are separate panes. Profile and heatmap are optional overlays. The tape refreshes at most twice each second. The selected market and mode drive all view reads.

## Persistence and lifecycle

IndexedDB `opentick-executions`, schema version 1, stores one capped snapshot per market. Writes batch up to 5,000 recent aggregate IDs and merge in one transaction with other tabs' stored data. Reads and writes filter out records beyond 24 hours. Memory holds at most 55,000 aggregate trades per instrument, with batch trimming by ID. Depth maps have a hard 5,000-level limit per side, and a heatmap retains up to 30 levels per side per sample.

Local preferences are small and stored in localStorage. Source changes reload the document, close its subscriptions, and reinitialize the paper account and replay. The active market's saved executions and order-flow preferences load independently. The browser uses request sequence checks for candles and symbol checks for DOM and futures panels.

## Native parity

Native parity needs a real Rattle exchange adapter, normalized trades and sequence-aware depth, bounded storage and analytics, API output types, capability reporting, and conformance tests for the new data paths. No native order flow endpoints are part of this delivery. The generated asset is shared by both runtimes. Native compilation was blocked on the test machine by WSL2 failing with `HCS_E_HYPERV_NOT_INSTALLED`. Build the native target on supported x86-64 Linux with the original Rattle toolchain.
