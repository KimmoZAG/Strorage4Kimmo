---
title: 怎样可靠地保存训练检查点？
description: 把文件内容、文件名和旧版本分开处理，用两个读者和系统调用跟踪，看清两次同步分别保护什么。
kind: lesson
part: 1
number: 4
minutes: 11
lab:
  terms: 检查点 持久化 原子替换 fsync os.replace rename 目录同步
  file: 04-publish.py
  label: 文件同步与发布
  question: 替换后，旧读者和新读者各能读到哪版？
trace:
  name: 检查点发布的两个视角
  views:
  - id: sync
    label: 写者怎样提交
    title: 同目录临时文件、替换与两次同步
    actors: [发布者, 临时文件, 父目录, 存储栈]
    steps:
    - [0, 1, data, 写完整的新模型, 用独立的临时名字写，不让读者通过正式路径碰到半成品。先完成 Python 的缓冲刷新。]
    - [1, 3, ctl, 请求文件同步, 在临时文件的 fd 上调用 fsync。此时正式名字仍指向旧版本。]
    - [3, 0, ok, 文件同步成功, 写者需要检查调用结果。此处失败时，保留原正式文件，不能继续宣布发布。]
    - [0, 2, ctl, 原子替换目标名, 在同目录用 os.replace 切换。新打开目标路径的读者此后可以看到新版本。]
    - [2, 3, ctl, 同步父目录, 文件内容已处理，还需要为名字的修改取得持久化承诺。]
    - [3, 0, ok, 报告发布完成, 若最后一步失败，新值可能已可见，重试前要先查清现态。]
  - id: read
    label: 读者看到什么
    title: 旧句柄继续指向旧版本
    actors: [读者甲, 正式路径, 发布者, 读者乙]
    steps:
    - [0, 1, ctl, 甲打开旧文件, 甲通过正式路径得到指向第 29 轮的 fd，暂不读取。]
    - [2, 1, ctl, 替换为第 30 轮, 写者已同步新文件，原子切换这个名字。原先打开的 fd 保持有效。]
    - [3, 1, ctl, 乙重新打开路径, 乙解析的是替换后的名字。读者选择哪个版本，关键在打开文件的时刻。]
    - [1, 3, ok, 乙获得第 30 轮, 只要写者保持新文件内容不再原地改变，乙可以稳定地读完这个版本。]
    - [0, 0, data, 甲仍读第 29 轮, 甲从原 fd 获取旧值，不需要再查目录。释放最后一个旧引用后，旧存储才有机会回收。]
---

# 怎样可靠地保存训练检查点？

假设上一个可恢复的模型保存在 `latest.bin`。你用 `open("latest.bin", "wb")` 写新版本。刚写到一半磁盘就满了。此时连旧模型也打不开，因为 `"wb"` 在打开已有文件时就先截断了它。

一个更合适的目标是，**从正式路径打开的读者，要么读到完整的上一版，要么读到完整的新一版**。在这个目标上，再加一条要求，程序宣布成功后，重启仍能找到已提交版本。

## 先把两个承诺分开 { #promises }

**原子替换**控制其他读者什么时候看见名字切换。**持久化**控制系统崩溃后，哪些修改有明确的恢复保证。读者不再看见半个文件，不等于最新文件名一定能在崩溃后保留。

<div data-linux-trace></div>

把临时文件放在目标目录里有两个好处。一是让两个名字属于同一个挂载文件系统，满足原子替换的前提。二是只修改一个目录，最后只需同步这一处目录变化。跨文件系统的移动可能退化为复制加删除，期间会暴露中间状态。

## 哪一种同步用在哪一层 { #boundaries }

| 调用 | 作用对象 | 对检查点意味着什么 |
| --- | --- | --- |
| `f.flush()` | Python 缓冲 | 送出仍在进程内的字节，让内核能够处理 |
| `os.fdatasync(fd)` | 文件数据及以后正确取回它所需的元数据 | 例如文件增长时，新的长度也需要处理 |
| `os.fsync(fd)` | 文件数据及相关文件元数据 | 本文用它同步新版本内容，名字仍待发布 |
| `os.replace(src, dst)` | 同一文件系统内的目录项 | 成功后，后续打开目标名的读者获得新对象 |
| `os.fsync(dir_fd)` | 父目录 | 在支持目录同步的本地文件系统上，要求把目录变化也持久化 |

