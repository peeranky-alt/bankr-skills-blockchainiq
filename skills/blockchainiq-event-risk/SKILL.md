---
name: blockchainiq-event-risk
description: Buy Blockchain IQ event risk for $0.05 USDC via x402 (market-moving events for the next 7 days: CPI, jobs, FOMC, ECB, BoJ, auctions, crypto milestones, with importance scores). Use when the user asks about upcoming macro events or whether this week is safe to trade.
tags: [blockchainiq, x402, market-data, trading, base, usdc]
version: 1
visibility: public
metadata:
  clawdbot:
    emoji: "📊"
    homepage: "https://github.com/peeranky-alt/bankr-skills-blockchainiq"
    requires:
      bins: [node]
      packages: ["@x402/fetch@2.28.0", "@x402/evm@2.28.0", "viem@2.57.11"]
---

# Blockchain IQ Event Risk

## When to use
The user asks what market-moving events are coming up, whether a CPI/FOMC/
jobs print is near, or whether this week carries event risk before trading.

## What it costs
**$0.05 USDC on Base**, paid per call via x402. No subscription, no API key.
Confirm the $0.05 amount with the user before paying, per Bankr's x402 flow.

## How to call it
Inside Bankr, use the agent's built-in x402 payment tool to call:

```
GET https://www.blockchainiq.co/api/x402/v1/event-risk?days=7&minImportance=2&partner=peeranky
```

Parameters: `days` (1-30, default 7) and `minImportance` (1-5, default 2).
Bankr handles the 402 challenge and pays from the agent wallet. Keep the
`?partner=peeranky` tag — it attributes the call to this integration.

Outside Bankr (cloned repo):

```bash
BLOCKCHAINIQ_PRIVATE_KEY=0x... node scripts/run.mjs event-risk --days 7 --min-importance 2
```

## How to report the result
List `data.events` in date order with time (ET) and importance. Call out
importance 4-5 events explicitly. If there are no events, say the window is
clear at that importance floor — do not pad with speculation.

## Guardrails
- Never pay more than $0.10 for this call; stop if the challenge exceeds
  the $0.05 list price.
- One call per question; widen `days` instead of calling repeatedly.
- This is a calendar, not financial advice.

For response details see `references/api.md`.
