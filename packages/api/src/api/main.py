import asyncio
import logging
import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from .routers import (
    cash_transactions,
    dashboard,
    flex,
    market,
    news,
    positions,
    regtech,
    suggestions,
    trades,
)

app = FastAPI(
    title="Finance API",
    version="0.1.0",
    description="Personal finance dashboard — IBKR data layer",
)
logger = logging.getLogger(__name__)


def get_cors_origins(raw_origins: str | None = None) -> list[str]:
    configured = raw_origins if raw_origins is not None else os.getenv("CORS_ORIGINS", "")
    defaults = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    extras = [origin.strip() for origin in configured.split(",") if origin.strip()]
    return list(dict.fromkeys([*defaults, *extras]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(flex.router, prefix="/flex", tags=["flex"])
app.include_router(trades.router, prefix="/trades", tags=["trades"])
app.include_router(positions.router, prefix="/positions", tags=["positions"])
app.include_router(cash_transactions.router, prefix="/cash-transactions", tags=["cash"])
app.include_router(market.router, prefix="/market", tags=["market"])
app.include_router(news.router, prefix="/news", tags=["news"])
app.include_router(suggestions.router, prefix="/suggestions", tags=["suggestions"])
app.include_router(dashboard.router, prefix="/dashboard", tags=["dashboard"])
app.include_router(regtech.router, prefix="/regtech", tags=["regtech"])


@app.on_event("startup")
async def bootstrap_live_data() -> None:
    if os.getenv("AUTO_INGEST_ON_STARTUP", "false").lower() not in {"1", "true", "yes", "on"}:
        return

    from api.routers.flex import run_ingest_once
    from api.services.portfolio import get_latest_positions

    try:
        if get_latest_positions():
            logger.info("Skipping Flex bootstrap; existing positions already present.")
            return
    except Exception:
        logger.exception("Unable to inspect stored positions before bootstrap")

    async def _run_bootstrap() -> None:
        try:
            logger.info("Bootstrapping Flex data on startup.")
            counts = await run_ingest_once()
            logger.info("Bootstrap ingest complete: %s", counts)
        except Exception:
            logger.exception("Startup Flex bootstrap failed")

    asyncio.create_task(_run_bootstrap())


@app.get("/health")
async def health() -> dict:
    return {"status": "ok"}


@app.get("/")
async def root() -> RedirectResponse:
    return RedirectResponse(url="/app/")


_web_dir = Path(__file__).resolve().parents[3] / "web"
if _web_dir.exists():
    @app.get("/app/live", include_in_schema=False)
    async def live_page() -> FileResponse:
        return FileResponse(_web_dir / "index.html")

    @app.get("/app/demo", include_in_schema=False)
    async def demo_page() -> FileResponse:
        return FileResponse(_web_dir / "demo.html")

    app.mount("/app", StaticFiles(directory=_web_dir, html=True), name="web")
