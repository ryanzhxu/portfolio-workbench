from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node") or "/Users/ryan.xu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"


def test_demo_frontend_smoke() -> None:
    script = ROOT / "tests" / "fixtures" / "demo_frontend_smoke.js"
    demo_js = ROOT / "packages" / "web" / "demo.js"
    wrapper = """
const fs = require("fs");
const vm = require("vm");
const scriptPath = __SCRIPT__;
const demoJsPath = __DEMO__;
const code = fs.readFileSync(scriptPath, "utf8");
const sandbox = {
  require,
  process: {
    argv: [process.argv[0], process.argv[1], demoJsPath],
    exit: process.exit.bind(process),
    stdout: process.stdout,
    stderr: process.stderr,
  },
  console,
  URL,
  Buffer,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  Math,
  Date,
  Number,
  String,
  Array,
  Object,
  RegExp,
  Map,
  Set,
  JSON,
  Boolean,
  parseFloat,
  parseInt,
  isFinite,
};
vm.runInNewContext(code, sandbox, { filename: scriptPath });
""".replace("__SCRIPT__", json.dumps(str(script))).replace("__DEMO__", json.dumps(str(demo_js)))

    result = subprocess.run(
        [NODE, "-e", wrapper],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )

    report = json.loads(result.stdout)

    assert report["initialRows"] >= 2
    assert report["initialIntervalCount"] >= 1
    assert report["initialLanguage"] == "en"
    assert report["translatedLanguage"] == "zh-Hans"
    assert report["translatedTitle"] == "投资组合工作台"
    assert report["translatedAria"] == "新增股票"
    assert "AAPL" in report["suggestionsMarkup"] or "AAPL" in report["hintsMarkup"]
    assert "AAB" in report["suggestionsMarkup"]
    assert report["rowsAfterAdd"] == report["initialRows"] + 1
    assert "Apple Inc." in report["addedName"]
    assert report["rowsAfterRemove"] == report["initialRows"]
    assert report["updatedLive"] != report["initialLive"]
