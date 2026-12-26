---
title: 延伸阅读
kind: resource
description: 按问题选择系统论文和官方文档，比较经典架构的数据单位、写入路径和故障边界。
---

# 延伸阅读

第一遍读论文，可以只看摘要、架构图和一条完整请求。第二遍再追问，哪个节点可以宣布写入成功，哪个时刻最怕故障，恢复时谁来证明数据是完整的？

## 按问题选章节 { #routes }

| 我现在遇到的问题 | 建议顺序 |
| --- | --- |
| 保存模型后偶尔加载失败 | [写入路径](linux/io-path.md) → [原子替换](linux/durability.md) → [进程中断实验](labs/publish.md) |
| 训练数据读取拖慢 GPU | [排查证据](linux/observe.md) → [延迟和带宽](hardware/metrics.md) → [Parquet 实验](labs/parquet.md) |
| 想知道 SSD 性能为什么忽高忽低 | [映射与回收](hardware/ssd.md) → [NVMe 队列](hardware/nvme.md) → [读 fio 报告](hardware/benchmark.md) |
| 准备搭建共享数据平台 | [接口选择](systems/interfaces.md) → [原子发布](systems/objects.md) → [容量与恢复算例](systems/design.md) |
| 想理解分布式系统论文 | [分片](systems/partition.md) → [副本冲突](systems/dynamo.md) → [复制日志](systems/raft.md) → [跨组事务](systems/spanner.md) |

## 把七种架构放在同一张表里 { #compare }

表中强调的是各篇讨论的典型设计。历史论文和当前商用服务可能具有不同的实现与保证。

| 系统或设计 | 主要组织单位 | 最值得跟踪的一次动作 |
| --- | --- | --- |
| [SQLite WAL](systems/wal.md) | 数据库页与日志帧 | 一笔提交何时对新读者可见 |
| [RocksDB](systems/engines.md) | 有序键与 SST | 一个键经历多轮合并后，旧值何时能删除 |
| [GFS / HDFS](systems/gfs.md) | 大文件中的 Chunk 或 Block | 位置由谁提供，文件内容从谁手里读取 |
| [Ceph](systems/ceph.md) | RADOS 对象与 PG | 某台主机离开后，哪些对象要迁移 |
| [Dynamo](systems/dynamo.md) | 键、版本与副本集合 | 两次并发修改怎样发现与合并 |
| [Bigtable / HBase](systems/bigtable.md) | 有序行范围 | 一条行键如何决定查询和写入热点 |
| [Spanner](systems/spanner.md) | 复制组、事务与时间戳 | 两个组如何共同决定事务结果 |

## 从操作系统入门 { #os }

