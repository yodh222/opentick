#!/usr/bin/env python3
"""Builds the terminal page: inlines browser scripts into web/terminal.src.html and writes
crates/server/src/assets/terminal.html (compiled into the binary) and docs/index.html
(the GitHub Pages demo). Run it after editing anything in web/."""
from pathlib import Path
import json

root = Path(__file__).resolve().parent.parent
web = root / "web"
src = (web / "terminal.src.html").read_text(encoding="utf-8")
scripts = json.loads((web / "browser-scripts.json").read_text(encoding="utf-8"))
engine = "\n".join((web / name).read_text(encoding="utf-8") for name in scripts)
marker = "<script>/*ENGINE*/</script>"
assert src.count(marker) == 1, "terminal.src.html must contain the engine marker once"
page = src.replace(marker, "<script>\n" + engine + "</script>")
for out in (root / "crates" / "server" / "src" / "assets" / "terminal.html", root / "docs" / "index.html"):
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(page.encode("utf-8"))
    print(f"wrote {out.relative_to(root)} ({len(page.encode()) / 1024:.1f} KB)")
