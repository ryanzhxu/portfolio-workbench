"""
SQLAlchemy ORM models.

Mirrors the core Pydantic models but adds persistence concerns:
- Primary keys, indexes, timestamps
- Upsert-friendly (trade_id / transaction_id as natural PK)

Database: SQLite for local dev; swap URL for Postgres in prod.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Date,
    DateTime,
    Index,
    Numeric,
    String,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


_NUM = Numeric(precision=20, scale=8)


class TradeORM(Base):
    __tablename__ = "trades"

    trade_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    symbol: Mapped[str] = mapped_column(String(32), nullable=False)
    description: Mapped[str] = mapped_column(String(256), nullable=False, default="")
    asset_class: Mapped[str] = mapped_column(String(16), nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False)
    trade_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    settle_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    buy_sell: Mapped[str] = mapped_column(String(4), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    trade_price: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    trade_money: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    proceeds: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    commission: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    taxes: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    realized_pnl: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    ib_order_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    exchange: Mapped[str | None] = mapped_column(String(16), nullable=True)
    multiplier: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    inserted_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )

    __table_args__ = (
        Index("ix_trades_symbol_date", "symbol", "trade_date"),
    )


class OpenPositionORM(Base):
    __tablename__ = "open_positions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    account_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    symbol: Mapped[str] = mapped_column(String(32), nullable=False)
    description: Mapped[str] = mapped_column(String(256), nullable=False, default="")
    asset_class: Mapped[str] = mapped_column(String(16), nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False)
    report_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    quantity: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    mark_price: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    position_value: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    average_cost: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    unrealized_pnl: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    realized_pnl: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    inserted_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )

    __table_args__ = (
        Index("ix_open_positions_symbol_date", "symbol", "report_date"),
    )


class CashTransactionORM(Base):
    __tablename__ = "cash_transactions"

    transaction_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    currency: Mapped[str] = mapped_column(String(8), nullable=False)
    transaction_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    transaction_type: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[str] = mapped_column(String(512), nullable=False, default="")
    symbol: Mapped[str | None] = mapped_column(String(32), nullable=True)
    inserted_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )


class CashReportORM(Base):
    __tablename__ = "cash_report"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    account_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    currency: Mapped[str] = mapped_column(String(8), nullable=False)
    report_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    starting_cash: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    ending_cash: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    net_trades: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    commissions: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    dividends: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    interest: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    deposits_withdrawals: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    inserted_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )


class CorporateActionORM(Base):
    __tablename__ = "corporate_actions"

    action_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    symbol: Mapped[str] = mapped_column(String(32), nullable=False)
    description: Mapped[str] = mapped_column(String(512), nullable=False, default="")
    currency: Mapped[str] = mapped_column(String(8), nullable=False)
    action_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    quantity: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    proceeds: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    value: Mapped[Decimal] = mapped_column(_NUM, nullable=False)
    action_type: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    inserted_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )
