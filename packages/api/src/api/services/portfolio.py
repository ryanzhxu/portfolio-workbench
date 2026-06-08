from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from db.models import CashReportORM, CashTransactionORM, OpenPositionORM, TradeORM
from db.session import get_session
from sqlalchemy import func

from shared.suggestions import PortfolioPosition


def latest_report_date() -> date | None:
    with get_session() as session:
        row = (
            session.query(OpenPositionORM.report_date)
            .order_by(OpenPositionORM.report_date.desc())
            .first()
        )
    return row[0] if row else None


def get_latest_positions(report_date: date | None = None) -> list[OpenPositionORM]:
    with get_session() as session:
        if report_date is None:
            row = (
                session.query(OpenPositionORM.report_date)
                .order_by(OpenPositionORM.report_date.desc())
                .first()
            )
            if row is None:
                return []
            report_date = row[0]
        rows = (
            session.query(OpenPositionORM)
            .filter(OpenPositionORM.report_date == report_date)
            .order_by(OpenPositionORM.position_value.desc())
            .all()
        )
    return rows


def get_position_symbols(report_date: date | None = None) -> list[str]:
    return sorted({row.symbol for row in get_latest_positions(report_date)})


def aggregate_positions(rows: list[OpenPositionORM]) -> list[dict[str, Any]]:
    by_symbol: dict[str, dict[str, Any]] = {}
    for row in rows:
        item = by_symbol.setdefault(
            row.symbol,
            {
                "symbol": row.symbol,
                "description": row.description,
                "asset_class": row.asset_class,
                "currency": row.currency,
                "report_date": row.report_date,
                "quantity": Decimal("0"),
                "position_value": Decimal("0"),
                "unrealized_pnl": Decimal("0"),
                "realized_pnl": Decimal("0"),
                "cost_basis": Decimal("0"),
                "account_count": set(),
                "lot_count": 0,
            },
        )
        item["quantity"] += row.quantity
        item["position_value"] += row.position_value
        item["unrealized_pnl"] += row.unrealized_pnl
        item["realized_pnl"] += row.realized_pnl
        item["cost_basis"] += row.average_cost * row.quantity
        item["account_count"].add(row.account_id)
        item["lot_count"] += 1
        if abs(row.position_value) > abs(item.get("_largest_value", Decimal("0"))):
            item["_largest_value"] = row.position_value
            item["description"] = row.description
            item["asset_class"] = row.asset_class
            item["currency"] = row.currency

    aggregated = []
    for item in by_symbol.values():
        quantity = item["quantity"]
        average_cost = Decimal("0")
        if quantity != 0:
            average_cost = item["cost_basis"] / quantity
        mark_price = Decimal("0")
        if quantity != 0:
            mark_price = item["position_value"] / quantity
        aggregated.append(
            {
                "symbol": item["symbol"],
                "description": item["description"],
                "asset_class": item["asset_class"],
                "currency": item["currency"],
                "report_date": item["report_date"],
                "quantity": quantity,
                "mark_price": mark_price,
                "average_cost": average_cost,
                "position_value": item["position_value"],
                "unrealized_pnl": item["unrealized_pnl"],
                "realized_pnl": item["realized_pnl"],
                "account_count": len(item["account_count"]),
                "lot_count": item["lot_count"],
            }
        )
    return sorted(
        aggregated,
        key=lambda item: abs(item["position_value"]),
        reverse=True,
    )


def to_portfolio_positions(rows: list[OpenPositionORM]) -> list[PortfolioPosition]:
    return [
        PortfolioPosition(
            symbol=row["symbol"],
            description=row["description"],
            asset_class=row["asset_class"],
            currency=row["currency"],
            quantity=row["quantity"],
            mark_price=row["mark_price"],
            average_cost=row["average_cost"],
            position_value=row["position_value"],
            unrealized_pnl=row["unrealized_pnl"],
        )
        for row in aggregate_positions(rows)
    ]


