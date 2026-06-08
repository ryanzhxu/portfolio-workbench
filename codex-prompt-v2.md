# Codex Prompt: portfolio-workbench v2 UI

## Context

This is `portfolio-workbench`. The existing dashboard is live at
`https://portfolio-workbench.onrender.com/` and is fully working. **You must
not modify, move, or touch anything in the current app.** All work in this task
lives in a parallel v2 that will be deployed to
`https://portfolio-workbench.onrender.com/v2`.

---

## Objective

Scaffold a new v2 frontend using **shadcn/ui + Tailwind CSS**. It can be
deployed independently on Render.com as a separate static site or web service,
served at the `/v2` path prefix. It connects to the same backend APIs as v1.
When complete, both v1 and v2 must build and run independently without
interfering with each other.

---

## Hard Constraints

1. **Zero v1 breakage.** Do not modify any existing file unless it is a shared
   config (e.g. `tailwind.config.ts`, `tsconfig.json`) that genuinely must be
   extended. If you must touch a shared config, only add — never remove or
   change existing entries.
2. **Directory isolation.** All new files live under `apps/v2/` (or
   `frontend-v2/` if the monorepo already uses that naming pattern — check the
   root structure first). Do not write anything under `apps/v1/`, `frontend/`,
   or wherever the current UI lives.
3. **No new global side effects.** Do not install packages that polyfill or
   override globals. Do not add PostCSS plugins that affect the existing build.
4. **Read the project first.** Before writing a single file, read the top-level
   directory structure, the workspace root `package.json`, and the existing
   frontend entry point. Understand what framework and router version v1 uses so
   you do not introduce a conflict.

---

## Design Philosophy

> **Tone:** Calm, dense, professional — luxury minimalism, not brutalism. This
> is a personal portfolio tracker, not a marketing page.
>
> **The one thing a user will remember:** How scannable the table is at a glance,
> and how the live row flash communicates price movement without ever feeling
> noisy or anxious.
>
> **Do not use:** gradients on backgrounds, `rounded-xl` on table rows, hero
> sections, decorative illustration, emojis as icons, coloured sidebar
> backgrounds, shimmer skeletons on the live page, hover lift
> (`translateY(-2px)`), bounce easings, neon glows, or anything that reads
> "AI dashboard template."
>
> **Do use:** hairline borders (`border-[0.5px]`), generous row padding, muted
> secondary text, monospaced tabular numerals in data cells, and a single
> controlled accent colour (`sky-500`) used only for selected state and focus
> rings.

---

## Design System Specification

### Stack

| Concern | Choice |
|---|---|
| Framework | React + TypeScript (match v1 version, or latest stable if v2 is fully independent) |
| Styling | Tailwind CSS v3 — extend shared config additively, or create a scoped config under `apps/v2/` |
| Components | shadcn/ui — init inside `apps/v2/` with `npx shadcn@latest init` |
| Table | TanStack Table v8 |
| Charts | Recharts via shadcn chart wrapper |
| Theme | `next-themes` (light / dark / system) |
| i18n | `next-intl` or `react-i18next` — scaffold locale files at `apps/v2/locales/en.json`, `zh-CN.json`, `zh-TW.json` |

### shadcn Components to Install

```
button card badge table separator sheet skeleton tooltip toggle-group
```

### Typography

- Font: **Inter** via `next/font/google` (or a direct Google Fonts import if not
  Next.js).
- Apply globally on `<body>`:
  ```css
  font-variant-numeric: tabular-nums lining-nums;
  ```
- For price and return cells specifically, add a `.numeric` utility:
  ```css
  .numeric {
    font-variant-numeric: tabular-nums lining-nums slashed-zero;
    font-feature-settings: "tnum" 1, "lnum" 1, "zero" 1;
  }
  ```

### Color Tokens

Add to `tailwind.config.ts` under the v2 scope only:

```ts
colors: {
  positive: colors.emerald[500],   // #10b981
  negative: colors.rose[500],      // #f43f5e
  neutral:  colors.zinc[400],      // #a1a1aa
  accent:   colors.sky[500],       // #0ea5e9
}
```

