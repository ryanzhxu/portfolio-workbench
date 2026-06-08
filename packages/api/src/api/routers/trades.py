from datetime import date
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Query
from pydantic import BaseModel

from db.session import get_session
from db.models import TradeORM

router = APIRouter()


class TradeOut(BaseModel):
    trade_id: str
    symbol: str
    asset_class: str
    currency: str
    trade_date: date
    buy_sell: str
    quantity: Decimal
    trade_price: Decimal
    proceeds: Decimal
    commission: Decimal
    realized_pnl: Decimal
    exchange: Optional[str]

    model_config = {"from_attributes": True}


@router.get("/", response_model=list[TradeOut])
def list_trades(
    symbol: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    limit: int = Query(200, le=1000),
) -> list[TradeOut]:
    with get_session() as session:
        q = session.query(TradeORM).order_by(TradeORM.trade_date.desc())
        if symbol:
            q = q.filter(TradeORM.symbol == symbol.upper())
        if from_date:
            q = q.filter(TradeORM.trade_date >= from_date)
        if to_date:
            q = q.filter(TradeORM.trade_date <= to_date)
        rows = q.limit(limit).all()
    return [TradeOut.model_validate(r) for r in rows]


@router.get("/pnl-summary")
def pnl_summary(
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
) -> dict:
    with get_session() as session:
        q = session.query(TradeORM)
        if from_date:
            q = q.filter(TradeORM.trade_date >= from_date)
        if to_date:
            q = q.filter(TradeORM.trade_date <= to_date)
        rows = q.all()

    total_realized = sum(r.realized_pnl for r in rows)
    total_commission = sum(r.commission for r in rows)
    by_symbol: dict[str, Decimal] = {}
    for r in rows:
        by_symbol[r.symbol] = by_symbol.get(r.symbol, Decimal("0")) + r.realized_pnl

    return {
        "total_realized_pnl": total_realized,
        "total_commissions": total_commission,
        "net_pnl": total_realized + total_commission,
        "by_symbol": dict(sorted(by_symbol.items(), key=lambda x: x[1], reverse=True)),
    }
