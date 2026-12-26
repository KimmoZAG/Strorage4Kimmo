---
title: "绕过缓存和并发提交是两件事"
description: "把 O_DIRECT、同步持久化和 io_uring 放回各自的位置，判断什么时候值得提高并发。"
kind: lesson
part: 1
number: 7
minutes: 6
---

# 绕过缓存和并发提交是两件事

为了让训练更快，你把读取代码改成 `async def`，还设置了 `buffering=0`。结果数据加载还是一卡一卡。要看懂原因，先把三个常被放在一起的决定分开。

## 三个可以独立选择的维度 { #axes }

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

- [open(2) 的 O_DIRECT 说明](https://man7.org/linux/man-pages/man2/open.2.html)和 [statx(2)](https://man7.org/linux/man-pages/man2/statx.2.html)给出直接 I/O 的约束。
- [io_uring(7)](https://man7.org/linux/man-pages/man7/io_uring.7.html)介绍两类队列与完成结果。
- [Python asyncio.to_thread](https://docs.python.org/3/library/asyncio-task.html#asyncio.to_thread)给出在协程中隔离阻塞 I/O 的一个方法。
