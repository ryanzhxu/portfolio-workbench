from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter

from api.services.portfolio import (
    aggregate_positions,
    get_latest_positions,
    income_summary,
    pnl_summary,
    portfolio_alerts,
    portfolio_summary,
    risk_control_memo,
    risk_radar,
    scenario_cards,
    tax_account_views,
    to_portfolio_positions,
)
from shared.market_data import fetch_quotes
from shared.news import fetch_news
from shared.suggestions import build_trade_suggestions

router = APIRouter()


@router.get("/overview")
async def overview() -> dict:
    rows = get_latest_positions()
    positions = to_portfolio_positions(rows)
    symbols = [position.symbol for position in positions]
    quotes = await fetch_quotes(symbols)
    quote_by_symbol = {quote.symbol: quote for quote in quotes}
    news = await fetch_news(symbols, include_macro=True, per_feed_limit=5)
    suggestion_set = await build_trade_suggestions(positions, quotes, news)

    total_value = sum((abs(position.position_value) for position in positions), Decimal("0"))
    enriched_positions = []
    daily_gain = Decimal("0")
    has_daily_gain = False
    for position in aggregate_positions(rows):
        quote = quote_by_symbol.get(position["symbol"])
        position_daily_gain = None
        if quote and quote.change is not None:
            position_daily_gain = quote.change * position["quantity"]
            daily_gain += position_daily_gain
            has_daily_gain = True
        weight = Decimal("0")
        if total_value:
            weight = (
                abs(position["position_value"]) / total_value * Decimal("100")
            ).quantize(Decimal("0.1"))
        enriched_positions.append(
            {
                **position,
                "weight_percent": weight,
                "daily_gain": position_daily_gain,
                "quote": quote.model_dump() if quote else None,
            }
        )
    summary = portfolio_summary(rows)
    summary["daily_gain"] = daily_gain if has_daily_gain else None
    summary["market_state"] = _infer_market_state(quotes)

    return {
        "summary": summary,
        "positions": enriched_positions,
        "pnl": pnl_summary(),
        "income": income_summary(),
        "news": [item.model_dump() for item in news[:12]],
        "suggestions": [item.model_dump() for item in suggestion_set.suggestions[:6]],
        "suggestion_disclaimer": suggestion_set.disclaimer,
        "research": {
            "is_ai_enriched": suggestion_set.is_ai_enriched,
            "model_used": suggestion_set.model_used,
            "summary": suggestion_set.research_summary,
            "macro_themes": suggestion_set.macro_themes,
            "data_sources": suggestion_set.data_sources,
        },
        "experience": {
            "risk_radar": risk_radar(rows),
            "scenarios": scenario_cards(rows),
            "alerts": portfolio_alerts(rows),
            "memo": risk_control_memo(rows),
            "tax_accounts": tax_account_views(rows),
        },
    }


def _infer_market_state(quotes) -> str | None:
    states = [str(quote.market_state).upper() for quote in quotes if quote.market_state]
    for state in states:
        if state:
            return state
    return None
