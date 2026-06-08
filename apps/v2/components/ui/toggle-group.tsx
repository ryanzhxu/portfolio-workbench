import * as React from "react";
import { cn } from "@/lib/cn";

export function ToggleGroup({
  className,
  children,
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("inline-flex rounded-none border border-border", className)}>{children}</div>;
}

type ToggleGroupItemProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
};

export function ToggleGroupItem({
  className,
  active,
  ...props
}: ToggleGroupItemProps) {
  return (
    <button
      className={cn(
        "min-w-10 border-r border-border px-3 py-2 text-xs transition-colors last:border-r-0",
        active ? "bg-foreground text-background" : "bg-panel text-foreground hover:bg-muted/15",
        className,
      )}
      {...props}
    />
  );
}
