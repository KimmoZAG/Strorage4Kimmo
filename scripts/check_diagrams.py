"""Validate diagram metadata, reading order and the matching generated HTML."""
from pathlib import Path
import re
import sys

import yaml

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs" / "systems"
SITE = ROOT / "site"
STYLES = {"app", "service", "clock", "meta", "compute", "ram", "file", "cache", "disk", "log"}
FIELDS = {"problem", "choice", "lookup", "commit", "cost"}


def require(condition, what):
    if not condition:
        sys.exit(f"Diagram validation failed: {what}")


def words(*texts):
    return all(isinstance(t, str) and t.strip() for t in texts)


def validate_graph(fig):
    name = fig["id"]
    require(words(fig["name"], fig["topic"], fig["overview"]), name + ": missing introduction")
    compare = fig["compare"]
    require(set(compare) == FIELDS and words(*compare.values()), name + ": incomplete comparison")
    nodes = {}
    for place, style, title, label in fig["nodes"]:
        require(re.fullmatch("[LCR][0-9]", place) and place not in nodes, name + ": invalid grid position " + place)
        require(style in STYLES and words(title, label), name + ": invalid node " + place)
        nodes[place] = set()
    rows = [int(place[1]) for place in nodes]
    require(rows == sorted(rows), name + ": order nodes from top to bottom")
    for i in range(max(rows) + 1):
        cols = {place[0] for place in nodes if int(place[1]) == i}
        require(cols and ("C" not in cols or len(cols) == 1), f"{name}: overlapping or empty row {i}")
    for a, b, kind, label in fig["edges"]:
        require(a in nodes and b in nodes and a != b, f"{name}: unknown endpoints {a} to {b}")
        require(kind in {"ctl", "data"} and words(label), f"{name}: bad edge type or label")
        require(b not in nodes[a], f"{name}: duplicate connection {a} to {b}")
        dy = abs(int(a[1]) - int(b[1]))
        require(dy == 0 or (dy == 1 and (a[0] == b[0] or "C" in a + b)),
                f"{name}: unsupported connection {a} to {b}")
        nodes[a].add(b)
        nodes[b].add(a)
    seen = set()
    work = [next(iter(nodes))]
    while work:
        current = work.pop()
        seen.add(current)
        work.extend(nodes[current] - seen)
    require(len(seen) == len(nodes), name + ": disconnected component")


def validate_flow(name, seq):
    actors = seq["actors"]
    require(2 <= len(actors) <= 4 and words(seq["title"], *actors), name + ": invalid participants")
    used = set()
    for step, (a, b, kind, action, explanation) in enumerate(seq["steps"], 1):
        require(type(a) is int and type(b) is int and kind in {"ctl", "data", "ok"},
                f"{name}: invalid step {step}")
        require(words(action, explanation), f"{name}: missing explanation {step}")
        used.update((a, b))
    require(used == set(range(len(actors))), name + ": missing or unused participant")
    return len(seq["steps"])


def check():
    index = (SITE / "systems" / "index.html").read_text(encoding="utf-8")
    landing = (SITE / "index.html").read_text(encoding="utf-8")
    ids = set()
    peers = {}
    steps = pages = 0
    for source in sorted(DOCS.glob("*.md")):
        _, metadata, body = source.read_text(encoding="utf-8").split("---", 2)
        page = yaml.safe_load(metadata)
        if page["kind"] != "lesson":
            continue
        pages += 1
        figs = page.get("diagrams", [])
        require(figs, f"{source.name}: no diagrams")
        html = (SITE / "systems" / source.stem / "index.html").read_text(encoding="utf-8")
        markers = re.findall(r'<div data-diagram="([^"]+)"></div>', body)
        require(markers == [fig["id"] for fig in figs], source.name + ": diagram placeholders or order")
        require("data-diagram=" not in html, source.name + ": unexpanded placeholder")
        require(html.count('class="map-recap"') == len(figs), source.name + ": missing design notes")
        page_steps = 0
        for fig in figs:
            key = fig["id"]
            require(key not in ids and re.fullmatch("[a-z][a-z0-9-]*", key), key + ": invalid or duplicate ID")
            ids.add(key)
            validate_graph(fig)
            peer = fig.get("peer")
            require(words(peer) and peer != key, key + ": select another diagram to compare")
            peers[key] = peer
            require(html.count(f"?left={key}&amp;right={peer}#compare") == 1,
                    key + ": missing comparison link")
            for role in ("read", "write"):
                page_steps += validate_flow(key + "-" + role, fig[role])
            for suffix in ("", "-map", "-read", "-write"):
                require(html.count(f'id="fig-{key}{suffix}"') == 1, key + ": missing panel " + suffix)
            require(index.count(f'data-id="{key}"') == 1, key + ": missing atlas entry")
            target = f'systems/{source.stem}/#fig-{key}'
            require(landing.count(f'data-link="{target}"') == 1, key + ": missing search entry")
        require(html.count('class="explain"') == page_steps, source.name + ": missing flow steps")
        steps += page_steps
    for key, peer in peers.items():
        require(peer in ids, f"{key}: comparison references missing diagram {peer}")
    print(f"OK: {pages} architecture lessons, {len(ids)} diagrams with three views each, {steps} steps")


if __name__ == "__main__":
    check()
