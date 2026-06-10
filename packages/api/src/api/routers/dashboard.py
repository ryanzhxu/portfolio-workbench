from __future__ import annotations

import logging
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
logger = logging.getLogger(__name__)


@router.get("/overview")
async def overview() -> dict:
    try:
        rows = get_latest_positions()
        positions = to_portfolio_positions(rows)
    except Exception as exc:  # pragma: no cover - database failure
        logger.exception("Dashboard overview portfolio load failed: %s", exc)
        rows = []
        positions = []

    symbols = [position.symbol for position in positions]

    quotes = []
    news = []
    suggestion_set = None

    try:
        quotes = await fetch_quotes(symbols)
    except Exception as exc:  # pragma: no cover - upstream quote provider failure
        logger.exception("Dashboard overview quote fetch failed: %s", exc)

    quote_by_symbol = {quote.symbol: quote for quote in quotes}

    try:
        news = await fetch_news(symbols, include_macro=True, per_feed_limit=5)
    except Exception as exc:  # pragma: no cover - upstream news provider failure
        logger.exception("Dashboard overview news fetch failed: %s", exc)

    try:
        suggestion_set = await build_trade_suggestions(positions, quotes, news)
    except Exception as exc:  # pragma: no cover - provider failure
        logger.exception("Dashboard overview suggestion build failed: %s", exc)
        suggestion_set = _fallback_suggestion_set()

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

    try:
        summary = portfolio_summary(rows)
    except Exception as exc:  # pragma: no cover - database or summary failure
        logger.exception("Dashboard overview summary build failed: %s", exc)
        summary = _fallback_summary()
    summary["daily_gain"] = daily_gain if has_daily_gain else None
    summary["market_state"] = _infer_market_state(quotes)

    try:
        experience = {
            "risk_radar": risk_radar(rows),
            "scenarios": scenario_cards(rows),
            "alerts": portfolio_alerts(rows),
            "memo": risk_control_memo(rows),
            "tax_accounts": tax_account_views(rows),
        }
    except Exception as exc:  # pragma: no cover - portfolio diagnostics failure
        logger.exception("Dashboard overview experience build failed: %s", exc)
        experience = {
            "risk_radar": {"score": 0, "level": "low", "flags": [], "top_position": None, "asset_exposure": {}, "currency_exposure": {}},
            "scenarios": [],
            "alerts": [],
            "memo": "",
            "tax_accounts": [],
        }

    try:
        pnl = pnl_summary()
    except Exception as exc:  # pragma: no cover - database failure
        logger.exception("Dashboard overview pnl build failed: %s", exc)
        pnl = {"total_realized_pnl": Decimal("0"), "total_commissions": Decimal("0"), "net_pnl": Decimal("0"), "by_symbol": {}}

    try:
        income = income_summary()
    except Exception as exc:  # pragma: no cover - database failure
        logger.exception("Dashboard overview income build failed: %s", exc)
        income = {"total_dividends": Decimal("0"), "total_withholding_tax": Decimal("0"), "by_symbol": {}}

    return {
        "summary": summary,
        "positions": enriched_positions,
        "pnl": pnl,
        "income": income,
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
        "experience": experience,
    }


def _infer_market_state(quotes) -> str | None:
    states = [str(quote.market_state).upper() for quote in quotes if quote.market_state]
    for state in states:
        if state:
            return state
    return None


def _fallback_summary() -> dict:
    return {
        "report_date": None,
        "position_count": 0,
        "lot_count": 0,
        "total_value": Decimal("0"),
        "total_position_value": Decimal("0"),
        "cash_balance": Decimal("0"),
        "total_unrealized_pnl": Decimal("0"),
        "total_realized_pnl": Decimal("0"),
    }


def _fallback_suggestion_set():
    from shared.suggestions import SuggestionSet

    return SuggestionSet(
        disclaimer="Suggestions are informational portfolio review prompts, not financial advice or automated trading instructions.",
        suggestions=[],
        research_summary="Backend data sources were unavailable; showing a safe empty research state.",
        macro_themes=[],
        data_sources=[],
    )
