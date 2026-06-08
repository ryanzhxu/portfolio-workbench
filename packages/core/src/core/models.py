from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Optional

from pydantic import BaseModel


class AssetClass(str, Enum):
    STK = "STK"
    OPT = "OPT"
    FUT = "FUT"
    CASH = "CASH"
    BOND = "BOND"
    CRYPTO = "CRYPTO"
    OTHER = "OTHER"


class BuySell(str, Enum):
    BUY = "BUY"
    SELL = "SELL"


class Currency(str, Enum):
    USD = "USD"
    CAD = "CAD"
    HKD = "HKD"
    EUR = "EUR"
    GBP = "GBP"
    OTHER = "OTHER"

    @classmethod
    def _missing_(cls, value: object) -> "Currency":
        return cls.OTHER


# ---------------------------------------------------------------------------
# Trade
# ---------------------------------------------------------------------------

class Trade(BaseModel):
    trade_id: str
    account_id: str
    symbol: str
    description: str
    asset_class: AssetClass
    currency: Currency
    trade_date: date
    settle_date: Optional[date] = None
    buy_sell: BuySell
    quantity: Decimal
    trade_price: Decimal
    trade_money: Decimal          # quantity × price (gross)
    proceeds: Decimal             # net proceeds (negative for buys)
    commission: Decimal
    taxes: Decimal
    realized_pnl: Decimal
    ib_order_id: Optional[str] = None
    exchange: Optional[str] = None
    multiplier: Decimal = Decimal("1")

    model_config = {"frozen": True}


# ---------------------------------------------------------------------------
# Open Position
# ---------------------------------------------------------------------------

class OpenPosition(BaseModel):
    account_id: str
    symbol: str
    description: str
    asset_class: AssetClass
    currency: Currency
    report_date: date
    quantity: Decimal
    mark_price: Decimal
    position_value: Decimal
    average_cost: Decimal
    unrealized_pnl: Decimal
    realized_pnl: Decimal

    model_config = {"frozen": True}


# ---------------------------------------------------------------------------
# Cash Transaction
# ---------------------------------------------------------------------------

class CashTransactionType(str, Enum):
    DIVIDEND = "Dividends"
    WITHHOLDING_TAX = "Withholding Tax"
    BROKER_INTEREST = "Broker Interest Paid"
    BROKER_INTEREST_RECEIVED = "Broker Interest Received"
    COMMISSION_ADJUSTMENT = "Commission Adjustments"
    OTHER = "Other"

    @classmethod
    def _missing_(cls, value: object) -> "CashTransactionType":
        return cls.OTHER


class CashTransaction(BaseModel):
    transaction_id: str
    account_id: str
    currency: Currency
    transaction_date: date
    amount: Decimal
    transaction_type: CashTransactionType
    description: str
    symbol: Optional[str] = None

    model_config = {"frozen": True}


# ---------------------------------------------------------------------------
# NAV / Cash Report
# ---------------------------------------------------------------------------

class CashReportEntry(BaseModel):
    account_id: str
    currency: Currency
    report_date: date
    starting_cash: Decimal
    ending_cash: Decimal
    net_trades: Decimal
    commissions: Decimal
    dividends: Decimal
    interest: Decimal
    deposits_withdrawals: Decimal

    model_config = {"frozen": True}


# ---------------------------------------------------------------------------
# Corporate Action
# ---------------------------------------------------------------------------

class CorporateAction(BaseModel):
    action_id: str
    account_id: str
    symbol: str
    description: str
    currency: Currency
    action_date: date
    quantity: Decimal
    proceeds: Decimal
    value: Decimal
    action_type: str

    model_config = {"frozen": True}


# ---------------------------------------------------------------------------
# Full Flex Statement
# ---------------------------------------------------------------------------

class FlexStatement(BaseModel):
    account_id: str
    from_date: date
    to_date: date
    generated_at: Optional[datetime] = None
    trades: list[Trade] = []
    open_positions: list[OpenPosition] = []
    cash_transactions: list[CashTransaction] = []
    cash_report: list[CashReportEntry] = []
    corporate_actions: list[CorporateAction] = []

    @property
    def total_realized_pnl(self) -> Decimal:
        return sum((t.realized_pnl for t in self.trades), Decimal("0"))

    @property
    def total_commissions(self) -> Decimal:
        return sum((t.commission for t in self.trades), Decimal("0"))

    @property
    def total_dividends(self) -> Decimal:
        return sum(
            (ct.amount for ct in self.cash_transactions
             if ct.transaction_type == CashTransactionType.DIVIDEND),
            Decimal("0"),
        )
