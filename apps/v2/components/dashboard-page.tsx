"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookmarkMinus, Menu, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AnimatedNumber } from "@/components/animated-number";
import { DetailDrawer } from "@/components/detail-drawer";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SparklineCell } from "@/components/sparkline-cell";
import { StockTable } from "@/components/stock-table";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Sheet } from "@/components/ui/sheet";
import { fetchLiveSnapshot } from "@/lib/live-api";
import {
  advanceSampleRows,
  createSampleSnapshot,
  buildStockIndicators,
  getLocalizedStockName,
  snapshotFromRows,
  type LocaleKey,
  type DashboardMode,
  type PortfolioRow,
  type PortfolioSnapshot,
} from "@/lib/portfolio-data";
import { cn } from "@/lib/cn";
import { formatCompact, formatCurrency, formatShortTime } from "@/lib/format";

export function DashboardPage({ mode }: { mode: DashboardMode }) {
  const { t, i18n } = useTranslation();
  const [snapshot, setSnapshot] = useState<PortfolioSnapshot>(() => createSampleSnapshot());
  const [selectedTicker, setSelectedTicker] = useState<string | null>(snapshot.rows[0]?.ticker ?? null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [flashState, setFlashState] = useState<Record<string, "positive" | "negative">>({});
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [watchlistTickers, setWatchlistTickers] = useState<string[]>([]);
  const [loading, setLoading] = useState(mode === "live");
  const [error, setError] = useState<string | null>(null);
  const previousRows = useRef<PortfolioRow[]>(snapshot.rows);
  const liveBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000";
  const locale = useMemo(() => getLocaleKey(i18n.resolvedLanguage || i18n.language || "en"), [i18n.language, i18n.resolvedLanguage]);
  const localizedRows = useMemo(
    () => snapshot.rows.map((row) => ({ ...row, name: getLocalizedStockName(row, locale) })),
    [locale, snapshot.rows],
  );
  const watchlistSet = useMemo(() => new Set(watchlistTickers), [watchlistTickers]);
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
        }, 1000);
      }
      previousRows.current = next.rows;
      return next;
    });
  }, []);

  const refresh = useCallback(async () => {
    if (mode === "sample") {
      updateSnapshot(snapshotFromRows(advanceSampleRows(previousRows.current)));
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const next = await fetchLiveSnapshot(liveBaseUrl);
      updateSnapshot(next);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to refresh data");
    } finally {
      setLoading(false);
    }
  }, [liveBaseUrl, mode, updateSnapshot]);

  useEffect(() => {
    let timer: number | undefined;
    let cancelled = false;

    const bootstrap = async () => {
      if (mode === "live") {
        try {
          setLoading(true);
          const next = await fetchLiveSnapshot(liveBaseUrl);
          if (!cancelled) {
            updateSnapshot(next);
          }
        } catch (failure) {
          if (!cancelled) {
            setError(failure instanceof Error ? failure.message : "Unable to load data");
          }
        } finally {
          if (!cancelled) {
            setLoading(false);
          }
        }
        timer = window.setInterval(async () => {
          try {
            const next = await fetchLiveSnapshot(liveBaseUrl);
            if (!cancelled) {
              updateSnapshot(next);
            }
          } catch (failure) {
            if (!cancelled) {
              setError(failure instanceof Error ? failure.message : "Unable to refresh data");
            }
          }
        }, 30_000);
        return;
      }

      timer = window.setInterval(() => {
        if (cancelled) {
          return;
        }
        updateSnapshot(snapshotFromRows(advanceSampleRows(previousRows.current)));
      }, 1600);
    };

    bootstrap();
    return () => {
      cancelled = true;
      if (timer) {
        window.clearInterval(timer);
      }
    };
  }, [liveBaseUrl, mode, updateSnapshot]);

  useEffect(() => {
    if (!selectedTicker && snapshot.rows.length > 0) {
      setSelectedTicker(snapshot.rows[0].ticker);
    }
  }, [selectedTicker, snapshot.rows]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    try {
      const stored = window.localStorage.getItem("v2-watchlist");
      if (!stored) {
        return;
      }
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        setWatchlistTickers(parsed.filter((value): value is string => typeof value === "string"));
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
    } catch {
      // Ignore storage failures.
    }
  }, [watchlistTickers]);

  useEffect(() => {
    if (selectedTicker && !localizedRows.some((row) => row.ticker === selectedTicker) && localizedRows.length > 0) {
      setSelectedTicker(localizedRows[0].ticker);
    }
  }, [localizedRows, selectedTicker]);

  const toggleWatchlist = useCallback((row: PortfolioRow) => {
    setWatchlistTickers((current) => {
      if (current.includes(row.ticker)) {
        return current.filter((ticker) => ticker !== row.ticker);
      }
      return [row.ticker, ...current];
    });
  }, []);

  const dailyTone = snapshot.dailyPnl >= 0 ? "positive" : "negative";
  const sidebarTone = mode === "live" ? "Live data" : "Scenario board";

  const sidebar = (
    <div className="flex h-full w-72 flex-col border-r border-border bg-panel/95 backdrop-blur">
      <div className="border-b border-border px-5 py-6">
        <div className="text-[10px] uppercase tracking-[0.3em] text-[color:var(--muted)]">
          {sidebarTone}
        </div>
        <div className="mt-3 text-xl font-medium tracking-[-0.03em]">{t("app.wordmark")}</div>
        <div className="mt-2 text-sm text-[color:var(--muted)]">
          Quiet, dense, and built to read at a glance.
        </div>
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
          <div className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
            Session
          </div>
          <div className="mt-3 text-sm leading-6 text-[color:var(--muted)]">
            {mode === "live"
              ? "Refreshes every 30 seconds against the shared backend."
              : "Animated market motion with believable day-to-day drift."}
          </div>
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
      <div className="mx-auto flex min-h-screen max-w-[1680px] gap-4 px-4 py-4 lg:px-6">
        <div className="hidden lg:block lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">{sidebar}</div>

        <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen} ariaLabel="Navigation">
          {sidebar}
        </Sheet>

        <main className="min-w-0 flex-1 space-y-6">
          <section className="border border-border bg-panel/95 px-5 py-5 backdrop-blur">
            <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
              <div className="max-w-3xl">
                <Button
                  variant="outline"
                  size="icon"
                  className="mb-4 lg:hidden"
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
                  <div className="text-5xl font-medium tracking-[-0.05em] md:text-6xl">
                    <AnimatedNumber value={snapshot.totalValue} />
                  </div>
                </div>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-[color:var(--muted)]">
                  {mode === "live"
                    ? "A live read on your portfolio with restrained motion, clear hierarchy, and backend-sourced detail."
                    : "A calm market surface for testing layout, motion, and symbol detail without the noise of a full production feed."}
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:w-[42rem] xl:grid-cols-4">
                <StatPanel
                  label={t("header.portfolioValue")}
                  value={formatCurrency(snapshot.totalValue)}
                  hint={formatShortTime(snapshot.updatedAt)}
                />
                <StatPanel
                  label={t("header.dailyPnl")}
                  value={snapshot.dailyPnl >= 0 ? `+${snapshot.dailyPnl.toFixed(2)}` : snapshot.dailyPnl.toFixed(2)}
                  hint={`${Math.abs((snapshot.dailyPnl / Math.max(snapshot.totalValue, 1)) * 100).toFixed(2)}% of portfolio`}
                  tone={dailyTone}
                />
                <StatPanel
                  label="Cash"
                  value={snapshot.cashBalance.toLocaleString("en-US", {
                    style: "currency",
                    currency: "USD",
                    maximumFractionDigits: 2,
                  })}
                  hint="Available to deploy"
                />
                <StatPanel
                  label="Positions"
                  value={snapshot.rows.length.toString()}
                  hint={`${formatCompact(snapshot.positionValue)} invested`}
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Badge tone={dailyTone}>{mode === "live" ? "Live market feed" : "Animated market tape"}</Badge>
              <Badge tone="muted">Tabular numerals</Badge>
              <Badge tone="muted">Dense table</Badge>
              <Badge tone="muted">Right-side detail sheet</Badge>
            </div>
          </section>

          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-[color:var(--muted)]">
              {mode === "live" ? t("live.banner") : "Sample motion updates continuously for layout testing."}
            </div>
            <Button variant="secondary" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              <span className="text-xs uppercase tracking-[0.16em]">Refresh</span>
            </Button>
          </div>

          {error ? (
            <div className="border border-[color:rgb(244_63_94_/_0.25)] bg-[rgb(136_19_55_/_0.16)] px-4 py-3 text-sm text-[color:var(--color-negative)]">
              {error}
            </div>
          ) : null}

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="min-w-0 space-y-6">
              <section id="dashboard" className="space-y-3">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
                      {t("app.dashboard")}
                    </div>
                    <h2 className="mt-2 text-sm font-medium text-foreground">
                      Table of holdings and live movement
                    </h2>
                  </div>
                  <div className="text-xs text-[color:var(--muted)]">Auto-updates in the background</div>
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
                    <h2 className="mt-2 text-sm font-medium text-foreground">
                      Concentrated names with a calmer spread of movement
                    </h2>
                  </div>
                </div>
                <Separator />
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
                  <Card>
                    <CardContent className="px-4 py-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm text-[color:var(--muted)]">
                          {localizedRows.length} symbols on the board
                        </p>
                        <Badge tone="muted">Top holders</Badge>
                      </div>
                      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {localizedRows.slice(0, 6).map((row) => (
                          <div key={row.ticker} className="overflow-hidden border border-border px-3 py-3">
                            <div className="flex items-start justify-between gap-2">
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
                    <h2 className="mt-2 text-sm font-medium text-foreground">
                      Recent names with the quietest, cleanest read
                    </h2>
                  </div>
                </div>
                <Separator />
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  {watchlistRows.length > 0 ? (
                    watchlistRows.map((row) => (
                      <Card key={row.ticker} className="overflow-hidden">
                        <CardContent className="flex items-center justify-between gap-3 px-4 py-4">
                          <div className="min-w-0 flex-1">
                            <div className="font-mono text-sm font-medium">{row.ticker}</div>
                            <div className="mt-1 truncate text-xs text-[color:var(--muted)]">{row.name}</div>
                            <div className="mt-3 numeric text-sm">{formatCurrency(row.price)}</div>
                          </div>
                          <div className="flex flex-col items-end gap-3">
                            <Badge className="shrink-0 whitespace-nowrap" tone={row.changePct >= 0 ? "positive" : "negative"}>
                              {row.changePct >= 0 ? "+" : ""}
                              {row.changePct.toFixed(2)}%
                            </Badge>
                            <Button
                              variant="ghost"
                              size="icon"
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
                    <Card className="overflow-hidden md:col-span-2 xl:col-span-4">
                      <CardContent className="px-4 py-4 text-sm text-[color:var(--muted)]">
                        No watchlist names yet. Use the bookmark controls in the table or drawer to add one.
                      </CardContent>
                    </Card>
                  )}
                </div>
              </section>
            </div>

            <aside className="space-y-6 xl:sticky xl:top-4 xl:h-fit">
              <Card className="overflow-hidden">
                <CardHeader className="border-b border-border px-5 py-4">
                  <CardTitle className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
                    Focus
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 px-5 py-5">
                  {selectedRow ? (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-base font-medium tracking-wide">{selectedRow.ticker}</div>
                          <div className="mt-1 truncate text-sm text-[color:var(--muted)]">{selectedRow.name}</div>
                        </div>
                        <Badge className="shrink-0 whitespace-nowrap" tone={selectedRow.changePct >= 0 ? "positive" : "negative"}>
                          {selectedRow.changePct >= 0 ? "+" : ""}
                          {selectedRow.changePct.toFixed(2)}%
                        </Badge>
                      </div>
                      <div className="border border-border px-4 py-4">
                        <div className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
                          Current price
                        </div>
                        <div className="mt-2 text-3xl font-medium numeric tracking-[-0.04em]">
                          <span>{formatCurrency(selectedRow.price)}</span>
                        </div>
                        <div className="mt-2 text-sm text-[color:var(--muted)]">
                          {selectedRow.changePct >= 0 ? "+" : ""}
                          {selectedRow.changePct.toFixed(2)}% / {selectedRow.changeAbs >= 0 ? "+" : ""}
                          {selectedRow.changeAbs.toFixed(2)}
                        </div>
                      </div>
                      <div className="border border-border bg-background/50 px-3 py-3">
                        <SparklineCell points={selectedRow.sparkline} />
                      </div>
                      <div className="border border-border px-4 py-4">
                        <div className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
                          {t("drawer.indicators")}
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                          <FocusStat label={t("drawer.rsi14")} value={selectedIndicators ? selectedIndicators.rsi14.toFixed(1) : "--"} />
                          <FocusStat label={t("drawer.macd")} value={selectedIndicators ? formatSignedNumber(selectedIndicators.macd, 2) : "--"} />
                          <FocusStat label={t("drawer.signal")} value={selectedIndicators ? formatSignedNumber(selectedIndicators.signal, 2) : "--"} />
                          <FocusStat
                            label={t("drawer.weekChange")}
                            value={selectedIndicators ? `${formatSignedNumber(selectedIndicators.weekChangePct, 2)}%` : "--"}
                          />
                          <FocusStat
                            label={t("drawer.rangePosition")}
                            value={selectedIndicators ? `${selectedIndicators.rangePosition.toFixed(1)}%` : "--"}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <FocusStat label={t("drawer.marketCap")} value={selectedRow.marketCap} />
                        <FocusStat label={t("drawer.volume")} value={selectedRow.volume} />
                        <FocusStat label={t("drawer.peRatio")} value={selectedRow.peRatio.toFixed(1)} />
                        <FocusStat label={t("drawer.shares")} value={selectedRow.shares.toString()} />
                      </div>
                    </>
                  ) : (
                    <div className="text-sm text-[color:var(--muted)]">
                      Select a row to surface its compact summary here.
                    </div>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="border-b border-border px-5 py-4">
                  <CardTitle className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
                    Session notes
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 px-5 py-5 text-sm text-[color:var(--muted)]">
                  <div className="leading-6">
                    {mode === "live"
                      ? "The live route uses backend data and keeps the drawer synchronized with the latest overview."
                      : "The sample route stays motion-rich, but the changes are kept measured so the board feels believable."}
                  </div>
                  <div className="border border-border px-3 py-3">
                    <div className="text-[10px] uppercase tracking-[0.18em]">Updated</div>
                    <div className="mt-2 text-sm text-foreground">{formatShortTime(snapshot.updatedAt)}</div>
                  </div>
                </CardContent>
              </Card>
            </aside>
          </div>
        </main>
      </div>

      <DetailDrawer
        row={selectedRow}
        open={detailOpen}
        isWatchlisted={selectedRow ? watchlistSet.has(selectedRow.ticker) : false}
        onToggleWatchlist={() => {
          if (selectedRow) {
            toggleWatchlist(selectedRow);
          }
        }}
        onOpenChange={(open) => {
          if (!open) {
            setDetailOpen(false);
            setSelectedTicker(null);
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
  tone = "neutral",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "neutral" | "positive" | "negative";
}) {
  return (
    <div
      className={cn(
        "border border-border px-3 py-3",
        tone === "positive" && "bg-[rgb(6_78_59_/_0.08)]",
        tone === "negative" && "bg-[rgb(136_19_55_/_0.08)]",
      )}
    >
      <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">{label}</div>
      <div className="mt-3 text-lg font-medium numeric tracking-[-0.02em]">{value}</div>
      <div className="mt-2 text-[11px] text-[color:var(--muted)]">{hint}</div>
    </div>
  );
}

function MiniList({ title, rows }: { title: string; rows: PortfolioRow[] }) {
  return (
    <div className="space-y-2">
      <div className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">{title}</div>
      <div className="space-y-2">
        {rows.map((row) => (
          <div key={row.ticker} className="flex items-center justify-between gap-3 border border-border px-3 py-2">
            <div>
              <div className="font-mono text-sm font-medium">{row.ticker}</div>
              <div className="text-[11px] text-[color:var(--muted)]">{row.name}</div>
            </div>
            <div className="text-right">
              <div className="text-sm numeric">{formatCurrency(row.price)}</div>
              <div
                className={
                  row.changePct >= 0
                    ? "text-[11px] text-[color:var(--color-positive)]"
                    : "text-[11px] text-[color:var(--color-negative)]"
                }
              >
                {row.changePct >= 0 ? "+" : ""}
                {row.changePct.toFixed(2)}%
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function FocusStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-border px-3 py-2">
      <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">{label}</div>
      <div className="mt-2 text-sm font-medium">{value}</div>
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

function formatSignedNumber(value: number, decimals = 2, suffixPercent = false) {
  const prefix = value > 0 ? "+" : "";
  const body = `${prefix}${value.toFixed(decimals)}`;
  return suffixPercent ? `${body}%` : body;
}
