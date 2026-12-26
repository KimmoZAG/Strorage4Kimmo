---
title: "PostgreSQL 和 RocksDB 如何找一条记录？"
description: "用同一个特征键比较页内更新、追加写入、布隆过滤器和后台合并。"
kind: lesson
part: 3
number: 3
minutes: 8
---

# PostgreSQL 和 RocksDB 如何找一条记录？

特征服务要读取 `user:42` 最新的向量。它每小时全量更新一次，白天几乎全是查询，夜里又要写入数百万条记录。存储引擎需要决定，什么时候把数据整理好顺序，又愿意让读者为查新版本付出多少额外工作。

## B+ 树怎样缩小查找范围 { #btree }

先用经典 B+ 树理解数据库索引。每个节点容纳许多键，内部节点用分隔键选择子树，叶子层按键顺序保存索引项。叶子之间可以顺序遍历，适合区间查询。一个页可以指向许多子页，所以树往往不深。

假设每个内部页平均指向 200 个子页，每个叶页容纳 200 个索引项。根页、一级内部页和叶页三层就可以容纳约 `200³ = 800 万` 个索引项。这是容量估算，实际页利用率、键大小、重复值与实现都会改变结果。根页和热门内部页常在缓存中，三层访问也不等于三次随机读盘。

<figure class="flow">
  <ol>
    <li><strong>根页</strong><span>选择范围</span></li>
    <li><strong>内部页</strong><span>缩小范围</span></li>
    <li><strong>叶页</strong><span>找到记录位置</span></li>
    <li><strong>堆表页</strong><span>检查可见版本</span></li>
  </ol>
  <figcaption>以 PostgreSQL 普通索引扫描为例，索引与表数据分开存放。</figcaption>
</figure>

PostgreSQL 把这种有序索引称为 B-tree。普通索引项可以指向堆表中的元组位置。读者还要按当前事务快照判断记录是否可见。覆盖查询所需的列都在索引中，且可见性映射说明相关堆页对所有事务可见时，才有机会通过仅索引扫描避免访问堆页。

更新时，PostgreSQL 通常创建新的行版本。是否还要新增索引项取决于哪些列变了、页面是否有空间、能否使用 HOT 等条件。索引页空间不足时可能分裂，旧行版本和旧索引项也需要后续清理。不能把整套数据库简单想成一棵原地修改的树。

## LSM 把排序工作分到多个时间点 { #lsm }

以 RocksDB 的典型配置为例。写入先由 WAL 提供恢复依据，并进入有序的内存结构 MemTable。达到阈值后，冻结的内存表被刷成不可变的有序文件 SST。后台合并（compaction）再整理这些文件、删除不再需要的旧版本并控制重叠。

<figure class="flow">
  <ol>
    <li><strong>新版本</strong><span>WAL 保障恢复</span></li>
    <li><strong>MemTable</strong><span>内存排序</span></li>
    <li><strong>L0 文件</strong><span>键区间可重叠</span></li>
    <li><strong>更低层</strong><span>合并整理</span></li>
  </ol>
  <figcaption>LSM 的写入路径。WAL 是否同步取决于写入选项，刷表与后台合并也有独立时机。</figcaption>
</figure>

现在假设磁盘里已有三个状态。

| 位置 | `user:42` 的内容 |
| --- | --- |
| 活跃 MemTable | 序号 108，向量 C |
| 最近的 L0 文件 | 序号 103，向量 B |
| 更低层的 SST | 序号 87，向量 A |

普通最新读先命中 C。若读者持有序号 105 的快照，C 太新，仍需返回 B。若序号 108 是删除标记，普通最新读得到“不存在”，不能继续往下把 A 当成有效值。后台合并只有在旧快照与更低层旧版本都允许时，才能安全去掉删除标记。

## 哪些文件可以干脆跳过 { #bloom }

查询不存在的键时，若逐个读取所有候选 SST，延迟会很高。引擎可以先看文件的键范围，再用**布隆过滤器（Bloom filter）**判断该键是否可能存在。在集合构建正确、查询规则一致的前提下，回答“不在”就可以跳过，回答“可能在”仍需验证。

以标准分层合并为例，L0 的多个文件范围可能重叠，后续各层在层内通常维持不重叠的键区间。点查只需在每层考虑相应候选文件。范围扫描则可能要合并多个有序迭代器，并处理快照、删除标记与重复版本。不同合并策略的取舍也不同。

## 读、写与空间三种放大 { #tradeoffs }

- **写放大**。业务写入 10 GiB，WAL、刷表和多轮合并总共向文件系统写了 60 GiB，此口径下为 6 倍。SSD 自身还可能产生[另一层写放大](../hardware/ssd.md)。
- **读放大**。为了得到一条有效结果，需要查多少位置、读取多少额外字节？缓存命中、过滤器与文件重叠都会影响它。
- **空间放大**。当前有效数据 100 GiB，旧版本、重复文件和合并临时空间使占用达到 150 GiB，此时约为 1.5 倍。计算时要注明是否包含 WAL 与备份。

## 回到夜间的批量更新 { #decision }

如果采用 LSM，观察持续写入几小时后的合并积压、写入停顿和查询尾延迟。若只测空库前一分钟，可能只测到内存接收速度。若采用关系数据库，检查索引数量、事务批次、热点页竞争、缓存命中和旧版本清理。

选择时还要比较事务、二级索引、复杂过滤与运维能力。RocksDB 是可嵌入的键值引擎，PostgreSQL 是完整数据库服务。引擎的数据结构只是系统选择中的一项变量。

??? question "把所有 Bloom filter 做得更大，就能消除 LSM 的读取成本吗？"
    更大的过滤器可能减少误判和无效文件读取，但占用缓存预算。真实存在的键仍需读取内容，范围扫描、旧快照和合并竞争也不会消失。

## 参考资料 { #sources }

- [PostgreSQL B-tree 索引](https://www.postgresql.org/docs/current/btree.html)和[仅索引扫描](https://www.postgresql.org/docs/current/indexes-index-only-scans.html)说明索引项与堆表之间的关系。
- [RocksDB 总览](https://github.com/meta/rocksdb/wiki/RocksDB-Overview)、[分层合并](https://github.com/meta/rocksdb/wiki/Leveled-Compaction)和[布隆过滤器](https://github.com/meta/rocksdb/wiki/RocksDB-Bloom-Filter)给出实现细节。
