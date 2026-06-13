# Portfolio Workbench AGENTS

This repository is a personal finance monorepo centered on Interactive Brokers
Flex data, a local dashboard, and a demo-only public surface.

Read this file before changing code. Keep it aligned with the codebase and the
root docs when behavior changes.

## What This Repo Is

- `portfolio-workbench` is the renamed successor to `finance-monorepo`
- the core product is a local-first portfolio dashboard backed by IBKR Flex
- the public deployment path is demo-only, not the live IBKR-backed app
- the UI must stay calm, dense, and easy to scan
- the app supports English, Simplified Chinese, and Traditional Chinese
- the app supports light, dark, and system themes

## Main Directories

- `packages/core` - shared Pydantic models and utilities
- `packages/ibkr` - IBKR Flex client and XML parsing
- `packages/db` - SQLAlchemy ORM, session handling, and upserts
- `packages/shared` - reusable market data, news, suggestions, RegTech, and technical indicator helpers
- `packages/api` - FastAPI app, routers, and service orchestration
- `packages/web` - static dashboard, demo page, PWA assets, and shared detail drawer
- `apps/v2` - parallel Next.js + Tailwind scaffold for the `/v2` and `/v2/live` routes
- `scripts/ingest_flex.py` - CLI ingest entrypoint
- `data/` - local SQLite DB and raw Flex XML; treat as private/local-only

## Package Boundaries

- keep shared logic in `packages/shared` when it can be reused
- keep IBKR-specific code in `packages/ibkr` and `packages/api`
- keep secrets and account-specific details out of `packages/web`
- do not duplicate technical-indicator or quote logic in the frontend
- prefer small, deterministic helpers over adding new abstractions

## Secrets And Privacy

- never expose `.env` values in frontend assets or public artifacts
- keep IBKR credentials private
- treat `IBKR_FLEX_TOKEN`, `IBKR_FLEX_QUERY_ID`, and any API keys as needed later unless the user explicitly provides them
- `ANALYST_SERVICE_URL` is optional and should fail silently when unset
- public demo output must not require live IBKR credentials

## Live vs Demo Behavior

- the main app is served at `/app/`
- the demo page is served at `/app/demo`
- the live dashboard may fetch live quotes and symbol detail from the backend
- the demo page should remain static and mock-data driven
- the demo page should still feel alive through animated fake market activity
- the demo page includes a `+` add-stock flow that fetches the latest quote from the backend before appending a new mock holding into the moving ticker
- the demo page also includes a `−` remove control per row; added rows must bind the remove handler even when the button already exists in the markup
- the demo page should toast an error when a ticker lookup fails or the backend is unavailable
- the demo page now has a larger default mock watchlist so the motion feels distributed rather than sparse
- the demo page should not rely on service-worker caching; if stale assets appear, unregister and clear caches instead of layering more caching on top
- the detail drawer is shared by live and demo modes
- technical indicators should be computed in code whenever they are mathematically derivable
- if history is unavailable, symbol detail should degrade gracefully instead of breaking the page

## v2 Scaffolding Notes

- v2 lives in `apps/v2` and must stay isolated from `packages/web`
- the v2 routes are `/v2` and `/v2/live`
- v2 uses a separate Node workspace with its own `package.json`, Tailwind config, and Render config
- v2 should keep the same backend APIs but not reuse or modify the v1 frontend code
- keep the v2 design calm, dense, and finance-appropriate with hairline borders, tabular numerals, and subtle motion
- if you change v2 routes, copy, or layout, make sure the words `demo` and `mock` do not appear in user-facing UI copy, routes, or filenames
- v2 local checks should include `pnpm --filter v2 typecheck` and `pnpm --filter v2 build`
- v2 Render deployment lives in `apps/v2/render.yaml` and should preserve the `/v2` base path
- the public backend Render blueprint lives in `packages/api/render.yaml`
- `NEXT_PUBLIC_API_BASE_URL` must point to the public FastAPI service, not the v2 frontend URL
- public frontend access also requires `CORS_ORIGINS` on the API service to include the deployed v2 origin
- the API can auto-bootstrap Flex data on startup when `AUTO_INGEST_ON_STARTUP=true` and IBKR Flex credentials are present

## Current Web Expectations

- the dashboard uses a shared detail drawer with a loading skeleton that should hide once detail data renders
- the live dashboard should refresh the open detail drawer after a dashboard refresh so indicators stay current
- the demo trade ticker should visibly move and update often enough to feel active, but remain balanced and believable rather than frenetic
- the demo metrics should recalculate as rows move so total value and daily gain are not static text
- row motion should be randomized across the list instead of moving in list order or one row at a time
- keep the demo bootstrap order safe: initialize trade-tape state before any top-level `startTradeTape()` call
- when web assets change, use cache-busting query strings for hard refreshes, but do not keep a long-lived service-worker cache enabled for the demo
- keep CSS and JS edits consistent with the existing no-build-step frontend
- avoid flashy or overdesigned UI changes

## Runtime And Commands

Use `uv` for all Python work.

```bash
uv sync
uv run python -m uvicorn api.main:app --reload --port 8000
uv run python -m pytest
uv run python -m pytest tests/test_demo_frontend.py tests/test_technicals.py tests/test_shared_services.py tests/test_flex_parser.py
uv run python -m pytest tests/test_technicals.py tests/test_shared_services.py tests/test_flex_parser.py
uv run python -m compileall packages/shared/src/shared packages/api/src/api packages/web
```

Useful local URLs:

- `http://127.0.0.1:8000/health`
- `http://127.0.0.1:8000/app/`
- `http://127.0.0.1:8000/app/demo`

## Verification Expectations

- after meaningful Python changes, run the focused tests for the touched area
- after frontend changes, verify the app in the browser if possible
- after changing technical indicators, verify both the live detail endpoint and the demo detail rendering
- prefer real end-to-end checks over relying only on static reasoning
- keep the app runnable after each change set

## Editing Rules

- prefer small, safe edits
- do not casually change ingest schema or database behavior
- preserve existing endpoints unless the user asks for a change
- keep the public demo path demo-only
- update `README.md` and this file when project behavior changes materially
- if a task is only about documentation or repo guidance, do not touch implementation code unnecessarily

## UI Notes

- one row per stock in holdings tables
- daily gain should remain a distinct summary block
- the detail drawer should show symbol-specific indicators and a clean empty state when data is missing
- use deterministic calculations for RSI, MACD, moving averages, Bollinger, support/resistance, and related values
- keep transitions subtle and readable on desktop and mobile

## Working Style

- start from the current repository state instead of assuming a blank slate
- verify existing behavior before making changes when the user asks to continue work
- keep reasoning and implementation practical
- do not leak secrets into logs, docs, screenshots, or public build artifacts
