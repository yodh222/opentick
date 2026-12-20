# Binance market data and coverage

| Source | Public data |
| --- | --- |
| Spot | `data-api.binance.vision/api/v3` for exchange info, klines, aggregate trade history, 24-hour stats, book ticker and depth. `data-stream.binance.vision` for aggregate trades, book ticker, mini ticker, selected-symbol depth and optional raw executions. |
| USD-M perpetual | `fapi.binance.com/fapi/v1` for exchange info, klines, aggregate trades, tickers, depth, open interest and premium index. `/futures/data/openInterestHist` supplies recent 5-minute OI. `fstream.binance.com/market` carries aggregate trades, mini ticker, mark price and liquidation updates. `/public` carries book ticker and diff depth. |
| Simulation and native | OpenTick's reproducible synthetic provider serves charts and paper trading. Execution-derived controls depend on a Binance browser backend. |

The market IDs use `binance:spot:BTCUSDT` and `binance:usdm:BTCUSDT` as separate namespaces. Use public endpoints without exchange credentials. The initial instruments are BTC, ETH, SOL and XRP quoted in USDT. Browser connectivity depends on Binance's regional availability, network conditions and browser access to the endpoints.

## Executions

Aggregate trade IDs support deduplication across live and REST. Exchange trade time is in milliseconds UTC. Trades without valid ID, time, price, quantity or the buyer-maker flag are discarded before they affect the paper mark or execution store. The aggregate store accepts late in-range trades. Raw Spot executions use a separate store and ID space for the tape.

Recent REST history starts with at most 1,000 aggregate trades. Earlier loads page by aggregate ID. Recovery works on the selected market and requests at most two 1,000-row pages per maintenance cycle. Retries back off and stop after three failed attempts for the same starting gap. HTTP 429 and 418 pause history requests. At capacity, retention discards older IDs. Time coverage comes from the first and last retained execution and inferred gaps between known IDs, so data outside that interval remains unavailable.

Automatic footprint history selects up to four closed candles at the right of the visible chart. Each candle starts with a timestamp-bounded query and continues by aggregate ID when a page is full. The viewport sends at most one request per second, with up to 12 pages per candle. USD-M time queries are restricted to Binance's 48-hour history window. A separate in-memory cache holds up to eight requested windows or 48,000 records, whichever limit comes first. Footprint merges those records with the recent execution store by aggregate ID. Dense or unavailable ranges can stay partial, with candlesticks shown where no execution data was obtained.

## Resting liquidity

Spot depth events bridge a REST snapshot with the first update covering the next expected ID. USD-M initially bridges the inclusive snapshot ID and requires the next event's previous final ID (`pu`) to equal the last applied ID. Zero quantity removes a level. Sequence breaks discard the synchronized state and start a new snapshot. The DOM shows its synchronization status. Heatmap collection samples synchronized top-of-book depth and leaves missing periods blank. The snapshot covers a finite price ladder, and standard depth excludes any liquidity Binance omits from that feed.

## Derivatives

Funding and mark price use the mark price stream and can initialize from the premium-index read. Open interest is polled at most once a minute while its panel is viewed. The history panel asks for 24 recent five-minute points. The liquidation stream is sampled by Binance and can report only the latest event per symbol in its one-second window. The tape shows the side and filled size reported by the exchange.

Official references: [Spot REST market data](https://developers.binance.com/docs/binance-spot-api-docs/rest-api/market-data-endpoints), [Spot streams and depth](https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams), [USD-M REST market data](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/market-data), [USD-M public streams](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/ws-streams/public), [USD-M market streams](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/ws-streams/market).
