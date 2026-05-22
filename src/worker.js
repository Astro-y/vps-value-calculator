const FIXER_URL = "https://data.fixer.io/api/latest";
const CACHE_VERSION = "rates-v2";
const STALE_RATE_RETRY_SECONDS = 30 * 60;
const DEFAULT_SYMBOLS = ["CNY", "USD", "GBP", "EUR", "JPY", "KRW", "HKD", "TWD", "CAD", "SGD", "AUD"];

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/rates") {
      return handleRates(request, env, ctx);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not found", { status: 404 });
  }
};

export async function handleRates(request, env, ctx) {
  if (!env.FIXER_API_KEY) {
    return json(
      { success: false, error: "FIXER_API_KEY is not configured." },
      { status: 500 }
    );
  }

  const url = new URL(request.url);
  const symbols = normalizeSymbols(url.searchParams.get("symbols"));
  const now = new Date();
  const chinaDate = getChinaDateKey(now);
  const cacheUrl = new URL(request.url);
  cacheUrl.search = `v=${CACHE_VERSION}&symbols=${symbols.join(",")}&date=${chinaDate}`;

  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  const cache = typeof caches !== "undefined" ? caches.default : null;

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const fixerUrl = new URL(FIXER_URL);
  fixerUrl.searchParams.set("access_key", env.FIXER_API_KEY);
  fixerUrl.searchParams.set("symbols", symbols.join(","));

  let fixerResponse;
  try {
    fixerResponse = await fetch(fixerUrl.toString(), {
      headers: { accept: "application/json" }
    });
  } catch (error) {
    return json(
      { success: false, error: "Unable to reach Fixer.io.", detail: error.message },
      { status: 502 }
    );
  }

  let payload;
  try {
    payload = await fixerResponse.json();
  } catch {
    return json(
      { success: false, error: "Fixer.io returned an invalid response." },
      { status: 502 }
    );
  }

  if (!fixerResponse.ok || payload.success === false || !payload.rates) {
    return json(
      {
        success: false,
        error: payload?.error?.info || "Fixer.io did not return exchange rates.",
        code: payload?.error?.code
      },
      { status: 502 }
    );
  }

  const base = payload.base || "EUR";
  const rates = { ...payload.rates };
  if (!rates[base]) {
    rates[base] = 1;
  }

  const ttl = getRateCacheTtl(now, payload.date);
  const body = {
    success: true,
    base,
    date: payload.date,
    chinaDate,
    expiresAt: getCacheExpiryIso(now, ttl),
    rates
  };

  const response = json(body, {
    headers: cacheHeaders(ttl)
  });

  if (cache && ctx?.waitUntil) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
}

export function normalizeSymbols(symbolsParam) {
  const requested = (symbolsParam || DEFAULT_SYMBOLS.join(","))
    .split(",")
    .map((symbol) => symbol.trim().toUpperCase())
    .filter((symbol) => /^[A-Z]{3}$/.test(symbol));

  const symbols = Array.from(new Set([...requested, "CNY", "EUR"]));
  return symbols.sort();
}

export function getChinaDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

export function secondsUntilChinaMidnight(date = new Date()) {
  const [year, month, day] = getChinaDateKey(date).split("-").map(Number);
  const nextChinaMidnightUtc = Date.UTC(year, month - 1, day + 1) - 8 * 3600 * 1000;
  return Math.max(1, Math.ceil((nextChinaMidnightUtc - date.getTime()) / 1000));
}

export function getRateCacheTtl(date = new Date(), rateDate) {
  const midnightTtl = secondsUntilChinaMidnight(date);
  if (!isCurrentChinaRateDate(date, rateDate)) {
    return Math.min(midnightTtl, STALE_RATE_RETRY_SECONDS);
  }

  return midnightTtl;
}

export function isCurrentChinaRateDate(date = new Date(), rateDate) {
  return typeof rateDate === "string" && rateDate >= getChinaDateKey(date);
}

export function getChinaMidnightIso(date = new Date()) {
  const chinaDate = getChinaDateKey(date);
  return `${chinaDate}T23:59:59+08:00`;
}

export function getCacheExpiryIso(date = new Date(), ttlSeconds = secondsUntilChinaMidnight(date)) {
  const midnightTtl = secondsUntilChinaMidnight(date);
  if (ttlSeconds >= midnightTtl) {
    return getChinaMidnightIso(date);
  }

  return formatChinaIso(new Date(date.getTime() + ttlSeconds * 1000));
}

function formatChinaIso(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);

  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}-${byType.month}-${byType.day}T${byType.hour}:${byType.minute}:${byType.second}+08:00`;
}

function cacheHeaders(ttl) {
  return {
    "Cache-Control": `public, max-age=${ttl}`,
    "Content-Type": "application/json; charset=utf-8"
  };
}

function json(body, init = {}) {
  const headers = new Headers(init.headers || {});
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json; charset=utf-8");
  }

  return new Response(JSON.stringify(body), {
    ...init,
    headers
  });
}
