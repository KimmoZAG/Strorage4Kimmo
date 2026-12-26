---
title: "在 S3 上发布一份完整的数据集"
description: "用版本目录、清单和条件写入避免读到半批数据。辨别接口保证与后端纠删码实现。"
kind: lesson
part: 3
number: 9
minutes: 7
---

# 在 S3 上发布一份完整的数据集

一次特征任务生成 256 个 Parquet 文件。训练器每分钟扫描一次存储桶。第 120 个文件刚上传完，它就开始训练，最终少读了一半数据。即使存储服务完全正确、每个对象都立刻可见，仍然会发生这种错误。

## 单个对象的承诺 { #one-key }

以 Amazon S3 的通用存储桶和普通对象 API 为例。对象由桶与键定位，开启版本管理后还可以指定版本 ID。Amazon S3 对对象的成功写入、覆盖和删除提供强读后写一致性，随后发起的相应读取和列举可以观察到修改。对于单个键的覆盖，并发读者会得到完整旧对象或完整新对象。

这不能把 256 个独立的 PUT 变成一笔原子事务。列举恰好显示 120 个已完成的对象，完全符合接口保证。对象存储兼容产品也可能有各自的并发与一致性语义，选择前应查目标服务的说明。

多段上传（multipart upload）解决的是一个大对象的分段传输和失败重试。完成多段上传后才形成可按目标键读取的完整新对象。它没有顺带处理其他 255 个对象的提交。中断且不再使用的多段上传还需要显式终止或设置生命周期清理。

## 让一个小对象控制整批数据 { #publication }

为每次构建分配一次性版本 ID。所有分片只写一次，完成校验后生成清单。让训练器从稳定键 `current.json` 读取一个很小的引用。

```text
features/
  versions/v17/part-000.parquet
  versions/v17/part-001.parquet
  versions/v17/manifest.json
  versions/v18/...
  current.json
```

一个缩小到两个分片的清单可以这样表示。真实系统还可以附带完整校验值、行组统计、特征生成代码版本和可复现实验所需的参数。

```json
{
  "version": "v17",
  "schema_version": 3,
  "rows": 2000,
  "files": [
    {"key": "features/versions/v17/part-000.parquet", "rows": 1040},
    {"key": "features/versions/v17/part-001.parquet", "rows": 960}
  ]
}
```

<figure class="flow">
  <ol>
    <li><strong>current.json</strong><span>选择 v17</span></li>
    <li><strong>manifest</strong><span>列出分片</span></li>
    <li><strong>读取内容</strong><span>并行范围读</span></li>
    <li><strong>验证版本</strong><span>记录训练输入</span></li>
  </ol>
  <figcaption>从稳定引用走向不可变内容。读者在一次训练开始时只解析一次 current.json。</figcaption>
</figure>

读者不要让每个工作进程在不同时间各自请求最新版本。由协调者先固定 v17，把同一份清单引用传给所有工作节点。即使发布者中途切换到 v18，已经开始的训练仍然使用 v17。只要旧内容保留，重跑同一版本也有了稳定入口。

## 两个发布者同时完成时 { #conditional }

A 和 B 都从 v17 开始计算。B 先发布 v19，A 后发布自己基于 v17 的 v18。若它们无条件覆盖指针，A 可能把 B 的更新悄悄盖掉。可以用条件写构造一次比较并交换。

1. 读取 `current.json` 及其 ETag，记住自己基于哪个状态计算。
2. 上传新分片并核对文件数、行数、模式和内容完整性。给不可变新键使用 `If-None-Match: *` 可以阻止意外覆盖已有对象。
3. 使用 `If-Match` 和之前读到的 ETag 更新指针。首次创建指针时使用不存在条件。
4. 前置条件失败时重新读取当前状态，显式决定重算、合并或放弃。若响应丢失，则先比对指针中的版本 ID 和发布 ID，再判断操作是否已生效。

将 ETag 视为条件请求使用的实体标记。多段上传或特定加密方式下，它不一定等于文件内容的 MD5。要验证文件应采用明确约定的校验机制。若需要更严密的多写者协调、跨表事务或单调世代号，可以引入专门的事务目录服务。

## 放置策略和对象 API 是两层问题 { #ec }

以一个公开可配置的例子说明底层冗余。假设 Ceph 的某个池使用 4+2 的纠删码配置，四个数据片生成两个校验片，采用可以恢复任意两个缺失片的编码，并将六片放在六个独立故障域。4 TiB 逻辑数据约需 6 TiB 原始容量，三副本则约需 12 TiB，均未计入对齐和元数据。

冗余节约的代价包括编码计算、部分更新的额外读写，以及故障时从多个幸存分片恢复内容的网络流量。这个例子用来解释常见后端取舍，不表示 Amazon S3 内部使用该布局。仅凭一个 S3 兼容接口无法推断提供者的物理实现。

## 清理与回滚也要有协议 { #gc }

新版本上传一半失败时，只留下没有被指针引用的对象。清理任务应区分仍在上传的构建、可回滚的历史版本和真正无人引用的孤立对象。给活跃训练保留租约或足够的保留期，先计算引用关系，再清理。把前一个清单留在独立历史里，回滚才有可靠的目标。

??? question "只要最后再写一个 _SUCCESS 标记，就可以反复覆盖同一目录吗？"
    如果旧标记仍在，读者可能把新旧文件混在一起。每次使用新版本路径、最后发布只指向这一代的引用，会让成功条件和回滚更清晰。

## 参考资料 { #sources }

- [Amazon S3 一致性模型](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html#ConsistencyModel)区分单键原子性与跨键更新。
- [S3 条件写](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)与[多段上传](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html)给出具体请求语义。
- [Ceph 纠删码池](https://docs.ceph.com/en/latest/rados/operations/erasure-code/)展示数据片与校验片的配置。
