# Order flow calculations

## Executions and buckets

Binance supplies the buyer-maker flag. A maker buyer means the seller initiated the trade, contributing to executed sell volume. A taker buyer contributes to executed buy volume. The aggregate feed can combine multiple executions, so row counts refer to aggregate records. Quote volume is exchange trade price multiplied by executed base quantity.

Footprint bars group aggregate trades by normalized market, exchange trade timestamp, UTC timeframe and price bucket. Weeks begin Monday UTC. A trade at the exact end of one bar belongs to the following bar. Price strings are converted to integer units at 12 decimal places for grouping. The row key is `floor(priceUnits / (exchangeTickUnits × ticksPerRow))`. Volume sums use JavaScript double precision, with formatting applied only in the renderer. OHLC within a footprint follows exchange trade time with aggregate ID breaking equal-time ties.

| Metric | Calculation |
| --- | --- |
| Total | Aggressive buy plus aggressive sell |
| Delta | Aggressive buy minus aggressive sell |
| Delta percentage | 100 × delta ÷ total, with zero for zero total |
| Candle delta | Sum of the signed price-level deltas, or the authoritative closed-kline calculation |
| Closed kline delta | Twice exchange-reported taker-buy volume minus total volume in the matching unit |
| CVD | Running sum of candle delta from available history, the selected UTC date, or the opening of each UTC day |

Each interval uses one candle-delta source. A closed kline can supply accurate candle delta even when its per-price execution data is incomplete. Before the closed kline arrives, the chart shows execution-derived delta with partial coverage as applicable. CVD has no point for an interval with unavailable delta, and after a gap values carry a partial label and dashed strokes until the next reset. A weekly bar spans multiple UTC days, so daily CVD is offered on daily or shorter bars. A date anchor begins at the first displayed-resolution bar opening at or after the chosen date.

## Volume profile and imbalances

The volume profile sums actual executions at each row across the chosen visible bars, current UTC day, or fixed UTC dates. POC is the row with greatest total executed volume in the chosen unit. Equal totals favor the lower price. Value Area starts at POC and grows toward the greater of the adjacent lower and upper row volumes until the chosen percentage is included. Equal volumes favor the lower price. Empty adjacent rows count as zero and an empty run can be skipped without affecting the accumulated volume. The lowest and highest included traded rows give VAL and VAH.

Buy imbalance at row `i` compares executed buy at that row to executed sell at row `i − 1`. Sell imbalance compares executed sell at `i` to executed buy at row `i + 1`. The numerator must be positive and meet the configured minimum. With the default 3× ratio, it must be at least three times the comparison volume. A zero comparison is excluded by default and can be enabled explicitly. Stacks require consecutive integer buckets flagged for the same side. Late trades invalidate the affected footprint candle.

## Displayed liquidity

Depth imbalance is `(cumulative bid quantity − cumulative ask quantity) / (cumulative bid quantity + cumulative ask quantity)` across the displayed depth, with zero for an empty book. Heatmap buckets aggregate the displayed resting bid and ask sizes separately in each captured sample. The renderer uses relative logarithmic intensity and distinct colors for each side. Heatmap and DOM quantities represent displayed orders. Footprint and delta represent executions.
