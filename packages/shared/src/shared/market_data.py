from __future__ import annotations

import asyncio
import csv
from io import StringIO
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import httpx
from pydantic import BaseModel


class Quote(BaseModel):
    symbol: str
    price: Decimal | None = None
    previous_close: Decimal | None = None
    change: Decimal | None = None
    change_percent: Decimal | None = None
    currency: str | None = None
    market_state: str | None = None
    source: str = "yahoo_chart"
    as_of: datetime
    error: str | None = None


async def fetch_quotes(symbols: list[str], timeout_seconds: float = 10.0) -> list[Quote]:
    cleaned = sorted({s.strip().upper() for s in symbols if s.strip()})
    if not cleaned:
        return []
    async with httpx.AsyncClient(timeout=timeout_seconds, follow_redirects=True) as client:
        return await asyncio.gather(*[_fetch_yahoo_quote(client, symbol) for symbol in cleaned])


async def _fetch_yahoo_quote(client: httpx.AsyncClient, symbol: str) -> Quote:
    now = datetime.now(timezone.utc)
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
    params = {"range": "1d", "interval": "1m"}
    try:
        resp = await client.get(url, params=params)
        resp.raise_for_status()
        data = resp.json()
        result = data["chart"]["result"][0]
        meta = result["meta"]
        price = _decimal(meta.get("regularMarketPrice"))
        previous_close = _decimal(meta.get("chartPreviousClose"))
        change = None
        change_percent = None
        if price is not None and previous_close not in (None, Decimal("0")):
            change = price - previous_close
            change_percent = (change / previous_close * Decimal("100")).quantize(
                Decimal("0.01")
            )
        return Quote(
            symbol=symbol,
            price=price,
            previous_close=previous_close,
            change=change,
            change_percent=change_percent,
            currency=meta.get("currency"),
            market_state=meta.get("marketState"),
            as_of=now,
        )
    except Exception as exc:
        fallback = await _fetch_stooq_quote(client, symbol)
        if fallback.error is None:
            return fallback
        return Quote(symbol=symbol, as_of=now, error=f"{exc}; fallback: {fallback.error}")


async def _fetch_stooq_quote(client: httpx.AsyncClient, symbol: str) -> Quote:
    now = datetime.now(timezone.utc)
    stooq_symbol = _stooq_symbol(symbol)
    url = "https://stooq.com/q/l/"
    params = {"s": stooq_symbol, "f": "sd2t2ohlcv", "h": "", "e": "csv"}
    try:
        resp = await client.get(url, params=params)
        resp.raise_for_status()
        rows = list(csv.DictReader(StringIO(resp.text)))
        if not rows:
            raise ValueError("No CSV rows returned")
        row = rows[0]
        close = _decimal(row.get("Close"))
        if close is None:
            raise ValueError("No close price returned")
        return Quote(
            symbol=symbol,
            price=close,
            currency="USD",
            source="stooq_csv",
            as_of=now,
        )
    except Exception as exc:
        return Quote(symbol=symbol, source="stooq_csv", as_of=now, error=str(exc))


def _decimal(value: Any) -> Decimal | None:
    if value is None:
        return None
    try:
        return Decimal(str(value))
    except Exception:
        return None


def _stooq_symbol(symbol: str) -> str:
    normalized = symbol.lower().replace(".", "-").replace(" ", "-")
    if "." in normalized:
        return normalized
    return f"{normalized}.us"
