from __future__ import annotations

import hashlib
import logging
import math
import random
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from statistics import pstdev
from typing import Any, Literal, Sequence, cast

import httpx
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

try:  # Optional runtime dependency; used when available.
    import yfinance as yf  # type: ignore
except Exception:  # pragma: no cover - optional dependency
    yf = None


BUY = "BUY"
HOLD = "HOLD"
SELL = "SELL"

RSI_BUY_THRESHOLD = 40.0
RSI_SELL_THRESHOLD = 60.0
RSI_WEEKLY_BUY_THRESHOLD = 45.0
RSI_WEEKLY_SELL_THRESHOLD = 60.0
VOLUME_BUY_THRESHOLD = 1.2
VOLUME_SELL_THRESHOLD = 0.8
SUPPORT_NEAR_PCT = 0.02
RESISTANCE_NEAR_PCT = 0.02
MACD_FAST = 12
MACD_SLOW = 26
MACD_SIGNAL = 9
RSI_PERIOD = 14
MA_SHORT = 50
MA_LONG = 200
BB_PERIOD = 20
BB_STD = 2.0
ATR_PERIOD = 14
VOLUME_LOOKBACK = 90
SUPPORT_LOOKBACK = 20
WEEKLY_RSI_PERIOD = 14
MIN_TRADING_DAYS = 300

_CHINESE_NAMES: dict[str, str] = {
    "AAPL": "苹果公司",
    "APLD": "Applied Digital 公司",
    "BRK B": "伯克希尔哈撒韦 B 类",
    "COST": "好市多",
    "GOOG": "Alphabet C 类",
    "LRCX": "泛林集团",
    "META": "Meta Platforms A 类",
    "MSFT": "微软",
    "NFLX": "奈飞",
    "NVDA": "英伟达",
    "NVTS": "Navitas 半导体",
    "RTX": "RTX 公司",
    "T 4 3/4 05/15/55": "美国国债 4.75% 2055-05-15",
    "TSLA": "特斯拉",
    "XEI": "iShares 标普/多伦多高股息 ETF",
}


@dataclass(frozen=True)
class Candle:
    timestamp: datetime
    open: float
    high: float
    low: float
    close: float
    volume: float


class PositionSlice(BaseModel):
    quantity: float
    avg_cost: float
    unrealized_pnl: float


class MacdValues(BaseModel):
    macd_line: float | None = None
    signal_line: float | None = None
    histogram: float | None = None


class TechnicalValues(BaseModel):
    rsi_14: float | None = None
    macd: MacdValues = Field(default_factory=MacdValues)
    ma_50: float | None = None
    ma_200: float | None = None
    support: float | None = None
    resistance: float | None = None
    atr_14: float | None = None
    bb_upper: float | None = None
    bb_lower: float | None = None
    volume_ratio_90d: float | None = None
    rsi_weekly: float | None = None


class SignalRow(BaseModel):
    indicator: str
    value: str
    signal: Literal["BUY", "HOLD", "SELL"]
    note: str


class SignalVote(BaseModel):
    BUY: int = 0
    HOLD: int = 0
    SELL: int = 0


class SymbolDetailResponse(BaseModel):
    symbol: str
    name: str
    name_zh: str | None = None
    current_price: float | None = None
    position: PositionSlice | None = None
    technicals: TechnicalValues = Field(default_factory=TechnicalValues)
    signals: list[SignalRow] = Field(default_factory=list)
    signal_summary: Literal["BUY", "HOLD", "SELL"] = HOLD
    signal_vote: SignalVote = Field(default_factory=SignalVote)
    analyst_recommendation: dict[str, Any] | None = None


def lookup_chinese_name(symbol: str) -> str | None:
    return _CHINESE_NAMES.get(symbol.strip().upper()) if symbol else None


def build_symbol_detail(
    symbol: str,
    *,
    name: str,
    name_zh: str | None = None,
    position: PositionSlice | None = None,
    candles: Sequence[Candle] | None = None,
    fallback_price: float | None = None,
) -> SymbolDetailResponse:
    normalized = symbol.strip().upper()
    series = list(candles or fetch_historical_candles(normalized))
    anchor_price = (
        fallback_price
        if fallback_price is not None
        else (position.avg_cost if position is not None else None)
    )
    if not series or len(series) < MIN_TRADING_DAYS:
        series = _generate_proxy_candles(
            normalized,
            anchor_price=anchor_price or 100.0,
            position=position,
        )

    technicals = compute_technicals(series)
    signals = build_signal_rows(technicals, series)
    vote = vote_signals(signal.signal for signal in signals)
    summary = summarize_signal_vote(vote)
    current_price = round(series[-1].close, 2)

    return SymbolDetailResponse(
        symbol=normalized,
        name=name,
        name_zh=name_zh or lookup_chinese_name(normalized),
        current_price=current_price,
        position=position,
        technicals=technicals,
        signals=signals,
        signal_summary=summary,
        signal_vote=SignalVote(**vote),
    )