**Operating Systems: Three Easy Pieces** 是适合补操作系统背景的开放教材。可以先跳到 [Persistence 部分](https://pages.cs.wisc.edu/~remzi/OSTEP/)，按下面的顺序读。遇到系统调用名称时，先看对应手册页的 DESCRIPTION 和 RETURN VALUE，再看错误条件。

1. [Hard Disk Drives](https://pages.cs.wisc.edu/~remzi/OSTEP/file-disks.pdf)。先用纸笔算出旋转一圈的时间，再看调度器为什么可能改变请求顺序。
2. [RAID](https://pages.cs.wisc.edu/~remzi/OSTEP/file-raid.pdf)。把容量、读吞吐、小写代价和容错分别列成一行，避免只记住级别编号。
3. [Flash-based SSDs](https://pages.cs.wisc.edu/~remzi/OSTEP/file-ssd.pdf)。画出逻辑地址到物理页的映射，在擦除一个块前数一数必须搬走多少有效页。
4. [Linux VFS](https://docs.kernel.org/filesystems/vfs.html)和 [blk-mq](https://docs.kernel.org/block/blk-mq.html)。第一遍只关心构件之间的职责，函数指针与结构体字段可以留到以后。

再读 2014 年 OSDI 的 [All File Systems Are Not Created Equal](https://www.usenix.org/conference/osdi14/technical-sessions/presentation/pillai)。带着一段自己的文件更新代码，标出它假设哪一步先持久化。论文讨论的是特定实现与时期的崩溃行为，当前环境应回到实际文件系统与接口文档核对。

## 顺着论文读经典系统 { #papers }

### 2003 · The Google File System

[原论文与下载入口](https://research.google/pubs/the-google-file-system/)。先看图 1 和图 2，用不同颜色标出请求位置、传输数据、决定写入顺序的连线。读到 record append 时，解释客户端重试为什么有可能产生重复记录。

### 2006 · Bigtable

[原论文与下载入口](https://research.google/pubs/bigtable-a-distributed-storage-system-for-structured-data/)。先读第 2 节的数据模型和第 5 节的 Tablet 管理。尝试为两个相反的查询设计行键，一个查询同一用户的一周历史，另一个查询全站最近一分钟的变化。

### 2006 · Ceph

[OSDI 论文页面](https://www.usenix.org/conference/osdi-06/ceph-scalable-high-performance-distributed-file-system)。先看客户端、元数据和对象存储怎样分工。再对照[今天的 Ceph 架构](https://docs.ceph.com/en/latest/architecture/)，找到 RBD、CephFS 和 RGW 共享的底座。

### 2007 · Dynamo

[原论文 PDF](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf)。第 4 节是重点。先用三副本建立固定读写集合模型，再加上暂时替代副本。给购物车设计一次并发增加与删除，判断简单取并集会出什么问题。

### 2012 · Spanner

[OSDI 论文与报告](https://www.usenix.org/conference/osdi12/technical-sessions/presentation/corbett)。先读 TrueTime，再读第 4 节的事务实现。尝试指出组内复制、跨组提交和时间不确定性各自解决什么问题。

### 2014 · Raft

[论文扩展版](https://raft.github.io/raft.pdf)与[可视化入口](https://raft.github.io/)。把图 2 当作查阅规则用的表格。第 5 节只跟踪三台机器，最后回到图 8，解释为什么旧任期记录不能仅靠当前副本计数直接宣告提交。

## 与 Python 工作流一起读 { #tools }

- 对照 [Python io](https://docs.python.org/3/library/io.html)、[os.fsync](https://docs.python.org/3/library/os.html#os.fsync) 和 [Linux fsync(2)](https://man7.org/linux/man-pages/man2/fsync.2.html)，找出语言层缓冲和内核同步的边界。
- 阅读 [SQLite 隔离说明](https://www.sqlite.org/isolation.html) 后，用两条连接改变事务顺序，比较哪些时刻能观察到新行。
- 同时打开 [Parquet 文件布局](https://parquet.apache.org/docs/file-format/)和 [PyArrow read_table](https://arrow.apache.org/docs/python/generated/pyarrow.parquet.read_table.html)，将 `columns`、`filters` 分别对应到可跳过的列块和行组。
- 最后读 [Iceberg 规范](https://iceberg.apache.org/spec/)，先检索 snapshots、manifests 和 metadata JSON，沿着一条表版本引用追到数据文件。

## 一张可以复用的读书表 { #template }

每读完一个系统，用自己的话填写这六项。若某一项说不清楚，回到论文寻找请求流程、失败案例或实验条件。

| 问题 | 应记录的证据 |
| --- | --- |
| 最常见的负载是什么？ | 请求大小、读写比例、局部性和并发 |
| 最小可独立管理的单位是什么？ | 文件、块、对象、行、分片或日志条目 |
| 正常路径经过谁？ | 控制消息、数据字节和确认消息各自的路线 |
| 写成功意味着什么？ | 在哪个时间点、什么故障范围内保留了哪些内容 |
| 最坏的中断点在哪里？ | 提交前后、主节点切换、网络隔离或恢复中再次失效 |
| 用什么实验反驳自己的理解？ | 只改一个变量，写下预期，再选能区分解释的指标 |
