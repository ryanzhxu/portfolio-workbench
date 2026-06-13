import type { PortfolioRow, PortfolioSnapshot } from "@/lib/portfolio-data";
import { buildUniverseStats, createRowFromQuote, snapshotFromRows } from "@/lib/portfolio-data";

type OverviewResponse = {
  summary?: {
    total_value?: number | string;
    total_position_value?: number | string;
    cash_balance?: number | string;
    total_unrealized_pnl?: number | string;
    total_realized_pnl?: number | string;
    daily_gain?: number | string | null;
    report_date?: string | null;
    market_state?: string | null;
  };
  positions?: Array<{
    symbol: string;
    description: string;
    quantity: number | string;
    position_value: number | string;
    average_cost?: number | string;
    mark_price?: number | string;
    quote?: {
      price?: number | string | null;
      change?: number | string | null;
      change_percent?: number | string | null;
      currency?: string | null;
      market_state?: string | null;
      source?: string | null;
      error?: string | null;
    } | null;
  }>;
};

type QuoteResponse = Array<{
  symbol: string;
  price?: number | string | null;
  change?: number | string | null;
  change_percent?: number | string | null;
  currency?: string | null;
  market_state?: string | null;
  source?: string | null;
  error?: string | null;
}>;

export type MarketSearchMatch = {
  symbol: string;
  name: string;
  exchange?: string | null;
  quoteType?: string | null;
  price?: number | null;
  change?: number | null;
  changePercent?: number | null;
  currency?: string | null;
  marketState?: string | null;
};

export type LivePortfolioSnapshot = PortfolioSnapshot & {
  marketState: string | null;
};

const DEFAULT_API_BASE = "http://127.0.0.1:8000";

export function resolveApiBaseUrl() {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    const { protocol, hostname, port } = window.location;
    if (hostname === "127.0.0.1" || hostname === "localhost") {
      return `${protocol}//${hostname}:${port === "3000" ? "8000" : "8000"}`;
    }
  }
  return DEFAULT_API_BASE;
}

export async function fetchLiveSnapshot(
  baseUrl: string,
  supplementalTickers: string[] = [],
  fallbackRows: PortfolioRow[] = [],
): Promise<LivePortfolioSnapshot> {
  const payload = await requestJson<OverviewResponse>(baseUrl, "/dashboard/overview");
  const baseRows = buildRowsFromOverview(payload.positions ?? []);
  const sourceRows = baseRows.length > 0 ? baseRows : fallbackRows;
  const quoteRefresh = sourceRows.length > 0 ? await refreshRowsFromQuotes(baseUrl, sourceRows) : { rows: [], marketState: null };
  const liveRows = quoteRefresh.rows;
  const supplementalRows = await fetchSupplementalRows(baseUrl, supplementalTickers, liveRows);
  const rows = mergeRows(liveRows, supplementalRows);
  const fallbackSnapshot = snapshotFromRows(rows);
  const hasOverviewData = baseRows.length > 0;
  return {
    rows,
    totalValue: hasOverviewData ? asNumber(payload.summary?.total_value, fallbackSnapshot.totalValue) : fallbackSnapshot.totalValue,
    positionValue: hasOverviewData ? asNumber(payload.summary?.total_position_value, fallbackSnapshot.positionValue) : fallbackSnapshot.positionValue,
    dailyPnl: hasOverviewData ? (asNullableNumber(payload.summary?.daily_gain) ?? fallbackSnapshot.dailyPnl) : fallbackSnapshot.dailyPnl,
    cashBalance: hasOverviewData ? asNumber(payload.summary?.cash_balance, fallbackSnapshot.cashBalance) : fallbackSnapshot.cashBalance,
    updatedAt: new Date().toISOString(),
    marketState:
      normalizeText(payload.summary?.market_state) ||
      inferMarketStateFromPositions(payload.positions ?? []) ||
      quoteRefresh.marketState,
  };
}

export async function searchMarketSymbols(baseUrl: string, query: string) {
  const trimmed = query.trim();
  if (!trimmed) {
    return [] as MarketSearchMatch[];
  }
  const payload = await requestJson<Array<Record<string, unknown>>>(
    baseUrl,
    `/market/search?query=${encodeURIComponent(trimmed)}&limit=12`,
  );
  return payload
    .map((entry) => ({
      symbol: normalizeText(entry.symbol)?.toUpperCase() || "",
      name: normalizeText(entry.name) || normalizeText(entry.symbol) || "",
      exchange: normalizeText(entry.exchange) || null,
      quoteType: normalizeText(entry.quote_type) || null,
      price: asNullableNumber(entry.price),
      change: asNullableNumber(entry.change),
      changePercent: asNullableNumber(entry.change_percent),
      currency: normalizeText(entry.currency) || null,
      marketState: normalizeText(entry.market_state) || null,
    }))
    .filter((entry) => entry.symbol.length > 0);
}

