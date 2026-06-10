from __future__ import annotations

from decimal import Decimal

import pytest

from shared import market_data


@pytest.mark.asyncio
async def test_fetch_quotes_falls_back_to_yahoo_quote(monkeypatch: pytest.MonkeyPatch) -> None:
    def fake_request_json(url: str, *, params=None, headers=None, timeout_seconds: float = 10.0):
        if "v8/finance/chart" in url:
            raise RuntimeError("chart unavailable")
        if "v7/finance/quote" in url:
            return {
                "quoteResponse": {
                    "result": [
                        {
                            "symbol": "AAPL",
                            "regularMarketPrice": 312.34,
                            "regularMarketPreviousClose": 310.0,
                            "regularMarketChange": 2.34,
                            "regularMarketChangePercent": 0.75,
                            "currency": "USD",
                            "marketState": "REGULAR",
                        }
                    ]
                }
            }
        raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(market_data, "_request_json", fake_request_json)

    quotes = await market_data.fetch_quotes(["AAPL"])

    assert len(quotes) == 1
    quote = quotes[0]
    assert quote.symbol == "AAPL"
    assert quote.price == Decimal("312.34")
    assert quote.change == Decimal("2.34")
    assert quote.change_percent == Decimal("0.75")
    assert quote.currency == "USD"
    assert quote.market_state == "REGULAR"
    assert quote.source == "yahoo_quote"


@pytest.mark.asyncio
async def test_fetch_symbol_matches_exposes_price_fields(monkeypatch: pytest.MonkeyPatch) -> None:
    def fake_request_json(url: str, *, params=None, headers=None, timeout_seconds: float = 10.0):
        if "finance/search" not in url:
            raise AssertionError(f"Unexpected URL: {url}")
        return {
            "quotes": [
                {
                    "symbol": "AAPL",
                    "longname": "Apple Inc.",
                    "exchDisp": "NASDAQ",
                    "quoteType": "EQUITY",
                    "regularMarketPrice": 312.34,
                    "regularMarketChange": 2.34,
                    "regularMarketChangePercent": 0.75,
                    "currency": "USD",
                    "marketState": "REGULAR",
                }
            ]
        }

    monkeypatch.setattr(market_data, "_request_json", fake_request_json)

    matches = await market_data.fetch_symbol_matches("Apple", limit=8)

    assert len(matches) == 1
    match = matches[0]
    assert match.symbol == "AAPL"
    assert match.name == "Apple Inc."
    assert match.price == Decimal("312.34")
    assert match.change == Decimal("2.34")
    assert match.change_percent == Decimal("0.75")
    assert match.currency == "USD"
    assert match.market_state == "REGULAR"


@pytest.mark.asyncio
async def test_fetch_quotes_falls_back_to_google_finance(monkeypatch: pytest.MonkeyPatch) -> None:
    def fake_request_json(url: str, *, params=None, headers=None, timeout_seconds: float = 10.0):
        raise RuntimeError("yahoo unavailable")

    def fake_request_text(url: str, *, params=None, headers=None, timeout_seconds: float = 10.0):
        if "google.com/finance/quote/AAPL:NASDAQ" in url:
            return '<html><body data-currency-code="USD" data-last-price="290.55"></body></html>'
        raise RuntimeError(f"unexpected url: {url}")

    monkeypatch.setattr(market_data, "_request_json", fake_request_json)
    monkeypatch.setattr(market_data, "_request_text", fake_request_text)
    market_data._QUOTE_CACHE.clear()

    quotes = await market_data.fetch_quotes(["AAPL"])

    assert len(quotes) == 1
    quote = quotes[0]
    assert quote.symbol == "AAPL"
    assert quote.price == Decimal("290.55")
    assert quote.source == "google_finance"
