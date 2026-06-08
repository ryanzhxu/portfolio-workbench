import type { PortfolioRow, PortfolioSnapshot } from "@/lib/portfolio-data";
import { buildUniverseStats, createRowFromQuote, snapshotFromRows } from "@/lib/portfolio-data";

type OverviewResponse = {
  summary?: {
    total_value?: number;
    total_position_value?: number;
    cash_balance?: number;
    total_unrealized_pnl?: number;
    total_realized_pnl?: number;
    daily_gain?: number | null;
    report_date?: string | null;
  };
  positions?: Array<{
    symbol: string;
    description: string;
    quantity: number;
    position_value: number;
    average_cost?: number;
    mark_price?: number;
    quote?: {
      price?: number | string | null;
      change?: number | string | null;
      change_percent?: number | string | null;
    } | null;
  }>;
};

const FALLBACK_ROWS = [
  { ticker: "AAPL", name: "Apple Inc." },
  { ticker: "MSFT", name: "Microsoft Corporation" },
  { ticker: "NVDA", name: "NVIDIA Corporation" },
  { ticker: "AMZN", name: "Amazon.com, Inc." },
  { ticker: "GOOGL", name: "Alphabet Inc." },
  { ticker: "JPM", name: "JPMorgan Chase & Co." },
  { ticker: "XOM", name: "Exxon Mobil Corporation" },
  { ticker: "KO", name: "The Coca-Cola Company" },
];

export async function fetchLiveSnapshot(baseUrl: string): Promise<PortfolioSnapshot> {
  const url = new URL("/dashboard/overview", baseUrl);
  const response = await fetch(url.toString(), {
    cache: "no-store",
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Unable to load live portfolio: ${response.status}`);
  }

  const payload = (await response.json()) as OverviewResponse;
  const positions = payload.positions ?? [];

  const rows: PortfolioRow[] = (positions.length ? positions : FALLBACK_ROWS).map((position, index) => {
    if ("symbol" in position) {
      const quotePrice = Number(position.quote?.price ?? position.mark_price ?? 0);
      const quoteChangePct = Number(position.quote?.change_percent ?? 0);
      const quoteChangeAbs =
        Number(position.quote?.change ?? 0) || (quotePrice * quoteChangePct) / 100;
      const universe = buildUniverseStats(position.symbol, quotePrice || Number(position.position_value ?? 0));
      return {
        ticker: position.symbol,
        name: position.description,
        localizedNames: buildLocalizedNames(position.description),
        price: round(quotePrice || Number(position.position_value ?? 0)),
        changePct: round(quoteChangePct),
        changeAbs: round(quoteChangeAbs),
        marketCap: universe.marketCap,
        volume: universe.volume,
        sparkline: buildLiveSparkline(quotePrice || Number(position.position_value ?? 0), index),
        peRatio: universe.peRatio,
        high52w: universe.high52w,
        low52w: universe.low52w,
        shares: Number(position.quantity ?? 0),
      };
    }

  return createRowFromQuote({
      ticker: position.ticker,
      name: position.name,
      price: fallbackPrice(index),
      shares: 48 + index * 11,
    });
  });

  if (payload.summary) {
    return {
      rows,
      totalValue: Number(payload.summary.total_value ?? snapshotFromRows(rows).totalValue),
      positionValue: Number(
        payload.summary.total_position_value ?? snapshotFromRows(rows).positionValue,
      ),
      dailyPnl: Number(payload.summary.daily_gain ?? snapshotFromRows(rows).dailyPnl),
      cashBalance: Number(payload.summary.cash_balance ?? snapshotFromRows(rows).cashBalance),
      updatedAt: new Date().toISOString(),
    };
  }

  return snapshotFromRows(rows);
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

function round(value: number, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
