export type DashboardMode = "sample" | "live";

export type LocaleKey = "en" | "zh-CN" | "zh-TW";

export interface StockIndicatorSet {
  rsi14: number;
  macd: number;
  signal: number;
  weekChangePct: number;
  rangePosition: number;
}

export interface PortfolioRow {
  ticker: string;
  name: string;
  localizedNames: Record<LocaleKey, string>;
  price: number;
  changePct: number;
  changeAbs: number;
  marketCap: string;
  volume: string;
  sparkline: number[];
  peRatio: number;
  high52w: number;
  low52w: number;
  shares: number;
}

export interface PortfolioSnapshot {
  rows: PortfolioRow[];
  totalValue: number;
  positionValue: number;
  dailyPnl: number;
  cashBalance: number;
  updatedAt: string;
}

const SEED_ROWS: Array<{
  ticker: string;
  name: string;
  localizedNames: Record<LocaleKey, string>;
  basePrice: number;
  shares: number;
}> = [
  {
    ticker: "AAPL",
    name: "Apple Inc.",
    localizedNames: {
      en: "Apple Inc.",
      "zh-CN": "苹果公司",
      "zh-TW": "蘋果公司",
    },
    basePrice: 195.12,
    shares: 88,
  },
  {
    ticker: "MSFT",
    name: "Microsoft Corporation",
    localizedNames: {
      en: "Microsoft Corporation",
      "zh-CN": "微软公司",
      "zh-TW": "微軟公司",
    },
    basePrice: 421.88,
    shares: 39,
  },
  {
    ticker: "NVDA",
    name: "NVIDIA Corporation",
    localizedNames: {
      en: "NVIDIA Corporation",
      "zh-CN": "英伟达公司",
      "zh-TW": "輝達公司",
    },
    basePrice: 118.46,
    shares: 162,
  },
  {
    ticker: "AMZN",
    name: "Amazon.com, Inc.",
    localizedNames: {
      en: "Amazon.com, Inc.",
      "zh-CN": "亚马逊公司",
      "zh-TW": "亞馬遜公司",
    },
    basePrice: 182.77,
    shares: 71,
  },
  {
    ticker: "GOOGL",
    name: "Alphabet Inc.",
    localizedNames: {
      en: "Alphabet Inc.",
      "zh-CN": "字母表公司",
      "zh-TW": "字母表公司",
    },
    basePrice: 174.33,
    shares: 96,
  },
  {
    ticker: "JPM",
    name: "JPMorgan Chase & Co.",
    localizedNames: {
      en: "JPMorgan Chase & Co.",
      "zh-CN": "摩根大通",
      "zh-TW": "摩根大通",
    },
    basePrice: 205.14,
    shares: 54,
  },
  {
    ticker: "XOM",
    name: "Exxon Mobil Corporation",
    localizedNames: {
      en: "Exxon Mobil Corporation",
      "zh-CN": "埃克森美孚",
      "zh-TW": "艾克森美孚",
    },
    basePrice: 112.27,
    shares: 124,
  },
  {
    ticker: "KO",
    name: "The Coca-Cola Company",
    localizedNames: {
      en: "The Coca-Cola Company",
      "zh-CN": "可口可乐公司",
      "zh-TW": "可口可樂公司",
    },
    basePrice: 64.58,
    shares: 206,
  },
  {
    ticker: "ORCL",
    name: "Oracle Corporation",
    localizedNames: {
      en: "Oracle Corporation",
      "zh-CN": "甲骨文公司",
      "zh-TW": "甲骨文公司",
    },
    basePrice: 141.66,
    shares: 83,
  },
  {
    ticker: "TSM",
    name: "Taiwan Semiconductor Manufacturing Company",
    localizedNames: {
      en: "Taiwan Semiconductor Manufacturing Company",
      "zh-CN": "台积电",
      "zh-TW": "台積電",
    },
    basePrice: 169.31,
    shares: 94,
  },
];

export function createSampleSnapshot(): PortfolioSnapshot {
  const rows = SEED_ROWS.map((seed) =>
    buildRow(seed.ticker, seed.name, seed.localizedNames, seed.basePrice, seed.shares),
  );
  return snapshotFromRows(rows);
}

