---
name: blockchainiq-pre-trade-check
description: Run a pre-trade risk check for $0.06 USDC via x402: combines the Blockchain IQ market brief ($0.01) and event risk ($0.05) into a GO / CAUTION / WAIT verdict with reasons. Use before the user opens a trade, sizes a position, or asks if now is a good time to trade.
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

# Blockchain IQ Pre-Trade Check

## When to use
The user is about to trade and asks "should I trade now?", wants a risk gate
before sizing, or wants one verdict instead of raw data. This skill composes
the other two Blockchain IQ skills.

## What it costs
**$0.06 USDC on Base total** — two x402 calls: market brief $0.01 +
event risk $0.05. Confirm the $0.06 total with the user before paying.

## How to call it
Inside Bankr, use the agent's built-in x402 payment tool for both calls:

```
GET https://www.blockchainiq.co/api/x402/v1/brief?partner=peeranky
GET https://www.blockchainiq.co/api/x402/v1/event-risk?days=7&minImportance=2&partner=peeranky
```

Then apply the verdict rules in `references/verdict-rules.md` exactly —
they are deterministic so two agents reach the same verdict from the same data.

Outside Bankr (cloned repo), the bundled runner does both calls and the scoring:

```bash
BLOCKCHAINIQ_PRIVATE_KEY=0x... node scripts/run.mjs pre-trade-check
```

## How to report the result
Lead with the verdict (GO / CAUTION / WAIT) and the risk score, then the
reasons, then the underlying brief and events. Never soften a WAIT into a
maybe, and never present GO as a recommendation to trade — it only means
"no elevated event/momentum risk detected".

## Guardrails
- Each call is cap-checked separately; never pay over $0.10 for either.
- If either call fails, report the failure and give no verdict. A failed
  x402 handler settles $0.
- Risk gate only, not financial advice.

For response details see `references/api.md`.
