#!/usr/bin/env python
from __future__ import annotations

from pathlib import Path


def main() -> None:
    source = Path("tests/fixtures/sample_flex.xml")
    target = Path("data/sample_flex.xml")
    target.parent.mkdir(exist_ok=True)
    target.write_text(source.read_text())
    print(f"Wrote {target}")


if __name__ == "__main__":
    main()
