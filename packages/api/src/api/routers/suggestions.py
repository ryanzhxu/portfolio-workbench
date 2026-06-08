from __future__ import annotations

from fastapi import APIRouter

from api.services.portfolio import get_latest_positions, to_portfolio_positions
from shared.market_data import fetch_quotes
from shared.news import fetch_news
from shared.suggestions import SuggestionSet, build_trade_suggestions

router = APIRouter()


@router.get("/trades", response_model=SuggestionSet)
async def trade_suggestions() -> SuggestionSet:
    rows = get_latest_positions()
    positions = to_portfolio_positions(rows)
    symbols = [position.symbol for position in positions]
    quotes = await fetch_quotes(symbols)
    news = await fetch_news(symbols, include_macro=True, per_feed_limit=5)
    return await build_trade_suggestions(positions, quotes, news)
