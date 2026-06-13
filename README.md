# portfolio-workbench

Personal finance monorepo — IBKR Flex data pipeline, storage, and API.

## Packages

| Package | Purpose |
|---------|---------|
| `core`  | Shared Pydantic models (`Trade`, `OpenPosition`, `CashTransaction`, etc.) |
| `ibkr`  | Flex Web Service client + XML parser |
| `db`    | SQLAlchemy ORM + SQLite (Postgres-ready) + upsert helpers |
| `shared` | Provider-neutral LLM wrapper, free quote fetcher, RSS news, suggestions, RegTech demo helpers |
| `api`   | FastAPI service (ingest trigger, trades, positions endpoints) |
| `web`   | Static dashboard served by the FastAPI app at `/app/` |
| `apps/v2` | Parallel Next.js + Tailwind + shadcn-style scaffold served at `/v2` |

## Setup

### 1. Install uv
```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

### 2. Install workspace
```bash
cd portfolio-workbench
uv sync
```

### 3. Configure credentials
```bash
cp .env.example .env
# Edit .env with your IBKR_FLEX_TOKEN and IBKR_FLEX_QUERY_ID
```

## IBKR Flex Query Setup

You need to create a Flex Query in IBKR Account Management before running ingests.

### Step 1 — Generate a Flex Web Service token
1. Log into IBKR Account Management
2. Go to **Settings → Flex Web Service**
3. Click **Generate Token** → copy and save it to `IBKR_FLEX_TOKEN` in `.env`

### Step 2 — Create a Flex Query
1. Go to **Reports → Flex Queries → Create**
2. Name it anything (e.g. "Full Activity")
3. Select **Activity Flex Query**
4. Under sections, enable **all** of:
   - Trades
   - Open Positions
   - Cash Transactions
   - Cash Report (by currency)
   - Corporate Actions
5. Set date range: **Last 365 Days** (or custom)
6. Format: **XML**
7. Save → note the **Query ID** → copy to `IBKR_FLEX_QUERY_ID` in `.env`

## Running

### CLI ingest (no API server needed)
```bash
# Live pull from IBKR
uv run python scripts/ingest_flex.py

# Parse a locally saved XML file
uv run python scripts/ingest_flex.py --xml-file data/some_flex.xml
```

### API server
```bash
uv run python -m uvicorn api.main:app --reload --port 8000
```

Dashboard: http://localhost:8000/app/

### v2 frontend
```bash
cd apps/v2
pnpm install
pnpm dev
```

Build:
```bash
pnpm build
pnpm typecheck
```

Render service:
- `apps/v2/render.yaml`
- base path: `/v2`
- public route: `https://<your-render-domain>/v2`
- set `NEXT_PUBLIC_API_BASE_URL` to the public FastAPI backend URL, for example `https://portfolio-workbench-api.onrender.com`

### Public backend deployment

The Python API is implemented in `packages/api/src/api/main.py` and can be deployed
as its own Render web service with:

- `packages/api/render.yaml`
- health check: `/health`
- start command:

```bash
uv run python -m uvicorn api.main:app --host 0.0.0.0 --port $PORT
```

For public v2 access, set:

```bash
CORS_ORIGINS=https://portfolio-workbench-v2.onrender.com
```

You can provide multiple frontend origins as a comma-separated list.

If you want the API to populate its SQLite store automatically on Render startup, set:

```bash
AUTO_INGEST_ON_STARTUP=true
```

That bootstrap only works when valid IBKR Flex credentials are available.

Endpoints:
- `POST /flex/ingest` — trigger background ingest
- `GET  /flex/status` — poll ingest run status
- `GET  /dashboard/overview` — portfolio summary, quotes, news, suggestions
- `GET  /market/quotes` — free Yahoo chart quotes for current positions or `?symbols=AAPL,MSFT`
- `GET  /news/` — RSS headlines for current positions plus macro feeds
- `GET  /suggestions/trades` — rule-based trade review suggestions, optionally AI-enriched
- `GET  /trades/` — list trades (filter by symbol, date range)
- `GET  /trades/pnl-summary` — realized PnL by symbol
- `GET  /positions/` — latest open positions
- `GET  /positions/summary` — NAV + unrealized PnL summary
- `GET  /cash-transactions/` — dividends, interest, tax rows
- `POST /regtech/screen` — demo entity screening using the shared RegTech helpers

### v2 routes
- `/v2` — calm portfolio dashboard scaffold
- `/v2/live` — live data view using the shared backend APIs

## Optional AI Provider

Trade suggestions work without a model. To enrich them with a provider, set:

```bash
AI_PROVIDER=anthropic        # or openai / openai_compatible
AI_API_KEY=...
AI_MODEL=...
AI_BASE_URL=...              # optional for compatible providers
```

The wrapper lives in `packages/shared/src/shared/llm_client.py` so both this
dashboard and the future RegTech demo can switch providers through `.env`.

### Tests
```bash
uv run python -m pytest
```

## Database

Default: `data/finance.db` (SQLite, auto-created on first run).

To use Postgres:
```bash
# In .env:
DB_URL=postgresql://user:pass@localhost:5432/finance
```

Tables: `trades`, `open_positions`, `cash_transactions`, `cash_report`, `corporate_actions`

All upserts are idempotent — safe to re-run the same Flex report.
