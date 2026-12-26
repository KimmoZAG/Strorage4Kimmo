---
title: "用两个连接观察 WAL 读快照"
description: "让写者提交时保持一条读事务，观察旧视图何时更新，为什么检查点可能推进不了。"
kind: lesson
part: 4
number: 4
minutes: 9
---

# 用两个连接观察 WAL 读快照

同一个数据库中，写者明明已经提交 0.18，读者仍然返回 0.23。究竟是脏读、缓存失效，还是一次正常的快照读取？我们用两个独立连接，在同一个 Python 进程里控制每个操作的次序。

[下载 sqlite.py](../examples/sqlite.py){: download="sqlite.py" .download } [下载全部实验 Notebook](../examples/storage-labs.ipynb){: download="storage-labs.ipynb" .download }

## 建立一条可观察的时间线 { #timeline }

只需要 Python 标准库中的 `sqlite3` 和本地可写的临时目录。实验使用显式事务控制，让 A 在 B 更新前真正执行一次读取。初始化后先做一次检查点，把旧记录固定到主文件，便于观察这次新增的 WAL 帧。

<figure class="flow">
  <ol>
    <li><strong>A 开始</strong><span>SELECT</span></li>
    <li><strong>B 更新</strong><span>自动提交</span></li>
    <li><strong>A 再读</strong><span>相同快照</span></li>
    <li><strong>A 结束</strong><span>重新 SELECT</span></li>
  </ol>
  <figcaption>在 A 的同一个读事务内比较两次查询，随后结束事务重新查询。</figcaption>
</figure>

## 运行脚本 { #run }

保存为 `sqlite.py`，运行 `python3 sqlite.py`。脚本中的 `isolation_level=None` 用于在 Python 的传统事务控制模式下关闭隐式事务开启，A 显式发送 `BEGIN` 和 `COMMIT`。B 的单条更新在没有外层事务时自动提交。

```python
import sqlite3
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as d:
    path = Path(d) / "runs.db"
    a = sqlite3.connect(path, isolation_level=None)
    b = sqlite3.connect(path, isolation_level=None)
    try:
        mode = a.execute("PRAGMA journal_mode=WAL").fetchone()[0]
        assert mode == "wal", mode
        a.execute("CREATE TABLE metrics (loss REAL)")
        a.execute("INSERT INTO metrics VALUES (0.23)")
        a.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        b.execute("PRAGMA synchronous=FULL")
        b.execute("PRAGMA wal_autocheckpoint=0")

        def read(conn):
            return conn.execute("SELECT loss FROM metrics").fetchone()[0]

        a.execute("BEGIN")
        print("A, first", read(a))
        b.execute("UPDATE metrics SET loss=0.18")
        print("B, after commit", read(b))
        print("A, still open", read(a))
        print("passive", b.execute("PRAGMA wal_checkpoint(PASSIVE)").fetchone())
        a.execute("COMMIT")
        print("A, new snapshot", read(a))
        print("truncate", b.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone())
    finally:
        a.close()
        b.close()
```

## 解释输出中的每一行 { #result }

这次运行使用 CPython 3.13 和 SQLite 3.51。不同构建或页面配置可能使日志帧计数不同，重点看两个连接分别读到了什么。

```text
A, first 0.23
B, after commit 0.18
A, still open 0.23
passive (0, 1, 0)
A, new snapshot 0.18
truncate (0, 0, 0)
```

A 第一次 SELECT 确立旧视图。B 完成更新，自己已经能看到 0.18。A 在同一个读事务里仍然看到 0.23。这种行为让 A 能用一个一致的版本完成多条相关查询，避免分析到一半突然切换输入。

`PRAGMA wal_checkpoint(PASSIVE)` 的三列依次表示忙状态、日志中的帧数、已完成检查点的帧数。本例返回 `(0, 1, 0)`，说明被动检查点正常返回，但一帧还没有写回主文件。第一列为 0 并不表示所有工作已完成。A 保留旧视图时，覆盖主文件中那一页会破坏它的快照。

A 执行 COMMIT 结束读事务，下一次 SELECT 建立新的读取视图。此时能看到 0.18。最后在没有其他活跃读者和写者的条件下，TRUNCATE 检查点能完成并将 WAL 截到零长度。

## 改一处，验证建立快照的时刻 { #variation }

保留 `a.execute("BEGIN")`，临时注释掉第一条 `print("A, first", read(a))`。让 B 先更新，再让 A 真正读一次。默认的延迟事务在第一次访问时才确定读视图，此时你可能会发现 A 的第一次结果已是 0.18。

另一个变化是让 B 在 A 持有快照时提交多条更新，观察日志帧数的变化。这能帮助理解为什么长时间不结束的分析事务可能令 WAL 持续增长。不要把进行中的写入数据库放在共享网络目录来重现本例。

??? question "若 A 看见 0.23，能否推断 B 的提交没有持久化？"
    不能。A 使用较早的读快照。另一个新事务的可见性和设备层掉电持久性又分别由事务边界与同步设置控制。

## 参考资料 { #sources }

- [SQLite 的快照隔离说明](https://www.sqlite.org/isolation.html)介绍 WAL 模式下读者看见的版本。
- [wal_checkpoint 的返回值](https://www.sqlite.org/pragma.html#pragma_wal_checkpoint)解释 PASSIVE 和 TRUNCATE。
- 回到[SQLite 与预写日志](../systems/wal.md)比较 WAL 和主文件的职责。
