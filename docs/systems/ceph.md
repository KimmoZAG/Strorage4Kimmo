---
title: "Ceph 如何在没有中央查表的情况下定位数据？"
description: "从 RADOS 对象映射到归置组与 OSD。推演节点退出后的重映射和恢复。"
kind: lesson
part: 3
number: 8
minutes: 8
---

# Ceph 如何在没有中央查表的情况下定位数据？

假设有数十亿个对象，每个对象三份副本。如果每次读取都要找一台服务器查询“对象在哪里”，这台服务器的查询负载和位置表都很可观。Ceph 的关键思路是，给客户端分发一张相对紧凑的集群图，让它和存储节点按同一套规则计算位置。

## 先找出四个角色 { #roles }

**RADOS** 是 Ceph 的分布式对象存储底座。其上的 RBD 提供块设备，CephFS 提供文件系统，RGW 提供 S3 等对象接口。上层的一个文件、一个块卷或一个大 S3 对象，都可能拆成多个底层 RADOS 对象。

| 角色 | 主要职责 | 哪些请求需要它 |
| --- | --- | --- |
| MON，Monitor | 通过仲裁维护权威集群图及成员状态 | 客户端获取和更新集群视图 |
| OSD | 读写对象，参与复制、故障恢复与校验 | 核心数据路径 |
| MDS | 管理 CephFS 的目录、文件名、权限等元数据 | CephFS 文件操作 |
| RGW | 在 HTTP 对象 API 与 RADOS 之间转换 | 使用对象网关的客户端 |

这张表省略了 Manager 等管理服务。说“客户端直连 OSD”时，指的是懂 RADOS 协议的客户端，例如 librados 和部分上层驱动。使用 S3 API 的外部客户端会先连接网关。

## 为什么还要有一层 PG { #pg }

<figure class="flow">
  <ol>
    <li><strong>对象标识</strong><span>pool + object</span></li>
    <li><strong>归置组</strong><span>PG</span></li>
    <li><strong>放置计算</strong><span>CRUSH 与映射</span></li>
    <li><strong>服务节点</strong><span>OSD 集合</span></li>
  </ol>
  <figcaption>对象所属的池与标识决定归置组，集群图和规则再把归置组映射到节点集合。</figcaption>
</figure>

池（pool）是带有复制或纠删码策略等属性的逻辑集合。对象标识通过散列和池参数映射到归置组（Placement Group，PG）。多个对象共享一个 PG。集群因而可以按 PG 管理副本关系、状态和迁移，避免为每个对象单独维护一套全局位置记录。

把一个对象记作 `part-19`。假设它位于某个池的 PG 42，当前服务集合（acting set）为 `[7, 12, 3]`，主 OSD 为 7。这是教学用结果。真实映射还受池设置、集群图版本、临时覆盖和重映射等因素影响，不能用简单的 `hash(key) % 磁盘数` 替代。

## CRUSH 怎样表达故障域 { #crush }

CRUSH 使用层级拓扑、设备权重与放置规则。可以把磁盘组织到主机、机架和机房，要求三个副本分布在不同主机或不同机架。权重影响目标份额，规则约束哪些位置可以一起承载同一 PG。

假设有三台主机，每台两块盘。把副本放在 OSD 0、1、2 上，若 0 和 1 都在主机 A 内，一次主机故障会带走两份。按主机分散以后，一台主机退出通常只影响其中一份。如果整个集群只有两个机架，规则却要求三个不同机架，增加同机架的硬盘也不能满足该约束。

## 写入和故障恢复怎样发生 { #recovery }

在正常三副本池中，客户端将写入发送给 PG 的主 OSD，由它协调其他应参与写入的 OSD，满足当前协议和持久化要求后再确认。不要把这里的 `size` 和 `min_size` 机械等同于 Dynamo 的 N 和 W。`size` 是目标副本数，`min_size` 是降级时允许相关 I/O 的最低副本门槛之一，正常写入并不意味着只等最少数量的回复。

若 OSD 12 退出，可能出现以下过程。

1. **检测与更新视图**。OSD 之间的心跳和监视器维护的图反映新状态。暂时 down 和被标记 out 的含义不同，后者会影响目标放置。
2. **对等协商（peering）**。相关 OSD 对照历史、日志与已有副本，确定可以继续工作的权威状态。仅知道新的目标列表，还不能直接对外提供正确数据。
3. **降级服务与恢复**。PG 满足活动条件和相应门槛后，可能在冗余尚未补齐时继续工作。随后通过恢复或回填将缺少的数据复制到合适的目标。
4. **回到稳定状态**。PG 恢复预期放置与副本数量。恢复流量会使用正常请求也需要的网络和磁盘资源，因此需要关注降级期间的尾延迟。

## 把它与 HDFS 放在一起 { #compare }

HDFS 客户端通常向 NameNode 获取文件的块位置。Ceph 的 RADOS 客户端利用集群图计算对象的 PG 与目标集合。两者都尽量让大块数据绕开集中管理服务，但元数据形式和放置方式不同。CephFS 仍需 MDS 管理路径，CRUSH 解决的是对象放置问题，无法替代全部文件元数据。

??? question "在三台主机、三副本且要求主机隔离的集群中，一台主机长期退出，为什么无法补回三份？"
    只剩两个满足条件的故障域。即使它们剩余容量很多，也无法在第三个独立主机上放置副本。容量余量与拓扑余量都要做预算。

## 参考资料 { #sources }

- [Ceph 2006 年 OSDI 论文](https://www.usenix.org/conference/osdi-06/ceph-scalable-high-performance-distributed-file-system)提出分布式文件系统的总体设计。
- [Ceph 架构文档](https://docs.ceph.com/en/latest/architecture/)描述 RADOS、客户端、PG 与恢复。
- [CRUSH Maps](https://docs.ceph.com/en/latest/rados/operations/crush-map/) 和 [Pools](https://docs.ceph.com/en/latest/rados/operations/pools/)用于核对规则、权重和副本设置。