Map to CSS variables in `apps/v2/styles/globals.css`:

```css
:root {
  --color-positive: theme('colors.emerald.500');
  --color-negative: theme('colors.rose.500');
  --color-neutral:  theme('colors.zinc.400');
  --color-accent:   theme('colors.sky.500');
}
```

Dark mode backgrounds: `zinc-950` (page) / `zinc-900` (panel) / `zinc-800`
(border).  
Light mode backgrounds: `zinc-50` (page) / `white` (panel) / `zinc-200`
(border).

---

## Pages and Components

### Route: `/v2` — Live Dashboard

**Layout**

- Sidebar (persistent on desktop, collapsible Sheet on mobile):
  - Logo/wordmark placeholder at top
  - Nav links: Dashboard, Holdings, Watchlist
  - Bottom: ThemeToggle + LanguageSwitcher
- Top bar:
  - Portfolio total value — large, `.numeric`, spring-animated counter that
    rolls from old to new value over 400 ms on data change
  - Daily P&L badge — `bg-emerald-900/40 text-emerald-400` (positive) or
    `bg-rose-900/40 text-rose-400` (negative)
  - Last updated timestamp in `text-xs text-zinc-500`

**StockTable** (TanStack Table v8)

Columns: Ticker · Name · Price · Change % · Change $ · Market Cap · Volume ·
7D Sparkline

- Row height `h-10` (40px). Font size `text-sm`.
- Ticker column: `font-mono font-medium`.
- Price, Change %, Change $, Market Cap, Volume: apply `.numeric` class.
- Clicking any row opens the DetailDrawer.
- **Row flash on price change:**
  - When a row's price updates, add a transient CSS class to the `<tr>`:
    - Positive change → `row-flash-positive`
    - Negative change → `row-flash-negative`
  - Remove the class after 1000 ms via `useEffect` cleanup.
  - CSS:
    ```css
    .row-flash-positive {
      transition: background-color 150ms ease-in;
      background-color: rgb(6 78 59 / 0.4); /* emerald-900/40 */
    }
    .row-flash-negative {
      transition: background-color 150ms ease-in;
      background-color: rgb(136 19 55 / 0.4); /* rose-900/40 */
    }
    tr {
      transition: background-color 800ms ease-out;
    }
    ```

**DetailDrawer** (shadcn `Sheet`, side `right`)

- Slide-in at 240 ms using `cubic-bezier(0.32, 0.72, 0, 1)` — override
  shadcn's default Sheet transition with this easing.
- Contents:
  - Stock name + ticker header
  - Current price + change badge
  - Area chart (Recharts `<AreaChart>`) for 30-day price history (use mock
    data on the live page until real data is wired)
  - Key stats grid: P/E Ratio, 52W High, 52W Low, Volume, Market Cap
  - Close button (top-right `X`)

---

### Route: `/v2/live` — Live Data View (replaces any "demo" naming)

This is the secondary public-facing route. It uses the same layout and
components as `/v2` but:

- Fetches live data from the backend API (same endpoint as v1)
- No mock data, no simulated updates
- A single discreet banner: `"Live data · Refreshes every 30 s"` in
  `text-xs text-zinc-500` at the very top of the content area

> **Note:** Do not use the word "demo" anywhere in routes, filenames, or UI
> copy. The two routes are `/v2` (primary dashboard) and `/v2/live`
> (live-data view).

---

### Shared Components (`apps/v2/components/`)

| Component | Responsibility |
|---|---|
| `StockTable` | Full TanStack Table with sorting, row flash, drawer trigger |
| `DetailDrawer` | Sheet-based detail panel |
| `PriceCell` | Renders price + manages flash class lifecycle |
| `ChangeCell` | `+1.23%` / `-0.45%` with `TrendingUp` / `TrendingDown` Lucide icon |
| `SparklineCell` | 60 × 32 px Recharts `<LineChart>`, no axes, no tooltip; stroke colour driven by `var(--color-positive)` if last > first, else `var(--color-negative)` |
| `ThemeToggle` | Cycles light → dark → system via `next-themes` |
| `LanguageSwitcher` | Dropdown: EN / 简 / 繁 — updates i18n locale |

