---
title: "怎样可靠地保存训练检查点？"
description: "把文件内容、文件名和旧版本分开处理。用同目录临时文件、两次同步和一次替换发布模型。"
kind: lesson
part: 1
number: 4
minutes: 7
---

# 怎样可靠地保存训练检查点？

假设上一个可恢复的模型保存在 `latest.bin`。你用 `open("latest.bin", "wb")` 写新版本。刚写到一半磁盘就满了。此时连旧模型也打不开，因为 `"wb"` 在打开已有文件时就先截断了它。

一个更合适的目标是，**从正式路径打开的读者，要么读到完整的上一版，要么读到完整的新一版**。在这个目标上，再加一条要求，程序宣布成功后，重启仍能找到已提交版本。

## 先把两个承诺分开 { #promises }

**原子替换**控制其他读者什么时候看见名字切换。**持久化**控制系统崩溃后，哪些修改有明确的恢复保证。读者不再看见半个文件，不等于最新文件名一定能在崩溃后保留。

<figure class="flow">
  <ol>
    <li><strong>写临时文件</strong><span>同一目录</span></li>
    <li><strong>同步文件</strong><span>flush 与 fsync</span></li>
    <li><strong>替换名字</strong><span>os.replace</span></li>
    <li><strong>同步目录</strong><span>fsync</span></li>
  </ol>
  <figcaption>以一个已经存在、已经持久化的目录为起点。四步都成功再报告完成。</figcaption>
</figure>

把临时文件放在目标目录里有两个好处。一是让新旧名字属于同一个挂载文件系统，满足原子替换的前提。二是只修改一个目录，最后只需同步这一处目录变化。跨文件系统的移动可能退化为复制加删除，期间会暴露中间状态。

## 可以直接运行的 Linux 示例 { #recipe }

代码只处理单文件、单写者、预先存在且可信的本地目录。为了看清流程，示例用字节串代替模型。保存大模型时，把序列化器直接接到文件对象上，避免再构造一份巨大的字节串。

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
    publish(target, b"epoch=30")
    print(target.read_bytes())     # b'epoch=30'
```

`os.replace` 成功以后，已经打开旧文件的读者仍然拿着旧 inode。后来打开同一路径的读者拿到新文件。这个性质允许推理进程读完手上的版本，再在下一批请求开始时换模型。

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
- [Linux fsync(2)](https://man7.org/linux/man-pages/man2/fsync.2.html)单独说明了目录项何时需要同步。
