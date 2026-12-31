---
title: 训练变慢了，我该先查哪一步？
description: 用同一份数据的两次读取练习推理，分清应用拿到的字节、设备做的工作和程序真正等待的部分。
kind: lesson
part: 1
number: 9
minutes: 15
focus_on: where-now
more: 对照三层计数，用自己的实验结果排查
lab:
  terms: read_bytes write_bytes 设备计数 读写对照 进程 磁盘 实测
  file: 09-correlate.py
  label: 全路径对照
  question: 从写入到复读，设备在哪一段真正忙起来？
trace:
  name: 四个时间窗怎么解释
  views:
  - id: writes
    label: 写入与同步
    title: 本次 8 MiB 文件的写入记录
    actors: [Python, 页缓存, 文件系统, 块设备]
    steps:
    - [0, 1, data, 写入并 flush, 大块数据可能绕过 Python 缓冲的暂存，仍可进入 Linux 页缓存。]
    - [1, 0, ok, 返回 8 MiB, 样本的进程 write_bytes 已增加，设备统计在这个窗口没有增加写完成。]
    - [0, 2, ctl, 请求文件同步, 从这里开始统计第二个时间窗。应用没有再写入新数据。]
    - [2, 3, data, 提交写回与日志, 样本显示设备多了 16496 个写扇区。超出文件大小的部分无法仅凭这些统计精确归因。]
    - [3, 2, ok, 报告完成, 这些写完成可能包括不同类型的工作。设备缓存刷新另有计数。]
    - [2, 0, ok, fsync 成功, 本例中等待主要落在同步窗口。另一次运行时，后台写回可能在更早的窗口出现。]
  - id: reads
    label: 首读与复读
    title: 两遍使用同一个接收缓冲
    actors: [Python, 页缓存, 存储栈]
    steps:
    - [0, 1, ctl, 首读 8 MiB, 此前已请求回收这个文件的数据页。本例假设内核接受了建议。]
    - [1, 2, ctl, 缓存缺失，发出读, 块层可拆成多笔设备请求。样本记录了七笔读完成。]
    - [2, 1, data, 填入缓存, 样本中设备读量与进程存储读取的增量一致。并发负载下二者未必相同。]
    - [1, 0, data, 交还第一次读取, 应用拿到 8 MiB，计时结束后再核对字节。]
    - [0, 1, ctl, 回到文件开头, 第二遍取相同范围。读者复用同一块用户缓冲，缓存仍在内核。]
    - [1, 0, ok, 再次拿到 8 MiB, 本次两个下层读计数都没有增加。不能用这次热读给磁盘的物理带宽打分。]
---

# 训练变慢了，我该先查哪一步？

训练程序觉得慢，画图程序也觉得慢。同事建议换一块更快的盘。先把问题缩小一点。这段时间里，程序到底有没有在等磁盘？

## 先把两次读取放在一起 { #two-passes }

把读文件和解析表格分开，只读字节。下面是本篇实验里的一组真实记录。为了便于观察，实验用一个 8 MiB 的本地文件。先请系统尽量移走它的缓存，再对同一段内容连续读两次。

| 同一份文件 | 程序读到 | 观察到的设备读请求 |
| --- | --- | --- |
| 第一次 | 8 MiB | 7 次 |
| 紧接着再读 | 8 MiB | 0 次 |

程序两次拿到同样多的数据，第二次却没有观察到新的设备读取。这正符合 Linux 在内存里复用文件内容的解释。这个计数覆盖的是整个设备，具体次数会变，不需要记住 7。

如果第二次画图依然很慢，哪怕磁盘再快，也很难帮到那次没有读盘的过程。更值得做的实验是保持输入不变，分别计时读取、解析和绘图。

## 把最初的三个问题带回自己的程序 { #carry-over }

