from __future__ import annotations

from decimal import Decimal
from pathlib import Path

from ibkr.flex_parser import parse_flex_xml


def test_parse_sample_flex_xml_skips_summary_rows() -> None:
    xml = Path("tests/fixtures/sample_flex.xml").read_text()

    statement = parse_flex_xml(xml)

    assert statement.account_id == "U1234567"
    assert len(statement.trades) == 1
    assert len(statement.open_positions) == 1
    assert len(statement.cash_transactions) == 1
    assert len(statement.cash_report) == 1
    assert len(statement.corporate_actions) == 1
    assert statement.total_dividends == Decimal("12.50")
    assert statement.total_commissions == Decimal("-1.00")
