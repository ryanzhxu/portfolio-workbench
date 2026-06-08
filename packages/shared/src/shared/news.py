from __future__ import annotations

import asyncio
import email.utils
import html
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from urllib.parse import quote_plus

import httpx
from pydantic import BaseModel


class NewsItem(BaseModel):
    title: str
    link: str
    source: str
    published_at: datetime | None = None
    symbols: list[str] = []
    topic: str = "company"


async def fetch_news(
    symbols: list[str] | None = None,
    *,
    include_macro: bool = True,
    per_feed_limit: int = 8,
    timeout_seconds: float = 10.0,
) -> list[NewsItem]:
    feeds = _build_feeds(symbols or [], include_macro)
    if not feeds:
        return []
    async with httpx.AsyncClient(timeout=timeout_seconds, follow_redirects=True) as client:
        results = await asyncio.gather(
            *[_fetch_feed(client, url, feed_symbols, per_feed_limit) for url, feed_symbols in feeds],
            return_exceptions=True,
        )
    items: list[NewsItem] = []
    seen: set[str] = set()
    for result in results:
        if isinstance(result, Exception):
            continue
        for item in result:
            key = item.link or item.title
            if key in seen:
                continue
            seen.add(key)
            items.append(item)
    return sorted(
        items,
        key=lambda item: item.published_at or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )


def _build_feeds(symbols: list[str], include_macro: bool) -> list[tuple[str, list[str]]]:
    feeds: list[tuple[str, list[str]]] = []
    cleaned = sorted({s.strip().upper() for s in symbols if s.strip()})
    for symbol in cleaned[:12]:
        feeds.append(
            (
                "https://feeds.finance.yahoo.com/rss/2.0/headline"
                f"?s={symbol}&region=US&lang=en-US",
                [symbol],
            )
        )
    if include_macro:
        feeds.append(("https://feeds.marketwatch.com/marketwatch/topstories/", []))
        feeds.append(("https://www.sec.gov/news/pressreleases.rss", []))
        for topic, query in _macro_queries().items():
            feeds.append((_google_news_rss(query, topic), []))
    return feeds


async def _fetch_feed(
    client: httpx.AsyncClient,
    url: str,
    symbols: list[str],
    limit: int,
) -> list[NewsItem]:
    resp = await client.get(url, headers={"user-agent": "finance-monorepo/0.1"})
    resp.raise_for_status()
    root = ET.fromstring(resp.text)
    channel_title = root.findtext("./channel/title") or _hostish(url)
    items: list[NewsItem] = []
    for el in root.findall(".//item")[:limit]:
        title = _clean(el.findtext("title") or "")
        link = el.findtext("link") or ""
        published_at = _parse_rss_date(el.findtext("pubDate"))
        items.append(
            NewsItem(
                title=title,
                link=link,
                source=channel_title,
                published_at=published_at,
                symbols=symbols,
                topic=_infer_topic(channel_title, title, symbols),
            )
        )
    return items


def _parse_rss_date(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = email.utils.parsedate_to_datetime(value)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed
    except Exception:
        return None


def _clean(value: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(value)).strip()


def _hostish(url: str) -> str:
    return url.split("//", 1)[-1].split("/", 1)[0]


def _google_news_rss(query: str, topic: str) -> str:
    return (
        "https://news.google.com/rss/search"
        f"?q={quote_plus(query)}&hl=en-US&gl=US&ceid=US:en&topic={topic}"
    )


def _macro_queries() -> dict[str, str]:
    return {
        "politics": "US politics election fiscal policy market OR stocks when:2d",
        "war": "war geopolitical conflict Ukraine Middle East Taiwan market when:2d",
        "energy": "oil prices natural gas gasoline energy market when:2d",
        "gold": "gold prices dollar yields inflation market when:2d",
        "crypto": "bitcoin ethereum crypto regulation market when:2d",
        "rates": "Federal Reserve interest rates inflation bond yields when:2d",
    }


def _infer_topic(source: str, title: str, symbols: list[str]) -> str:
    if symbols:
        return "company"
    text = f"{source} {title}".lower()
    for topic in _macro_queries():
        if topic in text:
            return topic
    if any(word in text for word in ("oil", "gas", "energy", "opec")):
        return "energy"
    if any(word in text for word in ("war", "ukraine", "middle east", "taiwan")):
        return "war"
    if any(word in text for word in ("bitcoin", "crypto", "ethereum")):
        return "crypto"
    if any(word in text for word in ("fed", "rates", "inflation", "yields")):
        return "rates"
    return "macro"
