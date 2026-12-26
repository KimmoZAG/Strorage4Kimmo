---
title: 术语表
kind: resource
description: 100 个存储术语的中英文对照、简明解释和对应章节。
---

# 术语表

从 Linux 文件接口到分布式数据集，共 100 个词条。输入中文、英文或缩写筛选，点击词条后的章节名查看具体例子。

<div class="term-tools"><input type="search" placeholder="筛选术语，如页缓存、WAL、IOPS" aria-label="筛选术语" id="term-query" autocomplete="off"><span id="term-tally" role="status"></span></div>

## Linux 文件与内存 { #group-linux }

### 虚拟文件系统 · VFS · Virtual File System { #vfs }

Linux 提供给各种文件系统的公共操作层。路径查找、打开和读写经过统一接口，具体工作由相应文件系统完成。 [路径、inode 与文件描述符](linux/files.md)

### 目录项 · Dentry · Directory Entry { #dentry }

内核中表达父目录、名字和文件对象关联的结构。名字查找结果可以被缓存。 [路径、inode 与文件描述符](linux/files.md)

### 索引节点 · inode · Index Node { #inode }

标识文件系统中的文件对象并保存其元数据。同一个 inode 可由多个硬链接名字指向。 [路径、inode 与文件描述符](linux/files.md)

### 文件描述符 · FD · File Descriptor { #fd }

进程描述符表中的一个整数索引。Python 的 f.fileno() 可以取得底层 fd。 [路径、inode 与文件描述符](linux/files.md)

### 打开文件描述 · Open File Description { #ofd }

一次打开所建立的内核状态，包括当前偏移和文件状态标志。dup 产生的描述符可以共享它。 [路径、inode 与文件描述符](linux/files.md)

### 系统调用 · System Call { #syscall }

程序请求内核完成操作的入口。Python 一次方法调用和一次系统调用并非总是一一对应。 [追踪一次写入](labs/trace.md)

### 页缓存 · Page Cache { #page-cache }

由内核维护的文件内容缓存。不同进程可复用同一文件的已缓存区域。 [页缓存与 mmap](linux/cache.md)

### 页缓存的管理单位 · folio { #folio }