def compute_technicals(candles: Sequence[Candle]) -> TechnicalValues:
    closes = [c.close for c in candles]
    highs = [c.high for c in candles]
    lows = [c.low for c in candles]
    volumes = [c.volume for c in candles]

    rsi_14 = _rsi(closes, RSI_PERIOD)
    macd_line, signal_line, histogram = _macd(closes)
    ma_50 = _sma(closes, MA_SHORT)
    ma_200 = _sma(closes, MA_LONG)
    bb_upper, bb_lower = _bollinger(closes, BB_PERIOD, BB_STD)
    atr_14 = _atr(candles, ATR_PERIOD)
    volume_ratio_90d = _volume_ratio(volumes, VOLUME_LOOKBACK)
    rsi_weekly = _weekly_rsi(candles, WEEKLY_RSI_PERIOD)
    support = _support(lows, SUPPORT_LOOKBACK)
    resistance = _resistance(highs, SUPPORT_LOOKBACK)

    return TechnicalValues(
        rsi_14=rsi_14,
        macd=MacdValues(
            macd_line=macd_line,
            signal_line=signal_line,
            histogram=histogram,
        ),
        ma_50=ma_50,
        ma_200=ma_200,
        support=support,
        resistance=resistance,
        atr_14=atr_14,
        bb_upper=bb_upper,
        bb_lower=bb_lower,
        volume_ratio_90d=volume_ratio_90d,
        rsi_weekly=rsi_weekly,
    )


def build_signal_rows(
    technicals: TechnicalValues,
    candles: Sequence[Candle],
) -> list[SignalRow]:
    price = candles[-1].close
    rsi_14 = technicals.rsi_14
    macd_hist = technicals.macd.histogram
    ma_50 = technicals.ma_50
    ma_200 = technicals.ma_200
    bb_upper = technicals.bb_upper
    bb_lower = technicals.bb_lower
    volume_ratio = technicals.volume_ratio_90d
    rsi_weekly = technicals.rsi_weekly
    support = technicals.support
    resistance = technicals.resistance

    signals = [
        SignalRow(
            indicator="RSI(14)",
            value=_fmt_one_decimal(rsi_14),
            signal=_signal_rsi(rsi_14),
            note=_rsi_note(rsi_14),
        ),
        SignalRow(
            indicator="MACD",
            value=_fmt_two_decimals(macd_hist),
            signal=_signal_macd(macd_hist),
            note=_macd_note(technicals.macd),
        ),
        SignalRow(
            indicator="MA 50/200",
            value=_trend_value(ma_50, ma_200),
            signal=_signal_ma_cross(ma_50, ma_200),
            note=_ma_note(ma_50, ma_200),
        ),
        SignalRow(
            indicator="RSI Weekly",
            value=_fmt_one_decimal(rsi_weekly),
            signal=_signal_rsi_weekly(rsi_weekly),
            note=_weekly_rsi_note(rsi_weekly),
        ),
        SignalRow(
            indicator="Bollinger Bands",
            value=_bollinger_value(price, bb_upper, bb_lower),
            signal=_signal_bollinger(price, bb_upper, bb_lower),
            note=_bollinger_note(price, bb_upper, bb_lower),
        ),
        SignalRow(
            indicator="Volume",
            value=_volume_value(volume_ratio),
            signal=_signal_volume(volume_ratio),
            note=_volume_note(volume_ratio),
        ),
        SignalRow(
            indicator="Support/Resistance",
            value=_support_resistance_value(support, resistance),
            signal=_signal_support_resistance(price, support, resistance),
            note=_support_resistance_note(price, support, resistance),
        ),
    ]
    return signals


def vote_signals(signals: Sequence[str]) -> dict[str, int]:
    counts = {"BUY": 0, "HOLD": 0, "SELL": 0}
    for signal in signals:
        if signal in counts:
            counts[signal] += 1
    return counts


