---
title: "同一份文件，连读两次"
description: "分别记录逻辑读取、存储层读取和墙钟时间，避免把第二遍的缓存速度当作硬盘速度。"
kind: lesson
part: 4
number: 2
minutes: 9
---

# 同一份文件，连读两次

同一份 32 MiB 文件读两次。我们让程序报告它拿到了多少字节、Linux 把多少存储层读取归给了它，以及每遍花了多少时间。三列放在一起，比单看第二遍更快有解释力。

[下载 cache.py](../examples/cache.py){: download="cache.py" .download } [下载全部实验 Notebook](../examples/storage-labs.ipynb){: download="storage-labs.ipynb" .download }

## 环境与边界 { #env }

需要 Linux、Python 3.9 或更新版本、可读取的 `/proc/self/io`，以及 `/tmp` 中至少 32 MiB 可用空间。先执行 `findmnt -T /tmp -o TARGET,SOURCE,FSTYPE`。若是 tmpfs，文件本身在内存支持的文件系统里，结果不能用来说明本地磁盘的首次读取。

准备阶段先写入随机字节并同步。`POSIX_FADV_DONTNEED` 只对这份文件提出“目前不需要这些缓存页”的建议，不会强制内核一定移除，也不改动机器的全局缓存设置。这里用一次性小文件来减少对其他任务的干扰。

## 一次改变一个条件 { #run }

保存为 `cache.py`，执行 `python3 cache.py`。读取过程重复使用 1 MiB 的 `bytearray`，避免每次循环都重新分配一个大对象。没有 CSV 解码、网络下载或 DataFrame 构造。

```python
import os
import tempfile
import time
from pathlib import Path

def read_bytes():
    data = Path("/proc/self/io").read_text().splitlines()
    return int(dict(row.split(": ") for row in data)["read_bytes"])

def scan(path):
    before = read_bytes()
    start = time.perf_counter()
    received = 0
    buf = bytearray(1024**2)
    with path.open("rb", buffering=0) as src:
        while n := src.readinto(buf):
            received += n
    elapsed = time.perf_counter() - start
    print(received, read_bytes() - before, f"{elapsed * 1000:.2f} ms")

with tempfile.TemporaryDirectory(dir="/tmp") as d:
    p = Path(d) / "samples.bin"
    with p.open("wb") as f:
        for _ in range(32):
            f.write(os.urandom(1024**2))
        f.flush()
        os.fsync(f.fileno())
        os.posix_fadvise(f.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
    scan(p)
    scan(p)
```

## 读三列测量结果 { #numbers }

本次在 WSL 2 的 ext4 临时目录里运行，得到如下两行。最后一列的时间随主机负载变化，建议自己运行数次。

```text
33554432 33554432 17.66 ms
33554432 0 4.91 ms
```

| 指标 | 第一遍 | 第二遍 | 如何解释 |
| --- | --- | --- | --- |
| `received` | 32 MiB | 32 MiB | 两次循环都交付了同样数量的字节 |
| `read_bytes` 增量 | 32 MiB | 0 | 第二次没有新增归到该进程的存储层读取 |
| 用时 | 17.66 ms | 4.91 ms | 第二次仍有复制、循环和调用成本 |

两项字节证据合起来，符合页缓存复用的解释。它不能证明第一遍真的从某个闪存芯片读取。虚拟块设备下面还可能有宿主机缓存，物理设备和远端服务也可能各有缓存。

## 如果第一遍也是 0 { #differences }

首先检查 `/tmp` 的文件系统类型。然后确认 `fsync` 在给出回收建议之前成功返回。某些系统可能忽略建议，也可能没有向进程统计提供预期的字节归属。预读可能让存储层增量比应用实际需要的字节更多。

把 `os.posix_fadvise(...)` 那一行注释掉。新文件刚被写入，内容可能已经在缓存中，因此两次读取都可能基本命中。这一轮能帮助你理解，为什么“刚生成一个大文件，马上读它”的测试常常高估了底层存储速度。

再试着只读取文件前 64 KiB 就退出循环。记得同时把缓冲区减到 64 KiB，否则第一次 `readinto` 已经申请了 1 MiB。观察预读是否让实际新增读取量高于应用消耗量。

??? question "把 32 MiB 除以 4.91 ms，能否宣布我的硬盘能读 6 GiB/s 以上？"
    不能。第二遍存储层增量为零，这个数字描述该程序从缓存取得数据的速度。要测另一层需要不同的负载和证据。

## 参考资料 { #sources }

- [页缓存与 mmap](../linux/cache.md)解释缓存、预读与缺页。
- [posix_fadvise(2)](https://man7.org/linux/man-pages/man2/posix_fadvise.2.html)说明回收建议的生效条件。
- [proc_pid_io(5)](https://man7.org/linux/man-pages/man5/proc_pid_io.5.html)说明 `read_bytes` 的计量边界。
