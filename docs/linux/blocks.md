---
title: 读一行，磁盘究竟要忙几次？
description: 用同一行数据比较零次、一次和多次请求。理解 Linux 为什么在交给设备之前还要组织工作。
kind: lesson
part: 1
number: 6
minutes: 14
focus_on: where-now
more: 找到文件所在的设备，再观察请求如何拆分、合并和排队
lab:
  terms: blk-mq bio request 块层 请求合并 设备统计 扇区 pread
  file: 06-blocks.py
  label: 块层与设备队列
  question: 一次 pread 对应多少个块层请求？
trace:
  name: 拆分、合并和完成
  views:
  - id: split
    label: 拆分请求
    title: 一段连续的 8 MiB 读取怎样向下传递
    actors: [进程, 文件系统, 块层, 驱动]
    steps:
    - [0, 1, ctl, 读取 8 MiB, 假设起点为 0，所需范围已分配，缓存没有可用内容。图中省略 VFS 和页缓存。]
    - [1, 1, ctl, 查区段和内存范围, 文件系统要同时知道读设备的哪一段、把返回内容放入哪些缓存页。]
    - [1, 2, ctl, 交给块层处理, bio 描述方向、设备地址和内存片段。这里的一根箭头可能代表多个 bio。]
    - [2, 2, ctl, 按队列限制拆分, 设备的单次传输大小和片段数量等条件约束一次请求能覆盖的范围。]
    - [2, 3, ctl, 提交多笔读请求, blk-mq 可直接派发，也可先暂存。多个请求可能同时在途。]
    - [3, 2, ok, 按标记识别完成, 设备报告完成后，驱动匹配请求，进一步完成对应的 bio。完成次序不需要与发出次序相同。]
    - [1, 0, data, 把数据交给进程, 成功的缓存填充允许内核复制相应字节。图把逐段复制简化为一次返回。]
  - id: merge
    label: 合并请求
    title: 两个相邻的 4 KiB 操作可能一起派发
    actors: [文件系统, 块层, 驱动]
    steps:
    - [0, 1, ctl, 提交扇区 0 到 7, 例子中每扇区 512 字节，第一段是 4096 字节。假定这个请求还没有派发。]
    - [0, 1, ctl, 提交扇区 8 到 15, 第二段紧接第一段，方向和其他属性相容，未越过队列限制。]
    - [1, 1, ctl, 把相邻操作合并, 块层有机会把后一段并入前一请求。若已经派发，往往就错过了合并机会。]
    - [1, 2, data, 派发 8 KiB 请求, 这里的数据操作表示设备传输任务，实际数据经设备和主机内存间的通道传输。]
    - [2, 1, ok, 报告一次完成, 统计中一个完成的请求可以对应多个上层操作。合并不是每次都发生。]
    - [1, 0, ok, 通知相关范围就绪, 请求完成后，各段对应的上层处理仍需分别完成。]
---

# 读一行，磁盘究竟要忙几次？

上篇把昨天的记录放在 400 号块，把今天的记录放在 900 号块。现在让画图程序用一次读取，取回两段交界处的几个字节。只算这几字节引起的数据读取，先忽略提前多读、文件信息和其他程序的活动。

## 同一个要求，三种工作量 { #three-outcomes }

- **两段都还在内存里。** Linux 直接交出数据，设备读请求可以是零次。
- **只有后半段不在内存里。** Linux 只需补回后半段所在的块。在这个简单例子里，一次请求就可以办到。
- **两段都不在内存里。** 400 和 900 相隔很远。如果设备的一条普通读命令只能描述一段连续地址，就要把工作分开。

画图程序写的代码一次都没改。变的是还缺哪些数据，以及缺的部分在盘上怎样排列。

## 为什么查完位置还要再组织一次？ { #organize }

如果那两块正好挨着，分别发两次命令有额外开销，Linux 就有机会合在一起读。反过来，即使地址连续，单次请求太大，设备收不下，也得分批。