1. **哪份文件的哪一段？** 是同一天的同一版数据吗？只想画一行，程序实际扫描了多少？
2. **数据在哪里？** 这次要向设备取，还是能重用内存里的内容？拿到字节以后，还要把它们变成什么？
3. **返回保证了什么？** 计时停在 Python 接收数据时，还是等到系统确认保存以后？比较的两段程序等到的是同一步吗？

> 先说出一个能解释现象的原因，再设计一次只改变一个条件的对照。决定要用什么工具，可以放到最后。

??? question "一个新库说写文件快了十倍。你最想先问什么？"
    在文件、数据量和环境相同的前提下，问它何时停表。一个版本把数据交给内存便返回，另一个还要等待同步。如果需要相同的恢复保证，就让两个版本都等到同样的边界，再比较耗时。

以后读到数据库和对象存储，组件的名字会变。这[三个问题](index.md#first-read)仍然管用。比如数据库说写入成功，你就知道要追问，成功时数据留在哪里，主机断电后还能不能恢复。

<div data-linux-more></div>

下面给出这次实验的完整记录与脚本。先认出两次读取，再按需回头看前两个阶段。数字的含义可以随查，不需要记住计数器的名字。

## 先读一组真实记录 { #measurements }

以下来自 Linux 6.6、WSL 2、ext4 上的一次运行，文件在 Linux 的 `/tmp`，背后是虚拟磁盘。点击不同阶段，看应用和设备的数字怎样错开。运行下方实验后，也可以把自己的四行输出粘进图里。

<div data-linux-results></div>

```text
阶段 应用B 进程B 完成请求 扇区 耗时us
write 8388608 8388608 0 0 3153
sync 0 0 10 16496 6221
read1 8388608 8388608 7 16384 3729
read2 8388608 0 0 0 1220
```

这张表中，`write` 和 `sync` 两行观察写方向，`read1` 和 `read2` 两行观察读方向。时间单位是微秒。三层计数覆盖的对象不同，**不能相加，也不应把每行都当成守恒等式**。

1. **写入和 flush。** 应用写完 8 MiB，进程的 `write_bytes` 已增加 8 MiB，设备却还没有写完成。这与数据先进入页缓存、存储写入提前记账相符。
2. **同步。** 应用没有交给文件新字节，设备却完成了 10 个写请求。`16496 × 512` 比 8 MiB 多 56 KiB。文件系统元数据、日志或其他工作都可能贡献这部分流量。计数无法拆清各自的份额。
3. **首读。** 已向内核建议回收文件缓存。应用收到 8 MiB，进程存储读取也增加了 8 MiB，设备读增加了 16384 个统计扇区。读设备内容、填充缓存再交给用户的解释符合这组证据。
4. **复读。** 应用仍拿到 8 MiB，另外两层没有新增读取。约 1.22 ms 的时间还包括系统调用和内存复制。把 8 MiB 除以这个时间衡量的是本次热读的有效吞吐。

## 动手验证 · 对同一个文件采四个时间窗 { #lab }

只用 Python 标准库。脚本写入 8 MiB 数据，分配可复用的读取缓冲。`write` 包含 Python 写入和刷新，`sync` 只对同一个 fd 调用 `fsync`，两次读都从偏移 0 开始。每次读完都在计时结束后核对内容，避免把比较时间算到文件读取上。

<div data-linux-download></div>

```python
import os
import tempfile
from pathlib import Path
from time import perf_counter_ns

def sample(reading):
    try:
        lines = Path("/proc/self/io").read_text().splitlines()
        key = "read_bytes" if reading else "write_bytes"
        process = int(dict(s.split(":") for s in lines)[key])
    except (KeyError, OSError):
        process = None
    try:
        stats = stat_file.read_text().split()
        pos = 0 if reading else 4
        requests, sectors = int(stats[pos]), int(stats[pos + 2])
    except (OSError, IndexError):
        requests = sectors = None
    return process, requests, sectors

def measure(name, operation):
    reading = name.startswith("read")
    before = sample(reading)
    start = perf_counter_ns()
    app = operation()
    us = (perf_counter_ns() - start) // 1000
    after = sample(reading)
    diff = [b - a if None not in (a, b) and b >= a else "?"
            for a, b in zip(before, after)]
    print(name, app, *diff, us)

size = 8 * 1024**2
payload = b"x" * size
with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as folder:
    path = Path(folder) / "features.bin"
    with path.open("w+b") as f:
        fd = f.fileno()
        dev = os.fstat(fd).st_dev
        stat_file = Path(f"/sys/dev/block/{os.major(dev)}:{os.minor(dev)}/stat")

        def write_data():
            n = f.write(payload)
            f.flush()
            if n != size:
                raise IOError("短写")
            return n

        def sync_data():
            os.fsync(fd)
            return 0

        buf = bytearray(size)

        def read_data():
            f.seek(0)
            n = f.readinto(buf)
            if n != size:
                raise IOError("短读")
            return n

        print("阶段 应用B 进程B 完成请求 扇区 耗时us")
        measure("write", write_data)
        measure("sync", sync_data)
        try:
            os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
        except (AttributeError, OSError):
            pass  # 首读也可能命中
        for label in ("read1", "read2"):
            measure(label, read_data)
            if buf != payload:
                raise ValueError("内容发生变化")
```

输出的前两列数字来自应用和当前进程，后两列 I/O 计数来自 `st_dev` 对应的整个统计节点。没有权限或找不到节点时用 `?` 占位。两个计数器只能先后采样，所以时间窗接近但并非严格同步。设备统计覆盖的范围也比代码内部计时略宽。

**换一个变量。** 在首次运行后，注释掉建议回收的整个 `try … except` 代码块，保留文件同步。再运行一次，把输出放回[读写对照图](#measurements)。首读的进程读取是否也接近 0？如果没有，先看[文件实际驻留](cache.md#lab)再作判断。

### 数字对不上时，从哪里查 { #mismatch }

| 看到的结果 | 先验证什么 |
| --- | --- |
| 首读、复读的进程读取都为 0 | 临时目录是否是内存文件系统，回收建议是否生效 |
| 进程读为 0，设备读仍增加 | 其他进程、其他挂载使用相同设备，或前一阶段仍有在途 I/O |
| 写阶段已经有大量写完成 | 写回可能早已启动，可能有同步挂载、内存压力或其他写者 |
| `sync` 耗时明显，新增写扇区很少 | 是否在等已有写回、日志提交、缓存刷新或排队 |
| 进程有读，设备却是 `?` | 查看 `findmnt -T /tmp`，确认是否是容器视图、网络或虚拟文件系统 |

<div data-linux-trace></div>

## 以同一时间窗看三层指标 { #layers }

让程序每隔几秒打印一次取批耗时、训练耗时和样本数。使用单调时钟计持续时间，另记一个便于和监控对齐的时间戳。若涉及异步 GPU 操作，应使用框架的事件或正确的同步边界，避免把异步提交时间误当作完整计算时间。

在另一个终端使用下面的只读命令。`pidstat` 和 `iostat` 常由 `sysstat` 提供。如果环境没有这两个工具，先用 `/proc` 和 `vmstat`，仍然能建立初步证据。

```bash
findmnt -T . -o TARGET,SOURCE,FSTYPE
vmstat 1 6
iostat -y -xz 1 5
cat /proc/pressure/io
```

`vmstat` 第一行通常是启动以来的平均值，后面才是相邻采样间隔。`iostat -y` 会跳过启动以来的第一份报告。`/proc/pressure/io` 若存在，`some` 和 `full` 分别描述部分任务或全部非空闲任务因 I/O 受阻的时间比例，不能单独定位到哪一块盘。

## 先区分应用字节和设备字节 { #process }

从 `ps` 或自己的训练程序获得 PID 后，把示意编号替换为真实值。多进程数据加载器常把读文件的工作交给子进程，别只盯着父进程。

```bash
pid=12345
cat "/proc/$pid/io"
pidstat -d -u -p "$pid" 1 5
```

| 字段 | 近似含义 | 如何比较 |
| --- | --- | --- |
| `rchar` | 成功的读类调用返回的字节，可能来自缓存、管道等 | 取两次采样差值 |
| `read_bytes` | 该进程促使从存储层获取的字节，块设备支持较好 | 与逻辑读取量并排看 |
| `wchar` | 程序交给写类调用的字节 | 不代表已经持久化 |
| `write_bytes` | 内核归到该进程的存储写入量 | 可能先计入，实际回写发生在稍后 |

例如 5 秒内 `rchar` 增加 2 GiB、`read_bytes` 只增加 32 MiB。若此进程专门读本地文件，且没有大量管道或映射访问，这支持缓存命中的假设。不能直接把两者的比值当成严格缓存命中率，预读、页对齐和其他 I/O 路径都会改变分母分子。

## 读懂 iostat 的一行 { #iostat }

下面为教学构造的同一设备、同一采样窗口的数字，假设只有读请求。

```text
Device      r/s    rkB/s   r_await  aqu-sz   %util
nvme0n1    4000   256000      2.00    8.00   96.00
```

- `256000 / 4000 = 64`，平均请求约为 64 KiB。带宽约 250 MiB/s。
- `r_await` 包括设备处理与排队，单位为毫秒。`4000 × 0.002 = 8`，与平均在途量 `aqu-sz` 一致。这个交叉检查要求同一层、同一请求类型和相对稳定的时间窗。
- `%util` 接近 100 表示几乎一直有 I/O。对能并行处理许多请求的 NVMe 或阵列，仅凭这个值无法判断已经跑满。
- 平均 2 ms 不排除少数请求等待 80 ms。应用尾部停顿需要分位数或逐批跟踪来解释。

## 用对照实验排除其他原因 { #tests }

| 同时看到的现象 | 下一步只改一个变量 |
| --- | --- |
| 设备读取少，CPU 很忙，取批仍慢 | 用已经解码的样本重跑，检查解码和变换成本 |
| 分区在网络上，本机磁盘空闲 | 将同一小批数据暂存到本地，比较请求耗时 |
| 预取线程越多，交换越活跃 | 减半预取深度，观察缺页与吞吐 |
| 提高并发后带宽不涨、等待升高 | 降低并发，比较 P99 和有效样本吞吐 |
| 数十万小文件，主设备吞吐不高 | 合并成少量分片，比较打开次数与元数据等待 |

把“一批数据的总等待”放回最后的判断。假设一次迭代 100 ms，其中只有 20 ms 是无法与计算重叠的磁盘等待。即便把这 20 ms 完全消除，理论加速也只有 `100 / 80 = 1.25` 倍。若目标是翻倍，下一轮必须同时寻找别的开销。

??? question "读盘带宽几乎没变化，为什么提高并发仍可能有价值？"
    并发可能让读取与当前批次计算重叠，缩短关键路径上的空等。用端到端吞吐与批次间停顿检验这一点。只看设备带宽会漏掉这部分收益。

## 参考资料 { #sources }

- [proc_pid_io(5)](https://man7.org/linux/man-pages/man5/proc_pid_io.5.html)定义进程 I/O 字段及局限。
- [iostat(1)](https://man7.org/linux/man-pages/man1/iostat.1.html)解释请求等待、队列和设备忙碌时间。
- [Linux PSI 文档](https://docs.kernel.org/accounting/psi.html)解释资源压力时间的计算。

- [Linux 块层统计说明](https://docs.kernel.org/block/stat.html)定义读写完成数、扇区和刷新计数。
- [Python 的计时接口](https://docs.python.org/3/library/time.html#time.perf_counter_ns)说明如何测量短时间间隔。
