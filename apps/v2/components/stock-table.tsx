"use client";

import { memo, useMemo, useState } from "react";
import {
  type ColumnDef,
  type SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { BookmarkMinus, BookmarkPlus, ChevronDown, ChevronUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChangeCell } from "@/components/change-cell";
import { PriceCell } from "@/components/price-cell";
import { SparklineCell } from "@/components/sparkline-cell";
import { cn } from "@/lib/cn";
import { formatCompact } from "@/lib/format";
import type { PortfolioRow } from "@/lib/portfolio-data";

type FlashState = Record<string, "positive" | "negative">;

function StockTableInner({
  rows,
  flashState,
  watchlistTickers,
  onToggleWatchlist,
  onRowClick,
}: {
  rows: PortfolioRow[];
  flashState: FlashState;
  watchlistTickers: Set<string>;
  onToggleWatchlist: (row: PortfolioRow) => void;
  onRowClick: (row: PortfolioRow) => void;
}) {
  const { t } = useTranslation();
  const [sorting, setSorting] = useState<SortingState>([{ id: "price", desc: true }]);

  const columns = useMemo<ColumnDef<PortfolioRow>[]>(
    () => [
      {
        id: "ticker",
        accessorKey: "ticker",
        header: () => t("table.ticker"),
        cell: (info) => <span className="font-mono font-medium tracking-wide">{info.row.original.ticker}</span>,
        size: 92,
      },
      {
        accessorKey: "name",
        header: () => t("table.name"),
        cell: (info) => <span className="block truncate text-foreground">{info.row.original.name}</span>,
        size: 240,
      },
      {
        accessorKey: "price",
        header: () => t("table.price"),
        cell: (info) => <PriceCell value={info.row.original.price} />,
        size: 116,
      },
      {
        accessorKey: "changePct",
        header: () => t("table.changePct"),
        cell: (info) => <ChangeCell pct={info.row.original.changePct} abs={info.row.original.changeAbs} />,
        size: 184,
      },
      {
        accessorKey: "marketCap",
        header: () => t("table.marketCap"),
        cell: (info) => <span className="numeric text-[color:var(--muted)]">{info.row.original.marketCap}</span>,
        size: 108,
      },
      {
        accessorKey: "volume",
        header: () => t("table.volume"),
        cell: (info) => <span className="numeric text-[color:var(--muted)]">{info.row.original.volume}</span>,
        size: 100,
      },
      {
        accessorKey: "sparkline",
        header: () => t("table.sparkline"),
        cell: (info) => <SparklineCell points={info.row.original.sparkline} />,
        size: 132,
      },
      {
        id: "watchlist",
        header: () => t("table.watchlist"),
        enableSorting: false,
        cell: (info) => {
          const row = info.row.original;
          const active = watchlistTickers.has(row.ticker);
          return (
            <Button
              variant={active ? "secondary" : "ghost"}
              size="icon"
              onClick={(event) => {
                event.stopPropagation();
                onToggleWatchlist(row);
              }}
              aria-label={active ? t("drawer.removeWatchlist") : t("drawer.addWatchlist")}
              title={active ? t("drawer.removeWatchlist") : t("drawer.addWatchlist")}
            >
              {active ? <BookmarkMinus className="h-3.5 w-3.5" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
            </Button>
          );
        },
        size: 72,
      },
    ],
    [onToggleWatchlist, t, watchlistTickers],
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:hidden">
        {table.getRowModel().rows.map((row) => {
          const original = row.original;
          const active = watchlistTickers.has(original.ticker);
          const flash = flashState[original.ticker];
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => onRowClick(original)}
              className={cn(
                "w-full border border-border bg-panel px-4 py-4 text-left",
                flash === "positive" && "row-flash-positive",
                flash === "negative" && "row-flash-negative",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-medium">{original.ticker}</span>
                    <span className="text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
                      {t("table.openDetails")}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-sm text-[color:var(--muted)]">{original.name}</div>
                </div>
                <Button
                  variant={active ? "secondary" : "ghost"}
                  size="icon"
                  className="h-11 w-11 shrink-0"
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleWatchlist(original);
                  }}
                  aria-label={active ? t("drawer.removeWatchlist") : t("drawer.addWatchlist")}
                >
                  {active ? <BookmarkMinus className="h-4 w-4" /> : <BookmarkPlus className="h-4 w-4" />}
                </Button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">{t("table.price")}</div>
                  <div className="mt-1">
                    <PriceCell value={original.price} />
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                    {t("table.changePct")}
                  </div>
                  <div className="mt-1">
                    <ChangeCell pct={original.changePct} abs={original.changeAbs} />
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                    {t("table.marketCap")}
                  </div>
                  <div className="mt-1 numeric text-sm">{original.marketCap}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                    {t("table.volume")}
                  </div>
                  <div className="mt-1 numeric text-sm">{original.volume}</div>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between gap-3">
                <div className="min-w-0 text-xs text-[color:var(--muted)]">
                  {formatCompact(original.shares)} shares
                </div>
                <SparklineCell points={original.sparkline} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto border border-border bg-panel lg:block">
        <Table className="table-fixed">
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    style={{ width: header.getSize() }}
                    onClick={header.column.getCanSort() ? header.column.getToggleSortingHandler() : undefined}
                    className={cn(
                      header.column.getCanSort() && "cursor-pointer select-none",
                      header.column.id === "sparkline" && "text-center",
                      header.column.id === "watchlist" && "text-center",
                    )}
                  >
                    <span className="inline-flex items-center gap-1">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      {header.column.getCanSort() ? (
                        header.column.getIsSorted() === "asc" ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : header.column.getIsSorted() === "desc" ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : null
                      ) : null}
                    </span>
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => {
              const flash = flashState[row.original.ticker];
              return (
                <TableRow
                  key={row.id}
                  className={cn(
                    "h-10 cursor-pointer",
                    flash === "positive" && "row-flash-positive",
                    flash === "negative" && "row-flash-negative",
                  )}
                  onClick={() => onRowClick(row.original)}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      style={{ width: cell.column.getSize() }}
                      className={cn(
                        "align-middle overflow-hidden",
                        cell.column.id === "name" && "max-w-0 whitespace-nowrap",
                        cell.column.id === "sparkline" && "pr-4",
                        cell.column.id === "watchlist" && "text-center",
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export const StockTable = memo(StockTableInner);
