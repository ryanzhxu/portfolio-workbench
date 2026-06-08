"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BookmarkMinus, BookmarkPlus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import { PriceCell } from "@/components/price-cell";
import { ChangeCell } from "@/components/change-cell";
import { buildHistoryPoints, buildStockIndicators } from "@/lib/portfolio-data";
import { formatCompact, formatCurrency } from "@/lib/format";
import type { PortfolioRow } from "@/lib/portfolio-data";

export function DetailDrawer({
  row,
  open,
  onOpenChange,
  isWatchlisted,
  onToggleWatchlist,
}: {
  row: PortfolioRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isWatchlisted: boolean;
  onToggleWatchlist: () => void;
}) {
  const { t } = useTranslation();
  const data = row ? buildHistoryPoints(row) : [];
  const chartData = data.map((point) => ({ ...point, label: String(point.label) }));
  const indicators = row ? buildStockIndicators(row) : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange} ariaLabel="Stock details">
      <div className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.16em] text-[color:var(--muted)]">{row?.ticker}</p>
            <h2 className="mt-1 truncate text-lg font-medium">{row?.name}</h2>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onToggleWatchlist} disabled={!row}>
              {isWatchlisted ? (
                <BookmarkMinus className="h-3.5 w-3.5" />
              ) : (
                <BookmarkPlus className="h-3.5 w-3.5" />
              )}
              <span className="text-xs uppercase tracking-[0.16em]">
                {isWatchlisted ? t("drawer.removeWatchlist") : t("drawer.addWatchlist")}
              </span>
            </Button>
            <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} aria-label={t("drawer.close")}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {row ? (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                      {t("drawer.currentPrice")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <div className="text-2xl font-semibold">
                      <PriceCell value={row.price} />
                    </div>
                    <ChangeCell pct={row.changePct} abs={row.changeAbs} />
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                      {t("drawer.stats")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <Stat label={t("drawer.peRatio")} value={row.peRatio.toFixed(1)} />
                      <Stat label={t("drawer.high52w")} value={formatCurrency(row.high52w)} />
                      <Stat label={t("drawer.low52w")} value={formatCurrency(row.low52w)} />
                      <Stat label={t("drawer.volume")} value={row.volume} />
                      <Stat label={t("drawer.marketCap")} value={row.marketCap} />
                      <Stat label={t("drawer.shares")} value={formatCompact(row.shares)} />
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                    {t("drawer.indicators")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <Stat label={t("drawer.rsi14")} value={indicators ? indicators.rsi14.toFixed(1) : "--"} />
                    <Stat label={t("drawer.macd")} value={indicators ? formatSignedNumber(indicators.macd, 2) : "--"} />
                    <Stat label={t("drawer.signal")} value={indicators ? formatSignedNumber(indicators.signal, 2) : "--"} />
                    <Stat
                      label={t("drawer.weekChange")}
                      value={indicators ? formatSignedNumber(indicators.weekChangePct, 2, true) : "--"}
                    />
                    <Stat
                      label={t("drawer.rangePosition")}
                      value={indicators ? `${indicators.rangePosition.toFixed(1)}%` : "--"}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                    {t("drawer.history30")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData}>
                        <CartesianGrid stroke="var(--border)" strokeDasharray="1 0" vertical={false} />
                        <XAxis dataKey="label" hide />
                        <YAxis hide domain={["dataMin", "dataMax"]} />
                        <Tooltip
                          cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) {
                              return null;
                            }
                            const value = Number(payload[0]?.value ?? 0);
                            return (
                              <div className="border border-border bg-panel px-2 py-1 text-xs text-foreground shadow-sm">
                                {formatCurrency(value)}
                              </div>
                            );
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="price"
                          stroke="var(--color-accent)"
                          fill="var(--color-accent)"
                          fillOpacity={0.08}
                          strokeWidth={1.5}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-border px-3 py-2">
      <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">{label}</div>
      <div className="mt-1 break-words text-sm font-medium">{value}</div>
    </div>
  );
}

function formatSignedNumber(value: number, decimals = 2, suffixPercent = false) {
  const prefix = value > 0 ? "+" : "";
  const body = `${prefix}${value.toFixed(decimals)}`;
  return suffixPercent ? `${body}%` : body;
}
