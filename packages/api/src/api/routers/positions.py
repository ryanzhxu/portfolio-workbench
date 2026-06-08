from datetime import date
from decimal import Decimal
import asyncio
import logging
import os
from typing import Optional

import httpx
from fastapi import APIRouter, Query
from fastapi import HTTPException
from pydantic import BaseModel

from api.services.portfolio import aggregate_positions, get_latest_positions
from shared.market_data import fetch_quotes
from db.session import get_session
from db.models import OpenPositionORM
from shared.technicals import (
    PositionSlice,
    SymbolDetailResponse,
    build_symbol_detail,
    lookup_chinese_name,
)

router = APIRouter()
logger = logging.getLogger(__name__)


class PositionOut(BaseModel):
    symbol: str
    description: str
    asset_class: str
    currency: str
    report_date: date
    quantity: Decimal
    mark_price: Decimal
    position_value: Decimal
    average_cost: Decimal
    unrealized_pnl: Decimal
    realized_pnl: Decimal
    account_count: int = 1
    lot_count: int = 1

    model_config = {"from_attributes": True}


@router.get("/", response_model=list[PositionOut])
def list_positions(
    report_date: Optional[date] = Query(None, description="Defaults to latest"),
    asset_class: Optional[str] = Query(None),
) -> list[PositionOut]:
    with get_session() as session:
        if report_date is None:
            latest = (
                session.query(OpenPositionORM.report_date)
                .order_by(OpenPositionORM.report_date.desc())
                .first()
            )
            if latest is None:
                return []
            report_date = latest[0]

        q = session.query(OpenPositionORM).filter(
            OpenPositionORM.report_date == report_date
        )
        if asset_class:
            q = q.filter(OpenPositionORM.asset_class == asset_class.upper())

        rows = q.order_by(OpenPositionORM.position_value.desc()).all()

    return [PositionOut.model_validate(r) for r in aggregate_positions(rows)]


@router.get("/summary")
def positions_summary(report_date: Optional[date] = Query(None)) -> dict:
    with get_session() as session:
        if report_date is None:
            latest = (
                session.query(OpenPositionORM.report_date)
                .order_by(OpenPositionORM.report_date.desc())
                .first()
            )
            if latest is None:
                return {
                    "report_date": None,
                    "position_count": 0,
                    "lot_count": 0,
                    "total_value": 0,
                    "total_position_value": 0,
                    "cash_balance": 0,
                    "total_unrealized_pnl": 0,
                    "total_realized_pnl": 0,
                }
            report_date = latest[0]

        rows = session.query(OpenPositionORM).filter(
            OpenPositionORM.report_date == report_date
        ).all()

    from api.services.portfolio import portfolio_summary

    return portfolio_summary(rows)


@router.get("/{symbol}/detail", response_model=SymbolDetailResponse)
async def position_detail(symbol: str) -> SymbolDetailResponse:
    normalized = symbol.strip().upper()

    position = _get_position_slice(normalized)
    if position is None:
        raise HTTPException(status_code=404, detail="Position not found")

    fallback_price = position.avg_cost
    try:
        quotes = await fetch_quotes([normalized])
        if quotes:
            quote = quotes[0]
            if quote.price is not None:
                fallback_price = float(quote.price)
    except Exception as exc:  # pragma: no cover - market data failure
        logger.debug("Quote fallback unavailable for %s: %s", normalized, exc)

    try:
        detail = await asyncio.to_thread(
            _build_detail,
            normalized,
            position,
            fallback_price,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:  # pragma: no cover - network or provider failure
        logger.exception("Failed to build detail for %s", normalized)
        raise HTTPException(status_code=503, detail="Unable to load indicators") from exc

    analyst = await _fetch_analyst_recommendation(normalized)
    return detail.model_copy(update={"analyst_recommendation": analyst})


def _get_position_slice(symbol: str) -> PositionSlice | None:
    rows = get_latest_positions()
    for item in aggregate_positions(rows):
        if item["symbol"].upper() != symbol:
            continue
        return PositionSlice(
            quantity=float(item["quantity"]),
            avg_cost=float(item["average_cost"]),
            unrealized_pnl=float(item["unrealized_pnl"]),
        )
    return None


def _build_detail(
    symbol: str,
    position: PositionSlice,
    fallback_price: float | None = None,
) -> SymbolDetailResponse:
    rows = get_latest_positions()
    aggregated = aggregate_positions(rows)
    for item in aggregated:
        if item["symbol"].upper() != symbol:
            continue
        quantity = float(item["quantity"])
        position_fallback_price = fallback_price
        if position_fallback_price is None and quantity:
            position_fallback_price = float(item["position_value"]) / quantity
        return build_symbol_detail(
            symbol,
            name=item["description"],
            name_zh=lookup_chinese_name(symbol),
            position=position,
            fallback_price=position_fallback_price,
        )
    raise ValueError("Position not found")


async def _fetch_analyst_recommendation(symbol: str) -> dict | None:
    base_url = os.getenv("ANALYST_SERVICE_URL")
    if not base_url:
        return None

    url = f"{base_url.rstrip('/')}/analyze"
    payload = {"symbol": symbol, "include_narrative": False}

    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            response = await client.post(url, json=payload)
            response.raise_for_status()
            data = response.json()
            recommendation = data.get("recommendation")
            if isinstance(recommendation, dict):
                return recommendation
    except Exception as exc:  # pragma: no cover - remote service path
        logger.warning("Analyst recommendation unavailable for %s: %s", symbol, exc)
    return None
