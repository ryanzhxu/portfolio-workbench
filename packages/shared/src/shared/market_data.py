from __future__ import annotations

import asyncio
import csv
import json
from io import StringIO
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from pydantic import BaseModel

YAHOO_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
}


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


class SymbolMatch(BaseModel):
    symbol: str
    name: str | None = None
    exchange: str | None = None
    quote_type: str | None = None
    price: Decimal | None = None
    change: Decimal | None = None
    change_percent: Decimal | None = None
    currency: str | None = None
    market_state: str | None = None
    source: str = "yahoo_search"


async def fetch_quotes(symbols: list[str], timeout_seconds: float = 10.0) -> list[Quote]:
    cleaned = sorted({s.strip().upper() for s in symbols if s.strip()})
    if not cleaned:
        return []
    return await asyncio.gather(*[_fetch_yahoo_quote(symbol, timeout_seconds) for symbol in cleaned])


async def fetch_symbol_matches(query: str, limit: int = 8, timeout_seconds: float = 10.0) -> list[SymbolMatch]:
    cleaned = query.strip()
    if not cleaned:
        return []
    return await asyncio.to_thread(_fetch_yahoo_search_sync, cleaned, limit, timeout_seconds)


async def _fetch_yahoo_quote(symbol: str, timeout_seconds: float) -> Quote:
    return await asyncio.to_thread(_fetch_yahoo_quote_sync, symbol, timeout_seconds)


def _fetch_yahoo_quote_sync(symbol: str, timeout_seconds: float) -> Quote:
    now = datetime.now(timezone.utc)
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
    params = {"range": "1d", "interval": "1m"}
    chart_error: Exception | None = None
    try:
        data = _request_json(url, params=params, headers=YAHOO_HEADERS, timeout_seconds=timeout_seconds)
        result = data["chart"]["result"][0]
        meta = result["meta"]
        price = _decimal(meta.get("regularMarketPrice"))
        previous_close = _decimal(meta.get("chartPreviousClose"))
        change = None
        change_percent = None
        if price is not None and previous_close not in (None, Decimal("0")):
            change = price - previous_close
            change_percent = (change / previous_close * Decimal("100")).quantize(Decimal("0.01"))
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
        chart_error = exc

    fallback = _fetch_yahoo_quote_fallback_sync(symbol, timeout_seconds)
    if fallback.price is not None and fallback.error is None:
        return fallback

    stooq_fallback = _fetch_stooq_quote_sync(symbol, timeout_seconds)
    if stooq_fallback.error is None:
        return stooq_fallback

    error_parts = [str(chart_error)] if chart_error is not None else []
    if fallback.error:
        error_parts.append(f"quote: {fallback.error}")
    if stooq_fallback.error:
        error_parts.append(f"fallback: {stooq_fallback.error}")
    return Quote(symbol=symbol, as_of=now, error="; ".join(part for part in error_parts if part))


def _fetch_yahoo_quote_fallback_sync(symbol: str, timeout_seconds: float) -> Quote:
    now = datetime.now(timezone.utc)
    url = "https://query1.finance.yahoo.com/v7/finance/quote"
    params = {"symbols": symbol}
    try:
        data = _request_json(url, params=params, headers=YAHOO_HEADERS, timeout_seconds=timeout_seconds)
        result = (data.get("quoteResponse") or {}).get("result") or []
        if not result:
            raise ValueError("No quote data returned")
        item = result[0]
        price = _decimal(item.get("regularMarketPrice"))
        previous_close = _decimal(item.get("regularMarketPreviousClose"))
        change = _decimal(item.get("regularMarketChange"))
        change_percent = _decimal(item.get("regularMarketChangePercent"))
        return Quote(
            symbol=symbol,
            price=price,
            previous_close=previous_close,
            change=change,
            change_percent=change_percent,
            currency=item.get("currency"),
            market_state=item.get("marketState"),
            source="yahoo_quote",
            as_of=now,
        )
    except Exception as exc:
        return Quote(symbol=symbol, source="yahoo_quote", as_of=now, error=str(exc))


def _fetch_stooq_quote_sync(symbol: str, timeout_seconds: float) -> Quote:
    now = datetime.now(timezone.utc)
    stooq_symbol = _stooq_symbol(symbol)
    url = "https://stooq.com/q/l/"
    params = {"s": stooq_symbol, "f": "sd2t2ohlcv", "h": "", "e": "csv"}
    try:
        text = _request_text(url, params=params, timeout_seconds=timeout_seconds)
        rows = list(csv.DictReader(StringIO(text)))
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


def _fetch_yahoo_search_sync(query: str, limit: int, timeout_seconds: float) -> list[SymbolMatch]:
    url = "https://query2.finance.yahoo.com/v1/finance/search"
    params = {
        "q": query,
        "quotesCount": max(1, min(max(limit, 20), 20)),
        "newsCount": 0,
        "listsCount": 0,
        "enableFuzzyQuery": "true",
    }
    try:
        data = _request_json(url, params=params, headers=YAHOO_HEADERS, timeout_seconds=timeout_seconds)
        quotes = data.get("quotes") or []
        matches: list[SymbolMatch] = []
        for item in quotes:
            symbol = str(item.get("symbol") or "").strip().upper()
            if not symbol:
                continue
            name = item.get("longname") or item.get("shortname") or item.get("name")
            exchange = item.get("exchDisp") or item.get("exchange")
            quote_type = item.get("quoteType")
            matches.append(
                SymbolMatch(
                    symbol=symbol,
                    name=name,
                    exchange=exchange,
                    quote_type=quote_type,
                    price=_decimal(item.get("regularMarketPrice")),
                    change=_decimal(item.get("regularMarketChange")),
                    change_percent=_decimal(item.get("regularMarketChangePercent")),
                    currency=item.get("currency"),
                    market_state=item.get("marketState"),
                )
            )
        query_upper = query.strip().upper()
        matches.sort(
            key=lambda item: (
                0 if item.symbol == query_upper else 1 if item.symbol.startswith(query_upper) else 2,
                item.symbol,
            )
        )
        return matches[:limit]
    except Exception:
        return []


def _request_json(
    url: str,
    *,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout_seconds: float = 10.0,
) -> dict[str, Any]:
    payload = _request_text(url, params=params, headers=headers, timeout_seconds=timeout_seconds)
    return json.loads(payload)


def _request_text(
    url: str,
    *,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout_seconds: float = 10.0,
) -> str:
    request_url = f"{url}?{urlencode(params or {})}" if params else url
    request = Request(request_url, headers=headers or {})
    with urlopen(request, timeout=timeout_seconds) as response:
        return response.read().decode("utf-8")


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
