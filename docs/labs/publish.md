---
title: "让保存模型的进程突然退出"
description: "在三个阶段中断子进程，比较直接覆盖与临时文件替换，辨别进程退出与整机掉电。"
kind: lesson
part: 4
number: 3
minutes: 10
---

# 让保存模型的进程突然退出

一份旧模型已经可以加载。新模型刚写完一半，写者突然消失了。下一次训练启动时，读取正式文件名会拿到哪一版？让一个临时子进程在指定位置退出，比凭直觉猜测更清楚。

[下载 publish.py](../examples/publish.py){: download="publish.py" .download } [下载全部实验 Notebook](../examples/storage-labs.ipynb){: download="storage-labs.ipynb" .download }

## 实验只模拟进程退出 { #boundary }

使用 Linux 和 Python 3.9 或更新版本。本实验只在独立临时目录下操作 `latest` 与 `pending`，不终止已经运行的其他程序。子进程主动调用 `os._exit(17)`，绕过 Python 的正常退出清理。父进程保留，负责查看结果。

这次内核、页缓存和虚拟磁盘一直在线。我们观察的是**名字发布前后的可见状态**。不能用这个实验验证掉电保护、文件系统日志恢复或硬盘固件行为。

## 设计三组中断点 { #plan }

| 试验名 | 写入位置 | 退出位置 |
| --- | --- | --- |
| `overwrite` | 正式文件 | 写完 `new-` 并刷新后 |
| `before` | 同目录临时文件 | 写完整并同步，尚未改名 |
| `after` | 同目录临时文件 | 完成原子替换后，尚未同步目录 |

每一组都从相同的 `old-complete` 开始。先想一想，哪一组会让正式名字关联到一个不完整的内容？

## 运行完整脚本 { #run }

保存为 `publish.py`，执行 `python3 publish.py`，或直接在配套 Notebook 中运行整格。不要单独把字符串里的子进程代码粘贴到交互解释器中执行。

```python
import subprocess
import sys
import tempfile
from pathlib import Path

# 这段字符串只交给新建的 Python 子进程执行。
writer = """
import os
import sys
from pathlib import Path

folder, phase = Path(sys.argv[1]), sys.argv[2]
target = folder / "latest"
pending = folder / "pending"
out = target if phase == "overwrite" else pending
with out.open("wb") as f:
    f.write(b"new-")
    f.flush()
    if phase == "overwrite":
        os._exit(17)
    f.write(b"complete")
    f.flush()
    os.fsync(f.fileno())
if phase == "before":
    os._exit(17)
os.replace(pending, target)
os._exit(17)
"""

for phase in ("overwrite", "before", "after"):
    with tempfile.TemporaryDirectory() as d:
        target = Path(d) / "latest"
        target.write_bytes(b"old-complete")
        p = subprocess.run([sys.executable, "-c", writer, d, phase])
        assert p.returncode == 17
        print(phase, target.read_bytes(), (Path(d) / "pending").exists())
```

## 对照三种结果 { #result }

在 ext4 上，打印的三列分别是试验名、从正式路径读到的字节、临时名字是否还存在。

```text
overwrite b'new-' False
before b'old-complete' True
after b'new-complete' False
```

第一组在打开正式路径的瞬间就截断旧文件。即使你稍后打算 `fsync`，在此之前失败仍然会让旧版本消失。第二组把风险留在未发布的临时文件里，读者仍能从正式文件读取完整旧版本。第三组替换名字后，后来打开的读者可以拿到完整新版本。

如果旧模型在写者退出前已经被加载程序打开，`after` 组的同一个旧 fd 仍能继续读取旧 inode。你可以在启动子进程前打开 `target`，保留句柄到子进程结束，再比较该句柄的内容与 `target.read_bytes()`。

## 把演示改回可靠的保存流程 { #production }

演示故意停在目录同步之前。实际发布还需要在替换成功后对父目录调用 `fsync`，检查返回结果并处理写入失败。发生中断留下的临时文件应由能识别活跃写者的清理机制处理。多文件检查点则先写不可变分片，最后一次性切换清单。

若训练允许回到上一轮，还应把前一版作为独立版本保留。原子替换本身不会替你保存可追溯的历史副本。

??? question "看到 after 已经读到完整新值，能否删掉正式程序里的目录同步？"
    不能。这次只让进程退出，内核里的新目录项没有消失。没有经过整机崩溃和恢复，实验无法说明新目录项是否已经持久化。

## 参考资料 { #sources }

- [原子替换与持久化](../linux/durability.md)包含可执行的文件和目录双同步实现。
- [Python os._exit](https://docs.python.org/3/library/os.html#os._exit)说明为什么该调用不会执行正常清理。
- [Linux rename(2)](https://man7.org/linux/man-pages/man2/rename.2.html)说明替换前后的路径与已有描述符。
