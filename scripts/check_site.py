"""Validate the published URLs and search index of a Zensical build (stdlib)."""
import json
import sys
import tomllib
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PROJECT = tomllib.loads((ROOT / "zensical.toml").read_text(encoding="utf-8"))["project"]
BASE = PROJECT["site_url"]
PREFIX = urlsplit(BASE).path
SITE = ROOT / "site"
failures = []


class Document(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.name = path.relative_to(SITE).as_posix().removesuffix("index.html")
        self.ids = Counter()
        self.links = []
        self.headings = 0
        self.canonical = None
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if "id" in attr:
            self.ids[attr["id"]] += 1
        if tag == "h1":
            self.headings += 1
        if tag == "link" and attr.get("rel") == "canonical":
            self.canonical = attr["href"]
        if tag == "img" and "alt" not in attr:
            failures.append(f"{self.name}: missing image alt")
        if tag in {"a", "link", "script", "img", "source"}:
            for key in ("href", "src"):
                if key in attr:
                    self.links.append(attr[key])
        if tag == "a" and not attr.get("href") and "resume" not in attr.get("class", ""):
            failures.append(f"{self.name}: anchor without a destination")


def validate(from_name, target):
    url = urlsplit(urljoin(urljoin(BASE, from_name), target))
    if url.netloc != urlsplit(BASE).netloc:
        if url.scheme != "https":
            failures.append(f"{from_name}: unsupported URL {target}")
        return
    if not url.path.startswith(PREFIX):
        failures.append(f"{from_name}: wrong site base {target}")
        return
    local = unquote(url.path[len(PREFIX):])
    if local.endswith("index.html"):
        local = local.removesuffix("index.html")
    if local in pages:
        anchor = unquote(url.fragment)
        if anchor and anchor not in pages[local].ids:
            failures.append(f"{from_name}: missing anchor {target}")
    elif not (SITE / local).is_file():
        failures.append(f"{from_name}: missing page / resource {target}")


if not (SITE / "index.html").is_file():
    sys.exit("Run zensical build --clean --strict first.")

pages = {page.name: page for page in map(Document, sorted(SITE.rglob("*.html")))}
for name, page in pages.items():
    if page.headings != 1:
        failures.append(f"{name}: expected one h1, found {page.headings}")
    if name != "404.html" and page.canonical != urljoin(BASE, name):
        failures.append(f"{name}: incorrect canonical URL {page.canonical}")
    for anchor, count in page.ids.items():
        if count > 1:
            failures.append(f"{name}: duplicate id {anchor}")
    for link in page.links:
        validate(name, link)

items = json.loads((SITE / "search.json").read_text(encoding="utf-8"))["items"]
indexed = set()
for entry in items:
    validate("", entry["location"])
    indexed.add(entry["location"].split("#")[0])
for name in set(pages) - indexed - {"404.html"}:
    failures.append(f"{name}: page is not indexed")

expected = {p.relative_to(ROOT / "docs").as_posix().removesuffix(".md")
            for p in (ROOT / "docs").rglob("*.md")}
for slug in expected:
    dest = slug.removesuffix("index") if slug.split("/")[-1] == "index" else slug + "/"
    if dest not in pages:
        failures.append(f"{slug}.md: missing rendered page")

for path in (ROOT / "docs" / "examples").iterdir():
    if (SITE / "examples" / path.name).read_bytes() != path.read_bytes():
        failures.append(f"Download mismatch: {path.name}")

if failures:
    sys.exit("\n".join(failures))
print(f"OK: {len(pages)} HTML files, {len(items)} indexed headings, "
      f"{sum(len(p.links) for p in pages.values())} links and assets")
