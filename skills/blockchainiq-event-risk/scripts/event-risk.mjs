#!/usr/bin/env node
// Thin wrapper: run the Blockchain IQ Event Risk skill from a cloned repo.
// Equivalent to: node scripts/run.mjs event-risk
// Inside Bankr you do not need this file — the agent pays via its x402 tool.
import { main } from "../../../scripts/run.mjs";

await main(["event-risk", ...process.argv.slice(2)]);
