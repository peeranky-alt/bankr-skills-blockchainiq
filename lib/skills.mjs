// The three Blockchain IQ skills: definitions + formatters + verdict logic.
// Pure functions (no network, no wallet) so everything here is unit-testable
// offline. The paid calls themselves go through lib/x402.mjs.

import { paidGet } from "./x402.mjs";

export const SKILLS = {
  "market-brief": {
    slug: "blockchainiq-market-brief",
    title: "Blockchain IQ Market Brief",
    path: "/brief",
    priceUsd: 0.01,
    summary: "BTC/ETH/SOL/XRP prices and moves, next-48h events, risk flags",
  },
  "event-risk": {
    slug: "blockchainiq-event-risk",
    title: "Blockchain IQ Event Risk",
    path: "/event-risk",
    priceUsd: 0.05,
    summary: "Market-moving events for the next 7 days with importance scores",
  },
  "pre-trade-check": {
    slug: "blockchainiq-pre-trade-check",
    title: "Blockchain IQ Pre-Trade Check",
    path: null, // composite: brief + event-risk
    priceUsd: 0.06, // $0.01 brief + $0.05 event risk
    summary: "GO / CAUTION / WAIT verdict combining the brief and event risk",
  },
};

const pct = (v) => (v == null || !Number.isFinite(Number(v)) ? "n/a" : `${Number(v) > 0 ? "+" : ""}${v}%`);

export function formatBrief(data = {}) {
  const coins = (data.coins ?? [])
    .map((c) => `${String(c.symbol ?? "?").toUpperCase()} $${c.price} (24h ${pct(c.change24h)}, 7d ${pct(c.change7d)})`)
    .join("; ");
  const flags = (data.flags ?? []).join(" | ") || "none";
  return `Market brief${data.asOf ? ` as of ${data.asOf}` : ""}: ${coins || "no coin data"}. Risk flags: ${flags}.`;
}

export function formatEventRisk(data = {}, { days = 7, minImportance = 2 } = {}) {
  const events = data.events ?? [];
  if (!events.length) return `No events of importance ${minImportance}+ in the next ${days} days.`;
  const list = events.map(
    (e) => `${e.date}${e.time ? ` ${e.time} ET` : ""} ${e.title} (importance ${e.importance})`,
  );
  return `Next ${days} days: ${list.join("; ")}.`;
}

export function validateEventRiskParams({ days = 7, minImportance = 2 } = {}) {
  const d = Number(days);
  const m = Number(minImportance);
  if (!Number.isInteger(d) || d < 1 || d > 30) throw new Error(`days must be an integer 1-30 (got: ${days})`);
  if (!Number.isInteger(m) || m < 1 || m > 5) throw new Error(`minImportance must be an integer 1-5 (got: ${minImportance})`);
  return { days: d, minImportance: m };
}

/**
 * Deterministic GO / CAUTION / WAIT verdict from a brief + event-risk pair.
 * Deliberately conservative and explainable: every verdict lists its reasons,
 * and missing data downgrades to CAUTION instead of pretending certainty.
 * This is a risk gate, not financial advice.
 */
export function preTradeVerdict(brief = {}, eventRisk = {}, { now = new Date() } = {}) {
  const reasons = [];
  let score = 0; // 0 = calm, higher = riskier

  const flags = brief.flags ?? [];
  if (flags.length) {
    score += Math.min(flags.length, 3);
    reasons.push(`${flags.length} risk flag(s) in the brief: ${flags.join(" | ")}`);
  }

  const coins = brief.coins ?? [];
  if (!coins.length) {
    score += 1;
    reasons.push("brief returned no coin data, so momentum could not be checked");
  }
  for (const coin of coins) {
    const move = Math.abs(Number(coin.change24h));
    if (Number.isFinite(move) && move >= 5) {
      score += 2;
      reasons.push(`${String(coin.symbol).toUpperCase()} moved ${pct(coin.change24h)} in 24h (extended move)`);
    } else if (Number.isFinite(move) && move >= 3) {
      score += 1;
      reasons.push(`${String(coin.symbol).toUpperCase()} moved ${pct(coin.change24h)} in 24h`);
    }
  }

  const horizonMs = 48 * 60 * 60 * 1000;
  for (const event of eventRisk.events ?? []) {
    const when = Date.parse(event.date);
    const soon = Number.isFinite(when) && when - now.getTime() <= horizonMs && when >= now.getTime() - horizonMs;
    const importance = Number(event.importance) || 0;
    if (soon && importance >= 4) {
      score += 3;
      reasons.push(`high-importance event within ~48h: ${event.date} ${event.title} (importance ${importance})`);
    } else if (soon && importance >= 3) {
      score += 1;
      reasons.push(`event within ~48h: ${event.date} ${event.title} (importance ${importance})`);
    } else if (importance >= 4) {
      reasons.push(`high-importance event later this week: ${event.date} ${event.title} (importance ${importance})`);
    }
  }

  const verdict = score >= 4 ? "WAIT" : score >= 1 ? "CAUTION" : "GO";
  if (!reasons.length) reasons.push("no risk flags, no extended 24h moves, no high-importance events within 48h");
  return { verdict, score, reasons };
}

/** Run one skill. `payFetch` is the payment-wrapped fetch (mockable). */
export async function runSkill(name, { payFetch, maxUsdPerCall, days, minImportance, now } = {}) {
  const skill = SKILLS[name];
  if (!skill) throw new Error(`Unknown skill "${name}". Known: ${Object.keys(SKILLS).join(", ")}`);

  if (name === "market-brief") {
    const r = await paidGet(skill.path, { priceUsd: skill.priceUsd, payFetch, maxUsdPerCall });
    return { skill: name, priceUsd: skill.priceUsd, text: formatBrief(r.data), data: r.data, settlement: r.settlement };
  }

  if (name === "event-risk") {
    const params = validateEventRiskParams({ days, minImportance });
    const r = await paidGet(skill.path, { priceUsd: skill.priceUsd, params, payFetch, maxUsdPerCall });
    return { skill: name, priceUsd: skill.priceUsd, text: formatEventRisk(r.data, params), data: r.data, settlement: r.settlement };
  }

  // pre-trade-check: two paid calls, each individually cap-checked.
  const params = validateEventRiskParams({ days, minImportance });
  const brief = await paidGet(SKILLS["market-brief"].path, {
    priceUsd: SKILLS["market-brief"].priceUsd, payFetch, maxUsdPerCall,
  });
  const events = await paidGet(SKILLS["event-risk"].path, {
    priceUsd: SKILLS["event-risk"].priceUsd, params, payFetch, maxUsdPerCall,
  });
  const { verdict, score, reasons } = preTradeVerdict(brief.data, events.data, { now });
  const text =
    `Pre-trade check: ${verdict} (risk score ${score}). ` +
    `${formatBrief(brief.data)} ${formatEventRisk(events.data, params)} ` +
    `Reasons: ${reasons.join("; ")}.`;
  return {
    skill: name,
    priceUsd: skill.priceUsd,
    verdict,
    score,
    reasons,
    text,
    data: { brief: brief.data, eventRisk: events.data },
    settlement: { brief: brief.settlement, eventRisk: events.settlement },
  };
}
