"""Extract the five runnable examples and the Jupyter companion from the lab pages."""
import argparse
import json
import re
import sys
import tomllib
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
PROJECT = tomllib.loads((ROOT / "zensical.toml").read_text(encoding="utf-8"))["project"]
SITE = PROJECT["site_url"]
NAMES = ("trace", "cache", "publish", "sqlite", "parquet")


def link(match):
    target = match[1]
    if "://" in target:
        return match[0]
    target = re.sub(r"(?:index)?\.md$", "", target)
    return "](" + urljoin(SITE + "labs/", target.rstrip("/") + "/") + ")"


def markdown(text):
    text = re.sub(r"^.*?\{\: download=.*$", "", text, flags=re.M)
    text = re.sub(r" \{ #[a-z0-9-]+ \}", "", text)
    text = re.sub(r'<div class="byte-bars".*?</div>\n</div>', "", text, flags=re.S)
    text = re.sub(r'<figure class="flow">.*?</figure>', "", text, flags=re.S)
    text = re.sub(r"\]\(([^)]+)\)", link, text)
    text = re.sub(
        r'^\?\?\? question "(.+)"\n    ([^\n]+)',
        r"**\1**\n\n> \2",
        text, flags=re.M,
    )
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def build():
    cells = []
    assets = {}

    def add(kind, cell_id, text):
        cell = dict(cell_type=kind, id=cell_id, metadata={}, source=text.splitlines(True))
        if kind == "code":
            cell.update(execution_count=None, outputs=[])
        cells.append(cell)

    add("markdown", "start", (
        "# 存储系统手册 · 五个 Python 实验\n\n"
        "建议在 Linux 或 WSL 2 的 Python 3.11+ 内核中依次运行。"
        "实验一的系统调用跟踪需要在终端运行 `strace`，实验二使用 `/tmp` 和 `/proc`。"
        "前四个实验只用标准库，实验五需要 NumPy 和 PyArrow。\n\n"
        "代码只对自己的临时文件或内存数据进行读写。文中的示例输出来自一次实际运行，"
        "计时、文件路径和部分计数因环境而异。\n\n"
        f"[在线阅读手册]({SITE}) · [实验目录]({SITE}labs/)"
    ))
    for i, name in enumerate(NAMES, 1):
        content = (DOCS / "labs" / (name + ".md")).read_text(encoding="utf-8")
        text = content.split("---\n", 2)[2].strip()
        head, code, tail = re.split(r"^```python\n(.*?)^```", text, flags=re.M | re.S)
        code = code.rstrip() + "\n"
        compile(code, name + ".py", "exec")
        assets[name + ".py"] = code
        intro = markdown(head).replace("# ", f"# 实验 {i}　", 1)
        intro = intro.replace("保存为 `", "独立运行时可保存为 `")
        if name == "trace":
            intro = intro.replace("在脚本所在目录执行", "如需跟踪系统调用，请在脚本所在目录执行")
        add("markdown", name + "-intro", intro)
        add("code", name + "-run", code)
        add("markdown", name + "-discussion", markdown(tail))
    notebook = {
        "cells": cells, "nbformat": 4, "nbformat_minor": 5,
        "metadata": {
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
            "language_info": {"name": "python"},
        },
    }
    assets["storage-labs.ipynb"] = json.dumps(notebook, ensure_ascii=False, indent=1) + "\n"
    return assets


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    output = DOCS / "examples"
    if not args.check:
        output.mkdir(parents=True, exist_ok=True)
    for filename, content in build().items():
        path = output / filename
        if args.check:
            if not path.is_file() or path.read_text(encoding="utf-8") != content:
                sys.exit(f"Out of date: {filename}. Run python scripts/lab_assets.py")
        else:
            path.write_text(content, encoding="utf-8", newline="\n")
    print("Lab assets OK (5 scripts, 1 notebook)")