Linux 里负责组织这一类工作的部分叫**块层**。文件系统告诉它要访问哪些块，它考虑设备的限制、合并机会和当前有多少工作在等。

> 程序数的是自己要了几次数据。设备数的是实际收到了几份工作。两边可以同时数对，结果却不同。

??? question "把两个小文件拼成一个大文件，一定能把磁盘请求数减半吗？"
    不能保证。要看程序读哪些范围、缓存里已有多少、设备地址是否连续。文件数量只说明名字有几个，推不出需要发几条命令。

下一篇回到写入。设备报告一条命令完成时，它把数据留在了哪里？

<div data-linux-more></div>

要验证设备究竟做了几次工作，得先找到正确的计数器。下面假设训练文件放在 /data，先定位它所在的设备，再看 Linux 发给这一层的请求。

## 第一步，确认自己站在哪个文件系统上 { #mount }

在含有数据的目录中执行下面的只读命令。`.` 是当前目录，可以换成真实存在的文件路径。

```bash
pwd
findmnt -T . -o TARGET,SOURCE,FSTYPE,OPTIONS
df -hT .
lsblk -o NAME,TYPE,SIZE,FSTYPE,MOUNTPOINTS
```

**挂载点**是把某个文件系统接到当前目录树的位置。目录树看起来连续，背后却可以同时有本地 SSD、网络共享和内存文件系统。下面是一台假想机器的简化输出，省略了与本例无关的行。

```text
TARGET  SOURCE                 FSTYPE
/data   /dev/mapper/vg-train   xfs

NAME          TYPE  SIZE   FSTYPE       MOUNTPOINTS
nvme0n1       disk  1.8T
└─nvme0n1p1   part  1.8T   LVM2_member
  └─vg-train  lvm   1.2T   xfs          /data
```

`findmnt` 回答进程从路径看到哪个文件系统。`lsblk` 展示系统可见的块设备及依赖关系。部分旧版 `lsblk` 只有 `MOUNTPOINT` 列，去掉末尾的 `S` 即可。设备树可能出现多条路径指向同一个逻辑设备。

## 第二步，理解中间层为什么存在 { #layers }

<figure class="flow">
  <ol>
    <li><strong>/data</strong><span>XFS 文件系统</span></li>
    <li><strong>vg-train</strong><span>逻辑卷 LV</span></li>
    <li><strong>nvme0n1p1</strong><span>分区与物理卷</span></li>
    <li><strong>nvme0n1</strong><span>NVMe 命名空间</span></li>
  </ol>
  <figcaption>上例的一条简化映射链。真实的逻辑卷可能跨多个底层设备。</figcaption>
</figure>

**分区**在一块设备的地址范围中划分子区间。一个分区可以直接放文件系统，也可以交给逻辑卷管理器（LVM）。

LVM 把底层设备登记为物理卷（PV），将一组物理卷合成卷组（VG），再切出应用能使用的逻辑卷（LV）。Linux 的 Device Mapper 负责把逻辑卷的块地址映射到底层位置。把它想成一张偏移换算表，就容易理解为什么逻辑卷可以跨盘，也能理解为什么扩了卷还可能要单独扩展文件系统。

同一笔 I/O 可以在逻辑卷和物理设备各出现一次。监控图里 `dm-0` 与 `nvme0n1` 同时写入 100 MiB/s，可能只是同一批数据穿过两个观测点。不要直接相加。

## 第三步，跟着一次缓存未命中往下走 { #block-layer }

假设训练进程调用一次 `os.pread(fd, 8 * 1024**2, 0)`。目标范围不在页缓存里，文件系统发现它属于两个不相邻的区段。Python 眼中是一段连续的文件，到了块设备，已经需要处理两段不同的地址。

### bio 描述传什么，request 组织怎么发 { #bio }

