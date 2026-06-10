import { memo } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { formatPercent, formatSignedCurrency } from "@/lib/format";
import { cn } from "@/lib/cn";

function ChangeCellInner({ pct, abs }: { pct: number; abs: number }) {
  const positive = pct >= 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 numeric tabular-nums",
        positive ? "text-[color:var(--color-positive)]" : "text-[color:var(--color-negative)]",
      )}
    >
      {positive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
      <span>{formatPercent(pct)}</span>
      <span className="text-[color:var(--muted)]">{formatSignedCurrency(abs)}</span>
    </span>
  );
}

export const ChangeCell = memo(ChangeCellInner);