export async function fetchWatchlistRow(baseUrl: string, symbol: string) {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) {
    throw new Error("Enter a ticker symbol first.");
  }

  const matches = await searchMarketSymbols(baseUrl, normalized);
  const exact = matches.find((entry) => entry.symbol === normalized);
  const quotes = await requestJson<QuoteResponse>(
    baseUrl,
    `/market/quotes?symbols=${encodeURIComponent(normalized)}`,
  ).catch(() => []);
  const quote = quotes.find((entry) => normalizeText(entry.symbol)?.toUpperCase() === normalized) ?? quotes[0];
  const quotePrice = asNullableNumber(quote?.price) ?? exact?.price ?? null;
  if (quotePrice === null) {
    throw new Error(`Unable to load a live price for ${normalized}.`);
  }
  return buildRowFromQuote({
    ticker: normalized,
    name: exact?.name || normalized,
    price: quotePrice,
    changePct: asNumber(quote?.change_percent, exact?.changePercent ?? 0),
    changeAbs: asNumber(quote?.change, exact?.change ?? 0),
    shares: defaultSharesForTicker(normalized),
  });
}

export function isMarketOpen(snapshot: LivePortfolioSnapshot | PortfolioSnapshot) {
  if (!("marketState" in snapshot)) {
    return false;
  }
  return String(snapshot.marketState || "").toUpperCase() === "REGULAR";
}

async function fetchSupplementalRows(baseUrl: string, supplementalTickers: string[], baseRows: PortfolioRow[]) {
  const baseTickerSet = new Set(baseRows.map((row) => row.ticker));
  const missingTickers = supplementalTickers
    .map((ticker) => ticker.trim().toUpperCase())
    .filter((ticker) => ticker && !baseTickerSet.has(ticker));

  if (!missingTickers.length) {
    return [] as PortfolioRow[];
  }

  const quotes = await requestJson<QuoteResponse>(
    baseUrl,
    `/market/quotes?symbols=${encodeURIComponent(missingTickers.join(","))}`,
  ).catch(() => []);

  const rows = await Promise.all(
    missingTickers.map(async (ticker) => {
      const quote = quotes.find((entry) => normalizeText(entry.symbol)?.toUpperCase() === ticker);
      const matches = await searchMarketSymbols(baseUrl, ticker).catch(() => []);
      const exact = matches.find((entry) => entry.symbol === ticker);
      const price = asNullableNumber(quote?.price) ?? exact?.price ?? null;
      if (price === null) {
        return null;
      }
      return buildRowFromQuote({
        ticker,
        name: exact?.name || ticker,
        price,
        changePct: asNumber(quote?.change_percent, exact?.changePercent ?? 0),
        changeAbs: asNumber(quote?.change, exact?.change ?? 0),
        shares: defaultSharesForTicker(ticker),
      });
    }),
  );

  return rows.filter((row): row is PortfolioRow => Boolean(row));
}

async function refreshRowsFromQuotes(baseUrl: string, rows: PortfolioRow[]) {
  if (!rows.length) {
    return { rows: [], marketState: null };
  }

  const tickers = rows.map((row) => row.ticker).join(",");
  const quotes = await requestJson<QuoteResponse>(
    baseUrl,
    `/market/quotes?symbols=${encodeURIComponent(tickers)}`,
  ).catch(() => []);
  const quoteBySymbol = new Map(
    quotes
      .map((entry) => [normalizeText(entry.symbol)?.toUpperCase() || "", entry] as const)
      .filter(([symbol]) => symbol.length > 0),
  );

  return {
    rows: rows.map((row) => {
      const quote = quoteBySymbol.get(row.ticker);
      const price = asNullableNumber(quote?.price);
      if (price === null) {
        return row;
      }
      const nextPrice = round(price);
      const nextChangePct = asNullableNumber(quote?.change_percent) ?? row.changePct;
      const nextChangeAbs = asNullableNumber(quote?.change) ?? row.changeAbs;
      const stats = buildUniverseStats(row.ticker, nextPrice);
      return {
        ...row,
        price: nextPrice,
        changePct: round(nextChangePct),
        changeAbs: round(nextChangeAbs),
        marketCap: stats.marketCap,
        volume: stats.volume,
        sparkline:
          row.sparkline.length > 0
            ? [...row.sparkline.slice(1), nextPrice]
            : buildLiveSparkline(nextPrice, row.ticker.length),
        peRatio: stats.peRatio,
        high52w: stats.high52w,
        low52w: stats.low52w,
      } satisfies PortfolioRow;
    }),
    marketState:
      normalizeText(quotes.find((entry) => normalizeText(entry.market_state))?.market_state) || null,
  };
}

