"""
Session factory + upsert helpers.

Upsert strategy: INSERT OR IGNORE on natural PKs (trade_id, transaction_id, action_id).
For open_positions and cash_report we replace by (account_id, symbol/currency, report_date).
"""

from __future__ import annotations

import logging
from contextlib import contextmanager
from pathlib import Path
from typing import Generator

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine, event
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from .models import (
    Base,
    CashReportORM,
    CashTransactionORM,
    CorporateActionORM,
    OpenPositionORM,
    TradeORM,
)

logger = logging.getLogger(__name__)


class DBConfig(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DB_", env_file=".env", extra="ignore")
    url: str = "sqlite:///data/finance.db"   # DB_URL to override


def build_engine(url: str | None = None):
    cfg = DBConfig()
    db_url = url or cfg.url
    _ensure_sqlite_parent_directory(db_url)
    engine = create_engine(db_url, echo=False)

    # WAL mode for SQLite — better concurrent reads
    if db_url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def set_wal(conn, _):
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    return engine


def _ensure_sqlite_parent_directory(db_url: str) -> None:
    url = make_url(db_url)
    if url.get_backend_name() != "sqlite":
        return

    database = url.database
    if not database or database == ":memory:":
        return

    path = Path(database).expanduser()
    if not path.is_absolute():
        path = Path.cwd() / path
    path.parent.mkdir(parents=True, exist_ok=True)


_engine = None
_SessionLocal: sessionmaker | None = None


def get_session_factory(url: str | None = None) -> sessionmaker:
    global _engine, _SessionLocal
    if _SessionLocal is None:
        _engine = build_engine(url)
        _SessionLocal = sessionmaker(bind=_engine, expire_on_commit=False)
    return _SessionLocal


@contextmanager
def get_session(url: str | None = None) -> Generator[Session, None, None]:
    factory = get_session_factory(url)
    session: Session = factory()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


# ---------------------------------------------------------------------------
# Upsert helpers
# ---------------------------------------------------------------------------

from core.models import FlexStatement  # noqa: E402


def upsert_statement(statement: FlexStatement, url: str | None = None) -> dict[str, int]:
    """Persist all sections of a FlexStatement. Returns counts per section."""
    counts: dict[str, int] = {}

    with get_session(url) as session:
        counts["trades"] = _upsert_trades(session, statement)
        counts["open_positions"] = _upsert_open_positions(session, statement)
        counts["cash_transactions"] = _upsert_cash_transactions(session, statement)
        counts["cash_report"] = _upsert_cash_report(session, statement)
        counts["corporate_actions"] = _upsert_corporate_actions(session, statement)

    logger.info("Upserted: %s", counts)
    return counts


def _upsert_trades(session: Session, stmt: FlexStatement) -> int:
    if not stmt.trades:
        return 0
    rows = [
        {
            "trade_id": t.trade_id,
            "account_id": t.account_id,
            "symbol": t.symbol,
            "description": t.description,
            "asset_class": t.asset_class.value,
            "currency": t.currency.value,
            "trade_date": t.trade_date,
            "settle_date": t.settle_date,
            "buy_sell": t.buy_sell.value,
            "quantity": t.quantity,
            "trade_price": t.trade_price,
            "trade_money": t.trade_money,
            "proceeds": t.proceeds,
            "commission": t.commission,
            "taxes": t.taxes,
            "realized_pnl": t.realized_pnl,
            "ib_order_id": t.ib_order_id,
            "exchange": t.exchange,
            "multiplier": t.multiplier,
        }
        for t in stmt.trades
    ]
    stmt_obj = sqlite_insert(TradeORM).values(rows)
    session.execute(stmt_obj.on_conflict_do_nothing(index_elements=["trade_id"]))
    return len(rows)


def _upsert_open_positions(session: Session, stmt: FlexStatement) -> int:
    if not stmt.open_positions:
        return 0
    # Replace positions for this account + report_date
    report_dates = {p.report_date for p in stmt.open_positions}
    for rd in report_dates:
        session.query(OpenPositionORM).filter(
            OpenPositionORM.account_id == stmt.account_id,
            OpenPositionORM.report_date == rd,
        ).delete()

    rows = [
        OpenPositionORM(
            account_id=p.account_id,
            symbol=p.symbol,
            description=p.description,
            asset_class=p.asset_class.value,
            currency=p.currency.value,
            report_date=p.report_date,
            quantity=p.quantity,
            mark_price=p.mark_price,
            position_value=p.position_value,
            average_cost=p.average_cost,
            unrealized_pnl=p.unrealized_pnl,
            realized_pnl=p.realized_pnl,
        )
        for p in stmt.open_positions
    ]
    session.add_all(rows)
    return len(rows)


def _upsert_cash_transactions(session: Session, stmt: FlexStatement) -> int:
    if not stmt.cash_transactions:
        return 0
    rows = [
        {
            "transaction_id": ct.transaction_id,
            "account_id": ct.account_id,
            "currency": ct.currency.value,
            "transaction_date": ct.transaction_date,
            "amount": ct.amount,
            "transaction_type": ct.transaction_type.value,
            "description": ct.description,
            "symbol": ct.symbol,
        }
        for ct in stmt.cash_transactions
    ]
    stmt_obj = sqlite_insert(CashTransactionORM).values(rows)
    session.execute(stmt_obj.on_conflict_do_nothing(index_elements=["transaction_id"]))
    return len(rows)


def _upsert_cash_report(session: Session, stmt: FlexStatement) -> int:
    if not stmt.cash_report:
        return 0
    for entry in stmt.cash_report:
        session.query(CashReportORM).filter(
            CashReportORM.account_id == entry.account_id,
            CashReportORM.currency == entry.currency.value,
            CashReportORM.report_date == entry.report_date,
        ).delete()
    rows = [
        CashReportORM(
            account_id=e.account_id,
            currency=e.currency.value,
            report_date=e.report_date,
            starting_cash=e.starting_cash,
            ending_cash=e.ending_cash,
            net_trades=e.net_trades,
            commissions=e.commissions,
            dividends=e.dividends,
            interest=e.interest,
            deposits_withdrawals=e.deposits_withdrawals,
        )
        for e in stmt.cash_report
    ]
    session.add_all(rows)
    return len(rows)


def _upsert_corporate_actions(session: Session, stmt: FlexStatement) -> int:
    if not stmt.corporate_actions:
        return 0
    rows = [
        {
            "action_id": a.action_id,
            "account_id": a.account_id,
            "symbol": a.symbol,
            "description": a.description,
            "currency": a.currency.value,
            "action_date": a.action_date,
            "quantity": a.quantity,
            "proceeds": a.proceeds,
            "value": a.value,
            "action_type": a.action_type,
        }
        for a in stmt.corporate_actions
    ]
    stmt_obj = sqlite_insert(CorporateActionORM).values(rows)
    session.execute(stmt_obj.on_conflict_do_nothing(index_elements=["action_id"]))
    return len(rows)
