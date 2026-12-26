"""Build and verify the standalone Linux experiments, notebook and archive."""
import argparse
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import sys
import tomllib
from zipfile import ZipFile, ZipInfo

import yaml

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
OUT = DOCS / "examples"
PROJECT = tomllib.loads((ROOT / "zensical.toml").read_text(encoding="utf-8"))["project"]
SITE = PROJECT["site_url"]
NOTEBOOK = "linux-io.ipynb"
ARCHIVE = "linux-io.zip"
INDEX = SITE + "linux/#experiments"


def lessons():
    sources = []
    for src in (DOCS / "linux").glob("*.md"):
        _, front, body = src.read_text(encoding="utf-8").split("---\n", 2)
        meta = yaml.safe_load(front)
        if meta["kind"] == "lesson":
            sources.append((src.stem, meta, body))
    return sorted(sources, key=lambda item: item[1]["number"])


def notebook_links(slug, text):
    def replace(m):
        link, fragment, anchor = m.group(1).partition("#")
        if not link:
            link = slug
        elif not re.fullmatch(r"[\w-]+\.md", link):
            return m.group()
        link = SITE + "linux/" + link.removesuffix(".md") + "/" + fragment + anchor
        return "](" + link + ")"

    return re.sub(r"\]\(([^)]+)\)", replace, text.strip())


def build():
    cells, assets, summary = [], {}, []

    def add(kind, name, content):
        cell = dict(cell_type=kind, id=name, metadata={}, source=content.splitlines(True))
        if kind == "code":
            cell.update(execution_count=None, outputs=[])
        cells.append(cell)

    add("markdown", "start", (
        "# Linux 存储栈 · 从 Python 到磁盘\n\n"
        "请使用 Linux 或 WSL 2 的 Python 3.10+ 内核，每组实验都可独立执行。"
        "纯 Python 代码只用标准库。可选的 fincore 和 filefrag 用来观察驻留页和文件映射。"
        "strace 示例请在 Linux 终端中对同名脚本执行。\n\n"
        "所有写入仅发生在独立临时目录内，通常使用 /tmp。若 /tmp 是内存文件系统，"
        "可以在启动内核前把 TMPDIR 指到已有的可写本地目录。建议预留 32 MiB 空闲空间。"
        "不需要 root，不会清空整机缓存。输出中的 ? 表示指标不可用，"
        "不代表计数等于 0。页面实测来自 WSL 2 的 ext4，不用于设备性能排名。\n\n"
        f"[实验目录]({INDEX}) · [三条读写路径]({SITE}linux/io-path/#journey) · "
        f"[粘贴第 9 组的输出看图]({SITE}linux/observe/#measurements)"
    ))
    for slug, meta, body in lessons():
        n, lab = meta["number"], meta["lab"]
        name = lab["file"]
        if not re.fullmatch(rf"{n:02d}-[a-z]+\.py", name) or name in assets:
            raise ValueError(f"{slug}: invalid or duplicate filename {name}")
        section, rest = body.split("{ #lab }", 1)
        if not re.search(r"^#{2,3} .*?$", section.rstrip().splitlines()[-1]):
            raise ValueError(f"{slug}: lab must begin at a heading")
        lab_text = re.split(r"^#{2,3} ", rest, maxsplit=1, flags=re.M)[0]
        intro, code, notes = re.split(
            r'^<div data-linux-download></div>\s*^```python\n(.*?)^```', lab_text, flags=re.M | re.S)
        code = code.rstrip() + "\n"
        compile(code, name, "exec")
        if not intro.strip() or not notes.strip():
            raise ValueError(f"{slug}: lab needs instructions and explanation")
        assets[name] = code.encode()
        url = SITE + "linux/" + slug + "/#lab"
        summary.append(f"{n:02d}  python3 {name}  ·  {lab['label']}\n    {url}")
        add("markdown", slug + "-intro", (
            f"## {n:02d}　{lab['label']}\n\n**{lab['question']}**\n\n"
            + notebook_links(slug, intro)
            + f"\n\n[在线图解与说明]({url}) · [独立脚本]({SITE}examples/{name})"
        ))
        add("code", slug + "-run", code)
        if slug == "observe":
            notes += f"\n\n[把上方四行输出粘进读写对照图]({SITE}linux/observe/#measurements)，内容只在本机解析。"
        add("markdown", slug + "-notes", notebook_links(slug, notes))
    notebook = {
        "cells": cells, "nbformat": 4, "nbformat_minor": 5,
        "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                     "language_info": {"name": "python"}},
    }
    assets[NOTEBOOK] = (json.dumps(notebook, ensure_ascii=False, indent=1) + "\n").encode()
    guide = ("Linux 存储栈 · 九个小实验\n\n"
             "在 Linux 或 WSL 2 内解压，用 Python 3.10 或更新版本运行下列任意脚本，"
             "也可以直接打开 linux-io.ipynb。仅需 Python 标准库。\n"
             "推荐在本地 ext4 文件系统运行，预留 32 MiB 临时空间。实验使用独立的临时文件，"
             "结束时自动清理。可选的 fincore、filefrag 或相关统计不可用时会提示或显示 ?。\n"
             "最后一组的结果可直接粘贴到 " + SITE + "linux/observe/#measurements\n\n" +
             "\n\n".join(summary) + "\n")
    # Fixed timestamps, platform and uncompressed bytes keep the bundle reproducible on Linux and Windows.
    data = BytesIO()
    with ZipFile(data, "w") as z:
        for name, content in {"README.txt": guide.encode(), **assets}.items():
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, content)
    assets[ARCHIVE] = data.getvalue()
    return assets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--smoke", action="store_true", help="Also execute the standalone scripts on Linux")
    args = parser.parse_args()
    assets = build()
    for filename, data in assets.items():
        path = OUT / filename
        if args.check or args.smoke:
            if not path.is_file() or path.read_bytes() != data:
                sys.exit(f"Out of date: {filename}. Run python scripts/linux_labs.py")
        else:
            path.write_bytes(data)
    print(f"Linux assets OK ({len(assets) - 2} scripts, notebook, archive)")
    if args.smoke:
        if sys.platform != "linux":
            sys.exit("Run --smoke on Linux.")
        for name in assets:
            if not name.endswith(".py"):
                continue
            result = subprocess.run([sys.executable, "-I", str(OUT / name)], check=True,
                                    timeout=30, capture_output=True, text=True, encoding="utf-8")
            if not result.stdout.strip():
                sys.exit(f"{name}: no result")
            print(f"OK: {name}")


if __name__ == "__main__":
    main()