文件系统可能批量提交多个文件的日志记录，所以一行 `fsync` 的等待时间不只取决于本次写了多少字节。每个 step 同步一遍与每轮同步一遍，最大的差别是愿意在崩溃后重算多少工作。第 7 篇可以[测量不同批次的刷新计数](device.md#lab)。

## 一次完整的发布 { #recipe }

代码针对 Linux 上预先存在且可信的本地目录、单写者和单文件。实际保存大模型时可以流式写入临时文件，避免重复构造整个模型的字节串。示例没有沿用旧文件的权限、所有者等属性，生产代码需要按部署要求另外处理。

### 动手验证 · 让旧读者跨过一次替换 { #lab }

先发布第 29 轮。保持旧文件打开，在同一目录发布第 30 轮，再分别读取旧句柄和正式路径。若最后一次目录同步失败，代码让异常传回调用者。

<div data-linux-download></div>

```python
import os
import tempfile
from pathlib import Path

def publish(target: Path, payload: bytes) -> None:
    parent = target.parent
    dir_fd = os.open(parent, os.O_RDONLY | os.O_DIRECTORY)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(
            dir=parent, prefix=".pending-", delete=False
        ) as f:
            tmp = Path(f.name)
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())

        os.replace(tmp, target)
        tmp = None                 # 原临时名字已经不存在
        os.fsync(dir_fd)           # 在 Linux 上同步父目录
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)
        os.close(dir_fd)

with tempfile.TemporaryDirectory() as folder:
    target = Path(folder) / "latest.bin"
    publish(target, b"epoch=29")
    with target.open("rb") as old:
        publish(target, b"epoch=30")
        print("旧句柄", old.read(), "新路径", target.read_bytes())
        print("指向同一文件", os.path.samestat(os.fstat(old.fileno()), target.stat()))
```

这次的两个读取结果如下。

```text
旧句柄 b'epoch=29' 新路径 b'epoch=30'
指向同一文件 False
```

`os.replace` 不会把已打开的旧句柄重新绑定到新 inode。新打开的读者拿到新文件，推理进程则可以在当前批次继续用完旧版本。

**换一个变量。** 把 `with target.open("rb") as old:` 和下面缩进的发布语句交换先后，并相应调整缩进，让两个读者都在发布完成后打开。此时两者应读到第 30 轮，最后一行变成 `True`。

如果安装了 `strace`，可以额外检查调用顺序。

```bash
strace -yy -e trace=fsync,rename,renameat,renameat2 python3 04-publish.py
```

每次发布应能看到文件 `fsync`、替换名字的 `rename` 系列调用、目录 `fsync`。实验实际检查了调用顺序和对读者的可见性，没有模拟掉电、控制器失效或损坏。

## 在每个边界上暂停 { #failure }

| 中断发生在哪里 | 此时新打开正式路径会怎样 | 重启前还欠什么 |
| --- | --- | --- |
| 正在写临时文件 | 仍读旧版本 | 临时内容可能不完整 |
| 文件同步后，替换前 | 仍读旧版本 | 新内容尚未发布 |
| 替换后，目录同步前 | 能读到新版本 | 不能据此承诺崩溃后仍有新名字 |
| 目录同步成功后 | 读到新版本 | 在约定的本地存储语义下已完成发布 |

如果目录同步返回错误，替换可能已经对读者可见。程序应记录“提交结果待确认”，核对现有版本，再决定重试。简单地捕获所有异常并打印“保存成功”，会把存储故障变成难以发现的训练结果错误。

!!! warning "不要把文件替换误用为完整备份策略"
    新文件会带着临时文件的权限和所有者等属性。需要继承权限、ACL 或扩展属性的应用要单独处理。硬链接到旧 inode 的其他路径也不会一起切换。网络文件系统和对象挂载层还可能提供不同语义，使用之前应查看其文档。

## 模型分成十个文件怎么办 { #manifest }

假设参数、优化器状态和随机数种子写在不同文件。按顺序替换十次，即使每个文件的替换都是原子的，读者仍可能拼到两代模型。可以给每一代分配不可变的独立路径，在全部文件写好、校验并按需要同步后，只发布一个很小的清单。

清单里列出本轮的文件名、字节数、格式版本与校验信息。读者只读一次清单，再按清单读取全部文件。旧版本保留到没有活跃读者依赖它为止。若有多个并发写者，还要通过锁、条件更新或事务决定谁有资格推进最新版本。这个设计也会出现在 [S3 数据集发布](../systems/objects.md)和 [Iceberg 快照](../systems/parquet.md)里。

??? question "断电前新文件已经能读，为什么还要等待父目录同步？"
    读者查名字时可以命中内存中的新目录项。对文件的 fsync 并不自动涵盖父目录的所有变化。目录同步将名字切换也纳入成功条件。

在[实验三](../labs/publish.md)中，子进程会故意退出三次。你会看到直接覆盖留下半个版本，也会看到替换后新版本可见。这个实验的故障范围仅限进程。

## 参考资料 { #sources }

- [Python os.replace](https://docs.python.org/3/library/os.html#os.replace) 和 [Linux rename(2)](https://man7.org/linux/man-pages/man2/rename.2.html)说明同文件系统的原子改名、打开文件与跨设备限制。
- [fdatasync 与 fsync 的差异](https://man7.org/linux/man-pages/man2/fsync.2.html)包括恢复文件大小所需的元数据和目录持久化边界。
