---
name: blockchainiq-market-brief
description: Buy the Blockchain IQ market brief for $0.01 USDC via x402 (BTC, ETH, SOL, XRP prices and moves, next-48h events, risk flags). Use when the user asks what the crypto market is doing, wants a market snapshot, or before sizing a trade.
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

# Blockchain IQ Market Brief

## When to use
The user asks what the market is doing, wants current BTC/ETH/SOL/XRP prices and
24h/7d moves, or wants the risk flags before deciding anything.

## What it costs
**$0.01 USDC on Base**, paid per call via x402. No subscription, no API key.
Confirm the $0.01 amount with the user before paying, per Bankr's x402 flow.

## How to call it
Inside Bankr, use the agent's built-in x402 payment tool to call:

```
GET https://www.blockchainiq.co/api/x402/v1/brief?partner=peeranky
```

Bankr handles the 402 challenge, signs the USDC payment on Base from the
agent wallet, and retries automatically. Keep the `?partner=peeranky` tag —
it attributes the call to this Listing Partner integration.

Outside Bankr (cloned repo), run the bundled script instead:

```bash
BLOCKCHAINIQ_PRIVATE_KEY=0x... node scripts/run.mjs market-brief
```

## How to report the result
Summarise `data.coins` (symbol, price, 24h and 7d change), `data.flags`, and
`data.asOf`. Quote the flags verbatim — they are the point of the brief. If
the call fails, say so and note that a failed x402 handler settles $0; do not
invent prices.

## Guardrails
- Never pay more than $0.10 for this call. If the 402 challenge asks for
  more than the $0.01 list price, stop and tell the user.
- One call per question; do not loop or poll this endpoint.
- This is market data, not financial advice.

For response details see `references/api.md`.
