from __future__ import annotations

from fastapi import APIRouter, Query

from api.services.portfolio import get_position_symbols
from shared.market_data import Quote, SymbolMatch, fetch_quotes, fetch_symbol_matches

router = APIRouter()


@router.get("/quotes", response_model=list[Quote])
async def quotes(symbols: str | None = Query(None)) -> list[Quote]:
    requested = _split_symbols(symbols) if symbols else get_position_symbols()
    return await fetch_quotes(requested)


@router.get("/search", response_model=list[SymbolMatch])
async def search(query: str = Query(..., min_length=1, max_length=64), limit: int = Query(8, ge=1, le=20)) -> list[SymbolMatch]:
    return await fetch_symbol_matches(query, limit=limit)


def _split_symbols(symbols: str) -> list[str]:
    return [symbol.strip().upper() for symbol in symbols.split(",") if symbol.strip()]
