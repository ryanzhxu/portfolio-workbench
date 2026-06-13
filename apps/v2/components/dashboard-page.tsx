"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookmarkMinus, Menu, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AnimatedNumber } from "@/components/animated-number";
import { DetailDrawer } from "@/components/detail-drawer";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SearchBar } from "@/components/search-bar";
import { StockTable } from "@/components/stock-table";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Sheet } from "@/components/ui/sheet";
import {
  fetchLiveSnapshot,
  fetchWatchlistRow,
  isMarketOpen,
  resolveApiBaseUrl,
  searchMarketSymbols,
  type LivePortfolioSnapshot,
  type MarketSearchMatch,
} from "@/lib/live-api";
import {
  advanceSampleRows,
  buildStockIndicators,
  createSampleSnapshot,
  getLocalizedStockName,
  snapshotFromRows,
  type DashboardMode,
  type LocaleKey,
  type PortfolioRow,
  type PortfolioSnapshot,
} from "@/lib/portfolio-data";
import { cn } from "@/lib/cn";
import { formatCompact, formatCurrency, formatShortTime, formatSignedCurrency } from "@/lib/format";

type Notice = {
  tone: "positive" | "negative" | "muted";
  message: string;
} | null;

const SAMPLE_REFRESH_MS = 2_200;
const LIVE_REFRESH_OPEN_MS = 10_000;
const LIVE_REFRESH_CLOSED_MS = 60_000;
const LIVE_RETRY_MS = 15_000;