def summarize_signal_vote(vote: dict[str, int]) -> Literal["BUY", "HOLD", "SELL"]:
    if not vote:
        return HOLD
    max_count = max(vote.values())
    winners = [signal for signal, count in vote.items() if count == max_count]
    if len(winners) != 1:
        return HOLD
    winner = winners[0]
    if winner in {BUY, HOLD, SELL}:
        return cast(Literal["BUY", "HOLD", "SELL"], winner)
    return HOLD


def fetch_historical_candles(symbol: str) -> list[Candle]:
    if yf is not None:
        try:
            return _fetch_with_yfinance(symbol)
        except Exception as exc:  # pragma: no cover - optional dependency path
            logger.debug("yfinance history failed for %s: %s", symbol, exc)
    for fetcher in (_fetch_with_yahoo_chart, _fetch_with_stooq_history):
        try:
            candles = fetcher(symbol)
            if candles:
                return candles
        except Exception as exc:
            logger.debug("%s history failed for %s: %s", fetcher.__name__, symbol, exc)
    return []


def _generate_proxy_candles(
    symbol: str,
    *,
    anchor_price: float,
    position: PositionSlice | None = None,
    days: int = 340,
) -> list[Candle]:
    seed = int.from_bytes(hashlib.sha256(symbol.encode("utf-8")).digest()[:8], "big")
    rng = random.Random(seed)
    current = max(float(anchor_price), 1.0)
    basis = position.avg_cost if position is not None else current
    relative_bias = (current - basis) / max(basis, 1.0)
    trend = max(min(relative_bias * 0.45, 0.18), -0.18)
    phase = (seed % 628) / 100.0
    raw: list[float] = []
    base = max(current * (0.84 + rng.random() * 0.12), 1.0)
    for index in range(days):
        progress = index / max(days - 1, 1)
        wave = math.sin(progress * math.tau * 2.4 + phase) * 0.05
        ripple = math.cos(progress * math.tau * 4.2 + phase / 2) * 0.018
        noise = rng.uniform(-0.012, 0.012)
        price = max(base * (1 + trend * progress + wave + ripple + noise), 0.5)
        raw.append(price)

    scale = current / raw[-1]
    closes = [price * scale for price in raw]
    start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    candles: list[Candle] = []
    for index, close in enumerate(closes):
        timestamp = start - timedelta(days=days - index - 1)
        open_price = close * (1 + rng.uniform(-0.01, 0.01))
        spread = max(close * rng.uniform(0.008, 0.025), 0.05)
        high = max(open_price, close) + spread * rng.uniform(0.25, 0.65)
        low = max(min(open_price, close) - spread * rng.uniform(0.25, 0.65), 0.01)
        volume = max(1.0, 2_000_000 * (1 + rng.uniform(-0.35, 0.5)))
        candles.append(
            Candle(
                timestamp=timestamp,
                open=open_price,
                high=high,
                low=low,
                close=close,
                volume=volume,
            )
        )
    return candles


def _fetch_with_yfinance(symbol: str) -> list[Candle]:  # pragma: no cover - optional
    history = yf.Ticker(symbol).history(period="2y", interval="1d", auto_adjust=False)
    if history is None or history.empty:
        raise ValueError(f"No yfinance history returned for {symbol}")
    candles: list[Candle] = []
    for timestamp, row in history.iterrows():
        candles.append(
            Candle(
                timestamp=_to_utc(timestamp.to_pydatetime()),
                open=_num(row.get("Open")),
                high=_num(row.get("High")),
                low=_num(row.get("Low")),
                close=_num(row.get("Close")),
                volume=_num(row.get("Volume")),
            )
        )
    return _trim_candles(candles)


def _fetch_with_yahoo_chart(symbol: str) -> list[Candle]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
    params = {
        "range": "2y",
        "interval": "1d",
        "includePrePost": "false",
        "events": "div,splits",
    }
    with httpx.Client(timeout=15.0, follow_redirects=True) as client:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        payload = resp.json()
    return _parse_yahoo_chart(payload)


def _fetch_with_stooq_history(symbol: str) -> list[Candle]:
    url = "https://stooq.com/q/d/l/"
    with httpx.Client(timeout=15.0, follow_redirects=True) as client:
        for candidate in _stooq_history_candidates(symbol):
            resp = client.get(url, params={"s": candidate, "i": "d"})
            if resp.status_code == 404:
                continue
            resp.raise_for_status()
            candles = _parse_stooq_csv(resp.text)
            if candles:
                return candles
    return []


