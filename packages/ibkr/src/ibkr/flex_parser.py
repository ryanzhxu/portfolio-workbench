"""
IBKR Flex XML → core Pydantic models

Handles the full Flex statement:
  <Trades>            → list[Trade]
  <OpenPositions>     → list[OpenPosition]
  <CashTransactions>  → list[CashTransaction]
  <CashReport>        → list[CashReportEntry]
  <CorporateActions>  → list[CorporateAction]
"""

from __future__ import annotations

import hashlib
import logging
import xml.etree.ElementTree as ET
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Optional

from core.models import (
    AssetClass,
    BuySell,
    CashReportEntry,
    CashTransaction,
    CashTransactionType,
    CorporateAction,
    Currency,
    FlexStatement,
    OpenPosition,
    Trade,
)

logger = logging.getLogger(__name__)

# IBKR date formats
_DATE_FMT = "%Y%m%d"
_DATETIME_FMT = "%Y%m%d;%H%M%S"


def _d(s: Optional[str]) -> Optional[date]:
    if not s or s.strip() in ("", "0", "N/A"):
        return None
    try:
        return datetime.strptime(s.strip(), _DATE_FMT).date()
    except ValueError:
        return None


def _dt(s: Optional[str]) -> Optional[datetime]:
    if not s:
        return None
    try:
        return datetime.strptime(s.strip(), _DATETIME_FMT)
    except ValueError:
        return None


def _dec(s: Optional[str]) -> Decimal:
    if not s or s.strip() in ("", "--"):
        return Decimal("0")
    try:
        return Decimal(s.strip().replace(",", ""))
    except InvalidOperation:
        return Decimal("0")


def _stable_id(*parts: str) -> str:
    """Deterministic surrogate ID when IBKR doesn't provide one."""
    return hashlib.sha1("|".join(parts).encode()).hexdigest()[:16]


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def parse_flex_xml_statements(xml_text: str) -> list[FlexStatement]:
    """Parse all account statements from an IBKR Flex XML response."""
    root = ET.fromstring(xml_text)
    stmt_elements = root.findall(".//FlexStatement")
    if not stmt_elements:
        raise ValueError("No <FlexStatement> element found in Flex XML")

    generated_at = _dt(root.get("whenGenerated"))
    return [_parse_statement_element(stmt_el, generated_at) for stmt_el in stmt_elements]


def parse_flex_xml(xml_text: str) -> FlexStatement:
    """Parse the first account statement from a Flex XML response."""
    return parse_flex_xml_statements(xml_text)[0]


def _parse_statement_element(
    stmt_el: ET.Element,
    generated_at: datetime | None,
) -> FlexStatement:
    account_id = stmt_el.get("accountId", "")
    from_date = _d(stmt_el.get("fromDate")) or date.today()
    to_date = _d(stmt_el.get("toDate")) or date.today()

    return FlexStatement(
        account_id=account_id,
        from_date=from_date,
        to_date=to_date,
        generated_at=generated_at,
        trades=_parse_trades(stmt_el, account_id),
        open_positions=_parse_open_positions(stmt_el, account_id),
        cash_transactions=_parse_cash_transactions(stmt_el, account_id),
        cash_report=_parse_cash_report(stmt_el, account_id),
        corporate_actions=_parse_corporate_actions(stmt_el, account_id),
    )


# ---------------------------------------------------------------------------
# Section parsers
# ---------------------------------------------------------------------------

def _parse_trades(stmt_el: ET.Element, account_id: str) -> list[Trade]:
    trades: list[Trade] = []
    for el in stmt_el.findall(".//Trade"):
        # Skip sub-totals / order rows; only process execution rows
        if el.get("levelOfDetail") not in ("EXECUTION", "TRADE", None):
            continue
        try:
            trade = Trade(
                trade_id=el.get("tradeID") or _stable_id(
                    account_id, el.get("tradeDate", ""), el.get("symbol", ""),
                    el.get("quantity", ""), el.get("tradePrice", ""),
                ),
                account_id=el.get("accountId", account_id),
                symbol=el.get("symbol", ""),
                description=el.get("description", ""),
                asset_class=el.get("assetCategory", AssetClass.OTHER),
                currency=el.get("currency", Currency.USD),
                trade_date=_d(el.get("tradeDate")) or date.today(),
                settle_date=_d(el.get("settleDate")),
                buy_sell=el.get("buySell", BuySell.BUY),
                quantity=_dec(el.get("quantity")),
                trade_price=_dec(el.get("tradePrice")),
                trade_money=_dec(el.get("tradeMoney")),
                proceeds=_dec(el.get("proceeds")),
                commission=_dec(el.get("ibCommission")),
                taxes=_dec(el.get("taxes")),
                realized_pnl=_dec(el.get("fifoPnlRealized")),
                ib_order_id=el.get("ibOrderID"),
                exchange=el.get("exchange"),
                multiplier=_dec(el.get("multiplier")) or Decimal("1"),
            )
            trades.append(trade)
        except Exception as exc:
            logger.warning("Skipping trade row: %s | %s", exc, el.attrib)

    logger.info("Parsed %d trades", len(trades))
    return trades


