import { memo } from "react";
import { formatCurrency } from "@/lib/format";

function PriceCellInner({ value }: { value: number }) {
  return <span className="numeric tabular-nums">{formatCurrency(value)}</span>;
}

export const PriceCell = memo(PriceCellInner);
