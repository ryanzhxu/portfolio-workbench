from __future__ import annotations

from decimal import Decimal

import pytest

from shared.market_data import Quote
from shared.regtech import EntityScreenRequest, screen_entity
from shared.suggestions import PortfolioPosition, build_trade_suggestions


def test_regtech_demo_screening_flags_name_match() -> None:
    result = screen_entity(
        EntityScreenRequest(entity_name="Northstar Maritime Holdings", jurisdiction="CA")
    )

    assert result.risk_level in {"medium", "high"}
    assert result.matches


@pytest.mark.asyncio
async def test_rule_based_suggestions_flag_concentration() -> None:
    positions = [
        PortfolioPosition(
            symbol="AAPL",
            description="Apple Inc",
            asset_class="STK",
            currency="USD",
            quantity=Decimal("10"),
            mark_price=Decimal("200"),
            average_cost=Decimal("150"),
            position_value=Decimal("2000"),
            unrealized_pnl=Decimal("500"),
        ),
        PortfolioPosition(
            symbol="MSFT",
            description="Microsoft Corp",
            asset_class="STK",
            currency="USD",
            quantity=Decimal("1"),
            mark_price=Decimal("100"),
            average_cost=Decimal("100"),
            position_value=Decimal("100"),
            unrealized_pnl=Decimal("0"),
        ),
    ]
    quotes = [Quote(symbol="AAPL", price=Decimal("200"), as_of="2026-05-21T12:00:00Z")]

    result = await build_trade_suggestions(positions, quotes, [])

    assert result.suggestions[0].symbol == "AAPL"
    assert result.suggestions[0].action == "REVIEW_TRIM"