---

## Motion Rules

**Allowed**

- `transition-colors`, `transition-transform`, `transition-opacity` in Tailwind
  or plain CSS
- Spring counter for the portfolio total value (400 ms)
- DetailDrawer slide-in (240 ms, `cubic-bezier(0.32, 0.72, 0, 1)`)
- Row flash fade-out (800 ms `ease-out` — the one exception to the 500 ms cap)
- Row reorder via Motion React `layout` prop if rows re-sort by live price

**Forbidden**

- Shimmer skeleton on the live page
- Hover lift (`translateY`)
- Neon glow or coloured box-shadow
- Gradient mesh backgrounds
- Bounce or spring on anything except the counter
- Any `animation-duration > 500ms` except the row flash fade-out

**Reduced motion:**

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

---

## Mock Data (for `/v2` until real API is wired)

Seed at least 8 stocks. Example shape:

```ts
interface StockRow {
  ticker: string;       // "AAPL"
  name: string;         // "Apple Inc."
  price: number;        // 189.43
  changePct: number;    // 1.23   (percent, signed)
  changeAbs: number;    // 2.31   (dollars, signed)
  marketCap: string;    // "2.94T"
  volume: string;       // "58.2M"
  sparkline: number[];  // 30 data points, e.g. closing prices
}
```

For the sparkline, generate plausible random walks. Do not use real prices.

---

## Deployment: Render.com at `/v2`

Add `apps/v2/render.yaml`:

```yaml
services:
  - type: web
    name: portfolio-workbench-v2
    env: node
    buildCommand: pnpm --filter v2 build
    startCommand: pnpm --filter v2 start
    envVars:
      - key: NEXT_PUBLIC_API_BASE_URL
        sync: false
      - key: NEXT_PUBLIC_BASE_PATH
        value: /v2
```

Set `basePath: '/v2'` in `next.config.js` (or equivalent router base) so all
assets and routes are served under `/v2`.

Environment variables:

| Key | Purpose |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Points to the shared backend (same as v1) |
| `NEXT_PUBLIC_BASE_PATH` | `/v2` — used by the router |

The v2 service is deployed from the same repo, as a separate Render service,
without affecting the v1 deployment.

---

## Acceptance Criteria

Verify all of the following before marking this task done:

- [ ] The existing v1 app (`apps/v1/` or equivalent) builds and runs without
      error after all changes
- [ ] `apps/v2/` builds independently:
      `pnpm --filter v2 build` (or `cd apps/v2 && pnpm build`) exits 0
- [ ] `/v2` renders the live dashboard: StockTable, DetailDrawer, ThemeToggle,
      LanguageSwitcher, portfolio value header
- [ ] `/v2/live` renders with live API data and the live-data banner
- [ ] Row flash animation fires on price change (verify by inspecting the
      transient class in the network/component tree)
- [ ] Light mode, dark mode, and system mode all render correctly with no
      hardcoded colour values
- [ ] EN / 简 / 繁 language switcher changes at minimum nav labels and column
      headers
- [ ] `pnpm tsc --noEmit` passes for both v1 and v2 with zero errors
- [ ] DetailDrawer opens on row click and closes on the close button and
      backdrop click
- [ ] No file under the v1 directory was modified, moved, or deleted
- [ ] The word "demo" does not appear in any route, filename, or UI copy

---

## What NOT To Do

- Do not refactor v1 to use shadcn or Tailwind v3
- Do not move shared utilities unless genuinely required by v2 and the move is
  purely additive
- Do not add Prettier or ESLint rules that reformat v1 files
- Do not delete or rename any existing file
- Do not commit `.env` files or any file containing secrets
- Do not use the words "demo" or "mock" in any user-visible UI copy
