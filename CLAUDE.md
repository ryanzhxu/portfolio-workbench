# CLAUDE.md - Portfolio Workbench

> Read this file fully before making changes. It is the current technical
> reference for the repo and should stay aligned with the codebase.

## 0. What This Project Is

This is a personal finance monorepo built around Interactive Brokers data.
The core product is a portfolio dashboard that:

- ingests IBKR Flex reports into a local SQLite database
- aggregates holdings across multiple accounts
- shows a clean, interactive dashboard at `/app/`
- supports a demo-only static deployment at `/app/demo`
- fetches free market quotes and free news feeds
- produces rule-based trade suggestions, with optional AI enrichment
- includes a RegTech demo scaffold for later KYC / screening work

The current UX goals are:

- keep the dashboard local-first and privacy-safe
- make the UI clean, calm, and easy to scan
- support English, Simplified Chinese, and Traditional Chinese
- support light, dark, and system theme modes
- keep the demo page useful even without live data

Current workspace path:

`/Users/ryan.xu/Developer/ryan-projects/portfolio-workbench`

The repo is named `portfolio-workbench`.

## 1. Repository Layout

```text
portfolio-workbench/
├── CLAUDE.md
├── README.md
├── .env.example
├── pyproject.toml
├── data/                     # local SQLite DB and raw Flex XML, gitignored
├── scripts/
│   └── ingest_flex.py
└── packages/
    ├── core/                 # shared Pydantic models
    ├── ibkr/                 # Flex client and XML parser
    ├── db/                   # SQLAlchemy ORM, sessions, upserts
    ├── shared/               # market data, news, suggestions, regtech, technicals
    ├── api/                  # FastAPI app and routers
    └── web/                  # static dashboard assets
```

Important web files:

- `packages/web/index.html` - main dashboard shell
- `packages/web/demo.html` - demo-only template page
- `packages/web/app.js` - live dashboard behavior
- `packages/web/demo.js` - fake/demo behavior
- `packages/web/detail-panel.js` - shared slide-in stock detail drawer
- `packages/web/styles.css` - all UI styling
- `packages/web/service-worker.js` - PWA cache behavior
- `packages/web/build_site.sh` - static site build script

## 2. Package Boundaries

Keep the existing package separation intact:

- `core` contains shared models only
- `ibkr` talks to IBKR Flex and parses XML
- `db` owns ORM/session/upsert logic
- `shared` owns reusable market, news, suggestions, regtech, and technical helpers
- `api` wires everything together
- `web` is static JS/CSS/HTML and should not contain secrets

Prefer reusing helpers inside `shared` rather than duplicating logic in `api`
or `web`.

## 3. Current Stack

- Python 3.11+
- FastAPI
- Pydantic v2
- SQLAlchemy v2
- httpx
- uv workspace
- SQLite for local dev
- optional Postgres later
- static frontend with no JS build step

Do not introduce a frontend build pipeline unless the user explicitly asks.

## 4. Environment Variables

Secrets and runtime config live in `.env` at the repo root.
Never hardcode them into the frontend or commit them.

```bash
# IBKR Flex
IBKR_FLEX_TOKEN=...
IBKR_FLEX_QUERY_ID=...

# Optional tuning
IBKR_POLL_MAX_ATTEMPTS=10
IBKR_POLL_INTERVAL_SECONDS=3.0
IBKR_REQUEST_TIMEOUT_SECONDS=30.0

# Database
DB_URL=sqlite:///data/finance.db

# Optional AI enrichment
AI_PROVIDER=anthropic|openai|openai_compatible
AI_API_KEY=...
AI_MODEL=...
AI_BASE_URL=...

# Optional analyst service for detail drawer enrichment
ANALYST_SERVICE_URL=http://localhost:8001

# Demo-only deployment switch
DEPLOY_DEMO_ONLY=true
```

Rules:

- `ANALYST_SERVICE_URL` is optional and should fail silently if unset
- the frontend must never receive IBKR credentials
- Render deployments for public demo pages must not expose the backend secret

