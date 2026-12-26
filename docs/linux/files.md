---
title: 文件名、inode 和 fd 怎样连起来？
description: 跟踪一次 open 和 read 的分工，用同一个文件验证独立打开、dup 和 pread 会读到哪一段。
kind: lesson
part: 1
number: 2
minutes: 10
lab:
  terms: VFS 文件描述符 fd dup pread 文件偏移 inode open
  file: 02-vfs.py
  label: 打开文件与 VFS
  question: 两个 fd 指向同一文件，会共用进度吗？
trace:
  name: 文件身份和打开状态
  views:
  - id: open
    label: 打开路径
    title: 首次打开 metrics.csv，建立一个读者
    actors: [Python, VFS, 文件系统, fd 表]
    steps:
    - [0, 1, ctl, 打开相对路径, 从进程当前目录开始解析，绝对路径则通常从进程看到的根目录开始。]
    - [1, 1, ctl, 查目录项缓存, 若已有可用缓存，名字查找能很快完成。这里演示缓存缺失的情况。]
    - [1, 2, ctl, 请求查找文件, 交给挂载点对应的文件系统，必要时读取目录数据与 inode。]
    - [2, 1, ok, 找到目标 inode, 建立名字和文件对象的关联。另一个硬链接也可能指向这个 inode。]
    - [1, 3, ctl, 关联打开状态, 内核为这次打开维护位置和状态标志，并让描述符表中的一个位置引用它。图按职责展示，省略预留 fd 的时机。]
    - [1, 0, ok, 返回文件描述符, Python 的底层文件对象持有这个整数。后面的普通读可以用它分派。]
  - id: dup
    label: 共享偏移
    title: 两位读者共用游标，第三位单独打开
    actors: [读者 A, 共享游标, 副本 T, 读者 B]
    steps:
    - [0, 1, data, A 读两个字节, A 先从偏移 0 取得 30，共用的偏移更新为 2。]
    - [2, 1, data, T 沿用这个位置, T 由 dup 得到，因此从偏移 2 读取逗号和 0，偏移推进到 4。]
    - [3, 3, data, B 从头开始, 独立打开产生另一个游标，B 得到 30。图中省略了 B 自己的打开文件描述。]
    - [0, 1, ctl, A 指定偏移 0, 用 pread 获取指定范围，这个起点只对本次请求有效。]
    - [1, 0, ok, 仍停在偏移 4, 下一次普通读取拿到点号和 1。共享文件内容没有要求每位读者同步进度。]
---

# 文件名、inode 和 fd 怎样连起来？

读者甲正在读 `metrics.csv`。另一个训练任务也打开了这条路径。甲读完前两个字节，乙会从第三个字节开始吗？先分清**文件的身份**和**某次打开的读取位置**，再回头看删掉日志却不释放空间的问题。

## 路径是怎样找到文件的 { #names }

设程序打开 `/data/run/train.log`。路径中的每一段都是某个目录里的名字。Linux 有一个面向应用的公共文件接口，叫**虚拟文件系统**（VFS）。它负责组织查找过程，让程序不用分别学习 ext4、XFS 和网络文件系统的打开方法。

<figure class="flow">
  <ol>
    <li><strong>路径</strong><span>train.log</span></li>
    <li><strong>目录项</strong><span>名字与对象</span></li>
    <li><strong>inode</strong><span>文件身份</span></li>
    <li><strong>打开的文件</strong><span>偏移与状态</span></li>
  </ol>
  <figcaption>打开文件时先解析名字，后续读写可以直接使用描述符。</figcaption>
</figure>

- **目录项**把父目录中的一个名字与一个文件对象关联。内核还缓存最近查过的名字，连“没有这个名字”这样的结果也可能缓存。
- **inode** 是文件系统管理文件的索引节点，记录权限、所有者、时间、长度以及寻找文件数据所需的信息。比较两个正在使用的文件是否相同，通常同时看设备号和 inode 号。不同文件系统可以有相同编号，删除后编号也可能被再次利用。
- **打开文件描述**记录这次打开的状态，例如当前读写偏移和追加标志。进程的文件描述符（fd）指向它。两个进程里恰好都叫 `3` 的 fd 可以毫无关系。