export function DashboardPage({ mode }: { mode: DashboardMode }) {
  const { t, i18n } = useTranslation();
  const [snapshot, setSnapshot] = useState<PortfolioSnapshot>(() => createSampleSnapshot());
  const [selectedTicker, setSelectedTicker] = useState<string | null>(snapshot.rows[0]?.ticker ?? null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [flashState, setFlashState] = useState<Record<string, "positive" | "negative">>({});
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [watchlistTickers, setWatchlistTickers] = useState<string[]>([]);
  const [supplementalTickers, setSupplementalTickers] = useState<string[]>([]);
  const [loading, setLoading] = useState(mode === "live");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [marketState, setMarketState] = useState<string | null>(null);
  const previousRows = useRef<PortfolioRow[]>(snapshot.rows);
  const locale = useMemo(
    () => getLocaleKey(i18n.resolvedLanguage || i18n.language || "en"),
    [i18n.language, i18n.resolvedLanguage],
  );
  const apiBaseUrl = useMemo(() => resolveApiBaseUrl(), []);

  const localizedRows = useMemo(
    () => snapshot.rows.map((row) => ({ ...row, name: getLocalizedStockName(row, locale) })),
    [locale, snapshot.rows],
  );
  const watchlistSet = useMemo(() => new Set(watchlistTickers), [watchlistTickers]);
  const supplementalSet = useMemo(() => new Set(supplementalTickers), [supplementalTickers]);
  const watchlistRows = useMemo(
    () => localizedRows.filter((row) => watchlistSet.has(row.ticker)),
    [localizedRows, watchlistSet],
  );
  const selectedRow = useMemo(
    () => localizedRows.find((row) => row.ticker === selectedTicker) ?? localizedRows[0] ?? null,
    [localizedRows, selectedTicker],
  );
  const selectedIndicators = useMemo(
    () => (selectedRow ? buildStockIndicators(selectedRow) : null),
    [selectedRow],
  );
  const topMovers = useMemo(
    () =>
      [...localizedRows]
        .sort((left, right) => right.changePct - left.changePct)
        .slice(0, 4),
    [localizedRows],
  );
  const laggards = useMemo(
    () =>
      [...localizedRows]
        .sort((left, right) => left.changePct - right.changePct)
        .slice(0, 4),
    [localizedRows],
  );

  const updateSnapshot = useCallback((next: PortfolioSnapshot) => {
    setSnapshot((current) => {
      const previousMap = new Map(current.rows.map((row) => [row.ticker, row]));
      const nextFlash: Record<string, "positive" | "negative"> = {};
      for (const row of next.rows) {
        const before = previousMap.get(row.ticker);
        if (!before || before.price === row.price) {
          continue;
        }
        nextFlash[row.ticker] = row.price > before.price ? "positive" : "negative";
      }
      if (Object.keys(nextFlash).length > 0) {
        setFlashState((currentFlash) => ({ ...currentFlash, ...nextFlash }));
        window.setTimeout(() => {
          setFlashState((currentFlash) => {
            const copy = { ...currentFlash };
            for (const ticker of Object.keys(nextFlash)) {
              delete copy[ticker];
            }
            return copy;
          });
        }, 1_000);
      }
      previousRows.current = next.rows;
      return next;
    });
  }, []);

  const refreshLiveSnapshot = useCallback(async () => {
    const next = await fetchLiveSnapshot(apiBaseUrl, supplementalTickers, previousRows.current);
    setMarketState(next.marketState);
    updateSnapshot(next);
    return next;
  }, [apiBaseUrl, supplementalTickers, updateSnapshot]);

  const refresh = useCallback(async () => {
    if (mode === "sample") {
      updateSnapshot(snapshotFromRows(advanceSampleRows(previousRows.current)));
      return;
    }
    try {
      setLoading(true);
      setError(null);
      await refreshLiveSnapshot();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to refresh live data.");
    } finally {
      setLoading(false);
    }
  }, [mode, refreshLiveSnapshot, updateSnapshot]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const schedule = (delay: number, task: () => Promise<void> | void) => {
      timer = window.setTimeout(() => {
        void task();
      }, delay);
    };

    const runSample = () => {
      if (cancelled) {
        return;
      }
      updateSnapshot(snapshotFromRows(advanceSampleRows(previousRows.current)));
      schedule(SAMPLE_REFRESH_MS, runSample);
    };

    const runLive = async (initial = false) => {
      try {
        if (initial) {
          setLoading(true);
        }
        if (!cancelled) {
          setError(null);
        }
        const next = await refreshLiveSnapshot();
        if (!cancelled) {
          schedule(isMarketOpen(next) ? LIVE_REFRESH_OPEN_MS : LIVE_REFRESH_CLOSED_MS, runLive);
        }
      } catch (failure) {
        if (!cancelled) {
          setError(failure instanceof Error ? failure.message : "Unable to load live data.");
          schedule(LIVE_RETRY_MS, runLive);
        }
      } finally {
        if (!cancelled && initial) {
          setLoading(false);
        }
      }
    };

    if (mode === "live") {
      void runLive(true);
    } else {
      runSample();
    }

    return () => {
      cancelled = true;
      if (timer) {
        window.clearTimeout(timer);
      }
    };
  }, [mode, refreshLiveSnapshot, updateSnapshot]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    try {
      const storedWatchlist = window.localStorage.getItem("v2-watchlist");
      if (storedWatchlist) {
        const parsed = JSON.parse(storedWatchlist);
        if (Array.isArray(parsed)) {
          setWatchlistTickers(parsed.filter((value): value is string => typeof value === "string"));
        }
      }
      const storedSupplemental = window.localStorage.getItem("v2-supplemental");
      if (storedSupplemental) {
        const parsed = JSON.parse(storedSupplemental);
        if (Array.isArray(parsed)) {
          setSupplementalTickers(parsed.filter((value): value is string => typeof value === "string"));
        }
      }
    } catch {
      // Ignore malformed local state.
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    try {
      window.localStorage.setItem("v2-watchlist", JSON.stringify(watchlistTickers));
      window.localStorage.setItem("v2-supplemental", JSON.stringify(supplementalTickers));
    } catch {
      // Ignore storage failures.
    }
  }, [supplementalTickers, watchlistTickers]);

  useEffect(() => {
    if (!selectedTicker && localizedRows.length > 0) {
      setSelectedTicker(localizedRows[0].ticker);
    }
  }, [localizedRows, selectedTicker]);

  useEffect(() => {
    if (selectedTicker && !localizedRows.some((row) => row.ticker === selectedTicker) && localizedRows.length > 0) {
      setSelectedTicker(localizedRows[0].ticker);
    }
  }, [localizedRows, selectedTicker]);

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = window.setTimeout(() => setNotice(null), 2_500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const upsertBoardRow = useCallback((row: PortfolioRow) => {
    updateSnapshot({
      ...snapshot,
      rows: [row, ...snapshot.rows.filter((current) => current.ticker !== row.ticker)],
      updatedAt: new Date().toISOString(),
    });
  }, [snapshot, updateSnapshot]);

  const addMatchToWatchlist = useCallback(async (match: MarketSearchMatch) => {
    const ticker = match.symbol.toUpperCase();
    if (watchlistSet.has(ticker)) {
      setNotice({ tone: "muted", message: t("notice.already", { ticker }) });
      return;
    }

    const existing = snapshot.rows.find((row) => row.ticker === ticker);
    if (existing) {
      setWatchlistTickers((current) => [ticker, ...current.filter((value) => value !== ticker)]);
      setSelectedTicker(ticker);
      setDetailOpen(true);
      setNotice({ tone: "positive", message: t("notice.added", { ticker }) });
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const row = await fetchWatchlistRow(apiBaseUrl, ticker);
      setSupplementalTickers((current) => [ticker, ...current.filter((value) => value !== ticker)]);
      setWatchlistTickers((current) => [ticker, ...current.filter((value) => value !== ticker)]);
      upsertBoardRow(row);
      setSelectedTicker(ticker);
      setDetailOpen(true);
      setNotice({ tone: "positive", message: t("notice.added", { ticker }) });
    } catch (failure) {
      setNotice({
        tone: "negative",
        message: failure instanceof Error ? failure.message : `Unable to add ${ticker}.`,
      });
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, snapshot.rows, t, upsertBoardRow, watchlistSet]);

  const toggleWatchlist = useCallback((row: PortfolioRow) => {
    const ticker = row.ticker;
    if (watchlistSet.has(ticker)) {
      setWatchlistTickers((current) => current.filter((value) => value !== ticker));
      if (supplementalSet.has(ticker)) {
        setSupplementalTickers((current) => current.filter((value) => value !== ticker));
        updateSnapshot({
          ...snapshot,
          rows: snapshot.rows.filter((current) => current.ticker !== ticker),
          updatedAt: new Date().toISOString(),
        });
      }
      setNotice({ tone: "muted", message: t("notice.removed", { ticker }) });
      return;
    }

    setWatchlistTickers((current) => [ticker, ...current.filter((value) => value !== ticker)]);
    setNotice({ tone: "positive", message: t("notice.added", { ticker }) });
  }, [snapshot, supplementalSet, t, updateSnapshot, watchlistSet]);

  const dailyTone = snapshot.dailyPnl >= 0 ? "positive" : "negative";
  const sidebarTone = mode === "live" ? "Live board" : "Scenario board";
  const liveStatusLabel =
    mode !== "live"
      ? "Animated sample flow"
      : isMarketOpen({ ...snapshot, marketState } as LivePortfolioSnapshot)
        ? t("live.marketOpen")
        : marketState
          ? t("live.marketClosed")
          : t("live.marketUnknown");

  const sidebar = (
    <div className="flex h-full w-72 flex-col border-r border-border bg-panel/95 backdrop-blur">
      <div className="border-b border-border px-5 py-6">
        <div className="text-[10px] uppercase tracking-[0.3em] text-[color:var(--muted)]">{sidebarTone}</div>
        <div className="mt-3 text-xl font-medium tracking-[-0.03em]">{t("app.wordmark")}</div>
        <div className="mt-2 text-sm text-[color:var(--muted)]">Quiet, dense, and designed to read in one glance.</div>
      </div>
      <div className="border-b border-border px-4 py-4">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="border border-border px-3 py-3">
            <div className="uppercase tracking-[0.16em] text-[color:var(--muted)]">Rows</div>
            <div className="mt-2 text-lg font-medium numeric">{snapshot.rows.length}</div>
          </div>
          <div className="border border-border px-3 py-3">
            <div className="uppercase tracking-[0.16em] text-[color:var(--muted)]">Mode</div>
            <div className="mt-2 text-lg font-medium">{mode.toUpperCase()}</div>
          </div>
        </div>
      </div>
      <nav className="flex-1 px-4 py-4">
        <div className="space-y-1">
          {[
            { id: "dashboard", label: t("app.dashboard") },
            { id: "holdings", label: t("app.holdings") },
            { id: "watchlist", label: t("app.watchlist") },
          ].map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="block border border-transparent px-3 py-3 text-sm text-[color:var(--muted)] transition-colors hover:border-border hover:bg-muted/10 hover:text-foreground"
            >
              {item.label}
            </a>
          ))}
        </div>
        <div className="mt-6 border border-border px-4 py-4">
          <div className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">Session</div>
          <div className="mt-3 text-sm leading-6 text-[color:var(--muted)]">{liveStatusLabel}</div>
        </div>
      </nav>
      <div className="space-y-3 border-t border-border px-4 py-4">
        <ThemeToggle />
        <LanguageSwitcher />
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1680px] gap-4 px-3 py-3 sm:px-4 lg:px-5 xl:px-6">
        <div className="hidden xl:block xl:sticky xl:top-4 xl:h-[calc(100vh-2rem)]">{sidebar}</div>

        <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen} ariaLabel="Navigation">
          {sidebar}
        </Sheet>

        <main className="min-w-0 flex-1 space-y-5">
          <section className="border border-border bg-panel/95 px-4 py-4 backdrop-blur sm:px-5 sm:py-5">
            <div className="flex flex-col gap-5 2xl:flex-row 2xl:items-end 2xl:justify-between">
              <div className="max-w-3xl">
                <Button
                  variant="outline"
                  size="icon"
                  className="mb-4 xl:hidden"
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="Open navigation"
                >
                  <Menu className="h-4 w-4" />
                </Button>
                <div className="inline-flex items-center gap-2 border border-border px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
                  {mode === "live" ? t("live.banner") : "Scenario surface"}
                </div>
                <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-2">
                  <div className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
                    {t("header.portfolioValue")}
                  </div>
                  <div className="text-4xl font-medium tracking-[-0.05em] sm:text-5xl 2xl:text-6xl">
                    <AnimatedNumber value={snapshot.totalValue} />
                  </div>
                </div>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-[color:var(--muted)]">
                  {mode === "live"
                    ? "A live read on your portfolio with restrained motion, clear hierarchy, and backend-sourced detail."
                    : "A calm market surface for testing layout, motion, and symbol detail without the noise of a full production feed."}
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 2xl:w-[42rem] 2xl:grid-cols-4">
                <StatPanel
                  label={t("header.portfolioValue")}
                  value={formatCurrency(snapshot.totalValue)}
                  hint={formatShortTime(snapshot.updatedAt)}
                />
                <StatPanel
                  label={t("header.dailyPnl")}
                  value={formatSignedCurrency(snapshot.dailyPnl)}
                  hint={`${Math.abs((snapshot.dailyPnl / Math.max(snapshot.totalValue, 1)) * 100).toFixed(2)}% of portfolio`}
                  tone={dailyTone}
                />
                <StatPanel label="Cash" value={formatCurrency(snapshot.cashBalance)} hint="Available to deploy" />
                <StatPanel label="Positions" value={snapshot.rows.length.toString()} hint={`${formatCompact(snapshot.positionValue)} invested`} />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Badge tone={dailyTone}>{mode === "live" ? "Live market feed" : "Animated market tape"}</Badge>
              <Badge tone="muted">Responsive board</Badge>
              <Badge tone="muted">Right-side detail sheet</Badge>
              <Badge tone="muted">{liveStatusLabel}</Badge>
            </div>
          </section>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="space-y-5">
              <section className="border border-border bg-panel px-4 py-4 sm:px-5">
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
                  <SearchBar
                    onSearch={(query) => searchMarketSymbols(apiBaseUrl, query)}
                    onAdd={addMatchToWatchlist}
                    watching={watchlistSet}
                  />
                  <div className="flex items-center justify-between gap-3 lg:block">
                    <div className="text-xs text-[color:var(--muted)]">
                      {mode === "live" ? liveStatusLabel : "Sample motion updates continuously for layout testing."}
                    </div>
                    <Button variant="secondary" size="sm" onClick={refresh} disabled={loading} className="mt-0 lg:mt-3">
                      <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
                      <span className="text-xs uppercase tracking-[0.16em]">Refresh</span>
                    </Button>
                  </div>
                </div>
              </section>

              {notice ? (
                <div
                  className={cn(
                    "border px-4 py-3 text-sm",
                    notice.tone === "negative" && "border-[color:rgb(244_63_94_/_0.25)] bg-[rgb(136_19_55_/_0.16)] text-[color:var(--color-negative)]",
                    notice.tone === "positive" && "border-[color:rgb(16_185_129_/_0.22)] bg-[rgb(6_78_59_/_0.16)] text-[color:var(--color-positive)]",
                    notice.tone === "muted" && "border-border bg-panel text-[color:var(--muted)]",
                  )}
                >
                  {notice.message}
                </div>
              ) : null}

              {error ? (
                <div className="border border-[color:rgb(244_63_94_/_0.25)] bg-[rgb(136_19_55_/_0.16)] px-4 py-3 text-sm text-[color:var(--color-negative)]">
                  {error}
                </div>
              ) : null}

              <section id="dashboard" className="space-y-3">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
                      {t("app.dashboard")}
                    </div>
                    <h2 className="mt-2 text-sm font-medium text-foreground">Table of holdings and live movement</h2>
                  </div>
                  <div className="text-xs text-[color:var(--muted)]">{snapshot.rows.length} rows on the board</div>
                </div>
                <Separator />
                <Card className="overflow-hidden">
                  <CardContent className="px-0 py-0">
                    <StockTable
                      rows={localizedRows}
                      flashState={flashState}
                      watchlistTickers={watchlistSet}
                      onToggleWatchlist={toggleWatchlist}
                      onRowClick={(row) => {
                        setSelectedTicker(row.ticker);
                        setDetailOpen(true);
                      }}
                    />
                  </CardContent>
                </Card>
              </section>

              <section id="holdings" className="space-y-3">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
                      {t("app.holdings")}
                    </div>
                    <h2 className="mt-2 text-sm font-medium text-foreground">Concentrated names with a calmer spread of movement</h2>
                  </div>
                </div>
                <Separator />
                <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_18rem]">
                  <Card>
                    <CardContent className="px-4 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm text-[color:var(--muted)]">{localizedRows.length} symbols on the board</p>
                        <Badge tone="muted">Top holders</Badge>
                      </div>
                      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {localizedRows.slice(0, 6).map((row) => (
                          <div key={row.ticker} className="overflow-hidden border border-border px-3 py-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="font-mono text-sm font-medium">{row.ticker}</div>
                                <div className="mt-1 truncate text-xs text-[color:var(--muted)]">{row.name}</div>
                              </div>
                              <Badge className="shrink-0 whitespace-nowrap" tone={row.changePct >= 0 ? "positive" : "negative"}>
                                {row.changePct >= 0 ? "+" : ""}
                                {row.changePct.toFixed(2)}%
                              </Badge>
                            </div>
                            <div className="mt-4 text-sm numeric">{formatCurrency(row.price)}</div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
                        Market rhythm
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <MiniList title="Top movers" rows={topMovers} />
                      <MiniList title="Cooling off" rows={laggards} />
                    </CardContent>
                  </Card>
                </div>
              </section>

              <section id="watchlist" className="space-y-3 pb-8">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
                      {t("app.watchlist")}
                    </div>
                    <h2 className="mt-2 text-sm font-medium text-foreground">Saved names with the cleanest read</h2>
                  </div>
                </div>
                <Separator />
                <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                  {watchlistRows.length > 0 ? (
                    watchlistRows.map((row) => (
                      <Card key={row.ticker} className="overflow-hidden">
                        <CardContent className="flex flex-wrap items-start justify-between gap-3 px-4 py-4">
                          <div className="min-w-0 flex-1">
                            <div className="font-mono text-sm font-medium">{row.ticker}</div>
                            <div className="mt-1 truncate text-xs text-[color:var(--muted)]">{row.name}</div>
                            <div className="mt-3 numeric text-sm">{formatCurrency(row.price)}</div>
                          </div>
                          <div className="flex items-center gap-2 sm:flex-col sm:items-end">
                            <Badge className="shrink-0 whitespace-nowrap" tone={row.changePct >= 0 ? "positive" : "negative"}>
                              {row.changePct >= 0 ? "+" : ""}
                              {row.changePct.toFixed(2)}%
                            </Badge>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-11 w-11"
                              onClick={() => toggleWatchlist(row)}
                              aria-label={t("drawer.removeWatchlist")}
                              title={t("drawer.removeWatchlist")}
                            >
                              <BookmarkMinus className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))
                  ) : (
                    <Card className="overflow-hidden sm:col-span-2 2xl:col-span-4">
                      <CardContent className="px-4 py-4 text-sm text-[color:var(--muted)]">
                        No watchlist names yet. Use search or the bookmark controls in the table to add one.
                      </CardContent>
                    </Card>
                  )}
                </div>
              </section>
            </div>

            <aside className="space-y-5 2xl:sticky 2xl:top-4 2xl:h-fit">
              <Card className="overflow-hidden">
                <CardHeader className="border-b border-border px-5 py-4">
                  <CardTitle className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">Focus</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 px-5 py-4">
                  {selectedRow ? (
                    <>
                      <div>
                        <div className="font-mono text-sm">{selectedRow.ticker}</div>
                        <h3 className="mt-1 text-lg font-medium leading-tight">{selectedRow.name}</h3>
                      </div>
                      <div className="space-y-2">
                        <div className="text-3xl font-medium tracking-[-0.04em]">{formatCurrency(selectedRow.price)}</div>
                        <div className={cn(selectedRow.changePct >= 0 ? "text-[color:var(--color-positive)]" : "text-[color:var(--color-negative)]")}>
                          {selectedRow.changePct >= 0 ? "+" : ""}
                          {selectedRow.changePct.toFixed(2)}%
                        </div>
                      </div>
                      <Separator />
                      <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-1">
                        <Stat label={t("drawer.marketCap")} value={selectedRow.marketCap} />
                        <Stat label={t("drawer.volume")} value={selectedRow.volume} />
                        <Stat label={t("drawer.peRatio")} value={selectedRow.peRatio.toFixed(1)} />
                        <Stat label={t("drawer.shares")} value={formatCompact(selectedRow.shares)} />
                      </div>
                      {selectedIndicators ? (
                        <>
                          <Separator />
                          <div>
                            <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                              {t("drawer.indicators")}
                            </div>
                            <div className="mt-3 grid gap-2 sm:grid-cols-2 2xl:grid-cols-1">
                              <Stat label={t("drawer.rsi14")} value={selectedIndicators.rsi14.toFixed(1)} />
                              <Stat label={t("drawer.macd")} value={selectedIndicators.macd.toFixed(2)} />
                              <Stat label={t("drawer.signal")} value={selectedIndicators.signal.toFixed(2)} />
                              <Stat label={t("drawer.weekChange")} value={`${selectedIndicators.weekChangePct.toFixed(2)}%`} />
                              <Stat label={t("drawer.rangePosition")} value={`${selectedIndicators.rangePosition.toFixed(1)}%`} />
                            </div>
                          </div>
                        </>
                      ) : null}
                    </>
                  ) : (
                    <div className="text-sm text-[color:var(--muted)]">Select a symbol to inspect its detail and indicators.</div>
                  )}
                </CardContent>
              </Card>
            </aside>
          </div>
        </main>
      </div>

      <DetailDrawer
        row={selectedRow}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        isWatchlisted={selectedRow ? watchlistSet.has(selectedRow.ticker) : false}
        onToggleWatchlist={() => {
          if (selectedRow) {
            toggleWatchlist(selectedRow);
          }
        }}
      />
    </div>
  );
}

function StatPanel({
  label,
  value,
  hint,
  tone = "muted",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "positive" | "negative" | "muted";
}) {
  return (
    <div className="border border-border px-4 py-4">
      <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">{label}</div>
      <div
        className={cn(
          "mt-2 text-lg font-medium",
          tone === "positive" && "text-[color:var(--color-positive)]",
          tone === "negative" && "text-[color:var(--color-negative)]",
        )}
      >
        {value}
      </div>
      <div className="mt-1 text-xs text-[color:var(--muted)]">{hint}</div>
    </div>
  );
}

function MiniList({ title, rows }: { title: string; rows: PortfolioRow[] }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">{title}</div>
      <div className="mt-3 space-y-2">
        {rows.map((row) => (
          <div key={row.ticker} className="flex items-center justify-between gap-3 border border-border px-3 py-3">
            <div className="min-w-0 flex-1">
              <div className="font-mono text-sm">{row.ticker}</div>
              <div className="mt-1 truncate text-xs text-[color:var(--muted)]">{row.name}</div>
            </div>
            <div className={cn("text-sm font-medium", row.changePct >= 0 ? "text-[color:var(--color-positive)]" : "text-[color:var(--color-negative)]")}>
              {row.changePct >= 0 ? "+" : ""}
              {row.changePct.toFixed(2)}%
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-border px-3 py-3">
      <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">{label}</div>
      <div className="mt-1 break-words text-sm font-medium">{value}</div>
    </div>
  );
}

function getLocaleKey(language: string): LocaleKey {
  if (language.startsWith("zh-TW") || language.startsWith("zh-HK")) {
    return "zh-TW";
  }
  if (language.startsWith("zh")) {
    return "zh-CN";
  }
  return "en";
}