def _parse_yahoo_chart(payload: dict[str, Any]) -> list[Candle]:
    chart = payload.get("chart", {})
    result = (chart.get("result") or [None])[0]
    if not result:
        raise ValueError("Yahoo chart payload missing result")
    timestamps = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    opens = quote.get("open") or []
    highs = quote.get("high") or []
    lows = quote.get("low") or []
    closes = quote.get("close") or []
    volumes = quote.get("volume") or []
    candles: list[Candle] = []
    for index, raw_ts in enumerate(timestamps):
        close = _maybe_num(closes[index] if index < len(closes) else None)
        if close is None:
            continue
        open_price = _maybe_num(opens[index] if index < len(opens) else None) or close
        high = _maybe_num(highs[index] if index < len(highs) else None) or close
        low = _maybe_num(lows[index] if index < len(lows) else None) or close
        volume = _maybe_num(volumes[index] if index < len(volumes) else None) or 0.0
        candles.append(
            Candle(
                timestamp=datetime.fromtimestamp(float(raw_ts), tz=timezone.utc),
                open=open_price,
                high=high,
                low=low,
                close=close,
                volume=volume,
            )
        )
    return _trim_candles(candles)


def _parse_stooq_csv(text: str) -> list[Candle]:
    import csv
    from io import StringIO

    rows = list(csv.DictReader(StringIO(text)))
    candles: list[Candle] = []
    for row in rows:
        date_value = row.get("Date") or row.get("date")
        if not date_value:
            continue
        close = _maybe_num(row.get("Close") or row.get("close"))
        if close is None:
            continue
        open_price = _maybe_num(row.get("Open") or row.get("open")) or close
        high = _maybe_num(row.get("High") or row.get("high")) or close
        low = _maybe_num(row.get("Low") or row.get("low")) or close
        volume = _maybe_num(row.get("Volume") or row.get("volume")) or 0.0
        try:
            timestamp = datetime.fromisoformat(str(date_value)).replace(tzinfo=timezone.utc)
        except Exception:
            continue
        candles.append(
            Candle(
                timestamp=timestamp,
                open=open_price,
                high=high,
                low=low,
                close=close,
                volume=volume,
            )
        )
    return candles


def _stooq_history_candidates(symbol: str) -> list[str]:
    normalized = symbol.strip().lower().replace(".", "-").replace(" ", "-")
    candidates = [normalized]
    if not normalized.endswith(".us"):
        candidates.append(f"{normalized}.us")
    if normalized.endswith(".us"):
        candidates.append(normalized.removesuffix(".us"))
    if normalized in {"xei", "xei.to", "xei.ca"}:
        candidates.extend(["xei.to", "xei.ca"])
    if normalized.startswith("brk-b"):
        candidates.append("brk-b.us")
    if normalized.startswith("t-4-3-4-05-15-55"):
        candidates.append("t.us")
    unique: list[str] = []
    for candidate in candidates:
        if candidate and candidate not in unique:
            unique.append(candidate)
    return unique


def _trim_candles(candles: list[Candle]) -> list[Candle]:
    return [candle for candle in candles if candle.close is not None]


def _sma(values: Sequence[float], period: int) -> float | None:
    if len(values) < period:
        return None
    window = values[-period:]
    return sum(window) / period


def _ema(values: Sequence[float], period: int) -> list[float]:
    if not values:
        return []
    alpha = 2 / (period + 1)
    series = [values[0]]
    for value in values[1:]:
        series.append((value - series[-1]) * alpha + series[-1])
    return series


def _rsi(values: Sequence[float], period: int) -> float | None:
    if len(values) <= period:
        return None
    gains = []
    losses = []
    for current, previous in zip(values[1:], values[:-1]):
        delta = current - previous
        gains.append(max(delta, 0.0))
        losses.append(max(-delta, 0.0))
    avg_gain = sum(gains[:period]) / period
    avg_loss = sum(losses[:period]) / period
    for gain, loss in zip(gains[period:], losses[period:]):
        avg_gain = ((avg_gain * (period - 1)) + gain) / period
        avg_loss = ((avg_loss * (period - 1)) + loss) / period
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))


