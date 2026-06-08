import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Portfolio Workbench v2",
  description: "A calm, dense portfolio dashboard scaffold.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
