---
title: 读 8 字节，为什么页缓存多了 4 页？
description: 区分 Python 缓冲、Linux 页缓存和设备缓存。用跨页读取观察预读，再追踪脏页怎样进入写回。
kind: lesson
part: 1
number: 3
minutes: 13
lab:
  terms: 页缓存 缓存命中 预读 fincore read_bytes posix_fadvise
  file: 03-cache.py
  label: 页缓存与预读
  question: 两次跨页取 8 字节，实际读入多少？
trace:
  name: 页缓存的两种工作
  views:
  - id: read
    label: 未命中回填
    title: 目标页缺失，第二次读复用第一次的结果
    actors: [读者, 页缓存, 文件系统, 块设备]
    steps:
    - [0, 1, ctl, 按偏移请求 8 字节, 读者从页边界前两字节开始，请求跨过两页。没有 Python 预取缓冲。]
    - [1, 1, ctl, 查找并准备缺失页, 这里假定相应页都缺失。若另一线程正在填充，可等待现有请求。]
    - [1, 2, ctl, 请求填充内容, 文件系统按文件映射准备读取。相邻页可能随着预读一同被请求。]
    - [2, 3, ctl, 读取对应区段, 图中省略块层的拆分和合并，空洞等无需设备读取的情况另行处理。]
    - [3, 1, data, 把内容填入内存, 箭头表示数据目的地，完成通知仍经驱动与文件系统传回。可用范围被标记就绪。]
    - [1, 0, ok, 仅交回所需字节, 应用只拿到 8 字节。其余数据仍可缓存在内存中。]
    - [0, 1, ctl, 再次请求同一区间, 这里使用 pread 指定相同偏移。普通 read 若不重置位置，会继续往后读。]
    - [1, 0, ok, 从现有缓存返回, 页仍有效且没有被回收时，无须再次为这些字节访问设备。]
  - id: write
    label: 脏页写回
    title: 成功写入和后台写回是两件事
    actors: [写者, 页缓存, 文件系统, 块设备]
    steps:
    - [0, 1, data, 复制修改字节, 图按职责简化。写入经过 VFS 和文件系统，部分覆盖有时要先取得旧内容。]
    - [1, 1, ctl, 标记需要写回, 后端内容有待更新。此时若继续改同一页，若干修改有机会合并。]
    - [1, 0, ok, 缓冲写可以返回, 样例没有同步写标志。成功返回并不意味着已经执行设备持久化请求。]
    - [2, 1, ctl, 挑选待写范围, 后台任务或同步请求触发写回。读取这些页的任务可能仍可使用缓存。]
    - [2, 3, data, 按映射提交待写数据, 文件系统组织内存范围和设备地址交给下层。写回进行中可发生新的修改。]
    - [3, 2, ok, 报告这批 I/O 完成, 普通写完成与掉电保护的边界可能不同。写回错误还需要向同步调用等路径传播。]
    - [2, 1, ctl, 结束本次写回, 成功且没有后续修改时，相关页可以成为干净缓存。若又被写脏，仍需后续处理。]
---

# 读 8 字节，为什么页缓存多了 4 页？

同一段 `pandas.read_csv()`，第一次跑了 12 秒，第二次只用了 7 秒。你关掉 notebook，又启动一次，仍然接近 7 秒。一个合理的猜测是，**缓存活在 Python 进程之外**。但仅凭耗时还不能确定是哪一层缓存。

## 页缓存放的是什么 { #cache }

对本地普通文件，Linux 可以把一部分文件内容保留在内存里，按文件和文件中的偏移范围来找。你可以先把它想成全机共享、由内核管理的字典，键近似于 `(文件对象, 页索引)`，值是相应字节。实际内核可以用包含多个页的 folio 管理缓存，并处理并发和回收。

用 Python 字典打比方有一个容易误解的地方。缓存跟随内核里的文件映射，普通文件可近似理解成 `(同一个 inode 的映射, 页索引)`。两次 `open()` 得到不同的 Python 对象，仍可命中同一份内核数据。反过来，新文件替换了同一路径以后，新旧读者可能已经不共享这份缓存。

## 一次跨页读取 { #boundary }

假设页大小为 4096 字节，想从偏移 4094 取 8 字节。第一段只剩下 4094 和 4095 两个位置，另外 6 字节落入下一页。正好够一个 64 位浮点数，却至少涉及两个普通页的范围。

<div data-page-range></div>

非空范围的第一页是 `offset // page_size`，最后一页是 `(offset + length - 1) // page_size`。减 1 是为了避免把恰好结束在页边界的请求算到下一页。页大小用 `os.sysconf("SC_PAGE_SIZE")` 获取。

### 请求从哪条路返回 { #fill }

