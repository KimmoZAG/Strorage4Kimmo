---
title: 文件中的字节怎样变成磁盘上的块？
description: 从文件偏移算出逻辑块，观察 ext4 的延迟分配、空洞和日志，再与 XFS、Btrfs 对照。
kind: lesson
part: 1
number: 5
minutes: 14
lab:
  terms: ext4 延迟分配 filefrag delalloc 稀疏文件 空洞 extent
  file: 05-extents.py
  label: 文件系统与区段
  question: 写完以后，ext4 已经选好块了吗？
trace:
  name: 文件偏移与区段映射
  views:
  - id: lookup
    label: 跨区段读取
    title: 从已分配的块读到一个空洞
    actors: [读者, 页缓存, ext4, 块层]
    steps:
    - [0, 1, ctl, 读偏移 12416, 读取长度 4096，假定缓存未命中。逻辑块 3 还剩 3968 字节。]
    - [1, 2, ctl, 请求数据范围, 读取覆盖逻辑块 3 和 4。文件系统按映射把任务分成两个范围。]
    - [2, 2, ctl, 在区段树中定位, 第一个区段覆盖 0 到 3，对应设备块 100 到 103。逻辑块 4 没有数据映射。]
    - [2, 3, ctl, 请求块 103, 应用只需要块中一部分，底层仍可能请求整块和邻近数据。]
    - [3, 1, data, 返回已有内容, 这里把设备传输和完成通知合成一步。数据就绪后缓存可以复用它。]
    - [2, 1, data, 空洞范围补零, 逻辑块 4 不需要读取存放零的真实数据块。查询映射本身仍可能涉及元数据 I/O。]
    - [1, 0, ok, 返回完整向量, 将前 3968 字节和后 128 个零字节组合，给应用一个连续范围。]
  - id: allocate
    label: 分配与写回
    title: 两个相距 8 MiB 的短写入
    actors: [写者, 页缓存, ext4, 块层]
    steps:
    - [0, 1, data, 写 HEAD 和 TAIL, 写入文件开头和偏移 8 MiB 的位置，中间没有写数据。]
    - [1, 2, ctl, 预留所需空间, ext4 可先记录待分配范围。具体位置尚未确定，但应用已有机会读到新内容。]
    - [0, 0, ctl, 查询当前映射, 应用用 filefrag 查看状态。这里展示观察到 delalloc 的一次运行。]
    - [0, 2, ctl, 调用文件同步, 此时如果仍有脏页，文件系统要完成相关写回并处理必要的元数据。]
    - [2, 2, ctl, 选择具体区段, 在空闲空间中选择磁盘上的位置，建立逻辑块与文件系统块的对应。]
    - [2, 3, data, 提交数据和日志, ext4 常见有序模式中，相关数据和元数据提交有先后约束。图中合并了多次底层操作。]
    - [2, 0, ok, 完成同步再查区段, 收到成功后再观察映射。两段数据之间的空洞没有被强行写满。]
---

# 文件中的字节怎样变成磁盘上的块？

一个 10 GiB 的文件可以几乎不占用数据块，一张刚写入的小表却可能引起多次磁盘写入。这两个现象都和文件系统有关。它要把连续的字节偏移映射到有限的空间里，还要在意外重启后保持这些映射可解释。

## 文件的第 8193 个字节在哪里 { #extent }

从 0 开始计偏移，第 8193 个字节就是偏移 8192。假设文件系统使用 4 KiB 块，它落在文件逻辑块 2 的起点。若每个块都存一个地址，一段很长的连续数据会耗费大量映射信息。

**区段（extent）**用起点和长度描述一段连续映射。下表是一个刻意简化的例子，右侧块号相对于文件系统所在的块设备。更底下还可能有逻辑卷、磁盘阵列和 SSD 的地址转换。

| 文件逻辑块 | 设备块 | 含义 |
| --- | --- | --- |
| 0 到 3 | 100 到 103 | 一个长度为 4 的区段 |
| 4 到 7 | 没有分配 | 文件中间的空洞，读出来是 0 |
| 8 到 9 | 900 到 901 | 后来分配的另一个区段 |

因此偏移 8192 对应设备块 102。若访问偏移 20480，就落在空洞中。系统不需要为了返回零而读取一整块真实的零。

### 让一个样本跨过区段边界 { #addresses }

