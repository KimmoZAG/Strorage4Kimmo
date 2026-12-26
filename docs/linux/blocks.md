---
title: "从一个目录找到背后的磁盘"
description: "顺着挂载点、逻辑卷、分区与设备队列，读懂 findmnt 和 lsblk 给出的两张地图。"
kind: lesson
part: 1
number: 6
minutes: 6
---

# 从一个目录找到背后的磁盘

你的数据文件位于 `/data/train/part-01.parquet`，监控里却有好几块盘。该看 `nvme0n1`、`sda`，还是 `dm-0`？先从文件路径找到挂载点，再从挂载点向下找块设备。只凭盘符猜测，容易盯错设备或重复计算流量。

## 第一步，确认自己站在哪个文件系统上 { #mount }

在含有数据的目录中执行下面的只读命令。`.` 是当前目录，可以换成真实存在的文件路径。

```bash
pwd
findmnt -T . -o TARGET,SOURCE,FSTYPE,OPTIONS
df -hT .
lsblk -o NAME,TYPE,SIZE,FSTYPE,MOUNTPOINTS
```

**挂载点**是把某个文件系统接到当前目录树的位置。目录树看起来连续，背后却可以同时有本地 SSD、网络共享和内存文件系统。下面是一台假想机器的简化输出，省略了与本例无关的行。

```text
TARGET  SOURCE                 FSTYPE
/data   /dev/mapper/vg-train   xfs

NAME          TYPE  SIZE   FSTYPE       MOUNTPOINTS
nvme0n1       disk  1.8T
└─nvme0n1p1   part  1.8T   LVM2_member
  └─vg-train  lvm   1.2T   xfs          /data
```

`findmnt` 回答进程从路径看到哪个文件系统。`lsblk` 展示系统可见的块设备及依赖关系。部分旧版 `lsblk` 只有 `MOUNTPOINT` 列，去掉末尾的 `S` 即可。设备树可能出现多条路径指向同一个逻辑设备。

## 第二步，理解中间层为什么存在 { #layers }

<figure class="flow">
  <ol>
    <li><strong>/data</strong><span>XFS 文件系统</span></li>
    <li><strong>vg-train</strong><span>逻辑卷 LV</span></li>
    <li><strong>nvme0n1p1</strong><span>分区与物理卷</span></li>
    <li><strong>nvme0n1</strong><span>NVMe 命名空间</span></li>
  </ol>
  <figcaption>上例的一条简化映射链。真实的逻辑卷可能跨多个底层设备。</figcaption>
</figure>

**分区**在一块设备的地址范围中划分子区间。一个分区可以直接放文件系统，也可以交给逻辑卷管理器（LVM）。

LVM 把底层设备登记为物理卷（PV），将一组物理卷合成卷组（VG），再切出应用能使用的逻辑卷（LV）。Linux 的 Device Mapper 负责把逻辑卷的块地址映射到底层位置。把它想成一张偏移换算表，就容易理解为什么逻辑卷可以跨盘，也能理解为什么扩了卷还可能要单独扩展文件系统。

同一笔 I/O 可以在逻辑卷和物理设备各出现一次。监控图里 `dm-0` 与 `nvme0n1` 同时写入 100 MiB/s，可能只是同一批数据穿过两个观测点。不要直接相加。

## 第三步，跟着一次缓存未命中往下走 { #block-layer }

以读取连续 1 MiB 文件内容为例。文件系统根据文件偏移确定一组块区间，构造描述内存片段与目标块的 I/O 请求。内核块层可能合并相邻操作，也可能因设备限制把大请求拆开。一次 Python 的 `read()` 与一次设备命令没有固定的一一关系。

Linux 的**多队列块层**（blk-mq）通过软件提交队列和硬件派发队列组织并发。请求可能直接送到驱动，也可能先经过调度和合并。驱动把命令提交给控制器，完成后内核标记相应数据可用，并让等候数据的线程继续运行。

一个计算例子能帮助校验监控。假设某层观测到 800 MiB/s、每次完成请求平均 128 KiB，那么此层约完成 6400 次请求每秒。应用若每次读取 1 MiB，只需约 800 次每秒。两个数字可以同时正确。

## 找不到本地磁盘时 { #other }

| `FSTYPE` 或场景 | 数据可能经过什么 | 下一项观察 |
| --- | --- | --- |
| `tmpfs` | 内存支持的文件系统，可涉及交换 | 可用内存、交换空间 |
| `nfs`、`nfs4` | 网络客户端与远端服务器 | 网络往返、服务端负载 |
| `overlay` | 多层目录合成的视图 | 容器卷、可写层及宿主机挂载 |
| WSL 或虚拟机 | 虚拟块设备或主机文件共享 | 客体和宿主两侧的统计 |

本手册在 WSL 2 下实测，`findmnt -T /tmp` 显示 ext4，而 `findmnt -T /mnt/c` 显示 9p。前者位于 Linux 虚拟磁盘，后者经过主机文件共享路径。同一台电脑里的两次测试因此可能测到完全不同的开销。比较性能前，先记录文件究竟放在哪里。即使客体能看到一块盘，也未必能直接识别宿主机的 NAND 或机械结构。

??? question "换了更快的本地 SSD，读取某个共享目录依然很慢。最先执行什么？"
    用 `findmnt -T` 查询目标数据路径。若它挂载在远端，瓶颈可能是网络或服务端存储。本地 SSD 只有在相应缓存或暂存路径用到时才会影响这段读取。

## 参考资料 { #sources }

- [findmnt(8)](https://man7.org/linux/man-pages/man8/findmnt.8.html) 和 [lsblk(8)](https://man7.org/linux/man-pages/man8/lsblk.8.html)列出路径查询和设备树选项。
- [Linux blk-mq 文档](https://docs.kernel.org/block/blk-mq.html)介绍软件暂存、硬件派发与完成路径。
- [LVM 管理概览](https://man7.org/linux/man-pages/man8/lvm.8.html)给出物理卷、卷组和逻辑卷的工具入口。