def portfolio_summary(rows: list[OpenPositionORM]) -> dict:
    total_position_value = sum((row.position_value for row in rows), Decimal("0"))
    cash_balance = latest_cash_balance(rows[0].report_date if rows else None)
    total_unrealized = sum((row.unrealized_pnl for row in rows), Decimal("0"))
    total_realized = sum((row.realized_pnl for row in rows), Decimal("0"))
    return {
        "report_date": rows[0].report_date if rows else None,
        "position_count": len(aggregate_positions(rows)),
        "lot_count": len(rows),
        "total_value": total_position_value + cash_balance,
        "total_position_value": total_position_value,
        "cash_balance": cash_balance,
        "total_unrealized_pnl": total_unrealized,
        "total_realized_pnl": total_realized,
    }


def latest_cash_balance(report_date: date | None = None) -> Decimal:
    with get_session() as session:
        if report_date is None:
            row = (
                session.query(CashReportORM.report_date)
                .order_by(CashReportORM.report_date.desc())
                .first()
            )
            if row is None:
                return Decimal("0")
            report_date = row[0]
        total = (
            session.query(func.sum(CashReportORM.ending_cash))
            .filter(CashReportORM.report_date == report_date)
            .scalar()
        )
    return total or Decimal("0")


def pnl_summary() -> dict:
    with get_session() as session:
        rows = (
            session.query(
                TradeORM.symbol,
                func.sum(TradeORM.realized_pnl).label("realized_pnl"),
                func.sum(TradeORM.commission).label("commissions"),
            )
            .group_by(TradeORM.symbol)
            .all()
        )
    total_realized = sum((row.realized_pnl or Decimal("0") for row in rows), Decimal("0"))
    total_commissions = sum((row.commissions or Decimal("0") for row in rows), Decimal("0"))
    return {
        "total_realized_pnl": total_realized,
        "total_commissions": total_commissions,
        "net_pnl": total_realized + total_commissions,
        "by_symbol": {
            row.symbol: row.realized_pnl or Decimal("0")
            for row in sorted(rows, key=lambda item: item.realized_pnl or Decimal("0"), reverse=True)
        },
    }


def income_summary() -> dict:
    with get_session() as session:
        rows = (
            session.query(
                CashTransactionORM.symbol,
                CashTransactionORM.transaction_type,
                func.sum(CashTransactionORM.amount).label("amount"),
            )
            .group_by(CashTransactionORM.symbol, CashTransactionORM.transaction_type)
            .all()
        )
    dividends = Decimal("0")
    withholding = Decimal("0")
    by_symbol: dict[str, Decimal] = {}
    for row in rows:
        amount = row.amount or Decimal("0")
        if row.transaction_type == "Dividends":
            dividends += amount
            if row.symbol:
                by_symbol[row.symbol] = by_symbol.get(row.symbol, Decimal("0")) + amount
        elif row.transaction_type == "Withholding Tax":
            withholding += amount
    return {
        "total_dividends": dividends,
        "total_withholding_tax": withholding,
        "by_symbol": dict(sorted(by_symbol.items(), key=lambda item: item[1], reverse=True)),
    }


def risk_radar(rows: list[OpenPositionORM]) -> dict:
    positions = aggregate_positions(rows)
    total = sum((abs(item["position_value"]) for item in positions), Decimal("0"))
    by_asset = _sum_by(rows, "asset_class")
    by_currency = _sum_by(rows, "currency")
    top = positions[0] if positions else None
    concentration = Decimal("0")
    if top and total:
        concentration = abs(top["position_value"]) / total * Decimal("100")

    score = 20
    flags: list[str] = []
    if concentration >= Decimal("35"):
        score += 30
        flags.append(f"{top['symbol']} is {concentration.quantize(Decimal('0.1'))}% of positions")
    if by_currency and len(by_currency) > 1:
        score += 8
        flags.append("Portfolio has multi-currency exposure")
    if any(row.asset_class == "BOND" for row in rows):
        score += 5
        flags.append("Includes rate-sensitive bond exposure")

    score = min(score, 100)
    level = "low"
    if score >= 70:
        level = "high"
    elif score >= 40:
        level = "medium"

    return {
        "score": score,
        "level": level,
        "flags": flags,
        "top_position": top["symbol"] if top else None,
        "asset_exposure": _percent_map(by_asset),
        "currency_exposure": _percent_map(by_currency),
    }