先把 `bio` 想成一张传输说明单。上面写着操作方向、目标设备和起始扇区，还列出一组内存片段。内存片段可以分散，不必先把它们拷进一个大缓冲区。读操作指定数据要填到哪里，写操作指定从哪里取。描述本身不会装下一整份 8 MiB 数据。

进入块层后，I/O 可能经过设备映射和大小限制的拆分。兼容且扇区相邻的操作也可能被合到同一个 `request`。对于普通读写，一个 request 可以携带一个或多个 bio。驱动再把 request 转换成设备理解的命令。设备或下层阵列也可能继续拆分工作。

<div data-linux-trace></div>

**自己算一遍。** 假定同一设备的相邻读请求分别覆盖半开区间 `[0, 8)` 与 `[8, 16)`，单位是 512 字节扇区。若两次操作兼容、尚未派发且队列允许，可以合成一次 8 KiB 请求。反过来，假定某层一次最多 128 KiB，仅传一段 1 MiB 文件数据就至少需要 8 次请求。跨区段、对齐或内存片段数量限制还会让结果不同。

### blk-mq 在哪里排队 { #queues }

Linux 多队列块层按 CPU 等因素组织软件提交上下文，再把工作映射到硬件派发队列。条件合适时可以直接派发，存在调度、合并机会或驱动暂时没有资源时，可能先等待。这样可以减少多个 CPU 争用同一把队列锁的机会，同时让设备保有并行处理多个请求的空间。

请求带有便于识别的标记，常称为 tag。驱动收到完成信息后可以找到对应请求，不必假设后发的一定后完成。对缓存读而言，数据就绪的范围随后可以被等待者使用。对写回而言，写请求完成仍需结合[设备缓存的承诺](device.md)判断。

## 动手验证 · 从文件自动找到统计节点 { #lab }

先用 `st_dev` 取得文件所属设备号，再看 `/sys/dev/block/主号:次号/stat`，避免硬编码 `sda`。脚本只读取这个统计文件，测试数据全部写在自己的临时目录。建议在空闲的本地 Linux 文件系统上运行。

<div data-linux-download></div>

```python
import os
import tempfile
from pathlib import Path

def counters(stat_path):
    try:
        fields = stat_path.read_text().split()
        return tuple(map(int, fields[:3]))
    except OSError:
        return None

size = 8 * 1024**2
with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as folder:
    path = Path(folder) / "features.bin"
    with path.open("w+b") as f:
        f.write(b"x" * size)
        f.flush()
        fd = f.fileno()
        os.fsync(fd)
        dev = os.fstat(fd).st_dev
        key = f"{os.major(dev)}:{os.minor(dev)}"
        node = Path("/sys/dev/block") / key
        print("文件系统设备号", key, "节点", node.resolve().name)
        try:
            os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
        except (AttributeError, OSError):
            print("未能建议回收，首读也可能命中")
        for i in (1, 2):
            before = counters(node / "stat")
            data = os.pread(fd, size, 0)
            after = counters(node / "stat")
            print("第", i, "遍，应用收到", len(data))
            if before is None or after is None:
                print("没有对应的块设备统计")
                continue
            reads, merges, sectors = [b - a for a, b in zip(before, after)]
            if min(reads, merges, sectors) < 0:
                print("计数器重置，请重测")
                continue
            print("完成读", reads, "合并读", merges, "读扇区", sectors)
            if reads:
                print("平均请求 KiB", round(sectors * 512 / reads / 1024, 1))
```

以下是 WSL 2 虚拟磁盘较空闲时的实测。`sdd` 和 `8:48` 只属于这次环境。

```text
文件系统设备号 8:48 节点 sdd
第 1 遍，应用收到 8388608
完成读 7 合并读 1 读扇区 16384
平均请求 KiB 1170.3
第 2 遍，应用收到 8388608
完成读 0 合并读 0 读扇区 0
```

读取 `stat` 最前面三个字段时，从 1 开始数。第 1 列是完成的读请求数，第 2 列是合并读的次数，第 3 列是已读扇区数。统计中的扇区按 **512 字节**计算，即使设备逻辑块或物理块更大。