假设特征文件每个向量有 1024 个 `float32`，占 4096 字节，文件头占 128 字节。按 0 开始编号，第 3 号向量的起点是 `128 + 3 × 4096 = 12416`。用 `divmod(12416, 4096)` 得到 `(3, 128)`。

根据上表，开头 3968 字节在映射到块 103 的范围内。最后 128 字节已经进入文件逻辑块 4，它恰好是空洞，因此读出零。若这是训练数据，零可能是合法特征，也可能意味着构建器根本没有填完这个范围。**文件长度足够无法证明样本都写好了**，还应核对清单或校验值。

<div data-linux-trace></div>

这三个单位常常恰好同样大，含义仍然不同。内存页用于管理缓存，文件系统块用于映射文件空间，设备逻辑块用于向设备寻址。块层统计又约定以 512 字节为一个扇区。碰到 4 KiB 页、4 KiB 文件系统块和 512 字节逻辑扇区的组合，不能把三个编号混在一起用。

## 测一次稀疏文件 { #sparse }

创建文件时，ext4 可以先为待写数据预留空间，把“选具体哪几块”推迟到写回。这给分配器机会把相邻更新排在一起。`filefrag -v` 可以向文件系统查询当前映射。还没选定位置时，可能看到 `delalloc` 和 `unknown_loc`。空洞则是另一种情形，范围虽在文件长度以内，却没有数据块需要写回。

### 动手验证 · 同步前后查两次映射 { #lab }

把 `HEAD` 写在开头，把 `TAIL` 写在 8 MiB 偏移处。猜一猜，逻辑长度、实际分配和一次读取空洞的结果分别是什么。脚本可选用 `filefrag`，没有这个命令也能检查长度、分配和中间内容。这里故意不加会先同步文件的 `-s`。

<div data-linux-download></div>

```python
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

def mapping(path):
    if not shutil.which("filefrag"):
        return "未安装 filefrag"
    result = subprocess.run(["filefrag", "-v", str(path)],
                            env={**os.environ, "LC_ALL": "C"},
                            text=True, capture_output=True)
    if result.returncode:
        return "不支持 filefrag"
    rows = [line for line in result.stdout.splitlines()
            if line.strip().split(":")[0].isdigit()]
    print(*rows, sep="\n")
    return "有 delalloc" if "delalloc" in result.stdout else "未见 delalloc"

with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as folder:
    path = Path(folder) / "features.bin"
    with path.open("w+b") as f:
        f.write(b"HEAD")
        f.seek(8 * 1024**2)
        f.write(b"TAIL")
        f.flush()
        print("同步前", mapping(path))
        os.fsync(f.fileno())
        print("同步后", mapping(path))
        s = path.stat()
        print("逻辑与分配", s.st_size, s.st_blocks * 512)
        print("中间四字节", os.pread(f.fileno(), 4, 1024**2))
        try:
            hole = os.lseek(f.fileno(), 0, os.SEEK_HOLE)
            data = os.lseek(f.fileno(), hole, os.SEEK_DATA)
            print("空洞起点与下一段数据", hole, data)
        except (AttributeError, OSError):
            print("文件系统未报告可定位的空洞")
```

这是一次 WSL 2、ext4 的实测节选。去掉会随运行变化的具体物理块号，保留逻辑范围和标志。`filefrag` 的行在对应的“同步前”“同步后”文字之前打印。

```text
0:       0..   0   unknown_loc,delalloc
1:    2048..2048   last,unknown_loc,delalloc,eof
同步前 有 delalloc
0:       0..   0   已映射 1 块
1:    2048..2048   已映射 1 块
同步后 未见 delalloc
逻辑与分配 8388612 8192
中间四字节 b'\x00\x00\x00\x00'
空洞起点与下一段数据 4096 8388608
```

- 文件末尾是 `8 × 1024² + 4`。`st_size` 统计到最后一个字节，不要求中间都有分配。
- 在本次 4 KiB 块的 ext4 上，头尾各用一个块，`st_blocks × 512` 得到 8192 字节。这是 inode 的分配计量，不能直接当作底层 SSD 的写入量。
- `SEEK_HOLE` 找到偏移 4096，`SEEK_DATA` 跳到 8388608。不同文件系统对空洞的报告精度可以不同，读出零也可能是内容本来就全为零。

**换一个变量。** 把 `8 * 1024**2` 改成 `4096`。头尾现在落在相邻的两个 4 KiB 块，中间不再隔着未分配的整块。文件系统可能把它们放在同一区段，也可能分开。观察逻辑长度缩小了多少、分配字节是否相应缩小。

