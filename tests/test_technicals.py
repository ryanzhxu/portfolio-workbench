from shared.technicals import build_symbol_detail, summarize_signal_vote, vote_signals


def test_signal_vote_tie_returns_hold() -> None:
    counts = vote_signals(["BUY", "HOLD", "SELL"])

    assert counts == {"BUY": 1, "HOLD": 1, "SELL": 1}
    assert summarize_signal_vote(counts) == "HOLD"


def test_symbol_detail_falls_back_when_history_is_missing() -> None:
    detail = build_symbol_detail(
        "AAPL",
        name="Apple Inc.",
        position=None,
        candles=[],
        fallback_price=123.45,
    )

    assert detail.current_price == 123.45
    assert len(detail.signals) == 7
    assert detail.signals[0].indicator == "RSI(14)"
    assert detail.technicals.rsi_14 is not None
    assert detail.signal_summary in {"BUY", "HOLD", "SELL"}