把“有没有页”和“页里的目标数据是否有效”分开。另一个线程可能已为同一页发起读取，当前读者可以等待它完成。若目标范围已经就绪，直接把需要的字节交给应用即可。若缺少内容，读路径需和文件系统配合填充。

<div data-linux-trace></div>

## 动手验证 · 同一个偏移读两遍 { #lab }

准备 8 MiB 普通文件并完成文件同步。只对自己的文件提出 `POSIX_FADV_DONTNEED` 建议，再从一个页边界前两字节开始，连续两次读取同一段。这个建议不保证回收成功。实验不清除系统缓存。

如果有 `fincore`，脚本还能观察这份文件当前有多少页驻留在内存。计数采样放在目标读操作的前后，查询驻留情况在计数窗口之外。未安装工具或环境没有相应统计时，用 `?` 标出缺失项。

<div data-linux-download></div>

```python
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

def resident(path):
    if not shutil.which("fincore"):
        return "?"
    cmd = ["fincore", "-n", "-o", "PAGES", str(path)]
    run = subprocess.run(cmd, capture_output=True, text=True)
    return run.stdout.strip() if run.returncode == 0 else "?"

def disk_read():
    try:
        fields = dict(s.split(":") for s in Path("/proc/self/io").read_text().splitlines())
        return int(fields["read_bytes"])
    except (OSError, KeyError):
        return None

page = os.sysconf("SC_PAGE_SIZE")
print("页大小", page)
with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as d:
    path = Path(d) / "features.bin"
    with path.open("w+b") as f:
        f.write(b"x" * (8 * 1024**2))
        f.flush()
        fd = f.fileno()
        os.fsync(fd)
        print("刚写完的驻留页", resident(path))
        try:
            os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
        except (AttributeError, OSError):
            print("系统未接受回收建议")
        print("建议回收后", resident(path))
        for i in (1, 2):
            before = disk_read()
            data = os.pread(fd, 8, page - 2)
            after = disk_read()
            delta = after - before if None not in (before, after) else "?"
            print(i, "返回", len(data), "存储读取", delta, "驻留页", resident(path))
```

这次 WSL 2、ext4、4 KiB 页的结果如下。

```text
页大小 4096
刚写完的驻留页 2048
建议回收后 0
1 返回 8 存储读取 16384 驻留页 4
2 返回 8 存储读取 0 驻留页 4
```

先算一遍。`8 MiB ÷ 4 KiB = 2048`，文件最初全部驻留。第一次应用只收到 8 字节，需要两页里的部分数据，进程的 `read_bytes` 却增加了 16 KiB，文件里有 4 页驻留。结果与内核额外读入相邻范围相符。仅凭总页数还无法指出是哪 4 页，也不能把 4 页当成所有内核的固定预读窗口。

第二次仍然取 8 字节，存储读取增量为 0。**相同内容、相同请求、驻留未减少、存储读取下降**，比只报两次用时更能支持缓存命中的解释。即使 `read_bytes` 增加，也看不到数据最终来自 SSD 闪存、控制器缓存还是宿主机内存。

**换一个变量。** 把 `page - 2` 改为 `page - 8`。这次请求刚好在页末结束，所需范围缩为一页。如果存储读取量没有变，说明请求覆盖的页数和底层取回的页数可以不同。若两次都为 0，先检查“建议回收后”是否仍有驻留页，以及实验目录是否位于 `tmpfs`。

## 脏页怎样变回干净页 { #writeback }

假设训练循环每秒覆盖同一文件页 50 次。只要中间没有同步边界，内核有机会把多次更新合并到较少的写回中。节省冗余写入的代价是，最近的值可能还没有获得持久化保证。

| 观察时刻 | 内核正在处理什么 | 读者能否读到新内容 |
| --- | --- | --- |
| 干净且有效 | 缓存与已写回内容一致，可在需要时回收 | 可以 |
| 已修改，尚未写回 | 标记需要写回的范围 | 后续普通读可以看到修改 |
| 正在写回 | 对应 I/O 仍在进行，脏标志可能已清 | 可以，具体访问可能等待 |
| 写回期间再次修改 | 同一范围可能重新标脏 | 还需后续写回才能覆盖新修改 |

后台线程会根据脏数据规模、时间和内存压力安排工作，写入过快时进程也可能被限速。`fsync` 则由应用主动要求在返回前满足同步条件。因此一次普通 `write` 变慢，可能是在替早先积累的脏数据等候。

