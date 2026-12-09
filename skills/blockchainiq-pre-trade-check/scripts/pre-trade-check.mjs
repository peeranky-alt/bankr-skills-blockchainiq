#!/usr/bin/env node
// Thin wrapper: run the Blockchain IQ Pre-Trade Check skill from a cloned repo.
// Equivalent to: node scripts/run.mjs pre-trade-check
// Inside Bankr you do not need this file — the agent pays via its x402 tool.
import { main } from "../../../scripts/run.mjs";

await main(["pre-trade-check", ...process.argv.slice(2)]);
