---
title: "从 fio 报告到真实训练负载"
description: "把队列深度、缓存状态和尾延迟记进实验条件。用只读测试检验换盘能否加速训练。"
kind: lesson
part: 2
number: 7
minutes: 7
---

# 从 fio 报告到真实训练负载

“这块盘有多快”缺少可重复的条件。把问题缩成“同一个文件，4 KiB 随机读，单任务的队列深度从 1 到 8，吞吐量和 P99 怎么变”，就能设计一个小而清楚的实验。

## 先写测试协议 { #protocol }

固定文件系统、数据大小、访问模式、I/O 引擎、块大小、读写比和任务数。只改变一个自变量。在本例中是 `iodepth`。记录吞吐、IOPS、平均总延迟和完成延迟分位数，并检查实际深度分布。最后再用真实数据加载器核对收益。

下面需要 Linux、Bash、GNU coreutils 和 Flexible I/O Tester。先确认 `fio --version` 输出类似 `fio-3.28`。部分 Python 环境里的同名 `fio` 是地理数据工具 Fiona，命令含义完全不同。

!!! warning "本实验只给新建的小文件做只读测试"
    准备阶段在独立临时目录写入 64 MiB 随机内容，测试阶段会产生读负载。仅在可用的实验环境中运行，不要把文件路径替换成块设备或业务数据。若 `/tmp` 是 tmpfs，测到的将不是本地磁盘性能。

## 一次可重复的小测试 { #run }

把下面整段保存为 `read-demo.sh`，在终端执行 `bash read-demo.sh`。脚本退出时只清理自己新建的测试文件和目录。

```bash
set -eu
fio --version
dir=$(mktemp -d /tmp/guide-fio.XXXXXXXX)
file="$dir/sample.bin"
trap 'rm -f -- "$file"; rmdir -- "$dir"' EXIT
findmnt -T "$dir" -o TARGET,SOURCE,FSTYPE
dd if=/dev/urandom of="$file" bs=1M count=64 conv=fsync status=none

for depth in 1 8; do
  fio --name="read-$depth" --filename="$file" --readonly \
      --allow_file_create=0 --ioengine=libaio --direct=1 \
      --rw=randread --bs=4k --size=64M --numjobs=1 \
      --iodepth="$depth" --time_based --runtime=5 \
      --randrepeat=1 --group_reporting
done
```

`--readonly` 限制 fio 只读，`--allow_file_create=0` 防止它另建目标。`libaio` 和 `direct=1` 搭配，使这次 Linux 测试可以利用异步直接读取。若文件系统不支持直接 I/O，可能返回 `Invalid argument`。可以选择支持直接 I/O 的本地测试目录。若改为缓冲读取，需要重新标记实验条件。

文件只有 64 MiB，5 秒内会反复访问。它适合验证工具和观察排队，宿主机或设备缓存仍可能参与。不要把它拿去比较厂商的整盘极限。

## 读一份实测报告 { #report }

以下是本手册在 WSL 2、Linux 6.6、ext4 虚拟磁盘、fio 3.28 上的一次运行。每档 5 秒，单任务，4 KiB 随机直读。两组均报告 `err=0`，`IO depths` 显示主要落在目标深度。

| 指标 | 深度 1 | 深度 8 |
| --- | --- | --- |
| IOPS | 6957 | 约 45,000 |
| 有效带宽 | 27.2 MiB/s | 176 MiB/s |
| 平均总延迟 lat | 141.89 μs | 177.07 μs |
| 完成延迟 clat 的 P99 | 223 μs | 379 μs |

先做两个交叉检查。`6957 × 4 / 1024 ≈ 27.18 MiB/s`，与带宽一致。`45000 × 0.00017707 ≈ 7.97`，接近八个平均在途请求。注意报告里的 `slat` 是提交阶段，`clat` 是从提交到完成，`lat` 是总延迟。不要把 `clat` 的 P99 当成应用请求的 P99。

本次带宽约增至 6.5 倍，完成延迟 P99 也增至约 1.7 倍。批量扫描可能欢迎更高的吞吐，而如果服务在此统计口径下要求 P99 低于 300 μs，深度 8 已经越过目标。可以再测试 2 和 4，找出满足延迟约束的最高吞吐点。

## 怎样从微基准回到训练 { #application }

- **对照缓存**。有效工作集大于几层缓存时重新测量，记录首次读与重复读。直接 I/O 不能保证绕过设备、虚拟化或远端缓存。
- **对照格式**。用真实分片大小、列投影、压缩算法和随机采样方式跑数据管道。记录样本每秒和取批 P99。
- **改变顺序并重复**。交替测试两个深度，报告多轮分布而非最好的一次。保留时间序列以观察其他负载、温度与后台整理。
- **分别测读与写**。只读结果不能预测检查点持久化成本。写测试需要单独的可丢弃空间、清楚的写入预算和同步语义。

??? question "如果 fio 带宽提升六倍，完整训练为什么只提升 5%？"
    fio 只覆盖指定的 I/O 模式。训练还包括解压、解析、拼接、主机到加速器的数据移动与计算。预取也可能已把大部分读取藏在计算时间里。回到[性能排查](../linux/observe.md)，测关键路径上的真实等待。

## 参考资料 { #sources }

- [fio 官方文档](https://fio.readthedocs.io/en/latest/fio_doc.html)中的 I/O 引擎、队列深度与输出解释是核对测试条件的首选。
- [Linux open(2)](https://man7.org/linux/man-pages/man2/open.2.html)说明直接 I/O 的文件系统限制与对齐要求。
