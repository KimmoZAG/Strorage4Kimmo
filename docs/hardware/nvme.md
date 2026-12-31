---
title: "换上更快的固态盘，训练就能快起来吗？"
description: "分清传输通道和发命令的方式，再看程序能不能让设备同时做几件事。"
kind: lesson
part: 2
number: 4
minutes: 6
topics: "NVMe PCIe SATA M.2 多队列"
focus_on: motion
first_question: "换了 NVMe，谁还在等？"
more: "确认插槽是否兼容、链路是否降速时，再查 M.2、PCIe 和 NVMe"
try_first: ["inspect","查设备连接方式"]
---

# 换上更快的固态盘，训练就能快起来吗？

给训练机换了新盘，复制一个大文件明显快了。可是一张一张读图片、解码、再处理，整轮训练时间几乎没变。

## 设备能并行工作，程序也能吗？ { #in-flight }

一种写法是读一张、等它回来、解码，然后才决定读下一张。此时无论盘里能安排多少工作，程序每次只给它一件。

如果已经知道下一批要哪些图片，可以让后台提前取，前台同时处理当前这批。**能重叠的工作越多，设备的并行能力越可能派上用场。** 请求积压太多又会让每张图等得更久。

## 那产品名该怎么看？ { #connection }

装盘时先看外形和插槽是否匹配，例如 M.2。传数据需要通道，例如 PCIe。还要约定怎样发读写命令、怎样报告完成，这正是 NVMe 协议的工作。

回到训练，先量出程序在等数据、解码和计算上各花了多久。只有等待存储真的挡住了下一步，换盘才可能明显缩短整轮时间。

??? question "把等待取图的时间从 2 秒降到 1 秒，原来 100 秒的一轮能快多少？"
    假设这 2 秒完全挡住了其他工作，其余 98 秒不变，整轮变成 99 秒。局部用时减半，整轮只省了 1 秒。

<div data-reading-more></div>

你手里有一块 M.2 2280 SSD，插进某个看起来合适的插槽却没有被识别。另一块 M.2 能被识别，速度仍停在 SATA 水平。读懂这串产品名的第一步，是分别给外形、传输链路与命令协议找到位置。

## 把产品名拆成三层 { #layers }

![M.2 固态硬盘的控制芯片、闪存和边缘连接器示意](../images/hardware.webp){ .plate .small loading=lazy }

| 层次 | 典型名字 | 需要确认的事 |
| --- | --- | --- |
| 外形与连接 | 2.5 英寸、M.2、U.2 | 尺寸、接口键位、固定位置与散热 |
| 链路与总线 | SATA、PCIe、SAS | 主机支持哪种电气连接，有几条通道 |
| 控制与命令 | ATA、SCSI、NVMe | 主机通过怎样的命令和队列访问设备 |

M.2 2280 常表示宽 22 mm、长 80 mm。M.2 设备可能走 SATA，也可能走 PCIe。常见 SATA SSD 使用 ATA 命令，主机端控制器常提供 AHCI 编程接口。SAS 常见于服务器，承载 SCSI 一类命令。NVMe 定义了面向非易失性存储的命令与队列机制，常见本机 SSD 通过 PCIe 连接。

所以购买或排查时，先看主板说明书中**具体插槽**的协议支持和通道共享规则。某些插槽会与其他端口共享资源，物理上装得下只回答了第一个问题。

## 估算链路天花板 { #bandwidth }

以 PCIe 4.0 ×4 为例。每通道 16 GT/s，表示每秒 160 亿次传输。该代际使用 128b/130b 编码，按每次传输一个比特、4 条通道、8 比特一个字节换算，单向编码后的上限约为

```text
16 × 4 × (128 / 130) / 8 ≈ 7.88 GB/s
```

还要扣除链路层和事务层开销，应用读到的有效字节更少。如果实际只协商到 ×2，或退到 PCIe 3.0 ×4，编码后的带宽上限约减半。单盘标称速度还会受闪存并行度、控制器能力、数据温度和写入持续时间影响。

再算一个反例。单次 4 KiB 读，应用只保留一个在途请求，平均需要 80 μs。对应约 12,500 IOPS、48.8 MiB/s，远没碰到链路上限。此时升级 PCIe 代际未必有明显收益。

## 多队列怎样降低争用 { #queues }

NVMe 允许主机在内存中创建多个 I/O 提交队列和完成队列。不同 CPU 核心可以使用不同的队列，减少同时争用同一把锁的机会。控制器从提交队列取得命令，利用内部通道和多个 NAND 目标并行处理工作，再把完成信息写回完成队列。

<figure class="flow">
  <ol>
    <li><strong>驱动准备命令</strong><span>地址和长度</span></li>
    <li><strong>提交队列</strong><span>通知控制器</span></li>
    <li><strong>控制器</strong><span>访问闪存</span></li>
    <li><strong>完成队列</strong><span>通知主机</span></li>
  </ol>
  <figcaption>以本地 NVMe 读命令为例。数据通常通过 DMA 传输，完成队列记录结果。</figcaption>
</figure>

这里的**直接内存访问（DMA）**让设备与主机内存交换数据，无需 CPU 逐字节搬运。CPU 仍负责准备请求、管理映射与处理完成事件。应用端的 [io_uring](../linux/async.md) 队列、Linux 的 blk-mq 队列和 NVMe 硬件队列处于不同层次，数量和深度不必相同。

## 在 Linux 上确认自己的设备 { #inspect }

```bash
lsblk -d -o NAME,MODEL,SIZE,ROTA,TRAN
ls /sys/class/nvme/
```

如果机器上有 `nvme-cli` 或 `pciutils`，还可通过 `nvme list` 查看命名空间，用 `lspci -vv` 查目标控制器的 `LnkCap` 与 `LnkSta`。前者给出能力，后者反映协商状态。部分字段需要额外读取权限，虚拟机也可能只看到虚拟控制器。

常见设备名 `nvme0n1p2` 中，`nvme0` 表示控制器实例，`n1` 对应一个命名空间，`p2` 表示其第二个分区。不要据此把“命名空间数”当成物理 SSD 数量。

## 为什么还能在网络上见到 NVMe { #fabrics }

NVMe over Fabrics 把 NVMe 的命令模型扩展到网络传输。远端块设备仍能以熟悉的命名空间提供给主机，端到端路径却多了网络、远端服务和失效处理。相同的命令接口可以对应非常不同的延迟分布。

??? question "说一块盘是 M.2，能否断定它支持 NVMe？"
    不能。先查设备具体型号，再查插槽是否支持相应协议、通道数和尺寸。还应核对当前协商状态。

## 参考资料 { #sources }

- [NVM Express 规范入口](https://nvmexpress.org/specifications/)分列基础规范、命令集和传输规范。[Linux 内核文档](https://docs.kernel.org/nvme/feature-and-quirk-policy.html)也说明了主机驱动支持的接口。
- [Kingston 对两种 M.2 SSD 的说明](https://www.kingston.com/en/blog/pc-performance/two-types-m2-VS-SSD)可用于对照外形与接口。也可以阅读 [Solidigm 介绍 SSD 的白皮书](https://www.solidigm.com/content/dam/solidigm/en/site/products/technology/what-you-should-know-about-ssd%27s/documents/220064-Solidigm-SSDBuyerConsiderations-WP-Final-v2.pdf#page=3)。
- [Intel 处理器数据表](https://cdrdv2-public.intel.com/655258/655258-011.pdf#page=133)列出具体平台的 PCIe 传输率与理论带宽。