- 首读在设备上增加了 `16384 × 512 = 8388608` 字节，正好是 8 MiB。
- 设备统计增加了 7 次读完成，平均 `8192 KiB ÷ 7 ≈ 1170.3 KiB`。一个平均值不能反推出每个请求的确切大小。
- 本次 `/sys/block/sdd/queue/max_sectors_kb` 是 1280。仅按这个上限算，8 MiB 至少要 7 次。计数与这个解释相符，不能证明请求全部按上限切分，更不能还原每个 bio。
- 复读依旧返回 8 MiB，设备读取没有增长，符合热缓存预期。分母为 0 时不计算平均请求大小。

### 同一段代码，为什么另一次复读多了 19 个请求 { #noise }

另一次运行时，第二遍设备统计还增加了 19 个读请求、1400 个扇区，约 700 KiB。设备的计数覆盖这个节点上的所有活动，可能有其他进程或先前在途的请求恰好完成。这个数字本身无法证明第二遍有 700 KiB 缓存未命中。

**换一个变量。** 把 `size` 改成 `1024**2`，重复三次，记录首读和复读。使用[末篇的四阶段对照](observe.md#lab)同时测量进程的 `read_bytes`。若进程增量接近 0 而整盘仍有流量，先排查共享设备上的其他工作。

若显示“没有对应的块设备统计”，可能是 `st_dev` 对应容器叠加层、网络挂载或内存文件系统。它标识的是这份文件所在的文件系统，并不保证能从中找到一块唯一的物理盘。请回到 `findmnt` 检查路径。运行时也可以用 `TMPDIR=/你有写权限的本地目录 python3 06-blocks.py` 选择已有的实验目录。

## 找不到本地磁盘时 { #other }

| `FSTYPE` 或场景 | 数据可能经过什么 | 下一项观察 |
| --- | --- | --- |
| `tmpfs` | 内存支持的文件系统，可涉及交换 | 可用内存、交换空间 |
| `nfs`、`nfs4` | 网络客户端与远端服务器 | 网络往返、服务端负载 |
| `overlay` | 多层目录合成的视图 | 容器卷、可写层及宿主机挂载 |
| WSL 或虚拟机 | 虚拟块设备或主机文件共享 | 客体和宿主两侧的统计 |

本手册在 WSL 2 下实测，`findmnt -T /tmp` 显示 ext4，而 `findmnt -T /mnt/c` 显示 9p。前者位于 Linux 虚拟磁盘，后者经过主机文件共享路径。同一台电脑里的两次测试因此可能测到完全不同的开销。比较性能前，先记录文件究竟放在哪里。即使客体能看到一块盘，也未必能直接识别宿主机的 NAND 或机械结构。

??? question "换了更快的本地 SSD，读取某个共享目录依然很慢。最先执行什么？"
    用 `findmnt -T` 查询目标数据路径。若它挂载在远端，瓶颈可能是网络或服务端存储。本地 SSD 只有在相应缓存或暂存路径用到时才会影响这段读取。

## 参考资料 { #sources }

- [findmnt(8)](https://man7.org/linux/man-pages/man8/findmnt.8.html) 和 [lsblk(8)](https://man7.org/linux/man-pages/man8/lsblk.8.html)列出路径查询和设备树选项。
- [Linux blk-mq 文档](https://docs.kernel.org/block/blk-mq.html)介绍软件暂存、硬件派发与完成路径。
- [LVM 管理概览](https://man7.org/linux/man-pages/man8/lvm.8.html)给出物理卷、卷组和逻辑卷的工具入口。

- [块层统计格式](https://docs.kernel.org/block/stat.html)解释完成数、合并数和 512 字节扇区的单位。
- [Linux 6.6 的稳定 sysfs 接口](https://docs.kernel.org/6.6/admin-guide/abi-stable.html)列出队列限制和设备能力。