## 5. Runtime Behavior

### Main dashboard

- Served from `/app/`
- Live positions come from the latest stored IBKR Flex snapshot
- Free quotes come from `shared.market_data.fetch_quotes`
- News comes from RSS / free sources in `shared.news`
- Suggestions come from `shared.suggestions`
- A detail drawer opens when a user clicks a stock row

### Demo page

- Served from `/app/demo`
- Must be static and mock-data driven
- Should not fetch live data
- Should still show the same layout, panels, and interactions as the main app
- Should include animated fake "market moves" for visual demonstration

### Detail drawer

The shared drawer in `packages/web/detail-panel.js` is used by both the live
dashboard and the demo page.

It shows:

- symbol and translated company name
- current price
- unrealized P&L
- technical indicator rows
- a vote summary
- optional analyst enrichment block

If technical history is unavailable, the drawer should still open and show a
clear empty-state message instead of failing.

## 6. API Routes

FastAPI app entrypoint: `packages/api/src/api/main.py`

Mounted routers:

- `GET /health`
- `GET /app/` and `GET /app/demo`
- `POST /flex/ingest`
- `GET /flex/status`
- `GET /trades/`
- `GET /trades/pnl-summary`
- `GET /positions/`
- `GET /positions/summary`
- `GET /positions/{symbol}/detail`
- `GET /cash-transactions/`
- `GET /cash-transactions/dividend-summary`
- `GET /market/quotes`
- `GET /news/`
- `GET /suggestions/trades`
- `GET /dashboard/overview`
- `POST /regtech/screen`

The stock detail endpoint should:

- use free historical data when available
- cache results briefly per symbol
- never crash the whole page if history fetch fails
- silently skip analyst enrichment when `ANALYST_SERVICE_URL` is unset

## 7. Technical Indicators

Technical calculations live in `packages/shared/src/shared/technicals.py`.

The current indicator order is:

1. RSI(14)
2. MACD
3. MA 50 / 200
4. Weekly RSI
5. Bollinger Bands
6. Volume
7. Support / Resistance

Implementation notes:

- use the shared module for indicator computation, not the frontend
- prefer pure Python / standard library helpers where practical
- keep the vote logic deterministic
- ties must resolve to `HOLD`
- when no reliable history is available, return a graceful fallback response

## 8. UI Rules

Keep the interface:

- dense but readable
- useful on desktop and mobile
- calm, not flashy
- consistent across live and demo modes

Specific expectations already in the repo:

- language toggle for English, Simplified Chinese, Traditional Chinese
- theme toggle for system, light, dark
- auto-refresh options as explicit choices, not a label only
- one row per stock in holdings tables
- daily gain should be a distinct green/red summary block
- hover and move animations should be subtle, not noisy
- the demo page should show fake price movement so the motion is visible
- no card-in-card nesting for major page sections

## 9. Deployment

Public deployment should be demo-only for now.

Use the static build path and `DEPLOY_DEMO_ONLY=true` so the deployed site
serves the mock demo page instead of the live dashboard.

Do not deploy IBKR secrets to a public static site.

## 10. Working Rules

When changing the code:

- prefer small, safe edits
- preserve existing endpoints unless the user asks otherwise
- do not change ingest schema or database behavior casually
- do not add unnecessary abstractions
- keep secrets out of the frontend
- update `README.md` and this file when the project behavior changes
- only rename the repo after all other work is complete

Verification expectations:

- run focused tests after meaningful Python changes
- verify the local UI in the browser after frontend changes
- ensure the demo page still works without network fetches
- keep failures explicit and user-friendly

## 11. Current Practical Notes

The current codebase already includes:

- live dashboard with the main `/app/` route
- demo-only `/app/demo` page
- detail drawer for stock rows
- free quote and news plumbing
- trade suggestion scaffolding
- RegTech demo scaffold
- static PWA assets
- a Render-friendly demo-only deployment path

If you are unsure whether a change belongs in `api`, `shared`, or `web`,
default to keeping reusable logic in `shared` and presentation logic in `web`.
