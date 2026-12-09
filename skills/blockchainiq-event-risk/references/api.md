# Event risk response shape

`GET /event-risk?days=7&minImportance=2` returns JSON with a `data` object:

- `events[]` — `{ date, time, title, importance, ... }`, importance 1-5,
  times in ET, covering CPI, jobs, FOMC, ECB, BoJ, Treasury auctions and
  crypto milestones.

Price: $0.05 USDC on Base via x402. Partner tag: `?partner=peeranky`.