export function createRowFromQuote(input: {
  ticker: string;
  name: string;
  price: number;
  changePct?: number;
  shares?: number;
}) {
  const shares = input.shares ?? defaultSharesForTicker(input.ticker);
  return buildRow(
    input.ticker,
    input.name,
    buildDefaultLocalizedNames(input.ticker, input.name),
    input.price,
    shares,
    input.changePct,
  );
}

export function advanceSampleRows(rows: PortfolioRow[]): PortfolioRow[] {
  const next = rows.map((row) => ({ ...row, sparkline: [...row.sparkline] }));
  const count = Math.max(1, Math.min(3, 1 + Math.floor(pseudoRandom(Date.now()) * 3)));
  const indexes = sampleIndexes(next.length, count, Date.now());
  for (const index of indexes) {
    const row = next[index];
    const volatility = clamp(0.0025 + pseudoRandom(row.ticker.length * 997) * 0.006, 0.0025, 0.0085);
    const directionBias = pseudoRandom(hash(row.ticker) + row.sparkline.length) - 0.5;
    const rawMove = (pseudoRandom(hash(row.ticker) + Date.now()) - 0.5) * volatility;
    const drift = directionBias * 0.0012;
    const changePct = clamp(rawMove + drift, -0.012, 0.012);
    const nextPrice = Math.max(0.5, row.price * (1 + changePct));
    next[index] = updateRow(row, nextPrice, changePct * 100);
  }
  return next;
}

export function snapshotFromRows(rows: PortfolioRow[]): PortfolioSnapshot {
  const positionValue = rows.reduce((sum, row) => sum + row.price * row.shares, 0);
  const dailyPnl = rows.reduce((sum, row) => sum + row.changeAbs * row.shares, 0);
  const cashBalance = Math.max(0, positionValue * 0.0825);
  return {
    rows,
    totalValue: positionValue + cashBalance,
    positionValue,
    dailyPnl,
    cashBalance,
    updatedAt: new Date().toISOString(),
  };
}

export function buildHistoryPoints(row: PortfolioRow, points = 30) {
  const history = row.sparkline.slice(-points);
  return history.map((price, index) => ({
    label: index + 1,
    price,
  }));
}

export function getLocalizedStockName(
  row: PortfolioRow,
  locale: LocaleKey = "en",
) {
  return row.localizedNames[locale] || row.localizedNames.en || row.name;
}

export function buildStockIndicators(row: PortfolioRow): StockIndicatorSet {
  const closes = row.sparkline.length >= 2 ? row.sparkline : [row.price, row.price * 0.98];
  const rsi14 = computeRsi(closes, 14);
  const ema12Series = computeEmaSeries(closes, 12);
  const ema26Series = computeEmaSeries(closes, 26);
  const macdSeries = ema12Series.map((value, index) => value - ema26Series[index]);
  const signalSeries = computeEmaSeries(macdSeries, 9);
  const weekAnchor = closes[Math.max(0, closes.length - 8)];
  const weekChangePct = weekAnchor === 0 ? 0 : ((closes.at(-1) ?? row.price) - weekAnchor) / weekAnchor * 100;
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const rangePosition = max === min ? 50 : (((closes.at(-1) ?? row.price) - min) / (max - min)) * 100;

  return {
    rsi14: round(rsi14, 1),
    macd: round(macdSeries.at(-1) ?? 0, 2),
    signal: round(signalSeries.at(-1) ?? 0, 2),
    weekChangePct: round(weekChangePct, 2),
    rangePosition: round(rangePosition, 1),
  };
}

export function buildUniverseStats(ticker: string, price: number) {
  const seed = hash(ticker);
  const marketCapValue = price * (18_000_000 + (seed % 85_000_000));
  const volumeValue = 900_000 + (seed % 54_000_000);
  const peRatio = 10 + ((seed % 280) / 10);
  const high52w = price * (1.04 + ((seed % 12) / 100));
  const low52w = price * (0.78 - ((seed % 7) / 100));
  return {
    marketCap: compactAmount(marketCapValue),
    volume: compactAmount(volumeValue),
    peRatio: Number(peRatio.toFixed(1)),
    high52w: round(high52w),
    low52w: round(low52w),
  };
}