把硬链接想成字典里的两个键指向同一个可变对象，有助于理解“改名后为什么数据没变”。符号链接的行为不同，它自己保存一段路径，目标移走后路径可能失效。

## 打开一次，为什么能读很多次 { #vfs }

把 `open` 粗略拆成“按名字找对象”和“为这次打开建立状态”。从根目录或当前目录起，内核逐段查找路径，遇到挂载点可能进入另一个文件系统。目录项缓存命中时可以省掉许多查找工作，缺失时需要文件系统提供帮助，甚至要读入目录和 inode 元数据。

成功打开后，进程的描述符表里多了一个编号。内核把文件偏移、访问标志等保存在**打开文件描述**中，可以把它想成一次打开产生的游标。Linux 内核里相应的核心结构叫 `struct file`。多个游标可以指向同一 inode，进而共享同一份文件内容的页缓存。

<div data-linux-trace></div>

### 看到一次 read，要问清四件事 { #dispatch }

| 问题 | 主要看哪里 | 会影响什么 |
| --- | --- | --- |
| 进程交来哪个编号 | 当前进程的 fd 表 | 找到这次打开的状态 |
| 从哪个字节开始 | 普通 `read` 使用打开文件描述的偏移，`pread` 使用显式偏移 | 下一次读取的位置 |
| 它是哪一个文件 | 文件系统与 inode | 找到共享缓存和存储映射 |
| 该怎么把内容取回来 | VFS 分派到具体文件系统的操作 | 本地、网络、内存文件可能选择不同路径 |

两个常见的“缓存命中”也要分开。目录项缓存命中解决“这个名字是谁”，页缓存命中解决“这个范围的内容在哪里”。程序能瞬间打开一个几百 GiB 的文件，并不意味着它的全部内容已在内存里。

## 一个文件为什么有两个读取位置 { #offset }

`os.dup(fd)` 只多给你一个编号，仍指向相同的打开文件描述。再次 `open` 才会建立独立的一份打开状态。`os.pread(fd, n, offset)` 把这次的起点写进请求，不依赖或推进共享偏移。

## 动手验证 · 两次打开，再复制一个 fd { #lab }

字符串 `30,0.18\n` 从左起按两字节分组，依次是 `30`、`,0`、`.1`、`8\n`。猜猜 `a`、`twin` 和 `b` 依次读两个字节会得到哪一组。这里统一使用无缓冲 Python 读者，避免用户态预读让内核偏移提前推进。

<div data-linux-download></div>

```python
import os
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as folder:
    path = Path(folder) / "metrics.csv"
    path.write_bytes(b"30,0.18\n")
    with path.open("rb", buffering=0) as a, path.open("rb", buffering=0) as b:
        fd = a.fileno()
        with os.fdopen(os.dup(fd), "rb", buffering=0) as twin:
            print("同一文件", os.path.sameopenfile(fd, b.fileno()))
            print("依次读", a.read(2), twin.read(2), b.read(2))
            print("读取位置", a.tell(), twin.tell(), b.tell())
            print("定点读", os.pread(fd, 2, 0))
            print("原位置", a.tell(), "继续读", a.read(2))
```

这次输出如下。

```text
同一文件 True
依次读 b'30' b',0' b'30'
读取位置 4 4 2
定点读 b'30'
原位置 4 继续读 b'.1'
```

`a` 和 `twin` 共享进度，`b` 从头开始。`sameopenfile` 比较两个 fd 对应的文件身份，不能凭 `True` 判断它们是否共享偏移。定点读取得了开头两个字节，下一次普通读仍从偏移 4 继续。

