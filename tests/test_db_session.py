from __future__ import annotations

from db.session import build_engine


def test_build_engine_creates_parent_directory(tmp_path) -> None:
    db_path = tmp_path / "nested" / "finance.db"

    engine = build_engine(f"sqlite:///{db_path}")
    try:
        assert db_path.parent.exists()
        assert db_path.exists()
    finally:
        engine.dispose()