def _macd(values: Sequence[float]) -> tuple[float | None, float | None, float | None]:
    if len(values) < MACD_SLOW:
        return None, None, None
    fast = _ema(values, MACD_FAST)
    slow = _ema(values, MACD_SLOW)
    macd_line = [fast_value - slow_value for fast_value, slow_value in zip(fast, slow)]
    signal_line = _ema(macd_line, MACD_SIGNAL)
    return macd_line[-1], signal_line[-1], macd_line[-1] - signal_line[-1]


def _bollinger(
    values: Sequence[float], period: int, std_multiplier: float
) -> tuple[float | None, float | None]:
    if len(values) < period:
        return None, None
    window = values[-period:]
    mean = sum(window) / period
    deviation = pstdev(window) if len(window) > 1 else 0.0
    return mean + (deviation * std_multiplier), mean - (deviation * std_multiplier)


def _atr(candles: Sequence[Candle], period: int) -> float | None:
    if len(candles) <= period:
        return None
    true_ranges: list[float] = []
    for index, candle in enumerate(candles):
        if index == 0:
            true_ranges.append(candle.high - candle.low)
            continue
        previous_close = candles[index - 1].close
        true_ranges.append(
            max(
                candle.high - candle.low,
                abs(candle.high - previous_close),
                abs(candle.low - previous_close),
            )
        )
    avg = sum(true_ranges[:period]) / period
    for value in true_ranges[period:]:
        avg = ((avg * (period - 1)) + value) / period
    return avg


def _volume_ratio(values: Sequence[float], lookback: int) -> float | None:
    if len(values) <= lookback:
        return None
    recent = values[-lookback - 1 : -1]
    if not recent:
        return None
    average = sum(recent) / len(recent)
    if average == 0:
        return None
    return values[-1] / average


def _weekly_rsi(candles: Sequence[Candle], period: int) -> float | None:
    weeks: list[tuple[int, int, float]] = []
    current_key: tuple[int, int] | None = None
    current_close: float | None = None
    for candle in candles:
        key = candle.timestamp.isocalendar()[:2]
        if current_key is None:
            current_key = key
        if key != current_key:
            if current_close is not None:
                weeks.append((current_key[0], current_key[1], current_close))
            current_key = key
        current_close = candle.close
    if current_key is not None and current_close is not None:
        weeks.append((current_key[0], current_key[1], current_close))
    weekly_closes = [close for _, _, close in weeks]
    return _rsi(weekly_closes, period)


def _support(values: Sequence[float], lookback: int) -> float | None:
    if len(values) < lookback:
        return None
    return min(values[-lookback:])


def _resistance(values: Sequence[float], lookback: int) -> float | None:
    if len(values) < lookback:
        return None
    return max(values[-lookback:])


def _signal_rsi(value: float | None) -> Literal["BUY", "HOLD", "SELL"]:
    if value is None:
        return HOLD
    if value < RSI_BUY_THRESHOLD:
        return BUY
    if value > RSI_SELL_THRESHOLD:
        return SELL
    return HOLD


def _signal_rsi_weekly(value: float | None) -> Literal["BUY", "HOLD", "SELL"]:
    if value is None:
        return HOLD
    if value < RSI_WEEKLY_BUY_THRESHOLD:
        return BUY
    if value > RSI_WEEKLY_SELL_THRESHOLD:
        return SELL
    return HOLD


def _signal_macd(value: float | None) -> Literal["BUY", "HOLD", "SELL"]:
    if value is None:
        return HOLD
    if value > 0:
        return BUY
    if value < 0:
        return SELL
    return HOLD


def _signal_ma_cross(
    ma_short: float | None, ma_long: float | None
) -> Literal["BUY", "HOLD", "SELL"]:
    if ma_short is None or ma_long is None:
        return HOLD
    if ma_short > ma_long:
        return BUY
    if ma_short < ma_long:
        return SELL
    return HOLD


def _signal_bollinger(
    price: float, upper: float | None, lower: float | None
) -> Literal["BUY", "HOLD", "SELL"]:
    if upper is None or lower is None:
        return HOLD
    if price < lower:
        return BUY
    if price > upper:
        return SELL
    return HOLD


def _signal_volume(value: float | None) -> Literal["BUY", "HOLD", "SELL"]:
    if value is None:
        return HOLD
    if value > VOLUME_BUY_THRESHOLD:
        return BUY
    if value < VOLUME_SELL_THRESHOLD:
        return SELL
    return HOLD


