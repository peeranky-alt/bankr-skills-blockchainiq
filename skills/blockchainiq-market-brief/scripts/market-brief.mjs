#!/usr/bin/env node
// Thin wrapper: run the Blockchain IQ Market Brief skill from a cloned repo.
// Equivalent to: node scripts/run.mjs market-brief
// Inside Bankr you do not need this file — the agent pays via its x402 tool.
import { main } from "../../../scripts/run.mjs";

await main(["market-brief", ...process.argv.slice(2)]);