**换一个变量。** 把 `os.fdopen(os.dup(fd), "rb", buffering=0)` 换成 `path.open("rb", buffering=0)`，三个读取位置应都变成 2。若多个工作线程按样本编号取特征，用 `pread` 或独立打开能避免“先移动共享位置，再读取”这两步被其他线程插入操作。

## 用十几行 Python 留住一份无名文件 { #unlink }

下面的实验要求 Linux 或有相同语义的文件系统。所有变化都发生在独立临时目录里。

```python
import os
from pathlib import Path
from tempfile import TemporaryDirectory

with TemporaryDirectory() as d:
    p = Path(d) / "train.log"
    p.write_bytes(b"old\n")
    with p.open("rb") as old:
        before = os.fstat(old.fileno())
        p.unlink()
        print(p.exists(), os.fstat(old.fileno()).st_nlink)
        p.write_bytes(b"new\n")
        print(old.read(), p.read_bytes())
        print(before.st_ino == p.stat().st_ino)
```

在普通本地 ext4 目录里，三行输出依次是 `False 0`、`b'old\n' b'new\n'` 和 `False`。第一行的 0 是硬链接计数。旧 inode 失去了最后一个名字，但打开它的 `old` 仍有效。随后创建的同名文件有另一个 inode。最后关闭旧句柄，若也没有映射等其他引用，文件系统才可以回收旧文件占用的空间。

这也解释了日志轮转的常见问题。若只把 `train.log` 改名为 `train.log.1` 并新建一个空文件，持有旧 fd 的服务可能继续向旧文件写。可靠的轮转机制要让写者在适当时机重新打开文件。

### 日志删了，为什么空间还在 { #orphan }

路径移除后，内核不会把一个已打开的 fd 偷换到新文件上。同一个机制也允许训练任务[替换模型文件](durability.md#lab)，让老读者继续读取原版本。能安全读完旧版本的代价，是最后一位使用者离开前不能随意回收那批块。

## df 和 du 在数什么 { #space }

| 命令 | 它回答的问题 |
| --- | --- |
| `df -h .` | 当前目录所在文件系统分配了多少空间，还能分配多少？ |
| `du -sh .` | 从这个目录能遍历到的文件，合计占用了多少块？ |
| `df -i .` | 文件系统还剩多少可用 inode？ |
| `ls -li` | 这些名字关联的 inode 号和硬链接数是多少？ |

定位时先确认比较的是同一挂载点和同一范围。再用 `lsof +L1` 查看当前权限能看到的、链接数小于 1 的打开文件。如果没有安装 `lsof`，可查看自己进程的 `/proc/<PID>/fd/` 下是否有标为 `(deleted)` 的链接。先找到写者和它的轮转方式，直接终止训练可能丢失更多工作。

差值还可能来自文件系统元数据、保留空间、权限受限目录、被其他挂载遮住的内容和快照。稀疏文件又会让**表观大小**与**分配块数**不同。[文件系统一篇](filesystem.md)会直接测量这两个数。

??? question "一个文件有两个硬链接。删掉其中一个名字，再关闭所有 fd，空间会释放吗？"
    另一个名字还存在，链接计数仍为 1，文件可以通过它重新打开。只有最后一个硬链接也被移除、相关引用都释放后，空间才可回收。

## 参考资料 { #sources }

- [Linux 内核的 VFS 概览](https://docs.kernel.org/filesystems/vfs.html)从路径查找解释目录项、inode 与打开文件。
- [open(2)](https://man7.org/linux/man-pages/man2/open.2.html)、[unlink(2)](https://man7.org/linux/man-pages/man2/unlink.2.html) 和 [pread(2)](https://man7.org/linux/man-pages/man2/pread.2.html)给出上述操作的接口语义。

- [VFS 概览](https://docs.kernel.org/filesystems/vfs.html)说明 dentry、inode 与打开文件的操作分派。
- [dup(2)](https://man7.org/linux/man-pages/man2/dup.2.html)说明复制描述符后共享的状态。
