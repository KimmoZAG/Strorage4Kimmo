"""Check the short reading path and optional deep links, directly on the built pages."""
import re

import yaml

from check_diagrams import ROOT, SITE, require, words


def check():
    total = figures = 0
    for area in ("hardware", "systems"):
        source = ROOT / "docs" / area
        index = (SITE / area / "index.html").read_text(encoding="utf-8")
        require(all(f'id="{s}"' in index for s in ("first-read", "questions")), area + ": missing introduction")
        numbers = set()
        for path in sorted(source.glob("*.md")):
            if path.stem == "index":
                continue
            slug = path.stem
            _, meta, body = path.read_text(encoding="utf-8").split("---", 2)
            page = yaml.safe_load(meta)
            require(words(page["more"], page["first_question"], page["topics"]), slug + ": missing question")
            require(page["number"] not in numbers, slug + ": duplicate lesson number")
            numbers.add(page["number"])
            require(index.count(f'data-item="{area}/{slug}/"') == 1, slug + ": missing or duplicate question")
            require(f'id="{page["focus_on"]}"' in index, slug + ": missing reading goal")
            article = (SITE / area / slug / "index.html").read_text(encoding="utf-8")
            require("scripts/learning.js" in article and 'class="lesson-more" id="more"' in article,
                    slug + ": missing optional reading")
            short, notes = body.split('<div data-reading-more></div>')
            require(len(re.findall(r"^## ", short, re.M)) == 2 and short.count("??? question") == 1,
                    slug + ": first read should have two sections and a question")
            require("## " in notes and "#sources" in notes, slug + ": missing original reading")
            if area == "hardware":
                anchor, caption = page["try_first"]
                require(f"#{anchor} }}" in notes and caption in article, slug + ": missing practical example")
            else:
                for fig in page["diagrams"]:
                    key = fig["id"]
                    require(words(fig["watch"]) and fig["watch"] in article, key + ": missing observation")
                    for action in ("read", "write"):
                        require(f'href="#fig-{key}-{action}" data-start-steps' in article,
                                key + ": missing playback shortcut")
                    figures += 1
                require(article.count('class="flow-tools"') == 2 * len(page["diagrams"]),
                        slug + ": missing playback controls")
            total += 1
    print(f"OK: {total} beginner lessons and {figures} guided diagrams with read/write playback")


if __name__ == "__main__":
    check()
