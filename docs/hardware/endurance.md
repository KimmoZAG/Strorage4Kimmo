---
title: "一块 SSD 能撑多久？"
description: "用实际写入量换算 TBW、DWPD，理解设备写缓存、掉电保护与健康日志的边界。"
kind: lesson
part: 2
number: 6
minutes: 6
---

# 一块 SSD 能撑多久？

采购表上有两块 2 TB SSD，一块标着 1200 TBW，另一块写着 1 DWPD、5 年。训练任务每天写 600 GB，可以直接比较吗？要先对齐容量、年限和计量位置，再考虑写入途中断电会怎样。

## 把耐久度放到同一单位 { #rating }

**TBW（Terabytes Written）**通常表示按产品规定的条件，可计入耐久度额度的累计主机写入量，单位 TB。**DWPD（Drive Writes Per Day）**把额度换成在给定年限内每天可以写满多少遍用户容量。数字是规格或保修口径，不是预测硬盘失效日期的倒计时。

按十进制单位和每年 365 天做预算。

```text
DWPD = 额定 TBW ÷ (盘容量 TB × 365 × 年数)
额定 TBW = DWPD × 盘容量 TB × 365 × 年数
```

若第一块也是五年期，`1200 / (2 × 365 × 5) ≈ 0.329 DWPD`，即每天约 658 GB。第二块则为 `1 × 2 × 365 × 5 = 3650 TBW`。每天写 600 GB 的负载五年约写 1095 TB。第一块虽在纸面额度内，增长余量只有 105 TB。还要确认产品保修年限、工作负载规定和先达到哪一个限制。

## 训练任务究竟写了多少 { #workload }

假设每隔 15 分钟保存一个 4 GB 的完整检查点，全天运行就有 96 次，累计 384 GB。再加每日 120 GB 预处理暂存、80 GB 数据库和索引更新，合计 584 GB。只保留最近三份检查点可以减少占用空间，却不会撤销过去的写入。

1. 先用业务日志估计每种输出写了多少。
2. 对照连续几天设备侧的主机写入计数增量。检查其他进程、文件系统日志、临时排序和后台合并产生的流量。
3. 再区分设备内部的闪存写放大。若厂商 TBW 按主机写入量定义，就用主机口径比较，不要再把 NAND 写放大乘一次。

可以压缩检查点、降低保存频率或改用增量保存。压缩会占用算力，降低频率会增加宕机重算量，增量链则需要定期合并和恢复验证。比较时应把这些代价一同列出。

## 写成功与突然失去供电 { #power }

主机写请求完成时，设备可能暂时把数据保存在易失缓存。Linux 块层可以发出刷新命令，要求先前写入到达非易失介质。支持 FUA（Force Unit Access）的设备还可以对相应写命令施加持久化要求。上层文件系统按自己的顺序与恢复协议使用这些机制。

具备**掉电保护（PLP）**的设备可能靠电容维持一小段供电，把关键数据和映射信息保存下来。产品间的覆盖范围有差异，有些重点保护映射表或已存数据，有些还覆盖飞行中的写入。购买时应查具体型号的数据手册，不能单靠“企业级”三个字推断保证。

PLP 也无法替应用刷新尚在 Python 内存里的内容。数据库的预写日志和检查点发布仍要在正确的时刻同步。[Linux 里的保存流程](../linux/durability.md)可以和这里对着读。

## 怎样解读健康指标 { #health }

在有设备读取权限、已安装相应工具的机器上，可以用 `smartctl -a` 或 `nvme smart-log` 加上已确认的目标设备名读取健康日志。云主机和虚拟机不一定能访问物理盘的日志。

| 字段 | 应该关注的变化 |
| --- | --- |
| Data Units Written | 取时间差估计主机写入速率。NVMe 此字段通常以 1000 个 512 B 数据单位为一组报告，注意工具是否已转换 |
| Percentage Used | 厂商对寿命消耗的估计，可以达到或超过 100。它不是精确失效概率 |
| Available Spare、Critical Warning | 备用空间不足或关键告警应结合设备手册调查 |
| Media and Data Integrity Errors | 记录增量，排查数据完整性与恢复能力 |
| Temperature、Unsafe Shutdowns | 与掉速、掉电和重启的时间线对齐 |

一次健康检查通过不保证明天不会故障。维护上更有用的组合是趋势记录、告警、可验证的独立备份和可执行的换盘流程。

??? question "升级到两倍容量，同一 DWPD 和年限下可以写多少？"
    每日主机写入额度和额定累计写入量都翻倍。比较不同产品前还要核对年限、工作负载和厂商保修条款。

## 参考资料 { #sources }

- [Kingston 对 TBW 与 DWPD 的说明](https://www.kingston.com/en/blog/servers-and-data-centers/understanding-ssd-endurance-tbw-dwpd)列出换算关系。
- [Solidigm 的 SSD 选型说明](https://www.solidigm.com/content/dam/solidigm/en/site/products/technology/what-you-should-know-about-ssd%27s/documents/220064-Solidigm-SSDBuyerConsiderations-WP-Final-v2.pdf#page=5)通过实际产品解释额定主机写入量和保修期。
- [NVMe 健康日志字段说明](https://learn.microsoft.com/en-us/windows/win32/api/nvme/ns-nvme-nvme_health_info_log)给出写入单位与寿命估计定义。
- [Linux 写缓存控制文档](https://docs.kernel.org/block/writeback_cache_control.html)介绍刷新和 FUA 标志。
