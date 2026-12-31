"""Keep the shared Linux map, lesson locations, routes and downloads in sync."""
from pathlib import Path
import re
import struct

import yaml

from check_linux import SITE, require
from linux_labs import DOCS, lessons


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def check():
    content = read(DOCS / "linux/index.md")
    stack = yaml.safe_load(content.split("---\n", 2)[1])["stack"]
    entries = stack["nodes"]
    names = {entry["id"] for entry in entries}
    positions = {(entry["row"], entry["col"]) for entry in entries}
    articles = lessons()
    pins = stack["lessons"]
    require(len(names) == len(entries) == len(positions), "duplicate node id or coordinates")
    require(all(0 <= r <= 7 and 0 <= c <= 2 for r, c in positions), "node outside drawing")
    require(len(pins) == len(articles), "one location for each lesson")
    index = read(SITE / "linux/index.html")
    require('id="architecture"' in index and 'data-link="linux/#architecture"' in index, "map entry")
    edges = re.findall(r'data-from="([^"]+)" data-to="([^"]+)"', index)
    require({v for edge in edges for v in edge} == names, "missing or unknown edge endpoint")
    require(len(edges) == len(set(edges)), "duplicate map edges")
    for entry in entries:
        key = entry["id"]
        chapter = entry["chapter"]
        require(1 <= chapter <= len(articles), key + ": bad chapter")
        require(all(entry.get(field) for field in ("name", "short", "sub", "ask", "before", "job",
                                                  "after", "proof", "anchor")), key + ": incomplete explanation")
        slug = articles[chapter - 1][0]
        require(f'{slug}/#{entry["anchor"]}"' in index, key + ": missing chapter section link")
        require(f'data-info="node-{key}"' in index, key + ": missing explanation")

    paths = {p["id"]: p for p in stack["paths"]}
    require(len(paths) == len(stack["paths"]), "duplicate path id")
    total = 0
    for key, path in paths.items():
        active = set(path["nodes"])
        require(active <= names and len(active) == len(path["nodes"]), key + ": check node list")
        require(f'id="stack-path-{key}"' in index and f'data-info="path-{key}"' in index, key + ": missing path")
        require(all(path.get(field) for field in ("start", "middle", "end")), key + ": missing path text")
        require(all(path.get(field) for field in ("question", "outcome", "contrast")),
                key + ": missing playback explanation")
        require(path["compare_with"] in paths and path["compare_with"] != key, key + ": bad follow-up")
        flow = path["flow"]
        require({v for step in flow for v in step[:2]} == active, key + ": playback differs from map")
        for src, dst, kind, title, note in flow:
            require(src != dst and kind in {"ctl", "data", "ok"}, key + ": bad action")
            require(bool(title.strip()) and bool(note.strip()), key + ": empty explanation")
        begin, end = ("cache", "cache") if key == "back" else ("app", "app")
        require(flow[0][0] == begin and flow[-1][1] == end, key + ": incomplete round trip")
        require(any(step[2] == "data" for step in flow), key + ": no data transfer")
        total += len(flow)
        links = [(a, b) for a, b in edges if a in active and b in active and path.get("skip") != f"{a}-{b}"]
        reached = {path["nodes"][0]}
        for _ in range(len(active)):
            for a, b in links:
                if a in reached or b in reached:
                    reached.update((a, b))
        require(reached == active, key + ": disconnected path")
    for key, must, avoid in [
        ("hot", {"app", "cache"}, {"block", "device"}),
        ("cold", {"cache", "extent", "block", "driver", "device"}, {"direct"}),
        ("write", {"buffer", "cache"}, {"device", "sync"}),
        ("back", {"cache", "extent", "device"}, {"app"}),
        ("sync", {"sync", "journal", "device"}, {"direct"}),
        ("map", {"mmap", "cache"}, {"direct", "device"}),
        ("direct", {"direct", "extent", "block", "device"}, {"cache"}),
    ]:
        active = set(paths[key]["nodes"])
        require(must <= active and not avoid & active, "unexpected route for " + key)
    require(paths["map"].get("skip") == "fs-cache", "mapped example must go via mmap")

    for route, via in {
        "cold": [("dma", "cache", "data"), ("completion", "cache", "ok"), ("cache", "app", "data")],
        "direct": [("dma", "app", "data"), ("completion", "app", "ok")],
        "write": [("app", "buffer", "data"), ("buffer", "cache", "data"), ("cache", "app", "ok")],
        "sync": [("cache", "dma", "data"), ("device", "sync", "ok"), ("sync", "app", "ok")],
    }.items():
        # Preserve the difference between returning bytes and reporting completion.
        actions = [tuple(step[:3]) for step in paths[route]["flow"]]
        require([a for a in actions if a in via] == via, route + ": unexpected order of events")

    def verify_player(page, name):
        require(page.count("data-flow-story ") == len(paths) and page.count("data-src=") == total,
                name + ": missing animation steps")
        require("scripts/playback.js" in page and "flow-overlay" in page, name + ": missing player")

    verify_player(index, "overview")
    for n, (slug, _, _) in enumerate(articles, 1):
        html = read(SITE / "linux" / slug / "index.html")
        verify_player(html, slug)
        pin = pins[n - 1][0]
        require(pin in {v["id"] for v in entries if v["chapter"] == n}, slug + ": bad pin")
        require(f'data-current="{pin}"' in html and html.count("data-open-stack") == 2, slug + ": location")
        require(set(re.findall(r'data-node="([^"]+)"', html)) == names, slug + ": incomplete nodes")
        require(re.findall(r'data-from="([^"]+)" data-to="([^"]+)"', html) == edges, slug + ": changed topology")

    for ext in ("png", "pdf"):
        filename = "linux-stack." + ext
        data = (SITE / "images" / filename).read_bytes()
        require(data == (DOCS / "images" / filename).read_bytes(), filename + ": download mismatch")
        if ext == "png":
            width, height = struct.unpack(">II", data[16:24])
            require(data.startswith(b"\x89PNG") and width >= 2500 and height >= 1700, "reference image")
        else:
            require(data.startswith(b"%PDF") and data.rstrip().endswith(b"%%EOF"), "invalid PDF")
    print(f"OK: Linux overview with {len(names)} nodes, {len(edges)} connections, "
          f"{len(paths)} examples, {total} animated steps and {len(pins)} lesson locations")


if __name__ == "__main__":
    check()
