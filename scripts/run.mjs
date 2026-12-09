#!/usr/bin/env node
// CLI runner for the Blockchain IQ Bankr skills (judge / local use).
//
//   node scripts/run.mjs market-brief --dry-run     # no wallet, no payment
//   BLOCKCHAINIQ_PRIVATE_KEY=0x... node scripts/run.mjs market-brief
//   BLOCKCHAINIQ_PRIVATE_KEY=0x... node scripts/run.mjs event-risk --days 7
//   BLOCKCHAINIQ_PRIVATE_KEY=0x... node scripts/run.mjs pre-trade-check
//
// Env: BLOCKCHAINIQ_PRIVATE_KEY (dedicated wallet, USDC on Base),
//      BLOCKCHAINIQ_MAX_USD_PER_CALL (default 0.10; calls above it refuse).
import { pathToFileURL } from "node:url";
import { SKILLS, runSkill, validateEventRiskParams } from "../lib/skills.mjs";
import { API_BASE, PARTNER_TAG, configFromEnv, createPaymentFetch, assertWithinCap } from "../lib/x402.mjs";

const USAGE = `Usage: node scripts/run.mjs <skill> [--days N] [--min-importance N] [--dry-run]

Skills:
${Object.entries(SKILLS).map(([name, s]) => `  ${name.padEnd(16)} $${s.priceUsd.toFixed(2)}  ${s.summary}`).join("\n")}

--dry-run prints the exact URL(s) and price without paying or needing a wallet.`;

export function parseArgs(argv) {
  const args = { skill: null, days: undefined, minImportance: undefined, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--days") args.days = Number(argv[++i]);
    else if (a === "--min-importance") args.minImportance = Number(argv[++i]);
    else if (a === "--help" || a === "-h") args.help = true;
    else if (!args.skill) args.skill = a;
    else throw new Error(`Unexpected argument: ${a}\n\n${USAGE}`);
  }
  return args;
}

function dryRunLines(skill, params) {
  const tag = `partner=${PARTNER_TAG}`;
  if (skill === "market-brief") return [`GET ${API_BASE}/brief?${tag}  ($0.01 USDC on Base)`];
  if (skill === "event-risk")
    return [`GET ${API_BASE}/event-risk?days=${params.days}&minImportance=${params.minImportance}&${tag}  ($0.05 USDC on Base)`];
  return [
    `GET ${API_BASE}/brief?${tag}  ($0.01 USDC on Base)`,
    `GET ${API_BASE}/event-risk?days=${params.days}&minImportance=${params.minImportance}&${tag}  ($0.05 USDC on Base)`,
    `Total: $0.06 USDC on Base, verdict GO / CAUTION / WAIT`,
  ];
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help || !args.skill) {
    console.log(USAGE);
    return;
  }
  const skill = SKILLS[args.skill];
  if (!skill) throw new Error(`Unknown skill "${args.skill}".\n\n${USAGE}`);
  const params = validateEventRiskParams({ days: args.days, minImportance: args.minImportance });
  const { privateKey, maxUsdPerCall } = configFromEnv();
  assertWithinCap(skill.priceUsd, maxUsdPerCall);

  if (args.dryRun) {
    console.log(`Dry run — nothing will be paid (per-call cap $${maxUsdPerCall.toFixed(2)}):`);
    for (const line of dryRunLines(args.skill, params)) console.log(`  ${line}`);
    return;
  }

  const payFetch = await createPaymentFetch({ privateKey, maxUsdPerCall });
  const result = await runSkill(args.skill, { payFetch, maxUsdPerCall, ...params });
  console.log(result.text);
  console.log(`Paid $${result.priceUsd.toFixed(2)} USDC on Base via x402.`);
  const settlements = result.skill === "pre-trade-check"
    ? Object.values(result.settlement ?? {})
    : [result.settlement];
  for (const s of settlements) {
    if (s?.transaction) console.log(`Settlement: https://basescan.org/tx/${s.transaction}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
