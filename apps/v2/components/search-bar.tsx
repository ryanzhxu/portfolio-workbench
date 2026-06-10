"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { MarketSearchMatch } from "@/lib/live-api";
import { cn } from "@/lib/cn";

export function SearchBar({
  onSearch,
  onAdd,
  watching,
}: {
  onSearch: (query: string) => Promise<MarketSearchMatch[]>;
  onAdd: (match: MarketSearchMatch) => Promise<void> | void;
  watching: Set<string>;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MarketSearchMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setError(null);
      setOpen(false);
      return;
    }

    let cancelled = false;
    const handle = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const next = await onSearch(query);
        if (!cancelled) {
          setResults(next);
          setHighlightedIndex(0);
          setOpen(true);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setError(t("search.apiUnavailable"));
          setOpen(true);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [onSearch, query, t]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  const hasResults = results.length > 0;
  const canShowEmpty = query.trim().length > 0 && !loading && !hasResults && !error;
  const activeResult = useMemo(() => results[highlightedIndex] ?? null, [highlightedIndex, results]);

  async function commitSelection(match: MarketSearchMatch | null) {
    if (!match) {
      return;
    }
    await onAdd(match);
    setQuery("");
    setResults([]);
    setError(null);
    setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative">
      <label className="mb-2 block text-[10px] uppercase tracking-[0.2em] text-[color:var(--muted)]">
        {t("app.search")}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--muted)]" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => {
            if (results.length || error) {
              setOpen(true);
            }
          }}
          onKeyDown={async (event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setHighlightedIndex((current) => Math.min(current + 1, Math.max(results.length - 1, 0)));
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setHighlightedIndex((current) => Math.max(current - 1, 0));
              return;
            }
            if (event.key === "Escape") {
              setOpen(false);
              return;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              if (activeResult) {
                await commitSelection(activeResult);
              }
            }
          }}
          placeholder={t("search.placeholder")}
          className="h-12 w-full border border-border bg-panel pl-10 pr-11 text-sm text-foreground outline-none transition-colors placeholder:text-[color:var(--muted)] focus:border-[color:var(--color-accent)]"
          aria-label={t("search.placeholder")}
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
              setOpen(false);
            }}
            className="absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[color:var(--muted)] transition-colors hover:bg-muted/10 hover:text-foreground"
            aria-label={t("drawer.close")}
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      <p className="mt-2 text-xs leading-5 text-[color:var(--muted)]">{t("search.helper")}</p>

      {open ? (
        <div className="absolute z-30 mt-2 w-full overflow-hidden border border-border bg-panel shadow-xl">
          <div className="border-b border-border px-3 py-2 text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)]">
            {t("search.results")}
          </div>
          {loading ? (
            <div className="flex items-center gap-2 px-3 py-3 text-sm text-[color:var(--muted)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("search.loading")}
            </div>
          ) : null}
          {error ? <div className="px-3 py-3 text-sm text-[color:var(--color-negative)]">{error}</div> : null}
          {canShowEmpty ? (
            <div className="px-3 py-3 text-sm text-[color:var(--muted)]">{t("search.noResults")}</div>
          ) : null}
          {hasResults ? (
            <div className="max-h-80 overflow-y-auto">
              {results.map((result, index) => {
                const active = index === highlightedIndex;
                const watched = watching.has(result.symbol);
                return (
                  <button
                    key={`${result.symbol}-${result.exchange ?? "market"}`}
                    type="button"
                    onMouseEnter={() => setHighlightedIndex(index)}
                    onClick={() => void commitSelection(result)}
                    className={cn(
                      "flex min-h-12 w-full items-center justify-between gap-3 border-b border-border px-3 py-3 text-left transition-colors last:border-b-0",
                      active ? "bg-muted/10" : "hover:bg-muted/10",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-medium">{result.symbol}</span>
                        {result.exchange ? (
                          <span className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                            {result.exchange}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 truncate text-xs text-[color:var(--muted)]">{result.name}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {watched ? (
                        <span className="text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)]">
                          {t("search.alreadyWatching")}
                        </span>
                      ) : null}
                      <span className="inline-flex h-9 w-9 items-center justify-center border border-border">
                        <Plus className="h-4 w-4" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
