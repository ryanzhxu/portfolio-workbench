from __future__ import annotations

import json
from decimal import Decimal

from pydantic import BaseModel

from .llm_client import LLMClient
from .market_data import Quote
from .news import NewsItem


class PortfolioPosition(BaseModel):
    symbol: str
    description: str = ""
    asset_class: str = ""
    currency: str = "USD"
    quantity: Decimal
    mark_price: Decimal
    average_cost: Decimal
    position_value: Decimal
    unrealized_pnl: Decimal


class TradeSuggestion(BaseModel):
    symbol: str
    action: str
    rationale: str
    confidence: float
    risk_level: str
    evidence: list[str] = []
    source: str = "rules"


class SuggestionSet(BaseModel):
    disclaimer: str
    suggestions: list[TradeSuggestion]
    model_used: str | None = None
    is_ai_enriched: bool = False
    research_summary: str | None = None
    macro_themes: list[str] = []
    data_sources: list[str] = []


async def build_trade_suggestions(
    positions: list[PortfolioPosition],
    quotes: list[Quote],
    news: list[NewsItem],
    *,
    llm_client: LLMClient | None = None,
) -> SuggestionSet:
    base = _rule_based_suggestions(positions, quotes, news)
    client = llm_client or LLMClient()
    if not client.is_configured or not positions:
        return SuggestionSet(
            disclaimer=_DISCLAIMER,
            suggestions=base,
            research_summary=(
                "AI research is not configured. Add AI_API_KEY to enable LLM analysis "
                "of portfolio holdings, quotes, and macro news."
            ),
            macro_themes=_macro_themes(news),
            data_sources=_data_sources(news),
        )

    try:
        enriched = await _llm_suggestions(client, positions, quotes, news, base)
        if enriched:
            return enriched
    except Exception:
        pass
    return SuggestionSet(
        disclaimer=_DISCLAIMER,
        suggestions=base,
        research_summary="AI research failed; showing deterministic risk-control checks.",
        macro_themes=_macro_themes(news),
        data_sources=_data_sources(news),
    )


def _rule_based_suggestions(
    positions: list[PortfolioPosition],
    quotes: list[Quote],
    news: list[NewsItem],
) -> list[TradeSuggestion]:
    total = sum((abs(p.position_value) for p in positions), Decimal("0"))
    by_quote = {q.symbol: q for q in quotes}
    by_news: dict[str, list[NewsItem]] = {}
    for item in news:
        for symbol in item.symbols:
            by_news.setdefault(symbol, []).append(item)

    suggestions: list[TradeSuggestion] = []
    for position in sorted(positions, key=lambda p: abs(p.position_value), reverse=True):
        if total > 0:
            weight = abs(position.position_value) / total
        else:
            weight = Decimal("0")
        quote = by_quote.get(position.symbol)
        day_change = quote.change_percent if quote else None
        pnl_pct = _pnl_percent(position)
        evidence = []
        if quote and quote.price is not None:
            evidence.append(f"Live quote {quote.price} {quote.currency or position.currency}")
        if day_change is not None:
            evidence.append(f"Daily move {day_change}%")
        if pnl_pct is not None:
            evidence.append(f"Unrealized P&L {pnl_pct}%")
        if weight:
            evidence.append(f"Portfolio weight {(weight * 100).quantize(Decimal('0.1'))}%")
        if by_news.get(position.symbol):
            evidence.append(f"{len(by_news[position.symbol])} recent headlines")

        if weight >= Decimal("0.35"):
            suggestions.append(
                TradeSuggestion(
                    symbol=position.symbol,
                    action="REVIEW_TRIM",
                    rationale="Concentration is high enough to justify a rebalance check.",
                    confidence=0.74,
                    risk_level="medium",
                    evidence=evidence,
                )
            )
        elif pnl_pct is not None and pnl_pct <= Decimal("-15"):
            suggestions.append(
                TradeSuggestion(
                    symbol=position.symbol,
                    action="REVIEW_THESIS",
                    rationale="Loss is material relative to average cost; confirm the thesis and stop criteria.",
                    confidence=0.68,
                    risk_level="medium",
                    evidence=evidence,
                )
            )
        elif day_change is not None and abs(day_change) >= Decimal("5"):
            suggestions.append(
                TradeSuggestion(
                    symbol=position.symbol,
                    action="WATCH_VOLATILITY",
                    rationale="The current session move is large enough to avoid rushed execution.",
                    confidence=0.62,
                    risk_level="medium",
                    evidence=evidence,
                )
            )
        else:
            suggestions.append(
                TradeSuggestion(
                    symbol=position.symbol,
                    action="HOLD_MONITOR",
                    rationale="No rule-based rebalance or risk trigger fired.",
                    confidence=0.55,
                    risk_level="low",
                    evidence=evidence,
                )
            )
    return suggestions[:12]


