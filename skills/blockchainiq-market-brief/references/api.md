# Market brief response shape

`GET /brief` returns JSON with a `data` object:

- `asOf` — timestamp of the snapshot
- `coins[]` — `{ symbol, price, change24h, change7d }` for BTC, ETH, SOL, XRP
- `flags[]` — human-readable risk flags (may be empty)
- Upcoming events for the next 48h may also be included.

Price: $0.01 USDC on Base via x402. Partner tag: `?partner=peeranky`.
