---
title: 只取数组的一行，为什么要先读完整个文件？
description: 从只取一行数据的需求理解 NumPy 和 mmap 的关系，再判断哪些操作改变了等待，哪些改变了缓存。
kind: lesson
part: 1
number: 8
minutes: 12
focus_on: where-now
focus_node: mmap
more: 试读同一行数组，再比较直接读取和并发提交
lab:
  terms: O_DIRECT 直接IO 直接读 异步 对齐 preadv
  file: 08-direct.py
  label: 直接 I/O 与并发
  question: 关闭 Python 缓冲等于绕过页缓存吗？
trace:
  name: 缓存选择与完成方式
  views:
  - id: cache
    label: 数据放哪里
    title: 固定一个线程，只改变缓存路径
    actors: [应用, 文件系统, 页缓存, 块设备]
    steps:
    - [0, 1, ctl, 普通 preadv, 应用指定偏移和接收缓冲。裸 fd 没有 Python 文件对象的预取层。]
    - [1, 2, ctl, 查找文件缓存, 本例刚刚写完这些页，假设数据仍然驻留并有效。]
    - [2, 0, data, 复制到接收缓冲, 普通读复用现有内存数据，不用重新向设备取这段内容。]
    - [0, 1, ctl, 改用 O_DIRECT, 先关闭普通读者，再用直接 I/O 标志打开已同步的同一文件。]
    - [1, 3, ctl, 准备设备请求, 假定支持直接路径并满足对齐要求。文件系统仍需要解析文件块的映射。]
    - [3, 0, data, 交回这段数据, 通常尝试向用户提供的缓冲传输文件内容。驱动或硬件仍可能使用额外中间缓冲。]
    - [1, 0, ok, 返回读取长度, 两次调用都可以阻塞当前线程。绕过页缓存不代表已经采用异步接口。]
  - id: queue
    label: 何时等结果
    title: 并发提交两个独立的读取任务
    actors: [应用, 提交队列, 内核, 完成队列]
    steps:
    - [0, 1, ctl, 登记 A 和缓冲区, 用不同标识对应每个请求，缓冲区要一直有效到操作完成。]
    - [0, 1, ctl, 再登记 B, A 和 B 可独立执行，提交前不需要先等待 A 的读取结果。]
    - [1, 2, ctl, 内核取得请求, 可批量提交，某些任务还可能由工作线程执行。]
    - [2, 3, ok, B 先完成, 假设 B 命中页缓存而 A 需要等待设备。完成次序不保证和提交次序一致。]
    - [3, 0, ok, 取回 B 的结果, 通过标识找回对应的任务和缓冲，检查错误及短读。]
    - [2, 3, ok, A 稍后完成, 本例的 A 等到了设备数据，内核把结果写入完成队列。]
    - [3, 0, ok, 处理 A 的结果, 两个完成事件分开处理。缓存路径、并发方式和持久化策略可以分别选择。]
---

# 只取数组的一行，为什么要先读完整个文件？

还是画第 30 轮的结果。原来每轮只记一个损失值，读完整个 `metrics.csv` 也很轻松。现在你还保存了每轮对每个样本的预测值。每轮一行，每列一个样本，整张数值表有几十个 GB。

画图只需要第 30 行。为了拿这一行，值得先把整张表装进 Python 吗？

## 先解决「第 30 行在哪儿」 { #row-location }

普通 CSV 里的数字有长有短。没有额外索引时，你往往需要从头找换行符，才知道第 30 行从哪里开始。

换成每行列数相同、每个数固定占 4 字节、逐行存放的数值数组，就能算出来。为了方便手算，假设缩小到每行只有 1,000 个数。跳过前 29 行，就是从数据区起点向后数 `29 × 1,000 × 4` 字节。

这一步靠的是**数据怎么排**。知道了位置，普通的定点读取也能只取一行。

## 再决定「想怎样拿到这一行」 { #array-access }

如果你更愿意写 `scores[29]`，可以让 Linux 把文件的一段对应到程序可以访问的一段内存。程序访问到哪里，系统再按需准备那里的数据。这种机制叫**文件映射**，接口名是 `mmap`。

