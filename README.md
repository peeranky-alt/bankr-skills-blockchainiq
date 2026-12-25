# Bankr Skills — Blockchain IQ

A [Bankr](https://bankr.bot) skills package that gives an agent pay-per-call
crypto market intelligence from [Blockchain IQ](https://www.blockchainiq.co),
paid in **USDC on Base via x402**. No subscription, no API key: the agent pays
a few cents per question, only when it actually asks one.

Built for the Blockchain IQ Happy Holidays Build Contest (Bankr skills
package slot). Listing Partner tag: `peeranky`.

## What is a Bankr skill?

Per the [Bankr docs](https://docs.bankr.bot/skills/in-bankr/skill-format/),
a skill is a folder containing a `SKILL.md` file — YAML frontmatter
(`name` + `description` required, plus optional `tags`, `version`,
`visibility`, `metadata.clawdbot`) and a markdown body of instructions the
agent reads when the skill loads. A `catalog.json` in the same folder
describes how the skill is listed and installed in the Bankr catalog
([contributing guide](https://docs.bankr.bot/skills/for-other-agents/contributing-skills/)),
and optional `references/` and `scripts/` folders carry companion docs and
helper scripts. Skills install from GitHub by asking the Bankr agent, e.g.
`install the <skill> skill from https://github.com/<owner>/<repo>/tree/main/<skill-folder>`.

This repo follows that format exactly: three skill folders under `skills/`,
each with `SKILL.md`, `catalog.json`, `logo.svg`, `references/` and
`scripts/`, plus a shared x402 payment helper in `lib/` and a CLI runner so
anyone can make a real paid call from a clean clone.

## The skills

| Skill | What it does | Price |
| --- | --- | --- |
| [`blockchainiq-market-brief`](skills/blockchainiq-market-brief/) | BTC/ETH/SOL/XRP prices and 24h/7d moves, next-48h events, risk flags (`GET /brief`) | **$0.01** |
| [`blockchainiq-event-risk`](skills/blockchainiq-event-risk/) | Market-moving events for the next 7 days — CPI, jobs, FOMC, ECB, BoJ, auctions, crypto milestones — with importance scores (`GET /event-risk`) | **$0.05** |
| [`blockchainiq-pre-trade-check`](skills/blockchainiq-pre-trade-check/) | Composes both calls into a deterministic **GO / CAUTION / WAIT** verdict with reasons, as a risk gate before trading | **$0.06** total |

API base: `https://www.blockchainiq.co/api/x402/v1`. Every call carries the
Listing Partner tag `?partner=peeranky` (and an `x-biq-partner` header).

## Install into Bankr

Ask your Bankr agent, once per skill:

```
install the blockchainiq-market-brief skill from https://github.com/peeranky-alt/bankr-skills-blockchainiq/tree/main/skills/blockchainiq-market-brief
install the blockchainiq-event-risk skill from https://github.com/peeranky-alt/bankr-skills-blockchainiq/tree/main/skills/blockchainiq-event-risk
install the blockchainiq-pre-trade-check skill from https://github.com/peeranky-alt/bankr-skills-blockchainiq/tree/main/skills/blockchainiq-pre-trade-check
```

Then just ask: *"What's the market doing?"*, *"Any big events this week?"*,
or *"Run a pre-trade check before I open this position."* Inside Bankr, the
agent pays from its own wallet using its built-in x402 tool and confirms the
amount with you before paying — no private key ever touches this repo.

## Make a paid call from a clean clone (judges)

Requires Node.js ≥ 20 and a dedicated wallet holding a little USDC on Base
(a few cents is enough; do not use a main wallet).

```bash
git clone https://github.com/peeranky-alt/bankr-skills-blockchainiq
cd bankr-skills-blockchainiq
npm install
npm test                                   # 12 offline tests, no wallet, no spending
node scripts/run.mjs pre-trade-check --dry-run   # prints exact URLs + prices, pays nothing

# The real paid call — $0.01 market brief:
BLOCKCHAINIQ_PRIVATE_KEY=0x... node scripts/run.mjs market-brief

# Or the full pre-trade check — $0.06 total, prints verdict + settlement tx:
BLOCKCHAINIQ_PRIVATE_KEY=0x... node scripts/run.mjs pre-trade-check
```

Expected output: the brief/verdict text, `Paid $0.01 USDC on Base via x402.`,
and a `https://basescan.org/tx/...` settlement link.

## Verified paid call

Run on 2026-12-09: one $0.01 paid x402 call to `/brief` with the `peeranky`
partner tag, settled in USDC on Base.

- Settlement tx: [`0xeaae39d5d6076a07e8de02a55842814cc9c90a70a33a26a5f47e73b83d0943bd`](https://basescan.org/tx/0xeaae39d5d6076a07e8de02a55842814cc9c90a70a33a26a5f47e73b83d0943bd)
- Blockchain IQ confirmed receipt of this entry on 2026-12-09, with the paid
  call credited to the `peeranky` partner tag.

## How payment works

1. The runner checks the skill's known list price against a per-call spend
   cap (**default $0.10**, `BLOCKCHAINIQ_MAX_USD_PER_CALL`). Over-cap or
   unknown prices are refused *before* anything is signed.
2. It GETs the resource. Blockchain IQ replies `402 Payment Required` with
   x402 payment requirements (USDC on Base, exact amount).
3. [`@x402/fetch`](https://www.npmjs.com/package/@x402/fetch) signs an
   EIP-3009 `transferWithAuthorization` for exactly that amount — the same
   cap is also enforced inside the x402 client as `maxAmountPerPayment`, so
   a challenge asking for more cannot be signed — and retries with the
   payment proof.
4. The handler runs, payment settles on Base, and the response carries a
   `payment-response` header with the settlement transaction, which the
   runner prints as a Basescan link.

If the handler fails, payment does not settle — a failed call costs $0.
Requests time out after 30s instead of hanging. Errors (HTTP, non-JSON,
timeout, over-cap) are reported with the reason, never swallowed.

## Safety

- **No secrets in this repo.** The payer key comes only from the
  `BLOCKCHAINIQ_PRIVATE_KEY` environment variable at runtime; `.env` is
  gitignored and `.env.example` contains no real values.
- **Spend cap by default.** $0.10/call unless you explicitly raise it.
- **Dedicated wallet.** Use a throwaway wallet with a few cents of USDC on
  Base, never a main wallet.
- The pre-trade verdict is a deterministic risk gate with listed reasons
  (see `skills/blockchainiq-pre-trade-check/references/verdict-rules.md`),
  not financial advice. Missing data downgrades toward CAUTION, never GO.

## Layout

```
skills/
  blockchainiq-market-brief/     SKILL.md · catalog.json · logo.svg · references/ · scripts/
  blockchainiq-event-risk/       SKILL.md · catalog.json · logo.svg · references/ · scripts/
  blockchainiq-pre-trade-check/  SKILL.md · catalog.json · logo.svg · references/ · scripts/
lib/x402.mjs      shared x402 payment helper (cap, partner tag, errors, settlement)
lib/skills.mjs    skill definitions, formatters, GO/CAUTION/WAIT verdict logic
scripts/run.mjs   CLI runner (--dry-run supported)
test/             offline mocked tests (node --test)
```

## License

MIT — see [LICENSE](LICENSE).
