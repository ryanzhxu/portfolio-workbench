import { formatCurrency } from "@/lib/format";

export function PriceCell({ value }: { value: number }) {
  return <span className="numeric tabular-nums">{formatCurrency(value)}</span>;
}