在 Python 里，我们常用 NumPy 处理数组。它知道数组的形状和每个数占多大，能把行号换算成字节位置。NumPy 把底层用文件映射取数据的这种数组叫作 `memmap`。看到这两个名字时，可以把它们放在同一次读取里理解。

比如，把这张表保存为 NumPy 自己的 `.npy` 文件。用常见的缩写 `np` 代表 NumPy，`scores = np.load(path, mmap_mode="r")` 就能把它作为只读映射打开。NumPy 读文件头，弄清怎么解释数字。你计算 `scores[29].mean()` 时，才用到这一行的值。Linux 可能直接复用内存中的内容，也可能去设备读取，并顺便多取附近的内容。

> 数组下标决定要哪段数据，文件映射决定程序怎样访问它，页缓存决定这次是否还需要向下取数。

??? question "改成映射以后，如果每轮仍然遍历全表，能省掉所有磁盘读取吗？"
    不能。遍历全表仍要访问全部内容。映射让你不用事先为整张表准备一份独立的数组副本。实际要从设备取多少，还得看访问顺序和缓存。

还想知道 Python 怎样直接使用文件映射，可以回看[第 3 篇的同一份数据、两种读法](cache.md#mapping)。只想弄清程序为什么慢，下一篇就能用上刚才的判断。

<div data-linux-more></div>

先用一份小数组把两种读法对起来。如果问题是重复缓存，或每次计算都要等下一批数据，再看后面的缓存路径与等待方式。

## 用一张小表看清数组和文件的关系 { #array-demo }

如果已经用过 NumPy，可以跑下面这段。它只在临时目录写入一个小数组。没有安装 NumPy 也可以直接看注释里的结果。这里选 30 行、4 列，为了让数字方便核对。

```python
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np

with TemporaryDirectory() as folder:
    path = Path(folder) / "scores.npy"
    np.save(path, np.arange(120, dtype=np.float32).reshape(30, 4))

    ordinary = np.load(path)
    mapped = np.load(path, mmap_mode="r")
    print(type(ordinary).__name__, type(mapped).__name__)  # ndarray memmap
    print(ordinary[29].tolist())  # [116.0, 117.0, 118.0, 119.0]
    print(mapped[29].tolist())    # [116.0, 117.0, 118.0, 119.0]
    print(mapped[29].mean())      # 117.5
    del mapped
```

`ordinary` 在加载时把数值数据读进普通数组。`mapped` 可以通过文件映射访问数据。第 30 行在数值区内的偏移是 29 × 4 × 4 = 464 字节。`.npy` 前面还有文件头，所以这个数字不能直接当成整个文件的起始偏移。NumPy 会把这一层也处理好。

这段代码用来对照语义，不适合测速。同一个小文件刚刚写过，再用普通方式完整读了一次，很可能已经在页缓存里。切片、类型转换和计算是否产生额外副本，还取决于你接下来做的操作。

## 三个可以独立选择的维度 { #axes }

刚才换的是应用使用文件的方式。如果再往下看，还有几个可以彼此独立调整的选择。保留还是绕过内核缓存，提交后要不要立刻等结果，写成功要满足怎样的恢复条件，分别解决不同的问题。

| 设计问题 | 典型选项 | 主要影响 |
| --- | --- | --- |
| 数据经过哪一层缓存？ | 普通缓冲 I/O、`O_DIRECT` | 缓存复用与复制、内存占用 |
| 提交之后谁等待？ | 阻塞调用、线程池、`io_uring` | 并行度、调度与等待方式 |
| 什么时候算持久化完成？ | 普通写、`O_DSYNC`、`fsync` | 返回成功时具备的崩溃保证 |

Python 的 `open(path, "rb", buffering=0)` 去掉的是 Python 自己的二进制缓冲。内核路径仍然可以经过页缓存。`async def` 只定义协程，若直接在里面执行阻塞式 `read()`，事件循环仍可能被占住。

## 直接 I/O 省下了什么 { #direct }

想象一个数据库已经维护了自己的 32 GiB 缓冲池，还对页的淘汰次序有严格要求。相同内容若又在内核页缓存保留一份，会占用额外内存。Linux 的 `O_DIRECT` 让应用尝试绕过普通页缓存传输文件数据，把更多缓冲策略交给应用。

代价是缓冲区地址、文件偏移和长度可能都要满足对齐条件。要求因内核、文件系统和设备而异。支持的系统可以用 `statx` 的 `STATX_DIOALIGN` 查询相关限制。未对齐时有的路径报错，有的回退到缓冲 I/O。混用同一区间的直接 I/O、映射和普通读写也可能付出额外的一致性成本。

设备仍然可能有自己的易失性缓存。`O_DIRECT` 和“断电后保留”是不同承诺。需要同步写入语义时仍应选择相应的同步操作或标志。

<div data-linux-trace></div>

## 动手验证 · 给两条读路径同一个缓冲区 { #lab }

先写入并同步一份 1 MiB 文件，再用相同的缓冲、长度和偏移各读两遍。实验只改变一个条件，打开文件时是否请求直接读取。

**为什么下面又出现了 `mmap`？** 看它的第一个参数。第 3 篇传入的是一个打开的文件，目的是通过映射访问文件内容。这里传入 `-1`，只想申请一段起始地址通常按页对齐的内存，便于设备传输。它没有绑定到被测文件。两条路径上真正发起读取的都是 `os.preadv`，它会把数据填进这块内存。

刻意不驱逐刚写的文件页。这样普通读有机会直接命中，便于和 `O_DIRECT` 比较。先完成所有普通读取并关掉描述符，再打开直接读路径。两边都只读取已经写完、不再变化的文件。

<div data-linux-download></div>

```python
import mmap
import os
import tempfile
from pathlib import Path

def charged():
    try:
        lines = Path("/proc/self/io").read_text().splitlines()
        return int(dict(s.split(":") for s in lines)["read_bytes"])
    except (OSError, KeyError):
        return None

size = 1024**2
payload = b"z" * size
with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as folder:
    path = Path(folder) / "features.bin"
    with path.open("wb") as f:
        f.write(payload)
        f.flush()
        os.fsync(f.fileno())
    with mmap.mmap(-1, size) as buf:
        for flag in (0, getattr(os, "O_DIRECT", None)):
            if flag is None:
                print("当前 Python 没有 O_DIRECT")
                break
            label = "普通读" if flag == 0 else "尝试直接读"
            try:
                fd = os.open(path, os.O_RDONLY | flag)
                try:
                    for i in (1, 2):
                        start = charged()
                        n = os.preadv(fd, [buf], 0)
                        end = charged()
                        if n != size or buf[:] != payload:
                            raise ValueError("短读或内容不一致")
                        delta = end - start if None not in (start, end) else "?"
                        print(label, i, "收到", n, "存储读取", delta)
                finally:
                    os.close(fd)
            except OSError as error:
                if not flag:
                    raise
                print("直接读未成功", error)
```

一次 WSL 2、ext4 实测得到以下结果。

```text
普通读 1 收到 1048576 存储读取 0
普通读 2 收到 1048576 存储读取 0
尝试直接读 1 收到 1048576 存储读取 1048576
尝试直接读 2 收到 1048576 存储读取 1048576
```

四次内容都相同。普通读同样没有 Python 的文件缓冲，进程新增的存储读取却为 0。直接读的两遍各增加 1 MiB，符合没有复用 Linux 文件页缓存的预期。这不能判断设备是否命中自己的缓存，也不代表直接读在所有工作负载中更快。

**换一个变量。** 只把 `size` 改为 `4 * 1024**2`，再比较每次返回和存储读取的字节。若需要测速，应把逐字节结果核对、缓冲分配和采样时间移出测量区间。这段代码只验证路径。

### 我的机器没有出现这个差别 { #alignment }

- `Invalid argument` 可能说明当前文件系统不接受该模式，或地址、长度、偏移不符合要求。按页对齐只是常见情况下的实用起点，不能代替查询该文件的约束。
- 若两组读都增加了存储读取，普通读期间可能发生了回收，或者文件系统的缓存行为不同。先跑[页缓存实验](cache.md#lab)观察驻留情况。
- 若两组都为 0，先查临时目录所在文件系统和计数器支持。某些环境下直接 I/O 可能退化。缺少 `/proc/self/io` 时脚本打印 `?`，不能把缺测当成 0。

## 从串行读取变成有限并发 { #concurrency }

假设每个请求的往返时间为 2 ms。串行地发一个、等一个，一秒最多约 500 个。如果系统能同时处理多个请求，且平均时间仍是 2 ms，平均 8 个在途请求对应约 4000 个完成每秒。这是理想的并发收益，真实结果还受设备、内存带宽和 CPU 约束。

下面用线程池做一个可运行的读法示例。每个任务独立打开文件，以免共享偏移。临时文件刚写入，数据很可能都在缓存中，这段代码展示的是任务组织方式，不能拿输出当 SSD 跑分。

```python
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

def read_head(path):
    with path.open("rb") as f:
        return len(f.read(4096))

with TemporaryDirectory() as folder:
    paths = [Path(folder) / f"{i}.bin" for i in range(16)]
    for p in paths:
        p.write_bytes(b"x" * 4096)
    with ThreadPoolExecutor(max_workers=4) as pool:
        print(sum(pool.map(read_head, paths)))  # 65536
```

四个工作线程只说明同时运行的任务数有上界。读请求可能在缓存命中，也可能拆分成多个设备请求，因此线程数不等于设备队列深度。涉及百万个文件时还需要限制已提交但未消费的任务数量，避免队列本身耗尽内存。

## io_uring 把提交和完成拆开 { #uring }

<figure class="flow">
  <ol>
    <li><strong>准备请求</strong><span>SQE</span></li>
    <li><strong>提交队列</strong><span>SQ</span></li>
    <li><strong>内核执行</strong><span>可能立即完成</span></li>
    <li><strong>完成队列</strong><span>CQE</span></li>
  </ol>
  <figcaption>应用可以先提交一批，再按完成事件处理结果。</figcaption>
</figure>

`io_uring` 让用户空间与内核共享队列。应用准备提交项（SQE），其中描述文件、缓冲区、操作和自定义标识。内核在完成队列中写入完成项（CQE），其中有结果或错误。应用可以按标识把完成项匹配回原请求。多个操作的完成顺序可能和提交顺序不同。

这种接口能批量提交、减少部分系统调用开销，也能让读取和计算重叠。某些操作会由工作线程执行。应用必须保证相关缓冲区在完成前仍然有效，还要单独处理短读和错误。它不保证每一种文件访问都会比普通读快。

## 对数据加载器的第一轮改造 { #loader }

先测 `next(iterator)` 的等待时间，再区分“等数据”和“解压、转换、拼接”。试验 1、2、4、8 个读取任务，记录每秒样本、P99 批次等待、CPU 和常驻内存。若吞吐停在 4 个任务，8 个任务只带来更长的排队和更高的内存峰值，保留 4 个更合理。

若每个准备好的批次占 128 MiB，8 个工作者各预取 2 批，仅队列内容就可能达到 2 GiB。还要算上正在使用的批次、临时解压缓冲和进程自身内存。

??? question "把每个 4 KiB 请求都改成同步持久化写，增加线程一定能恢复吞吐吗？"
    不能保证。并发可以掩盖一些等待，但同步边界、设备刷新和文件系统事务可能形成共享瓶颈。先明确哪些记录允许合并提交，再测并发。

## 参考资料 { #sources }

- [NumPy load](https://numpy.org/doc/stable/reference/generated/numpy.load.html) 和 [NumPy memmap](https://numpy.org/doc/stable/reference/generated/numpy.memmap.html) 说明如何按需访问数值数组，以及它和 Python 文件映射的关系。
- [open(2) 的 O_DIRECT 说明](https://man7.org/linux/man-pages/man2/open.2.html)和 [statx(2)](https://man7.org/linux/man-pages/man2/statx.2.html)给出直接 I/O 的约束。
- [io_uring(7)](https://man7.org/linux/man-pages/man7/io_uring.7.html)介绍两类队列与完成结果。
- [Python asyncio.to_thread](https://docs.python.org/3/library/asyncio-task.html#asyncio.to_thread)给出在协程中隔离阻塞 I/O 的一个方法。

- [Python os.preadv](https://docs.python.org/3/library/os.html#os.preadv)说明如何用显式偏移把数据放进可写缓冲。
- [Linux 文件 I/O 实现](https://docs.kernel.org/filesystems/iomap/operations.html)介绍普通缓冲读写与直接 I/O 的不同处理。
