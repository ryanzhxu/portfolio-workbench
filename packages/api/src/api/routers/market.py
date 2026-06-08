from __future__ import annotations

from fastapi import APIRouter, Query

from api.services.portfolio import get_position_symbols
from shared.market_data import Quote, fetch_quotes

router = APIRouter()


@router.get("/quotes", response_model=list[Quote])
async def quotes(symbols: str | None = Query(None)) -> list[Quote]:
    requested = _split_symbols(symbols) if symbols else get_position_symbols()
    return await fetch_quotes(requested)


def _split_symbols(symbols: str) -> list[str]:
    return [symbol.strip().upper() for symbol in symbols.split(",") if symbol.strip()]
