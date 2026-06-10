import { memo } from "react";
import {
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency } from "@/lib/format";

function SparklineCellInner({ points }: { points: number[] }) {
  const data = points.map((price, index) => ({ index, price }));
  const positive = data.length > 1 ? data[data.length - 1].price >= data[0].price : true;
  const stroke = positive ? "var(--color-positive)" : "var(--color-negative)";

  return (
    <div className="h-8 w-[120px]">
      <LineChart width={120} height={32} data={data}>
        <XAxis dataKey="index" hide />
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <Tooltip
          cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) {
              return null;
            }
            const price = Number(payload[0]?.value ?? 0);
            return (
              <div className="border border-border bg-panel px-2 py-1 text-xs text-foreground shadow-sm">
                {formatCurrency(price)}
              </div>
            );
          }}
        />
        <Line type="monotone" dataKey="price" stroke={stroke} strokeWidth={1.5} dot={false} />
      </LineChart>
    </div>
  );
}

export const SparklineCell = memo(SparklineCellInner);
