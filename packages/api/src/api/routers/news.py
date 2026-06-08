from __future__ import annotations

from fastapi import APIRouter, Query

from api.services.portfolio import get_position_symbols
from shared.news import NewsItem, fetch_news

router = APIRouter()


@router.get("/", response_model=list[NewsItem])
async def latest_news(
    symbols: str | None = Query(None),
    include_macro: bool = True,
) -> list[NewsItem]:
    requested = _split_symbols(symbols) if symbols else get_position_symbols()
    return await fetch_news(requested, include_macro=include_macro)


def _split_symbols(symbols: str) -> list[str]:
    return [symbol.strip().upper() for symbol in symbols.split(",") if symbol.strip()]