def _parse_open_positions(stmt_el: ET.Element, account_id: str) -> list[OpenPosition]:
    positions: list[OpenPosition] = []
    for el in stmt_el.findall(".//OpenPosition"):
        if el.get("levelOfDetail") == "SUMMARY":
            continue
        try:
            pos = OpenPosition(
                account_id=el.get("accountId", account_id),
                symbol=el.get("symbol", ""),
                description=el.get("description", ""),
                asset_class=el.get("assetCategory", AssetClass.OTHER),
                currency=el.get("currency", Currency.USD),
                report_date=_d(el.get("reportDate")) or date.today(),
                quantity=_dec(el.get("position")),
                mark_price=_dec(el.get("markPrice")),
                position_value=_dec(el.get("positionValue")),
                average_cost=_dec(el.get("averageCost") or el.get("costBasisPrice")),
                unrealized_pnl=_dec(
                    el.get("unrealizedPnl") or el.get("fifoPnlUnrealized")
                ),
                realized_pnl=_dec(el.get("realizedPnl")),
            )
            positions.append(pos)
        except Exception as exc:
            logger.warning("Skipping position row: %s | %s", exc, el.attrib)

    logger.info("Parsed %d open positions", len(positions))
    return positions


def _parse_cash_transactions(stmt_el: ET.Element, account_id: str) -> list[CashTransaction]:
    txns: list[CashTransaction] = []
    for el in stmt_el.findall(".//CashTransaction"):
        try:
            desc = el.get("description", "")
            txn = CashTransaction(
                transaction_id=el.get("transactionID") or _stable_id(
                    account_id, el.get("dateTime", ""), desc, el.get("amount", ""),
                ),
                account_id=el.get("accountId", account_id),
                currency=el.get("currency", Currency.USD),
                transaction_date=_d(el.get("dateTime", "")[:8]) or date.today(),
                amount=_dec(el.get("amount")),
                transaction_type=el.get("type", CashTransactionType.OTHER),
                description=desc,
                symbol=el.get("symbol") or None,
            )
            txns.append(txn)
        except Exception as exc:
            logger.warning("Skipping cash txn: %s | %s", exc, el.attrib)

    logger.info("Parsed %d cash transactions", len(txns))
    return txns


def _parse_cash_report(stmt_el: ET.Element, account_id: str) -> list[CashReportEntry]:
    entries: list[CashReportEntry] = []
    for el in stmt_el.findall(".//CashReportCurrency"):
        # Skip summary rows
        if el.get("levelOfDetail") == "BaseCurrency":
            continue
        try:
            entry = CashReportEntry(
                account_id=el.get("accountId", account_id),
                currency=el.get("currency", Currency.USD),
                report_date=_d(el.get("toDate")) or date.today(),
                starting_cash=_dec(el.get("startingCash")),
                ending_cash=_dec(el.get("endingCash")),
                net_trades=_dec(el.get("securities")),
                commissions=_dec(el.get("commissions")),
                dividends=_dec(el.get("dividends")),
                interest=_dec(el.get("brokerInterest")),
                deposits_withdrawals=_dec(el.get("depositsWithdrawals")),
            )
            entries.append(entry)
        except Exception as exc:
            logger.warning("Skipping cash report row: %s | %s", exc, el.attrib)

    logger.info("Parsed %d cash report entries", len(entries))
    return entries


def _parse_corporate_actions(stmt_el: ET.Element, account_id: str) -> list[CorporateAction]:
    actions: list[CorporateAction] = []
    for el in stmt_el.findall(".//CorporateAction"):
        try:
            desc = el.get("description", "")
            action = CorporateAction(
                action_id=el.get("transactionID") or _stable_id(
                    account_id, el.get("reportDate", ""), desc,
                ),
                account_id=el.get("accountId", account_id),
                symbol=el.get("symbol", ""),
                description=desc,
                currency=el.get("currency", Currency.USD),
                action_date=_d(el.get("reportDate")) or date.today(),
                quantity=_dec(el.get("quantity")),
                proceeds=_dec(el.get("proceeds")),
                value=_dec(el.get("value")),
                action_type=el.get("type", ""),
            )
            actions.append(action)
        except Exception as exc:
            logger.warning("Skipping corp action: %s | %s", exc, el.attrib)

    logger.info("Parsed %d corporate actions", len(actions))
    return actions
