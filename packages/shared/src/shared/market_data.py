from __future__ import annotations

import asyncio
import csv
import json
import re
import subprocess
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

QUOTE_CACHE_TTL_SECONDS = 120.0
_QUOTE_CACHE: dict[str, Quote] = {}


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
    return await asyncio.gather(*[_fetch_quote_resilient(symbol, timeout_seconds) for symbol in cleaned])


async def fetch_symbol_matches(query: str, limit: int = 8, timeout_seconds: float = 10.0) -> list[SymbolMatch]:
    cleaned = query.strip()
    if not cleaned:
        return []
    return await asyncio.to_thread(_fetch_yahoo_search_sync, cleaned, limit, timeout_seconds)


async def _fetch_yahoo_quote(symbol: str, timeout_seconds: float) -> Quote:
    return await asyncio.to_thread(_fetch_yahoo_quote_sync, symbol, timeout_seconds)


async def _fetch_quote_resilient(symbol: str, timeout_seconds: float) -> Quote:
    cached = _QUOTE_CACHE.get(symbol)
    if cached is not None and (datetime.now(timezone.utc) - cached.as_of).total_seconds() <= QUOTE_CACHE_TTL_SECONDS:
        return cached

    quote = await _fetch_yahoo_quote(symbol, timeout_seconds)
    if quote.price is not None and quote.error is None:
        _QUOTE_CACHE[symbol] = quote
        return quote

    google_quote = await asyncio.to_thread(_fetch_google_quote_sync, symbol, timeout_seconds)
    if google_quote.price is not None and google_quote.error is None:
        _QUOTE_CACHE[symbol] = google_quote
        return google_quote

    if cached is not None and cached.price is not None:
        return cached.model_copy(update={"source": f"cache:{cached.source}", "error": None})

    return google_quote if google_quote.error is None or google_quote.price is not None else quote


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

    google_fallback = _fetch_google_quote_sync(symbol, timeout_seconds)
    if google_fallback.price is not None and google_fallback.error is None:
        return google_fallback

    error_parts = [str(chart_error)] if chart_error is not None else []
    if fallback.error:
        error_parts.append(f"quote: {fallback.error}")
    if stooq_fallback.error:
        error_parts.append(f"fallback: {stooq_fallback.error}")
    if google_fallback.error:
        error_parts.append(f"google: {google_fallback.error}")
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


def _fetch_google_quote_sync(symbol: str, timeout_seconds: float) -> Quote:
    now = datetime.now(timezone.utc)
    for exchange in _google_exchange_candidates(symbol):
        url = f"https://www.google.com/finance/quote/{symbol}:{exchange}"
        try:
            html = _request_text_via_curl(url, timeout_seconds)
            price_match = re.search(r'data-last-price="([0-9.,]+)"', html)
            currency_match = re.search(r'data-currency-code="([A-Z]+)"', html)
            if not price_match:
                continue
            price = _decimal(price_match.group(1).replace(",", ""))
            if price is None:
                continue
            return Quote(
                symbol=symbol,
                price=price,
                currency=currency_match.group(1) if currency_match else "USD",
                source="google_finance",
                as_of=now,
            )
        except Exception:
            continue
    return Quote(symbol=symbol, source="google_finance", as_of=now, error="No Google Finance quote found")


def _request_text_via_curl(url: str, timeout_seconds: float) -> str:
    result = subprocess.run(
        ["curl", "-sS", "--compressed", "--max-time", str(timeout_seconds), url],
        capture_output=True,
        text=True,
        check=True,
    )
    return result.stdout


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


def _google_exchange_candidates(symbol: str) -> list[str]:
    normalized = symbol.upper()
    if normalized.endswith(".TO") or normalized.startswith("T ") or normalized in {"XEI"}:
        return ["TSE", "TSE:CAD", "TSEARCA", "NASDAQ", "NYSE"]
    return ["NASDAQ", "NYSE", "NYSEARCA", "AMEX", "TSE"]