function buildRow(
  ticker: string,
  name: string,
  localizedNames: Record<LocaleKey, string>,
  price: number,
  shares: number,
  changePctInput?: number,
): PortfolioRow {
  const seed = hash(ticker);
  const changePct =
    changePctInput ??
    round((pseudoRandom(seed + Math.floor(price * 10)) - 0.5) * 1.45, 2);
  const changeAbs = round((price * changePct) / 100, 2);
  const history = buildSparkline(price, seed);
  const stats = buildUniverseStats(ticker, price);
  return {
    ticker,
    name,
    localizedNames,
    price: round(price),
    changePct,
    changeAbs,
    marketCap: stats.marketCap,
    volume: stats.volume,
    sparkline: history,
    peRatio: stats.peRatio,
    high52w: stats.high52w,
    low52w: stats.low52w,
    shares,
  };
}

function buildDefaultLocalizedNames(ticker: string, name: string) {
  return {
    en: name,
    "zh-CN": name,
    "zh-TW": name,
  };
}

function updateRow(row: PortfolioRow, price: number, changePct: number): PortfolioRow {
  const nextSparkline = [...row.sparkline.slice(-29), round(price)];
  const stats = buildUniverseStats(row.ticker, price);
  return {
    ...row,
    price: round(price),
    changePct: round(changePct, 2),
    changeAbs: round((price * changePct) / 100, 2),
    marketCap: stats.marketCap,
    volume: stats.volume,
    sparkline: nextSparkline,
    peRatio: stats.peRatio,
    high52w: stats.high52w,
    low52w: stats.low52w,
  };
}

function buildSparkline(price: number, seed: number) {
  const values = [price * (1 - 0.04 + (pseudoRandom(seed) - 0.5) * 0.02)];
  for (let index = 1; index < 30; index += 1) {
    const previous = values[index - 1];
    const drift = (pseudoRandom(seed + index * 17) - 0.5) * 0.018;
    const next = Math.max(0.5, previous * (1 + drift));
    values.push(round(next));
  }
  values[values.length - 1] = round(price);
  return values;
}

function defaultSharesForTicker(ticker: string) {
  const seed = hash(ticker);
  return 40 + (seed % 140);
}

function compactAmount(value: number) {
  if (value >= 1_000_000_000_000) {
    return `${round(value / 1_000_000_000_000, 2)}T`;
  }
  if (value >= 1_000_000_000) {
    return `${round(value / 1_000_000_000, 2)}B`;
  }
  if (value >= 1_000_000) {
    return `${round(value / 1_000_000, 2)}M`;
  }
  if (value >= 1_000) {
    return `${round(value / 1_000, 1)}K`;
  }
  return round(value, 0).toString();
}

function sampleIndexes(length: number, count: number, seedValue: number) {
  const chosen = new Set<number>();
  let cursor = seedValue;
  while (chosen.size < count && chosen.size < length) {
    cursor = hash(`${cursor}-${chosen.size}`);
    chosen.add(cursor % length);
  }
  return [...chosen];
}

function pseudoRandom(value: number) {
  const x = Math.sin(value) * 10000;
  return x - Math.floor(x);
}

function hash(value: string | number) {
  const text = String(value);
  let acc = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    acc ^= text.charCodeAt(index);
    acc = Math.imul(acc, 16777619);
  }
  return acc >>> 0;
}

function round(value: number, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function computeEmaSeries(values: number[], period: number) {
  if (!values.length) {
    return [0];
  }
  const multiplier = 2 / (period + 1);
  const result = [values[0]];
  for (let index = 1; index < values.length; index += 1) {
    result.push(values[index] * multiplier + result[index - 1] * (1 - multiplier));
  }
  return result;
}

function computeRsi(values: number[], period: number) {
  if (values.length <= period) {
    return 50;
  }
  let gains = 0;
  let losses = 0;
  for (let index = 1; index <= period; index += 1) {
    const delta = values[index] - values[index - 1];
    if (delta >= 0) {
      gains += delta;
    } else {
      losses += Math.abs(delta);
    }
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let index = period + 1; index < values.length; index += 1) {
    const delta = values[index] - values[index - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? Math.abs(delta) : 0;
    avgGain = ((avgGain * (period - 1)) + gain) / period;
    avgLoss = ((avgLoss * (period - 1)) + loss) / period;
  }
  if (avgLoss === 0) {
    return 100;
  }
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}
