// Offline tests: payment is mocked, no wallet, no network, no spending.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  assertWithinCap, buildUrl, decodeSettlement, paidGet, SpendCapError, BlockchainIQError,
} from "../lib/x402.mjs";
import { SKILLS, formatBrief, preTradeVerdict, runSkill, validateEventRiskParams } from "../lib/skills.mjs";
import { parseArgs } from "../scripts/run.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const jsonResponse = (body, { status = 200, headers = {} } = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
});

test("spend cap refuses over-cap and unknown prices, allows list prices", () => {
  assert.equal(assertWithinCap(0.01, 0.1), 0.01);
  assert.equal(assertWithinCap(0.05, 0.1), 0.05);
  assert.throws(() => assertWithinCap(0.5, 0.1), SpendCapError);
  assert.throws(() => assertWithinCap(undefined, 0.1), SpendCapError);
  assert.throws(() => assertWithinCap(0.01, 0), SpendCapError);
});

test("buildUrl attaches the partner tag and drops empty params", () => {
  const url = buildUrl("/event-risk", { days: 7, minImportance: 2, junk: "" });
  assert.equal(
    url,
    "https://www.blockchainiq.co/api/x402/v1/event-risk?days=7&minImportance=2&partner=peeranky",
  );
  assert.throws(() => buildUrl("brief"), /must start with/);
});

test("paidGet returns data + decoded settlement and sends partner header", async () => {
  const settlement = Buffer.from(JSON.stringify({ transaction: "0xabc", network: "eip155:8453" })).toString("base64");
  let seen;
  const payFetch = async (url, init) => {
    seen = { url, init };
    return jsonResponse(
      { data: { asOf: "2026-12-09", coins: [{ symbol: "BTC", price: 90000, change24h: 1.2, change7d: -2 }], flags: [] } },
      { headers: { "payment-response": settlement } },
    );
  };
  const r = await paidGet("/brief", { priceUsd: 0.01, payFetch });
  assert.match(seen.url, /partner=peeranky/);
  assert.equal(seen.init.headers["x-biq-partner"], "peeranky");
  assert.equal(r.data.coins[0].symbol, "BTC");
  assert.equal(r.settlement.transaction, "0xabc");
});

test("paidGet refuses over-cap before any request is made", async () => {
  let called = false;
  await assert.rejects(
    paidGet("/brief", { priceUsd: 5, maxUsdPerCall: 0.1, payFetch: async () => { called = true; } }),
    SpendCapError,
  );
  assert.equal(called, false);
});

test("paidGet surfaces HTTP and non-JSON errors without settling", async () => {
  await assert.rejects(
    paidGet("/brief", { priceUsd: 0.01, payFetch: async () => jsonResponse({ error: "boom" }, { status: 500 }) }),
    (e) => e instanceof BlockchainIQError && e.status === 500 && /no payment settled/.test(e.message),
  );
  await assert.rejects(
    paidGet("/brief", { priceUsd: 0.01, payFetch: async () => jsonResponse("<html>nope</html>") }),
    /non-JSON/,
  );
});

test("decodeSettlement tolerates missing/garbage headers", () => {
  assert.equal(decodeSettlement(null), null);
  assert.deepEqual(decodeSettlement("!!!not-base64-json!!!"), { raw: "!!!not-base64-json!!!" });
});

test("event-risk params are validated", () => {
  assert.deepEqual(validateEventRiskParams({}), { days: 7, minImportance: 2 });
  assert.throws(() => validateEventRiskParams({ days: 0 }), /days/);
  assert.throws(() => validateEventRiskParams({ minImportance: 9 }), /minImportance/);
});

test("verdict: calm inputs GO, flags+event CAUTION, stacked risk WAIT", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  const calmBrief = { coins: [{ symbol: "BTC", price: 1, change24h: 0.5 }], flags: [] };
  assert.equal(preTradeVerdict(calmBrief, { events: [] }, { now }).verdict, "GO");

  const caution = preTradeVerdict(
    { coins: [{ symbol: "BTC", price: 1, change24h: 0.5 }], flags: ["funding hot"] },
    { events: [] }, { now },
  );
  assert.equal(caution.verdict, "CAUTION");
  assert.match(caution.reasons.join(" "), /risk flag/);

  const wait = preTradeVerdict(
    { coins: [{ symbol: "BTC", price: 1, change24h: -6 }], flags: ["a", "b"] },
    { events: [{ date: "2026-12-10", title: "CPI", importance: 5 }] }, { now },
  );
  assert.equal(wait.verdict, "WAIT");
  assert.ok(wait.score >= 4);
});

test("runSkill pre-trade-check makes both paid calls and totals $0.06", async () => {
  const urls = [];
  const payFetch = async (url) => {
    urls.push(url);
    return url.includes("/brief")
      ? jsonResponse({ data: { coins: [{ symbol: "ETH", price: 3000, change24h: 0.1, change7d: 1 }], flags: [] } })
      : jsonResponse({ data: { events: [] } });
  };
  const r = await runSkill("pre-trade-check", { payFetch, now: new Date("2026-12-09T12:00:00Z") });
  assert.equal(urls.length, 2);
  assert.ok(urls.every((u) => u.includes("partner=peeranky")));
  assert.equal(r.priceUsd, 0.06);
  assert.equal(r.verdict, "GO");
  assert.match(r.text, /Pre-trade check: GO/);
});

test("formatBrief renders coins and flags", () => {
  const text = formatBrief({ asOf: "t", coins: [{ symbol: "sol", price: 140, change24h: 2, change7d: -1 }], flags: ["x"] });
  assert.match(text, /SOL \$140 \(24h \+2%, 7d -1%\)/);
  assert.match(text, /Risk flags: x/);
});

test("every skill folder is a valid Bankr skill (SKILL.md + catalog.json)", () => {
  for (const skill of Object.values(SKILLS)) {
    const dir = join(root, "skills", skill.slug);
    const md = readFileSync(join(dir, "SKILL.md"), "utf8");
    assert.match(md, new RegExp(`^---\\nname: ${skill.slug}\\n`), skill.slug);
    assert.match(md, /\ndescription: .{40,}/, skill.slug);
    const catalog = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8"));
    assert.equal(catalog.schemaVersion, 1);
    assert.equal(catalog.slug, skill.slug);
    assert.equal(catalog.install.type, "bankr");
    assert.match(catalog.install.command, new RegExp(`install the ${skill.slug} skill from https://github\\.com/`));
    assert.ok(existsSync(join(dir, "logo.svg")), skill.slug);
    assert.ok(existsSync(join(dir, "references", "api.md")), skill.slug);
  }
});

test("CLI arg parsing", () => {
  assert.deepEqual(parseArgs(["event-risk", "--days", "3", "--dry-run"]), {
    skill: "event-risk", days: 3, minImportance: undefined, dryRun: true,
  });
});
