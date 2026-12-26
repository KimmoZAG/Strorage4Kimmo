---
title: "用 strace 看见 Python 的缓冲"
description: "让三次小写入合成一次系统调用，再改变缓冲设置，观察系统调用序列的变化。"
kind: lesson
part: 4
number: 1
minutes: 8
---

# 用 strace 看见 Python 的缓冲

先猜一下。同一个文件对象连续调用三次 `write()`，每次 6 字节，Linux 会收到三个写请求，还是只有一个？这个实验用 `strace` 观察 Python 进程和内核之间的边界。

[下载 trace.py](../examples/trace.py){: download="trace.py" .download } [下载全部实验 Notebook](../examples/storage-labs.ipynb){: download="storage-labs.ipynb" .download }

## 准备与预测 { #setup }

需要 Linux、Python 3.9 或更新版本。可选工具 `strace` 用来跟踪自己启动的进程。没有它时，程序打印的文件大小仍足以验证缓冲现象。WSL 请优先在 Linux 自己的文件系统上运行。

我们保持三行内容不变，只改变 Python 的缓冲区大小。第一组使用 8192 字节缓冲，第二组使用无缓冲的二进制模式。每组都在 `flush` 前后检查同一路径的文件大小，最后同步一次。

## 运行脚本 { #run }

保存为 `trace.py`。在脚本所在目录执行 `python3 trace.py`。程序会自动清理临时数据。

```python
import os
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as d:
    for size in (8192, 0):
        p = Path(d) / f"metrics-{size}.csv"
        with p.open("wb", buffering=size) as f:
            for line in (b"1,0.8\n", b"2,0.5\n", b"3,0.2\n"):
                f.write(line)
            print(size, "before", p.stat().st_size)
            f.flush()
            print(size, "after", p.stat().st_size)
            os.fsync(f.fileno())
```

## 先读 Python 的输出 { #observe }

在 CPython 3.13、Linux ext4 环境中，这次输出如下。列依次为缓冲设置、观察时刻和文件长度。

```text
8192 before 0
8192 after 18
0 before 18
0 after 18
```

第一组在 Python 看来已经接受了 18 字节，但操作系统查询该路径时，文件长度仍为 0。执行 `flush` 后，路径的长度变成 18。第二组每次调用都直接请求底层写入，因此 `flush` 前已经能看到完整长度。

## 再看系统调用 { #trace }

执行下面几行。跟踪输出写入一个新建的临时日志。`-yy` 尽量把 fd 解析为文件路径，方便分辨真正的目标文件与终端输出。

```bash
log=$(mktemp)
strace -yy -e trace=write,fsync -o "$log" python3 trace.py
grep 'metrics-' "$log"
rm -f -- "$log"
```

下面把临时目录和描述符简写，保留这次跟踪的写入长度与次序。实际 fd 编号由进程当时打开的文件决定。

```text
metrics-8192.csv    write  18 bytes
metrics-8192.csv    fsync   success
metrics-0.csv       write   6 bytes
metrics-0.csv       write   6 bytes
metrics-0.csv       write   6 bytes
metrics-0.csv       fsync   success
```

结果符合小块写入被合并的预期。`strace` 只能证明系统调用的出现，无法证明 18 字节对应磁盘上的一次写入。文件系统元数据、日志、页缓存写回与设备调度都可能改变后续工作量。

## 换一个变量 { #variation }

把 `f.flush()` 放到循环体内的 `f.write(line)` 后面，保留原来的最终刷新。再观察第一组，它应当更接近第二组的系统调用数量。不要用开启 `strace` 时的总时间给两种模式做性能排名，跟踪本身会增加开销。

若 `strace` 提示不允许跟踪，容器或系统可能限制了跟踪权限。可以保留第一部分的文件大小观察，不需要提升权限或修改系统策略。

??? question "取消 Python 缓冲以后，如果整台机器掉电，最后一行一定还在吗？"
    在同步成功以前仍无此保证。无缓冲设置只去掉 Python 的合并层，下面仍有操作系统和设备。新建名字的可靠发布还涉及父目录同步。

## 参考资料 { #sources }

- 回到[从 Python 读写一个文件，到磁盘发生了什么？](../linux/io-path.md)复习路径层次。
- [strace(1)](https://man7.org/linux/man-pages/man1/strace.1.html)给出跟踪范围和描述符显示选项。
