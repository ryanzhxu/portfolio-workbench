"""
/flex — trigger a Flex ingest run or get the last result summary.
"""

import logging
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel

from db.session import upsert_statement
from ibkr.flex_client import FlexAPIError, FlexClient, FlexConfig
from ibkr.flex_parser import parse_flex_xml_statements

logger = logging.getLogger(__name__)
router = APIRouter()
LOCAL_TZ = ZoneInfo("America/Vancouver")

# Simple in-process run state (swap for Redis/DB in prod)
_last_run: dict = {}


class IngestResponse(BaseModel):
    status: str
    triggered_at: str
    message: str = ""


class RunSummary(BaseModel):
    status: str
    triggered_at: str | None = None
    completed_at: str | None = None
    counts: dict[str, int] | None = None
    error: str | None = None


@router.post("/ingest", response_model=IngestResponse)
async def trigger_ingest(background_tasks: BackgroundTasks) -> IngestResponse:
    """Trigger a background Flex ingest run."""
    now = datetime.now(LOCAL_TZ).isoformat()
    _last_run.clear()
    _last_run["status"] = "running"
    _last_run["triggered_at"] = now

    background_tasks.add_task(_run_ingest)
    return IngestResponse(status="running", triggered_at=now, message="Ingest started")


@router.get("/status", response_model=RunSummary)
async def ingest_status() -> RunSummary:
    """Poll for the last ingest run result."""
    if not _last_run:
        return RunSummary(status="idle")
    return RunSummary(**_last_run)


async def _run_ingest() -> None:
    try:
        counts = await run_ingest_once()

        _last_run["status"] = "success"
        _last_run["completed_at"] = datetime.now(LOCAL_TZ).isoformat()
        _last_run["counts"] = counts
        logger.info("Ingest complete: %s", counts)

    except FlexAPIError as exc:
        logger.error("Flex API error: %s", exc)
        _last_run["status"] = "error"
        _last_run["error"] = str(exc)
    except Exception as exc:
        logger.exception("Unexpected ingest error")
        _last_run["status"] = "error"
        _last_run["error"] = str(exc)


async def run_ingest_once() -> dict[str, int]:
    config = FlexConfig()
    async with FlexClient(config) as client:
        xml = await client.fetch_statement()

    counts = _empty_counts()
    for statement in parse_flex_xml_statements(xml):
        _merge_counts(counts, upsert_statement(statement))
    return counts


def _empty_counts() -> dict[str, int]:
    return {
        "trades": 0,
        "open_positions": 0,
        "cash_transactions": 0,
        "cash_report": 0,
        "corporate_actions": 0,
    }


def _merge_counts(target: dict[str, int], source: dict[str, int]) -> None:
    for key, value in source.items():
        target[key] = target.get(key, 0) + value