async def _llm_suggestions(
    client: LLMClient,
    positions: list[PortfolioPosition],
    quotes: list[Quote],
    news: list[NewsItem],
    base: list[TradeSuggestion],
) -> SuggestionSet | None:
    payload = {
        "positions": [p.model_dump(mode="json") for p in positions[:20]],
        "quotes": [q.model_dump(mode="json") for q in quotes],
        "news": [n.model_dump(mode="json") for n in news[:80]],
        "rule_suggestions": [s.model_dump(mode="json") for s in base],
        "strategy": "risk-control-first with optional momentum and income lenses later",
    }
    system = (
        "You are a cautious portfolio research analyst. You synthesize portfolio "
        "holdings, quotes, company news, macro news, politics, wars, energy, gold, "
        "crypto, rates, and regulatory headlines. You are risk-control-first. "
        "You do not issue automated orders. You provide practical review actions, "
        "scenario risks, and evidence so the investor can decide what to do."
    )
    user = (
        "Use this portfolio JSON to produce an object with keys: disclaimer, "
        "model_used, research_summary, macro_themes, data_sources, suggestions. "
        "research_summary should be 3-5 concise sentences. macro_themes should "
        "list the most important cross-asset/political themes. Each suggestion must include symbol, action, "
        "rationale, confidence, risk_level, evidence, and source='llm'. "
        "Prefer REVIEW, HEDGE, TRIM_REVIEW, ADD_WATCH, HOLD_MONITOR, or REBALANCE "
        "language over direct buy/sell orders. Make the suggestions practically useful "
        "for trade and investment decision-making: what to review, why now, what would "
        "invalidate the idea, and which headline/market signals matter.\n\n"
        f"{json.dumps(payload)}"
    )
    data = await client.complete_json(system_prompt=system, user_prompt=user)
    suggestions = [TradeSuggestion(**item) for item in data.get("suggestions", [])]
    if not suggestions:
        return None
    return SuggestionSet(
        disclaimer=data.get("disclaimer") or _DISCLAIMER,
        suggestions=suggestions[:12],
        model_used=data.get("model_used") or client.config.model,
        is_ai_enriched=True,
        research_summary=data.get("research_summary"),
        macro_themes=list(data.get("macro_themes", []))[:8],
        data_sources=list(data.get("data_sources", []))[:12] or _data_sources(news),
    )


def _pnl_percent(position: PortfolioPosition) -> Decimal | None:
    cost_basis = abs(position.average_cost * position.quantity)
    if cost_basis == 0:
        return None
    return (position.unrealized_pnl / cost_basis * Decimal("100")).quantize(Decimal("0.1"))


_DISCLAIMER = (
    "Suggestions are informational portfolio review prompts, not financial advice "
    "or automated trading instructions."
)


def _macro_themes(news: list[NewsItem]) -> list[str]:
    seen: list[str] = []
    for item in news:
        if item.topic != "company" and item.topic not in seen:
            seen.append(item.topic)
    return seen[:8]


def _data_sources(news: list[NewsItem]) -> list[str]:
    seen: list[str] = []
    for item in news:
        if item.source and item.source not in seen:
            seen.append(item.source)
    return seen[:12]
