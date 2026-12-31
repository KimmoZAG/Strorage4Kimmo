"""Check Linux route steps, timing data, experiment links and generated views."""
import re

from check_diagrams import validate_flow, words
from linux_labs import ROOT, PROJECT, lessons

SITE = ROOT / "site"


def require(ok, message):
    if not ok:
        raise SystemExit("Linux validation failed: " + message)


def check():
    pages = lessons()
    landing = (SITE / "linux" / "index.html").read_text(encoding="utf-8")
    home = (SITE / "index.html").read_text(encoding="utf-8")
    nav = next(iter(PROJECT["nav"][1].values()))[1:]
    paths = [next(iter(row.values())) for row in nav]
    require(paths == [f"linux/{slug}.md" for slug, _, _ in pages], "navigation order and lesson numbers")
    require(landing.count('class="io-tile"') == len(pages), "experiment index")
    for fragment in ("first-read", "which-file", "where-now", "what-returned", "questions"):
        require(f'id="{fragment}"' in landing, "missing reading entry " + fragment)
    require('data-first-' not in landing and 'class="first-figure"' in landing, "intro diagram")
    route_steps = views = timeline_steps = 0
    for n, (slug, meta, body) in enumerate(pages, 1):
        lab = meta["lab"]
        html = (SITE / "linux" / slug / "index.html").read_text(encoding="utf-8")
        require(meta["number"] == n and words(lab["label"], lab["question"]), slug + ": experiment")
        require(meta["focus_on"] in {"which-file", "where-now", "what-returned"},
                slug + ": missing connection to the overview")
        lead, divider, notes = html.partition('<details class="lesson-more" id="more">')
        require(divider and meta["more"] in notes, slug + ": missing optional reading")
        require('class="lesson-lead"' in lead and 'class="lesson-tools"' in lead, slug + ": missing reading tools")
        require('id="lab"' in notes and 'id="lab"' not in lead, slug + ": lab must be in the notes")
        require(f'data-item="linux/{slug}/"' in landing, slug + ": missing question link")
        require('class="notes-index" href="#more"' in notes, slug + ": missing outline link")
        if meta.get("focus_node"):
            require(f'id="stack-{meta["focus_node"]}"' in landing, slug + ": bad concept map location")
        require(html.count('id="lab"') == 1 and html.count(f'download="{lab["file"]}"') == 1,
                slug + ": missing code or download")
        require(re.search(rf'href="(?:\./)?{slug}/#lab"', landing), slug + ": missing index link")
        require(f'data-link="linux/{slug}/#lab"' in home, slug + ": missing search link")
        require("data-linux-" not in html and "data-page-range" not in html, slug + ": unrendered widget")
        for code in re.findall(r"^```python\n(.*?)^```", body, flags=re.M | re.S):
            compile(code, slug, "exec")
        if "routes" in meta:
            routes = meta["routes"]
            require([r["id"] for r in routes] == ["write", "cold", "hot"], "expected three routes")
            for route in routes:
                key = "io-" + route["id"]
                require(words(route["label"], route["title"], route["result"]), key)
                require(f'id="{key}"' in html and f'data-link="linux/{slug}/#{key}"' in home, key)
                for i, (*text, number) in enumerate(route["steps"], 1):
                    require(len(text) == 5 and words(*text) and 1 <= number <= len(pages), key + ": step")
                    require(f'id="{key}-{i}"' in html, key + ": step anchor")
                    route_steps += 1
            require(html.count('class="io-node"') == route_steps, "route node count")
        else:
            trace = meta["trace"]
            require(len(trace["views"]) == 2 and words(trace["name"]), slug + ": timeline headings")
            count = 0
            for view in trace["views"]:
                key = f'fig-io-{n}-{view["id"]}'
                count += validate_flow(key, view)
                require(words(view["label"]) and f'id="{key}"' in html, key)
                require(f'data-link="linux/{slug}/#{key}"' in home, key + ": missing search link")
                views += 1
            require(html.count('class="explain"') == count, slug + ": step count")
            timeline_steps += count
        if slug == "cache":
            require(html.count("data-byte=") == 32 and html.count('class="touched"') == 8, "page boundary")
        if slug == "observe":
            # The chart reads the adjacent trace, which must use the same schema as 09-correlate.py.
            match = re.search(r'<div data-linux-results></div>\s*```text\n[^\n]+\n(.*?)\n```', body, flags=re.S)
            require(match, "missing sample data")
            lines = match[1].splitlines()
            require([row.split()[0] for row in lines] == ["write", "sync", "read1", "read2"], "sample stages")
            require(all(re.fullmatch(r"\w+( \d+){5}", row) for row in lines), "sample columns")
    require(route_steps > 0 and views > 0, "no Linux diagrams")
    print(f"OK: {len(pages)} Linux experiments, {route_steps} route steps, {views} timelines, "
          f"{timeline_steps} timeline steps")


if __name__ == "__main__":
    check()
