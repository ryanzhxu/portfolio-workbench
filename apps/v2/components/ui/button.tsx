import * as React from "react";
import { cn } from "@/lib/cn";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "secondary" | "ghost" | "outline";
  size?: "sm" | "md" | "icon";
};

export function Button({
  className,
  variant = "default",
  size = "md",
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-none border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-50",
        variant === "default" &&
          "border-transparent bg-foreground text-background hover:bg-foreground/90",
        variant === "secondary" &&
          "border-border bg-panel text-foreground hover:bg-muted/20",
        variant === "ghost" &&
          "border-transparent bg-transparent text-foreground hover:bg-muted/15",
        variant === "outline" &&
          "border-border bg-transparent text-foreground hover:bg-muted/15",
        size === "sm" && "h-8 px-3",
        size === "md" && "h-9 px-4",
        size === "icon" && "h-9 w-9",
        className,
      )}
      {...props}
    />
  );
}
