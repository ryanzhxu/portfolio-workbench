from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Optional

from db.models import CashTransactionORM
from db.session import get_session
from fastapi import APIRouter, Query
from pydantic import BaseModel

router = APIRouter()


class CashTransactionOut(BaseModel):
    transaction_id: str
    currency: str
    transaction_date: date
    amount: Decimal
    transaction_type: str
    description: str
    symbol: Optional[str] = None

    model_config = {"from_attributes": True}


@router.get("/", response_model=list[CashTransactionOut])
def list_cash_transactions(
    symbol: Optional[str] = Query(None),
    transaction_type: Optional[str] = Query(None),
    limit: int = Query(200, le=1000),
) -> list[CashTransactionOut]:
    with get_session() as session:
        query = session.query(CashTransactionORM).order_by(
            CashTransactionORM.transaction_date.desc()
        )
        if symbol:
            query = query.filter(CashTransactionORM.symbol == symbol.upper())
        if transaction_type:
            query = query.filter(CashTransactionORM.transaction_type == transaction_type)
        rows = query.limit(limit).all()
    return [CashTransactionOut.model_validate(row) for row in rows]


@router.get("/dividend-summary")
def dividend_summary() -> dict:
    from api.services.portfolio import income_summary

    return income_summary()