内核用来管理一块或多块连续物理页的内存单元。页缓存可按 folio 组织数据，不能据此假设每次读请求只取一页。 [跨页读取](linux/cache.md#boundary)

### 脏页与写回 · Dirty Page · Writeback { #dirty }

脏页保存尚未同步到后端的修改。写回是将这些修改送往存储的过程。 [Python 读写全程](linux/io-path.md)

### 预读 · Readahead { #readahead }

检测到连续访问时，提前请求可能即将用到的数据。全随机访问下也可能多读。 [页缓存与 mmap](linux/cache.md)

### 内存映射 · mmap · Memory Mapping { #mmap }

把文件的一段映射进进程虚拟地址空间。实际访问时才可能触发读取。 [页缓存与 mmap](linux/cache.md)

### 缺页 · Page Fault { #fault }

进程访问尚未建立可用映射的地址时触发的事件。并非每次缺页都必须访问设备。 [页缓存与 mmap](linux/cache.md)

### 刷新应用缓冲 · flush { #flush }

在 Python 文件对象上，把尚未提交给底层流的内容交出去。设备命令里的 flush 位于另一个层次。 [Python 读写全程](linux/io-path.md)

### 文件同步 · fsync { #fsync }

等待指定文件的数据与所需元数据同步。创建或改名之后还要单独考虑目录项的持久性。 [原子替换与持久化](linux/durability.md)

### 原子性 · Atomicity { #atomic }

在约定的观察范围内，一个操作表现为整体生效或不生效。必须说明范围是一条记录、一个名字还是多文件事务。 [原子替换与持久化](linux/durability.md)

### 持久性 · Durability { #durability }

一项已确认修改能在约定的故障后保留。说明保证前要先说明故障是进程退出、断电还是整机丢失。 [原子替换与持久化](linux/durability.md)

### 区段 · Extent { #extent }

用起点与长度描述一段连续块的映射，减少逐块记录地址的开销。 [文件系统与日志](linux/filesystem.md)

### 延迟分配 · Delayed Allocation · delalloc { #delalloc }

文件系统先接受缓冲写入，等写回时再为待写范围选择具体区段。用 filefrag 可以观察某些文件在同步前后的映射变化。 [查看延迟分配](linux/filesystem.md#lab)

### 文件空洞 · Sparse File · Hole { #hole }

稀疏文件中逻辑上存在但没有分配数据块的范围，读取可得到零。反过来，读到零不能证明存在空洞。 [定位文件空洞](linux/filesystem.md#sparse)

### 文件系统日志 · Journal { #journal }

给一组文件系统更新留下恢复依据。记录元数据日志不等于提供应用层多文件事务。 [文件系统与日志](linux/filesystem.md)

### 写时复制 · CoW · Copy on Write { #cow }

修改时分配新内容位置或复制共享数据，旧引用仍可使用原版本。快照常利用这种机制。 [文件系统与日志](linux/filesystem.md)

### 逻辑卷管理 · LVM · Logical Volume Manager { #lvm }

把物理卷 PV 组织成卷组 VG，再划分逻辑卷 LV。文件系统可以建在逻辑卷之上。 [块层与设备队列](linux/blocks.md)

### 块 I/O 描述 · bio { #bio }

内核用来描述一笔块 I/O 的结构，关联设备、扇区范围、操作和内存片段。 [从文件偏移到块请求](linux/blocks.md#bio)

### 块层请求 · request { #block-request }

由块层组织并交给驱动的工作单元。兼容且相邻的读写可以合并，过大的范围也可能被拆分。 [拆分和合并](linux/blocks.md#block-layer)

### 统计扇区 · Sector { #stat-sector }

Linux 块设备统计中的一个读写扇区代表 512 字节。这个计数单位可能与设备的逻辑或物理块大小不同。 [设备计数换算](linux/blocks.md#lab)

### 多队列块层 · blk-mq { #blk-mq }

Linux 用来组织块 I/O 请求、调度、派发与完成的多队列机制。 [块层与设备队列](linux/blocks.md)

### 直接内存访问 · DMA · Direct Memory Access { #dma }

驱动安排好地址映射后，设备可与主机内存直接传输数据。普通缓冲读之后仍可能由内核向用户空间复制。 [命令和数据的路径](linux/device.md#dma)

### 设备缓存刷新 · Cache Flush { #device-flush }

要求设备把先前已完成的相关写入置于非易失保障之下。它作用的缓存层与 Python 缓冲不同。 [同步的约束](linux/device.md#flush)

### 强制单元访问 · FUA · Force Unit Access { #fua }

写请求带有相应约束时，设备需要在满足这笔写入的非易失要求后才报告成功。 [刷新与 FUA](linux/device.md#flush)

### 直接 I/O · O_DIRECT · Direct I/O { #direct }

尝试让文件数据绕过普通页缓存，可能有严格的对齐要求。同步持久性需要另外处理。 [直接 I/O 与异步 I/O](linux/async.md)

### 异步提交接口 · io_uring { #uring }

Linux 通过共享的提交和完成队列让应用批量处理异步请求。完成顺序可能改变。 [直接 I/O 与异步 I/O](linux/async.md)

## 硬件与性能 { #group-hardware }

### 每秒 I/O 操作数 · IOPS · I/O Operations per Second { #iops }

在指定层每秒完成的请求数。需要与平均请求大小一起看。 [延迟、IOPS 与带宽](hardware/metrics.md)

### 响应时间 · Latency { #latency }

从指定请求起点到完成所需的时间。起点不同，可能包含不同范围的排队和处理。 [延迟、IOPS 与带宽](hardware/metrics.md)

### 吞吐量 · Throughput · Bandwidth { #throughput }

单位时间完成的数据量。1 MiB 是 1,048,576 字节，1 MB 是 1,000,000 字节。 [延迟、IOPS 与带宽](hardware/metrics.md)

### 队列深度 · QD · Queue Depth { #qd }

同时允许或实际存在的在途请求数。用 Little 定律计算时应取实测时间平均值。 [延迟、IOPS 与带宽](hardware/metrics.md)

### 尾延迟 · P99 · 99th Percentile { #p99 }

约 99% 的样本不超过的延迟阈值。剩余约 1% 的慢请求可能主导整批等待。 [延迟、IOPS 与带宽](hardware/metrics.md)

### 设备统计 · iostat · await · aqu-sz { #iostat }

查看块设备吞吐、平均请求等待与平均队列长度。虚拟卷和底层盘可能观测到同一份 I/O。 [I/O 性能排查](linux/observe.md)

### I/O 负载工具 · fio · Flexible I/O Tester { #fio }

生成指定读写模式、访问粒度和并发负载的测试工具。先确认目标文件与只读限制。 [设计一次公平的测试](hardware/benchmark.md)

### 机械硬盘 · HDD · Hard Disk Drive { #hdd }

使用旋转磁盘与磁头记录数据。寻道、旋转等待和传输共同决定耗时。 [机械硬盘与寻道](hardware/hdd.md)

### 逻辑块地址 · LBA · Logical Block Address { #lba }

主机访问设备时使用的块编号。设备可以把相同编号映射到不同物理位置。 [机械硬盘与寻道](hardware/hdd.md)

### 叠瓦式磁记录 · SMR · Shingled Magnetic Recording { #smr }

让相邻磁道部分重叠以提高密度。随机覆盖可能引发更大范围的数据整理。 [机械硬盘与寻道](hardware/hdd.md)

### 固态硬盘与闪存 · SSD · Solid State Drive · NAND { #nand }

常见 SSD 使用 NAND 闪存。编程和擦除的粒度不同，控制器负责组织可写空间。 [闪存、FTL 与垃圾回收](hardware/ssd.md)

### 闪存转换层 · FTL · Flash Translation Layer { #ftl }

控制器中负责在逻辑地址和物理闪存位置之间建立映射的机制。 [闪存、FTL 与垃圾回收](hardware/ssd.md)

### 垃圾回收 · GC · Garbage Collection { #gc }

闪存回收时迁出仍有效的页，再擦除旧块以提供新的可写位置。 [闪存、FTL 与垃圾回收](hardware/ssd.md)

### 丢弃空闲范围 · TRIM · Discard { #trim }

文件系统告诉设备哪些逻辑范围不再需要保留。该提示并不保证立即物理擦除。 [闪存、FTL 与垃圾回收](hardware/ssd.md)

### 写放大 · WAF · Write Amplification Factor { #waf }

某层实际写入量与上层交付写入量之比。引擎、文件系统和 SSD 可以分别产生放大。 [闪存、FTL 与垃圾回收](hardware/ssd.md)

### 串行 ATA · SATA · Serial ATA { #sata }

连接硬盘和 SSD 的接口。某些 M.2 设备也使用 SATA。 [SATA、PCIe 与 NVMe](hardware/nvme.md)

### 高速串行总线 · PCIe · PCI Express { #pcie }

本地 NVMe SSD 常使用的互连。代际、通道数和协商状态决定链路上限。 [SATA、PCIe 与 NVMe](hardware/nvme.md)

### 非易失性存储命令接口 · NVMe · NVM Express { #nvme }

定义存储命令和队列等机制，常在本机 PCIe 链路上运行，也可以通过网络传输。 [SATA、PCIe 与 NVMe](hardware/nvme.md)

### 磁盘阵列 · RAID · Redundant Array of Independent Disks { #raid }

以条带、镜像和校验等方式组合多盘。不同级别的容错条件不同，RAID 0 没有数据冗余。 [RAID 与冗余](hardware/raid.md)

### 累计写入额度 · TBW · Terabytes Written { #tbw }

按产品规定的口径计算的累计写入量额定值，通常按主机写入字节计。 [寿命、掉电保护与健康度](hardware/endurance.md)

### 每日全盘写入次数 · DWPD · Drive Writes Per Day { #dwpd }

把耐久度额度换成指定年限内平均每天能写满几次用户容量。 [寿命、掉电保护与健康度](hardware/endurance.md)

### 掉电保护 · PLP · Power Loss Protection { #plp }

在失去外部供电时保护关键映射或在途数据的硬件和固件机制。需核对具体产品的覆盖范围。 [寿命、掉电保护与健康度](hardware/endurance.md)

## 存储引擎与索引 { #group-engines }

### 预写日志 · WAL · Write-Ahead Log { #wal }

在受保护的数据页写回之前先保存足以恢复变化的日志。不同数据库的日志格式和读取路径可能完全不同。 [SQLite 与预写日志](systems/wal.md)

### 检查点 · Checkpoint { #checkpoint }

在数据库中推进日志对应的数据落地或恢复起点。在训练中则指可恢复的模型、优化器等状态。 [SQLite 与预写日志](systems/wal.md)

### 快照 · Snapshot { #snapshot }

某一逻辑时刻的一致视图。读者可以固定快照读取，后续更新不必立即改变它的视图。 [复现 SQLite 快照](labs/sqlite.md)

### 多版本并发控制 · MVCC · Multiversion Concurrency Control { #mvcc }

保留多个数据版本，根据事务的可见性规则选择读取哪个版本。 [Spanner 与跨分片事务](systems/spanner.md)

### B+ 树 · B+ Tree · B-tree { #btree }

多路有序树，内部节点指导查找，叶子层支持有序遍历。索引项与表记录可能分开放置。 [B+ 树与 LSM 树](systems/engines.md)

### 日志结构合并树 · LSM Tree · Log-Structured Merge Tree { #lsm }

先在内存中接收有序更新，刷成不可变文件，再由后台分批合并。 [B+ 树与 LSM 树](systems/engines.md)

### 内存表 · MemTable · MemStore { #memtable }

暂存近期更新并服务部分读取的内存结构，达到阈值后可以刷入有序文件。 [B+ 树与 LSM 树](systems/engines.md)

### 有序字符串表 · SSTable · Sorted String Table { #sst }

按键顺序组织、写成后通常不再原地修改的文件。索引帮助定位目标数据块。 [B+ 树与 LSM 树](systems/engines.md)

### 后台合并 · Compaction { #compaction }

合并重写有序文件，控制重叠并在允许时清理旧版本。会占用读写带宽和临时空间。 [B+ 树与 LSM 树](systems/engines.md)

### 布隆过滤器 · Bloom Filter { #bloom }

概率型集合过滤器。正确构建和查询时，可排除一定不存在的键，命中仍可能是误判。 [B+ 树与 LSM 树](systems/engines.md)

### 删除标记 · Tombstone { #tombstone }

在采用不可变文件的 LSM 等系统中记录逻辑删除，避免更旧的值重新出现。 [B+ 树与 LSM 树](systems/engines.md)

### 行键与列族 · Row Key · Column Family { #rowkey }

行键决定有序访问和分片局部性。列族把相关列组织在一起，形成配置与存储边界。 [Bigtable 与 HBase](systems/bigtable.md)

### 连续行分片 · Tablet · Region { #tablet }

Bigtable 或 HBase 中按连续行键范围划分的管理单位，可以分裂、迁移与重新分配。 [Bigtable 与 HBase](systems/bigtable.md)

## 分布式协调与恢复 { #group-distributed }

### 分片 · Sharding · Partitioning { #shard }

将不同键或范围划入不同管理单元，分散容量和请求负担。 [分片与热点](systems/partition.md)

### 副本 · Replica · Replication { #replica }

同一份数据在其他位置的拷贝。副本的同步方式影响延迟、可用性与可见性。 [Dynamo 与副本一致性](systems/dynamo.md)

### 一致性哈希 · Consistent Hashing { #ring }

让节点加入或移除时只需迁移部分键的映射策略。名字中的一致性与读写一致性是两回事。 [分片与热点](systems/partition.md)

### 热点 · Hot Key · Hotspot { #hotspot }

一小组键、分片或服务器承载了不成比例的访问量。只均衡字节数可能解决不了问题。 [分片与热点](systems/partition.md)

### 仲裁集合 · Quorum · N / R / W { #quorum }

完成一次读写或决策所需的一组参与者。是否相交取决于数量与成员选择规则。 [Dynamo 与副本一致性](systems/dynamo.md)

### 线性一致性 · Linearizability { #linearizable }

每次操作都像在其调用与响应之间一次生效，已完成操作的实时先后关系受到尊重。 [Dynamo 与副本一致性](systems/dynamo.md)

### 最终一致性 · Eventual Consistency { #eventual }

在新更新停止、故障消除且修复机制有效等条件下，各副本最终收敛。它本身不承诺收敛时间。 [Dynamo 与副本一致性](systems/dynamo.md)

### 向量时钟 · Vector Clock { #clock }

用多个计数分量表示更新的因果关系。不能按分量相互包含的两个版本可能来自并发更新。 [Dynamo 与副本一致性](systems/dynamo.md)

### 网络分区与 CAP · Consistency · Availability · Partition Tolerance { #cap }

网络隔离时，系统可能必须在保持线性一致与让所有非故障侧请求都得到有效响应之间取舍。 [Dynamo 与副本一致性](systems/dynamo.md)

### 共识 · Consensus · Raft · Paxos { #consensus }

让一组参与者即使在部分节点失效时仍能按协议决定共同的值或日志顺序。 [Raft 共识](systems/raft.md)

### 任期 · Term { #term }

Raft 用来区分选举周期的单调编号。节点收到更高任期时需要按协议更新角色。 [Raft 共识](systems/raft.md)

### 幂等 · Idempotency { #idempotency }

同一逻辑请求被重复处理，最终效果与处理一次相同。稳定的请求 ID 可用于去重。 [Raft 共识](systems/raft.md)

### 两阶段提交 · 2PC · Two-Phase Commit { #two-phase }

跨参与组先准备再共同提交或放弃的协议。准备后无法确认决定时可能需要等待。 [Spanner 与跨分片事务](systems/spanner.md)

### 有界时间区间 · TrueTime · Commit Wait { #truetime }

以区间表达时钟不确定性。提交等待让系统对外确认之前能判定提交时间戳已经过去。 [Spanner 与跨分片事务](systems/spanner.md)

### 故障域 · Failure Domain { #fault-domain }

一组可能因某个共同故障同时失去服务的资源，例如同一主机或机架。 [Ceph 与 CRUSH](systems/ceph.md)

### 纠删码 · EC · Erasure Coding { #ec }

把数据切成多个数据片并生成冗余片，在给定缺失上限内重建内容。 [S3 与对象发布](systems/objects.md)

### 恢复点目标 · RPO · Recovery Point Objective { #rpo }

业务在故障后可以接受回退多远的数据时间范围，决定备份和复制频率。 [训练数据平台案例](systems/design.md)

### 恢复时间目标 · RTO · Recovery Time Objective { #rto }

故障后恢复到可接受服务水平的目标时间，包含发现、恢复、检查和重新启动。 [训练数据平台案例](systems/design.md)

## 接口、集群与分析数据 { #group-formats }

### 文件接口语义 · POSIX · Portable Operating System Interface { #posix }

一组操作系统接口规范。提供相似路径外观的系统，可能不具备相同的改名、锁或同步语义。 [块、文件与对象](systems/interfaces.md)

### 对象存储 · Object Storage · S3 { #object }

用桶和键定位对象，常用整对象写入与范围读取。跨对象的批量发布需要明确协议。 [S3 与对象发布](systems/objects.md)

### 实体标记 · ETag · Entity Tag { #etag }

表示资源一个版本的标记，可用于条件更新。不要把所有 ETag 都当作整个文件的内容校验值。 [S3 与对象发布](systems/objects.md)

### 范围读取 · Range GET { #range }

只请求对象的某个字节区间。适合读取文件尾或少量列块，碎片化请求会增加往返开销。 [Parquet 与 Iceberg](systems/parquet.md)

### 名字节点与数据节点 · NameNode · DataNode { #namenode }

在 HDFS 中，前者管理命名空间和块位置，后者负责实际数据的保存与传输。 [GFS 与 HDFS](systems/gfs.md)

### 分布式对象存储底座 · RADOS · Ceph { #rados }

Ceph 的底层对象存储，块设备、文件系统和对象网关可以建立在其上。 [Ceph 与 CRUSH](systems/ceph.md)

### 对象存储守护进程 · OSD · Object Storage Daemon { #osd }

Ceph 中承载对象、参与复制与恢复的存储服务。一个 OSD 标识和一台物理机不是同一概念。 [Ceph 与 CRUSH](systems/ceph.md)

### 归置组 · PG · Placement Group { #pg }

Ceph 在对象和 OSD 放置之间引入的管理单位。许多对象共享一个 PG 的放置和恢复状态。 [Ceph 与 CRUSH](systems/ceph.md)

### 放置算法 · CRUSH { #crush }

根据集群拓扑、权重和故障域规则计算 Ceph 数据的目标放置位置。 [Ceph 与 CRUSH](systems/ceph.md)

### 列式文件格式 · Apache Parquet { #parquet }

把文件按行组和列块组织，配合元数据支持选择列和跳过不相关区间。 [Parquet 与 Iceberg](systems/parquet.md)

### 行组与列块 · Row Group · Column Chunk { #row-group }

行组包含一批行，每列在该行组里的数据组成一个列块。 [测量 Parquet 读取量](labs/parquet.md)

### 列投影 · Column Projection { #projection }

读取阶段只选需要的列。若过滤还依赖其他列，读取器也可能需要相应列数据。 [测量 Parquet 读取量](labs/parquet.md)

### 谓词下推 · Predicate Pushdown { #predicate }

把过滤表达式交给下层读取器，让它有机会利用统计、索引或底层过滤减少工作。 [Parquet 与 Iceberg](systems/parquet.md)

### 列式内存表示 · Apache Arrow { #arrow }

规定列数组在内存中的布局与交换方式，适用于分析计算。它与 Parquet 文件格式承担不同职责。 [测量 Parquet 读取量](labs/parquet.md)

### 分析表格式 · Apache Iceberg { #iceberg }

通过表元数据、快照和清单描述一张表的当前内容及历史，支持原子提交与结构演化。 [Parquet 与 Iceberg](systems/parquet.md)

### 版本清单 · Manifest { #manifest }

列出属于某一版本的文件及其元数据。固定引用可以避免训练过程混入其他版本的分片。 [S3 与对象发布](systems/objects.md)
