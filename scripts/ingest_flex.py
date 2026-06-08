#!/usr/bin/env python
"""
Standalone Flex ingest script.

Usage:
    python scripts/ingest_flex.py
    python scripts/ingest_flex.py --xml-file data/sample.xml   # parse local XML
"""

import argparse
import asyncio
import logging
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

# Add packages to path for script use
sys.path.insert(0, str(Path(__file__).parent.parent / "packages/core/src"))
sys.path.insert(0, str(Path(__file__).parent.parent / "packages/ibkr/src"))
sys.path.insert(0, str(Path(__file__).parent.parent / "packages/db/src"))

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ingest")
logging.getLogger("httpx").setLevel(logging.WARNING)
LOCAL_TZ = ZoneInfo("America/Vancouver")


async def ingest_from_ibkr() -> None:
    from ibkr.flex_client import FlexClient, FlexConfig
    from ibkr.flex_parser import parse_flex_xml_statements
    from db.session import upsert_statement

    config = FlexConfig()
    logger.info("Fetching Flex statement for query %s", config.flex_query_id)

    async with FlexClient(config) as client:
        xml = await client.fetch_statement()

    Path("data").mkdir(exist_ok=True)
    ts = datetime.now(LOCAL_TZ).strftime("%Y%m%d_%H%M%S")
    xml_path = Path(f"data/flex_{ts}.xml")
    xml_path.write_text(xml)
    logger.info("Saved raw XML → %s", xml_path)

    statements = parse_flex_xml_statements(xml)
    counts = _empty_counts()
    for statement in statements:
        _merge_counts(counts, upsert_statement(statement))

    logger.info(
        "Parsed %d accounts: %d trades | %d positions | %d cash txns",
        len(statements),
        sum(len(statement.trades) for statement in statements),
        sum(len(statement.open_positions) for statement in statements),
        sum(len(statement.cash_transactions) for statement in statements),
    )
    logger.info("DB upsert complete: %s", counts)
    logger.info(
        "Total realized PnL: %s",
        sum((statement.total_realized_pnl for statement in statements), start=0),
    )
    logger.info(
        "Total dividends:    %s",
        sum((statement.total_dividends for statement in statements), start=0),
    )
    logger.info(
        "Total commissions:  %s",
        sum((statement.total_commissions for statement in statements), start=0),
    )


async def ingest_from_file(xml_path: str) -> None:
    from ibkr.flex_parser import parse_flex_xml_statements
    from db.session import upsert_statement

    xml = Path(xml_path).read_text()
    statements = parse_flex_xml_statements(xml)
    counts = _empty_counts()
    for statement in statements:
        _merge_counts(counts, upsert_statement(statement))

    logger.info(
        "Parsed from file: %d accounts | %d trades | %d positions | %d cash txns",
        len(statements),
        sum(len(statement.trades) for statement in statements),
        sum(len(statement.open_positions) for statement in statements),
        sum(len(statement.cash_transactions) for statement in statements),
    )
    logger.info("DB upsert complete: %s", counts)


def _empty_counts() -> dict[str, int]:
    return {
        "trades": 0,
        "open_positions": 0,
        "cash_transactions": 0,
        "cash_report": 0,
        "corporate_actions": 0,
    }


def _merge_counts(target: dict[str, int], source: dict[str, int]) -> None:
    for key, value in source.items():
        target[key] = target.get(key, 0) + value


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="IBKR Flex ingest")
    parser.add_argument("--xml-file", help="Parse a local XML file instead of calling IBKR")
    args = parser.parse_args()

    if args.xml_file:
        asyncio.run(ingest_from_file(args.xml_file))
    else:
        asyncio.run(ingest_from_ibkr())