如果同步前已看到明确位置，可能是后台先写回、挂载策略不同，或文件系统没有使用延迟分配。不要把一次没看到标志当成否定机制的证据。若输出大量连贯的块号，也不能由此推断 SSD 的 NAND 页面彼此相邻。

## 小更新还要做哪些额外工作 { #partial }

假设覆盖一个已经存在的 4 KiB 数据块中的 8 字节。若旧内容没有缓存，文件系统可能先读回其余内容，再合入这 8 字节。若整块都被新数据替代，某些路径可以省下旧数据的读取。如果是新分配的空洞，则应按零处理没有写到的部分，避免把旧用途留下的内容交给读者。

这也是“写了多少应用字节”“分配了多少空间”“设备传输了多少字节”三个问题答案不同的原因。把文件直接复制成连续写出的零，还可能在目的地展开原本的空洞。

## 崩溃后如何避免半套元数据 { #journal }

创建文件可能同时需要分配 inode、更新空闲位图、在目录中加入名字。如果只写完其中两步就断电，文件系统可能一边认为某块空闲，一边又把它交给某个文件使用。

**日志（journal）**先为一组元数据变更留下可识别的事务记录。恢复时可以根据记录和提交状态重放已提交的修改。把修改最终写到原本的元数据位置，可以发生在日志提交之后。日志先接受顺序写、随后再批量整理，也有利于合并多次小更新。

ext4 常见的 `data=ordered` 模式主要记录元数据，并对相关数据写回与元数据提交施加次序约束。这能减少一类崩溃后暴露旧块内容的问题，但应用原地覆盖一整个模型时，文件系统日志不会提供“所有权重一起切换”的事务。

## 三种实现，三个观察角度 { #choices }

### ext4 的区段与延迟分配

ext4 可以先接受缓冲写，等有更多脏数据时再决定具体块的位置。这样分配器有机会为几次相邻的写入找到更长的连续区间。代价是应用必须处理稍后写回或同步时才暴露的空间和 I/O 错误。

### XFS 的分配组与元数据日志

XFS 将空间组织成多个分配组，使部分分配操作可以并行进行。元数据修改使用预写日志。大量并发创建文件时，既要看底层盘带宽，也要看目录竞争、分配行为和同步频率。把文件分散到不同目录、改变创建并发，是两个可以分别验证的变量。

### Btrfs 的写时复制

在常规写时复制路径上，更新会为变化部分分配新位置，保留旧块给仍然引用它的快照。一个只改动少量内容的新快照可以共享大部分旧数据，频繁覆盖又可能增加碎片和空间占用。删除主目录里一个大文件后，快照仍可持有对应区段。校验和有助于发现损坏，**修复需要另一个可信副本或可用冗余**。

## 怎么把选择落到工作负载上 { #decide }

先用 `findmnt -T . -o SOURCE,FSTYPE,OPTIONS` 确认自己的环境。如果显示 `overlay`，看到的是容器文件系统视图，不能据此断言宿主机使用哪种底层格式。比较文件系统时，把“许多小文件的创建和同步”“大文件的连续扫描”“快照保留下的覆盖更新”分开测，结果通常更有解释力。

??? question "文件系统能够成功挂载，能否证明最后保存的模型是完整的？"
    挂载成功主要说明文件系统能建立一致的管理视图。模型头和参数能否匹配，还取决于应用的发布协议、版本检查和内容校验。

## 参考资料 { #sources }

- 内核文档的 [ext4 区段树](https://docs.kernel.org/filesystems/ext4/ifork.html)与 [JBD2 日志](https://docs.kernel.org/filesystems/ext4/journal.html)分别对应寻址与恢复。
- [XFS 日志设计](https://docs.kernel.org/filesystems/xfs/xfs-delayed-logging-design.html)解释元数据的预写日志和延迟记录。
- [Btrfs 功能概览](https://btrfs.readthedocs.io/en/latest/Introduction.html)介绍写时复制、校验、快照与冗余。

- [ext4 分配策略](https://docs.kernel.org/filesystems/ext4/allocators.html)解释为什么等待写回可以改善区段布局。
- [FIEMAP](https://docs.kernel.org/filesystems/fiemap.html)、[filefrag(8)](https://man7.org/linux/man-pages/man8/filefrag.8.html)和 [lseek(2)](https://man7.org/linux/man-pages/man2/lseek.2.html)说明区段查询、主动同步和空洞报告的限制。
