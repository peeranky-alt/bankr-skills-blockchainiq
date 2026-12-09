// Shared x402 payment helper for the Blockchain IQ Bankr skills.
//
// Payment model: USDC on Base via the x402 protocol. The first request gets
// an HTTP 402 challenge; @x402/fetch signs an EIP-3009 transferWithAuthorization
// for exactly the challenged amount and retries. Nothing is charged if the
// resource handler fails. This module never logs or stores the private key.
//
// Safety rails, checked BEFORE anything is signed:
//   1. The skill's known list price must be <= the per-call spend cap
//      (default $0.10). Unknown or over-cap prices are refused, not guessed.
//   2. The same cap is handed to the x402 client as maxAmountPerPayment, so
//      a challenge that asks for more than the cap cannot be signed either.
//   3. Requests time out instead of hanging a Bankr run.

export const API_BASE = "https://www.blockchainiq.co/api/x402/v1";
export const PARTNER_TAG = "peeranky";
export const DEFAULT_MAX_USD_PER_CALL = 0.1;
export const DEFAULT_TIMEOUT_MS = 30_000;

export class SpendCapError extends Error {
  constructor(message) {
    super(message);
    this.name = "SpendCapError";
  }
}

export class BlockchainIQError extends Error {
  constructor(message, { status = null, body = null } = {}) {
    super(message);
    this.name = "BlockchainIQError";
    this.status = status;
    this.body = body;
  }
}

/** Refuse a call whose known price is missing, invalid, or above the cap. */
export function assertWithinCap(priceUsd, maxUsdPerCall = DEFAULT_MAX_USD_PER_CALL) {
  if (!Number.isFinite(maxUsdPerCall) || maxUsdPerCall <= 0) {
    throw new SpendCapError(`Invalid spend cap: ${maxUsdPerCall}`);
  }
  if (!Number.isFinite(priceUsd) || priceUsd < 0) {
    throw new SpendCapError(`Refusing call with unknown price: ${priceUsd}`);
  }
  if (priceUsd > maxUsdPerCall) {
    throw new SpendCapError(
      `Refusing $${priceUsd.toFixed(2)} call: exceeds per-call cap $${maxUsdPerCall.toFixed(2)} ` +
        `(raise BLOCKCHAINIQ_MAX_USD_PER_CALL only if you mean it)`,
    );
  }
  return priceUsd;
}

/**
 * Build an API URL with query params plus the Listing Partner tag.
 * Params with undefined/null/"" values are dropped; the partner tag is
 * always attached unless explicitly disabled with partner: "".
 */
export function buildUrl(path, params = {}, { base = API_BASE, partner = PARTNER_TAG } = {}) {
  if (!path.startsWith("/")) throw new Error(`API path must start with "/": ${path}`);
  const url = new URL(base + path);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  if (partner) url.searchParams.set("partner", partner);
  return url.toString();
}

/** Best-effort decode of the x402 settlement header (base64 JSON). */
export function decodeSettlement(headerValue) {
  if (!headerValue) return null;
  try {
    return JSON.parse(Buffer.from(headerValue, "base64").toString("utf8"));
  } catch {
    return { raw: headerValue };
  }
}

/**
 * Create a fetch function that automatically pays x402 challenges.
 * Dependencies are imported lazily so unit tests (and --dry-run) work
 * offline with no node_modules and no wallet.
 */
export async function createPaymentFetch({
  privateKey,
  maxUsdPerCall = DEFAULT_MAX_USD_PER_CALL,
  fetchImpl = fetch,
} = {}) {
  if (!privateKey) {
    throw new Error(
      "No payer wallet configured. Set BLOCKCHAINIQ_PRIVATE_KEY to a dedicated " +
        "wallet holding a little USDC on Base (never a main wallet), or run " +
        "inside Bankr, whose agent pays from its own wallet.",
    );
  }
  assertWithinCap(0, maxUsdPerCall); // validates the cap itself
  const [{ privateKeyToAccount }, { wrapFetchWithPayment, x402Client }, { ExactEvmScheme }] =
    await Promise.all([
      import("viem/accounts"),
      import("@x402/fetch"),
      import("@x402/evm/exact/client"),
    ]);
  const client = x402Client.fromConfig({
    schemes: [{ network: "eip155:*", client: new ExactEvmScheme(privateKeyToAccount(privateKey)) }],
    spendControls: { maxAmountPerPayment: maxUsdPerCall },
  });
  return wrapFetchWithPayment(fetchImpl, client);
}

/**
 * One paid GET. `priceUsd` is the skill's known list price and is checked
 * against the cap before the request is made. `payFetch` is injectable so
 * tests can mock the whole payment round trip offline.
 *
 * Returns { data, settlement, priceUsd, url }.
 */
export async function paidGet(path, { priceUsd, params = {}, maxUsdPerCall, payFetch, timeoutMs = DEFAULT_TIMEOUT_MS, partner } = {}) {
  const cap = maxUsdPerCall ?? DEFAULT_MAX_USD_PER_CALL;
  assertWithinCap(priceUsd, cap);
  if (typeof payFetch !== "function") {
    throw new Error("paidGet requires a payFetch function (see createPaymentFetch)");
  }
  const url = buildUrl(path, params, partner === undefined ? {} : { partner });

  let res;
  try {
    res = await payFetch(url, {
      method: "GET",
      headers: { accept: "application/json", ...(partner ?? PARTNER_TAG ? { "x-biq-partner": partner ?? PARTNER_TAG } : {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      throw new BlockchainIQError(`Blockchain IQ ${path} timed out after ${timeoutMs}ms (no payment settled)`);
    }
    throw new BlockchainIQError(`Blockchain IQ ${path} request failed: ${err?.message ?? err}`);
  }

  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    throw new BlockchainIQError(`Blockchain IQ ${path}: HTTP ${res.status} returned non-JSON`, {
      status: res.status,
      body: text.slice(0, 500),
    });
  }
  if (!res.ok) {
    // A failed handler does not settle payment under x402.
    throw new BlockchainIQError(
      `Blockchain IQ ${path}: HTTP ${res.status} ${JSON.stringify(body)?.slice(0, 500)} (no payment settled)`,
      { status: res.status, body },
    );
  }
  return {
    data: body?.data ?? body,
    settlement: decodeSettlement(res.headers?.get?.("payment-response")),
    priceUsd,
    url,
  };
}

/** Read payer config from the environment (used by the CLI runner). */
export function configFromEnv(env = process.env) {
  const capRaw = env.BLOCKCHAINIQ_MAX_USD_PER_CALL;
  const maxUsdPerCall = capRaw === undefined ? DEFAULT_MAX_USD_PER_CALL : Number(capRaw);
  if (!Number.isFinite(maxUsdPerCall) || maxUsdPerCall <= 0) {
    throw new SpendCapError(`BLOCKCHAINIQ_MAX_USD_PER_CALL must be a positive number (got: ${capRaw})`);
  }
  return {
    privateKey: env.BLOCKCHAINIQ_PRIVATE_KEY || env.AGENT_PRIVATE_KEY || null,
    maxUsdPerCall,
  };
}