在另一个终端运行 `grep -E '^(Dirty|Writeback):' /proc/meminfo` 可以看全机的大致状态。这两个瞬时值都不单独归某个文件，采样到 0 也不能证明某行训练记录已经持久化。要看数据是在哪个阶段交给设备的，用[四阶段实验](observe.md#lab)更合适。

## 顺序扫描为什么容易占便宜 { #readahead }

读到第 100、101、102 页时，内核可能推测你还要继续读，提前请求后面的页。这叫**预读**。设备在后台准备数据时，CPU 可以解析刚收到的一批 CSV 行。若改成从数百万个位置各抽一条记录，提前加载的相邻内容可能一直用不上。

这给数据科学代码一个可以检验的优化。把随机抽到的索引连同原位置暂存，按文件偏移排序后批量读，再还原抽样顺序。比较总时间和实际读取字节，同时把排序、临时内存与还原顺序的代价也计入。若存储已经很快，排序反而可能更贵。

## mmap 改变了访问方式 { #mapping }

普通 `read()` 会把命中的文件数据从内核缓存复制进应用提供的缓冲区。`mmap` 把文件的一段映射进进程虚拟地址空间。首次访问某个尚未建立对应关系的地址时，会触发**缺页**，由内核安排映射或读取。缺页是正常机制。已有数据只需补建映射时，常见的是次缺页，需要从后端调入时则可能发生主缺页。

```python
import mmap
import struct
import tempfile

with tempfile.TemporaryFile() as f:
    f.write(struct.pack("<4f", 1.0, 2.0, 3.0, 4.0))
    f.flush()
    with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as view:
        print(struct.unpack_from("<f", view, 8)[0])  # 3.0
```

`<f` 指小端序、4 字节浮点数。偏移 8 指向第三个数。`unpack_from` 可以直接使用映射提供的缓冲区，无需先为整个文件创建一个 Python `bytes`。不过 `view[:]` 会复制字节，复杂计算仍可能创建临时数组。

NumPy 的 `memmap` 把这种访问包装为数组视图。对于有 `.npy` 文件头的数据，优先用 `np.load(path, mmap_mode="r")` 让 NumPy 解析形状和类型。将整个文件映射进来并不等于把整个文件常驻在物理内存里。

| 工作负载 | 值得先试的读法 | 要监测的代价 |
| --- | --- | --- |
| 一次完整 CSV 扫描 | 顺序批量读取 | 解析与转换的 CPU 时间 |
| 固定长度特征向量，反复访问局部区域 | 只读映射、按局部性分批 | 缺页与常驻集 |
| 远大于内存的全随机访问 | 按偏移合并、显式批量读 | 设备随机 IOPS 与尾延迟 |

!!! warning "共享映射需要稳定的文件长度"
    另一个进程若直接截断正在映射的文件，访问超出新文件结尾的区域在 Linux 上可能触发 SIGBUS。对于只读模型，发布新文件再切换名字通常比原地截断更容易推理。

## 怎样验证缓存假设 { #evidence }

先把 CSV 解析去掉，只计时顺序读出字节。再固定数据和算法比较完整流程。若第二次逻辑读取量相同、向存储层请求的字节大幅下降，才有更强的证据支持页缓存命中。若两次实际 I/O 都很低，时间却差很多，再检查解释器预热、解压、线程池和其他缓存。

[实验二](../labs/cache.md)只对自己创建的文件给出缓存建议，不需要清空整台机器的缓存。

??? question "一个 60 GiB 的文件能不能映射到只有 16 GiB 内存的电脑里？"
    64 位进程若有足够的虚拟地址空间并满足系统限制，通常可以建立映射。性能取决于实际同时访问的工作集。若每轮都随机触及 60 GiB，16 GiB 内存可能反复淘汰并重新调入页面。

## 参考资料 { #sources }

- [Linux Page Cache](https://docs.kernel.org/mm/page_cache.html)概括普通读取、写入和内存映射的共同缓存。
- [mmap(2)](https://man7.org/linux/man-pages/man2/mmap.2.html)说明共享与私有映射、信号和文件长度的约束。
- [NumPy memmap](https://numpy.org/doc/stable/reference/generated/numpy.memmap.html)说明数组映射模式与偏移单位。

- [内核预读接口](https://docs.kernel.org/core-api/mm-api.html#readahead)与 [VFS 的写回接口](https://docs.kernel.org/filesystems/vfs.html)解释有效页、预读和脏页状态。
- [posix_fadvise(2)](https://man7.org/linux/man-pages/man2/posix_fadvise.2.html)、[fincore(1)](https://man7.org/linux/man-pages/man1/fincore.1.html)和 [proc_pid_io(5)](https://man7.org/linux/man-pages/man5/proc_pid_io.5.html)说明回收建议、驻留计数和进程 I/O 计量。
- [Linux 虚拟内存文档](https://docs.kernel.org/admin-guide/sysctl/vm.html)说明后台写回和写入限速的触发条件。
