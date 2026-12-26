---
title: "删掉文件，为什么空间还在？"
description: "从文件名到打开的文件，分清目录项、inode 和文件描述符。用一个仍在读取的日志解释 df 与 du 的差异。"
kind: lesson
part: 1
number: 2
minutes: 6
---

# 删掉文件，为什么空间还在？

日志越写越大，你删掉 `train.log`，`ls` 已经找不到它，`df` 却仍然显示分区快满了。训练脚本甚至还在成功写日志。这三件事可以同时成立，因为文件的**名字、身份和打开状态**分别由不同结构管理。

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

## 一个文件为什么有两个读取位置 { #offset }

两次独立 `open` 通常产生两个独立的打开文件描述。两个读者可以各自从开头读。相反，`os.dup(fd)` 复制一个描述符，但仍指向同一个打开文件描述，偏移也随之共享。

考虑内容 `abcdef`。第一个 fd 执行 `os.read(fd, 2)` 得到 `ab`，从它复制出来的另一个 fd 再读两字节，会看到 `cd`。对同一文件独立打开的第三个 fd 仍可从 `ab` 开始。若需要在指定位置并发读，`os.pread(fd, 2, 0)` 按偏移读取且不改变共享偏移。这里讨论的是裸 fd，Python 对象自己的预读缓冲可能让观测更复杂。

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