function buildRowsFromOverview(positions: NonNullable<OverviewResponse["positions"]>) {
  if (!positions.length) {
    return [] as PortfolioRow[];
  }

  return positions.map((position, index) => {
    const quotePrice = asNullableNumber(position.quote?.price) ?? asNumber(position.mark_price, 0);
    const positionValue = asNumber(position.position_value, 0);
    const price = quotePrice || inferPriceFromPosition(positionValue, position.quantity);
    const quoteChangePct = asNumber(position.quote?.change_percent, 0);
    const quoteChangeAbs =
      asNullableNumber(position.quote?.change) ?? (price && quoteChangePct ? (price * quoteChangePct) / 100 : 0);
    const universe = buildUniverseStats(position.symbol, price || positionValue || fallbackPrice(index));

    return {
      ticker: position.symbol,
      name: position.description,
      localizedNames: buildLocalizedNames(position.description),
      price: round(price || fallbackPrice(index)),
      changePct: round(quoteChangePct),
      changeAbs: round(quoteChangeAbs),
      marketCap: universe.marketCap,
      volume: universe.volume,
      sparkline: buildLiveSparkline(price || fallbackPrice(index), index),
      peRatio: universe.peRatio,
      high52w: universe.high52w,
      low52w: universe.low52w,
      shares: asNumber(position.quantity, 0),
    } satisfies PortfolioRow;
  });
}

function buildRowFromQuote(input: {
  ticker: string;
  name: string;
  price: number;
  changePct: number;
  changeAbs: number;
  shares: number;
}) {
  const row = createRowFromQuote({
    ticker: input.ticker,
    name: input.name,
    price: input.price,
    changePct: input.changePct,
    shares: input.shares,
  });
  return {
    ...row,
    changeAbs: round(input.changeAbs),
    sparkline: buildLiveSparkline(input.price, input.ticker.length),
  } satisfies PortfolioRow;
}

async function requestJson<T>(baseUrl: string, path: string): Promise<T> {
  const url = new URL(path, `${baseUrl.replace(/\/$/, "")}/`);
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url.toString(), {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`Backend request failed (${response.status}) for ${path}.`);
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError =
        error instanceof Error
          ? error
          : new Error("Unable to reach the market data backend. Make sure the FastAPI service is running and reachable.");
      if (attempt === 0) {
        await new Promise((resolve) => {
          window.setTimeout(resolve, 350);
        });
      }
    }
  }
  throw lastError ?? new Error("Unable to reach the market data backend. Make sure the FastAPI service is running and reachable.");
}

function mergeRows(baseRows: PortfolioRow[], supplementalRows: PortfolioRow[]) {
  const merged = new Map(baseRows.map((row) => [row.ticker, row]));
  for (const row of supplementalRows) {
    merged.set(row.ticker, row);
  }
  return [...merged.values()];
}

function inferMarketStateFromPositions(positions: NonNullable<OverviewResponse["positions"]>) {
  for (const position of positions) {
    const state = normalizeText(position.quote?.market_state);
    if (state) {
      return state;
    }
  }
  return null;
}

function inferPriceFromPosition(positionValue: number, quantity: number | string | undefined) {
  const shares = asNumber(quantity, 0);
  if (!shares) {
    return 0;
  }
  return positionValue / shares;
}

function fallbackPrice(index: number) {
  return 70 + index * 18 + index * 2.5;
}

function buildLocalizedNames(name: string) {
  return {
    en: name,
    "zh-CN": name,
    "zh-TW": name,
  };
}

function defaultSharesForTicker(ticker: string) {
  const base = ticker.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return 24 + (base % 80);
}

function buildLiveSparkline(price: number, index: number) {
  const points: number[] = [];
  const start = price * 0.95;
  for (let point = 0; point < 30; point += 1) {
    const wobble = Math.sin((point + 1) * 0.33 + index) * 0.015;
    const drift = Math.cos((point + 3) * 0.19 + index) * 0.008;
    points.push(round(start * (1 + wobble + drift)));
  }
  points[points.length - 1] = round(price);
  return points;
}

function asNumber(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asNullableNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeText(value: unknown) {
  const text = String(value ?? "").trim();
  return text.length ? text : null;
}

function round(value: number, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