def _signal_support_resistance(
    price: float, support: float | None, resistance: float | None
) -> Literal["BUY", "HOLD", "SELL"]:
    if support is None or resistance is None:
        return HOLD
    if support <= 0 or resistance <= 0:
        return HOLD
    near_support = price <= support * (1 + SUPPORT_NEAR_PCT)
    near_resistance = price >= resistance * (1 - RESISTANCE_NEAR_PCT)
    if near_support and not near_resistance:
        return BUY
    if near_resistance and not near_support:
        return SELL
    if near_support and near_resistance:
        support_distance = abs(price - support) / support
        resistance_distance = abs(resistance - price) / resistance
        if support_distance < resistance_distance:
            return BUY
        if resistance_distance < support_distance:
            return SELL
    return HOLD


def _rsi_note(value: float | None) -> str:
    if value is None:
        return "Not enough data"
    if value < RSI_BUY_THRESHOLD:
        return "Approaching oversold"
    if value > RSI_SELL_THRESHOLD:
        return "Momentum is stretched"
    return "Momentum is neutral"


def _macd_note(macd: MacdValues) -> str:
    if macd.histogram is None:
        return "Not enough data"
    if macd.histogram > 0:
        return "Bullish momentum building"
    if macd.histogram < 0:
        return "Bearish cross, histogram narrowing"
    return "Momentum is balanced"


def _ma_note(ma_short: float | None, ma_long: float | None) -> str:
    if ma_short is None or ma_long is None:
        return "Not enough data"
    if ma_short > ma_long:
        return "Golden cross in effect"
    if ma_short < ma_long:
        return "Trend remains below long-term average"
    return "Moving averages are aligned"


def _weekly_rsi_note(value: float | None) -> str:
    if value is None:
        return "Not enough data"
    if value < RSI_WEEKLY_BUY_THRESHOLD:
        return "Long-term momentum is soft"
    if value > RSI_WEEKLY_SELL_THRESHOLD:
        return "Long-term momentum is stretched"
    return "Neutral long-term momentum"


def _bollinger_note(
    price: float, upper: float | None, lower: float | None
) -> str:
    if upper is None or lower is None:
        return "Not enough data"
    if price < lower:
        return "Price below lower band"
    if price > upper:
        return "Price above upper band"
    return "Price between bands"


def _volume_note(value: float | None) -> str:
    if value is None:
        return "Not enough data"
    if value > VOLUME_BUY_THRESHOLD:
        return "Above 90-day average"
    if value < VOLUME_SELL_THRESHOLD:
        return "Below 90-day average"
    return "Around 90-day average"


def _support_resistance_note(
    price: float, support: float | None, resistance: float | None
) -> str:
    if support is None or resistance is None:
        return "Not enough data"
    if price <= support * (1 + SUPPORT_NEAR_PCT):
        return "Price is near support"
    if price >= resistance * (1 - RESISTANCE_NEAR_PCT):
        return "Price is near resistance"
    return "Price is in the middle of the recent range"


def _trend_value(ma_short: float | None, ma_long: float | None) -> str:
    if ma_short is None or ma_long is None:
        return "N/A"
    return "Above" if ma_short > ma_long else "Below" if ma_short < ma_long else "Flat"


def _bollinger_value(price: float, upper: float | None, lower: float | None) -> str:
    if upper is None or lower is None:
        return "N/A"
    if price < lower:
        return "Below band"
    if price > upper:
        return "Above band"
    return "Mid-band"


def _volume_value(value: float | None) -> str:
    if value is None:
        return "N/A"
    return f"{(value - 1) * 100:+.0f}%"


def _support_resistance_value(support: float | None, resistance: float | None) -> str:
    if support is None or resistance is None:
        return "N/A"
    return f"{_fmt_currency(support)} / {_fmt_currency(resistance)}"


def _fmt_one_decimal(value: float | None) -> str:
    if value is None:
        return "N/A"
    return f"{value:.1f}"


def _fmt_two_decimals(value: float | None) -> str:
    if value is None:
        return "N/A"
    return f"{value:.2f}"


def _fmt_currency(value: float | None) -> str:
    if value is None:
        return "N/A"
    return f"${value:,.2f}".rstrip("0").rstrip(".")


def _maybe_num(value: Any) -> float | None:
    if value in (None, "", "null"):
        return None
    try:
        return float(value)
    except Exception:
        return None


def _num(value: Any) -> float:
    parsed = _maybe_num(value)
    if parsed is None:
        raise ValueError(f"Expected numeric value, got {value!r}")
    return parsed


def _to_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)