def scenario_cards(rows: list[OpenPositionORM]) -> list[dict[str, str]]:
    symbols = {row.symbol for row in rows}
    cards = [
        {
            "name": "AI selloff",
            "impact": "High",
            "watch": "NVDA, MSFT, GOOG, AAPL, META",
            "why": "Large-cap tech and semiconductor exposure can move together when AI capex expectations reset.",
        },
        {
            "name": "Rate shock",
            "impact": "Medium",
            "watch": "Bonds, dividend ETFs, cash balance",
            "why": "Higher yields can pressure long-duration bonds and income-oriented equities.",
        },
        {
            "name": "Oil or shipping shock",
            "impact": "Medium",
            "watch": "Inflation, CAD exposure, broad equity risk",
            "why": "Energy spikes can feed inflation expectations and delay rate cuts.",
        },
        {
            "name": "USD/CAD move",
            "impact": "Medium",
            "watch": "CAD holdings and USD stocks",
            "why": "A mixed USD/CAD portfolio can change value even when local stock prices are flat.",
        },
    ]
    if "XEI" not in symbols:
        cards = [card for card in cards if "dividend" not in card["why"]]
    return cards


def portfolio_alerts(rows: list[OpenPositionORM]) -> list[dict[str, str]]:
    positions = aggregate_positions(rows)
    total = sum((abs(item["position_value"]) for item in positions), Decimal("0"))
    alerts: list[dict[str, str]] = []
    for item in positions[:6]:
        weight = Decimal("0")
        if total:
            weight = abs(item["position_value"]) / total * Decimal("100")
        if weight >= Decimal("35"):
            alerts.append(
                {
                    "severity": "medium",
                    "title": f"{item['symbol']} concentration",
                    "detail": f"{item['symbol']} is {weight.quantize(Decimal('0.1'))}% of position value.",
                }
            )
        if item["unrealized_pnl"] < 0:
            alerts.append(
                {
                    "severity": "low",
                    "title": f"{item['symbol']} below cost",
                    "detail": "Review whether the thesis changed or whether this is normal volatility.",
                }
            )
    if not alerts:
        alerts.append(
            {
                "severity": "low",
                "title": "No hard risk trigger",
                "detail": "No concentration or loss alert crossed the current thresholds.",
            }
        )
    return alerts[:6]


def tax_account_views(rows: list[OpenPositionORM]) -> dict:
    by_account: dict[str, Decimal] = {}
    for row in rows:
        label = _mask_account(row.account_id)
        by_account[label] = by_account.get(label, Decimal("0")) + row.position_value
    return {
        "note": "Account labels are masked. Add an account map later to label TFSA vs Cash explicitly.",
        "accounts": [
            {"account": account, "position_value": value}
            for account, value in sorted(by_account.items(), key=lambda item: item[1], reverse=True)
        ],
        "tax_prompts": [
            "Keep realized gains and dividend withholding separate for taxable accounts.",
            "Avoid treating TFSA and cash accounts the same when deciding what to trim.",
            "Add account aliases to unlock precise TFSA/Cash labeling.",
        ],
    }


def risk_control_memo(rows: list[OpenPositionORM]) -> str:
    radar = risk_radar(rows)
    top = radar.get("top_position") or "the largest holding"
    if radar["level"] == "high":
        return f"Risk is elevated. Start with concentration review around {top}, then check currency and rate exposure."
    if radar["level"] == "medium":
        return f"Risk is moderate. Review {top}, cash balance, and macro sensitivity before adding new exposure."
    return "No major deterministic risk trigger fired. Continue monitoring macro headlines and position drift."


def _sum_by(rows: list[OpenPositionORM], attr: str) -> dict[str, Decimal]:
    totals: dict[str, Decimal] = {}
    for row in rows:
        key = getattr(row, attr)
        totals[key] = totals.get(key, Decimal("0")) + abs(row.position_value)
    return totals


def _percent_map(values: dict[str, Decimal]) -> dict[str, Decimal]:
    total = sum(values.values(), Decimal("0"))
    if total == 0:
        return {}
    return {
        key: (value / total * Decimal("100")).quantize(Decimal("0.1"))
        for key, value in sorted(values.items(), key=lambda item: item[1], reverse=True)
    }


def _mask_account(account_id: str) -> str:
    if len(account_id) <= 4:
        return "Account"
    return f"Account ...{account_id[-4:]}"
