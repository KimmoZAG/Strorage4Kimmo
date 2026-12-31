---
title: Linux 存储栈
description: 用一行训练结果理解 Linux 存储的三个问题。读写的是哪份文件的哪一段，数据在哪里，函数返回时系统保证了什么？
kind: section
part: 1
stack:
  nodes:
  - id: app
    row: 0
    col: 1
    name: 应用程序
    short: Python
    sub: Python · read / write
    chapter: 1
    anchor: three-lines
    ask: 写了 8 字节，谁已经收到？
    before: 训练程序把一行指标编码成 8 字节，调用文件对象的 write。
    job: Python 可以先收下这 8 字节。只有底层发出系统调用，内核才看得到这次写入。
    after: 普通文件通过 fd 进入 VFS。另一种提交接口是 io_uring，图中 Python 示例用同步调用。
    proof: 对照 Python 返回值和 strace 里的 write。
  - id: buffer
    row: 0
    col: 0
    name: Python 缓冲区
    short: 用户缓冲
    sub: BufferedIO · flush()
    chapter: 1
    anchor: buffer
    ask: 为什么另一个进程还读不到？
    before: open 返回的二进制缓冲文件对象可以暂存小写入，或保留一次读取得到的多余字节。
    job: 写缓冲把小请求攒在一起，减少系统调用。读缓冲命中时，连内核都不用进。
    after: flush() 把待写内容交给底层文件。想让文件同步，还要在它之后调用 os.fsync。
    proof: 在 flush 前后分别从新打开的文件读取。
  - id: uring
    row: 0
    col: 2
    name: io_uring
    short: io_uring
    sub: 提交队列 SQ · 完成队列 CQ
    chapter: 8
    anchor: uring
    ask: 异步提交改变了哪一步？
    before: 应用把操作描述放入与内核共享的提交队列，可以一次安排多条请求。
    job: 内核执行操作，把结果放回完成队列。这里的队列连接应用与内核，和设备队列分属两层。
    after: 文件读写仍要按文件系统语义处理。是否走页缓存、是否需要同步，取决于操作与标志。
    proof: 第 8 篇介绍提交和完成队列。配套实验只比较两种缓存路径。
  - id: vfs
    row: 1
    col: 1
    name: 虚拟文件系统 VFS
    short: VFS
    sub: fd → 打开状态与偏移
    chapter: 2
    anchor: vfs
    ask: 内核如何知道你在读哪个文件？
    before: 普通 read 提交 fd 和长度。内核在进程的描述符表中找到打开文件描述。
    job: VFS 统一不同文件系统的接口，提供当前偏移和打开标志。dup 复制的 fd 共享打开状态。
    after: VFS 调用该文件对应的文件操作。ext4 和 XFS 可用不同实现完成同一个 read。
    proof: 比较 dup、再次 open 和 pread 对当前位置的影响。
  - id: inode
    row: 1
    col: 0
    name: 路径与 inode
    short: inode
    sub: dentry · 名字与身份
    chapter: 2
    anchor: names
    ask: 改名后，旧 fd 为什么还能读？
    before: 打开文件时，内核沿挂载点和路径分量查找目录项，最终定位到文件的 inode。
    job: 目录项把名字关联到文件。多个硬链接可以指向同一个 inode，文件内容由它们共享。
    after: 打开状态保留对文件的引用。已有 fd 不必每次读都查一遍路径，同一文件的不同打开也能共享页缓存。
    proof: 先比较两次 open 与 dup，再试试保留 fd 并删除文件名。
  - id: sync
    row: 1
    col: 2
    name: fsync
    short: fsync
    sub: 请求同步 · 等待结果
    chapter: 4
    anchor: boundaries
    ask: 已经可见，为什么还要等？
    before: Python 先 flush，再以文件 fd 调用 fsync。内核无法替应用清空尚在用户空间的缓冲。
    job: 文件系统安排并等待必要的文件数据和元数据同步。设备有易失写缓存时，可能还要刷新缓存或使用持久写命令。
    after: 检查返回值。新建或替换文件时，文件名的持久性还需要同步父目录。
    proof: 逐步跟踪临时文件、文件同步、替换和目录同步。
  - id: fs
    row: 2
    col: 1
    name: 具体文件系统
    short: 文件系统
    sub: ext4 · XFS · Btrfs
    chapter: 5
    anchor: choices
    ask: 文件系统为什么出现在两处？
    before: VFS 找到文件操作，具体文件系统先决定这次普通文件读写采用哪种路径。
    job: 缓冲 I/O 通常复用内核的页缓存机制。选择直接 I/O 时，文件系统仍需检查对齐、范围和一致性。
    after: 缺页取数或写回时，下面的区段映射又要用到同一个文件系统。图中两处代表两项职责。
    proof: 先用 findmnt 确认文件所在的文件系统。
  - id: mmap
    row: 2
    col: 0
    name: mmap 文件映射
    short: mmap
    sub: 虚拟地址 · 按需缺页
    chapter: 3
    anchor: mapping
    ask: 没有 read，数据从哪里来？
    before: 文件映射建立虚拟地址和文件范围的关系。CPU 访问尚无有效页表项的地址时会触发缺页。
    job: 普通文件映射通常使用页缓存。数据已驻留时，只需建立相应映射，可能完全没有设备读取。
    after: MAP_SHARED 的修改可进入文件写回。MAP_PRIVATE 的写入通常得到进程私有副本。
    proof: 第 3 篇先验证两次读的缓存差异，再对照文件映射的缺页机制。
  - id: direct
    row: 2
    col: 2
    name: O_DIRECT
    short: O_DIRECT
    sub: 直接 I/O · 对齐约束
    chapter: 8
    anchor: direct
    ask: 直接 I/O 到底绕过了什么？
    before: 应用打开文件时请求 O_DIRECT。支持情况和地址、长度、偏移的对齐要求依赖文件系统与设备。
    job: 成功走直接数据路径时，文件数据在用户缓冲和设备之间传输，尽量绕过文件页缓存。
    after: 仍需文件映射、块层和设备。直接写也可能只到易失缓存，持久性另有要求。
    proof: 对照有无 O_DIRECT 的两次读取，注意文件系统是否支持。
  - id: cache
    row: 3
    col: 1
    name: 页缓存
    short: 页缓存
    sub: 内存中的文件页 · 脏页
    chapter: 3
    anchor: cache
    ask: 读和写为什么都在这里停下？
    before: 内核按文件与偏移找到缓存中的一段内容。两个进程打开同一个文件，通常共享这份数据。
    job: 读命中可直接复制给调用者。缓冲写修改内存并标脏，write 可能先返回。
    after: 读取已分配的数据时，缓存未命中就要从下层取回。脏数据在后台写回或同步时才需要送往下层。
    proof: 对同一范围读两次，比较驻留页数与 read_bytes。
  - id: extent
    row: 4
    col: 1
    name: 文件系统区段映射
    short: 区段映射
    sub: 文件偏移 → 块设备地址
    chapter: 5
    anchor: extent
    ask: 偏移 4094 对应磁盘的哪里？
    before: 页缓存缺少文件内容、脏页要写回，或文件系统正在处理直接 I/O，都可能需要定位文件区段。
    job: 文件系统把文件逻辑范围映射到下层块设备。延迟分配可等到写回才选块，读到稀疏空洞则可以直接补零。
    after: 对已映射的普通数据，向块层提交设备、扇区范围和内存片段。卷映射还可能再次改变目标。
    proof: 比较逻辑大小、实际占用与 filefrag 的区段。
  - id: journal
    row: 4
    col: 0
    name: 日志 / 写时复制
    short: 崩溃恢复
    sub: 元数据如何一致更新
    chapter: 5
    anchor: journal
    ask: 突然掉电后如何重新找到数据？
    before: 新分配的数据块要写入，同时还要更新文件长度、区段索引等元数据。
    job: ext4 常用元数据日志安排事务。Btrfs 等文件系统可写出新的树节点，再提交新的根。
    after: 这些策略会增加写入和顺序约束。结构可恢复不代表所有最近的应用写入都已持久。
    proof: 确认挂载参数，再区分数据块、元数据与日志写入。
  - id: block
    row: 5
    col: 1
    name: 块层 · blk-mq
    short: 块层
    sub: bio → request → 队列
    chapter: 6
    anchor: block-layer
    ask: 一次 read 就是一条磁盘请求吗？
    before: 文件系统用 bio 描述一段块设备 I/O，包括操作、目标扇区和内存片段。
    job: 块层按设备限制拆分或合并工作。在常见的多队列设备上，请求经软件暂存或直接送往硬件派发队列。
    after: 驱动拿到 request，把它转换成设备命令。一条系统调用对应的设备请求数可能是零、一条或多条。
    proof: 在一次 pread 前后比较设备的读完成数与扇区增量。
  - id: volume
    row: 5
    col: 0
    name: 卷与阵列
    short: 卷 / 阵列
    sub: 可选 · dm / LVM / RAID
    chapter: 6
    anchor: layers
    ask: 文件系统下方为什么还有一张表？
    before: 文件系统可能挂在逻辑卷、加密卷或软件阵列上。它看到的块设备可以由多个真实设备组成。
    job: 例如线性映射调整设备与扇区偏移，镜像写可向多个成员提交。不同层也可能嵌套。
    after: 下层继续处理各自的块请求。统计时应选定一层，父子设备直接相加可能重复计数。
    proof: 用 findmnt 对照 lsblk，沿父子关系找叶子设备。
  - id: observe
    row: 5
    col: 2
    name: 跨层观测
    short: 观测
    sub: 应用 · 进程 · 设备计数
    chapter: 9
    anchor: measurements
    ask: 同一行数据，三处计数为何不同？
    before: Python 统计应用字节，strace 显示系统调用，进程 I/O 计数和设备统计记录不同范围的工作。
    job: 对齐时间窗，依次观察用户缓冲、提交到内核、同步与复读。预读、日志和其他进程都可能改变设备计数。
    after: 这是观察视角，不参与数据传输。设备计数通常覆盖整盘，无法单独证明某个文件已经持久。
    proof: 第 9 篇可粘贴自己的四阶段结果，对照各层变化。
  - id: driver
    row: 6
    col: 1
    name: 设备驱动
    short: 驱动
    sub: NVMe · SCSI · virtio
    chapter: 7
    anchor: dma
    ask: 内核请求如何变成硬件命令？
    before: 块层把请求交给具体驱动，描述目标范围、操作和需要传输的内存。
    job: 以 NVMe 为例，驱动准备 DMA 地址，填写提交队列中的命令，再通知控制器取走工作。
    after: 完成队列传回状态。驱动结束块请求，内核再更新相关页的状态或唤醒等待者。
    proof: 查看 lsblk 的设备类型与传输协议，区分本地盘和虚拟盘。
  - id: completion
    row: 6
    col: 0
    name: 完成通知
    short: 完成通知
    sub: 中断或轮询 · 返回状态
    chapter: 7
    anchor: dma
    ask: 请求完成时，谁会醒来？
    before: 控制器提供命令结果，驱动通过中断或轮询发现它，再检查是否成功。
    job: 读成功后，内核可以把相应缓存页标成有效并唤醒等待者。回写完成则结束相应写回状态。
    after: 缓冲 write 可能早已返回。普通设备写完成与掉电后可恢复，是两个不同的保证。
    proof: 对照 write 和 fsync 的返回时刻与设备计数。
  - id: dma
    row: 6
    col: 2
    name: DMA 数据传输
    short: DMA
    sub: 主机内存 ↔ 设备
    chapter: 7
    anchor: dma
    ask: 数据也要一个字节一个字节经过驱动吗？
    before: 驱动为设备准备可访问的内存地址。缓冲读写一般对应页缓存内存，直接 I/O 也可能指向用户页。
    job: 常见本地设备可通过 DMA 在设备和主机内存间传输数据，CPU 主要负责组织工作与处理完成。
    after: 蓝线表示请求向下传递。真正的数据读回内存后，普通 read 还要把数据复制到用户缓冲。
    proof: 区分设备传输量、系统调用返回字节与 Python 取得的字节。
  - id: device
    row: 7
    col: 1
    name: 控制器与设备缓存
    short: 设备控制器
    sub: LBA · FLUSH / FUA
    chapter: 7
    anchor: flush
    ask: 磁盘已经回复，还可能丢数据吗？
    before: 控制器接收逻辑块地址和命令。数据可能被易失写缓存接收，也可能已进入掉电安全的存储域。
    job: 有需要时，FLUSH 使先前相关缓存写持久，FUA 要求本次写在满足持久性要求后才报告成功。
    after: 文件系统依据设备能力决定如何同步。一次 fsync 不固定对应一次 FLUSH，也不能据此推断 NAND 编程次数。
    proof: 同样写 32 KiB，比较逐次同步与批量同步。
  - id: ssd
    row: 7
    col: 0
    name: 固态盘 SSD
    short: SSD
    sub: FTL → NAND 闪存
    chapter: 7
    anchor: media
    ask: 同一个逻辑块会写回同一个闪存页吗？
    before: 主机给出逻辑块地址。SSD 内部的闪存转换层 FTL 维护逻辑地址到闪存位置的映射。
    job: 更新可能写到新页，旧页失效。垃圾回收再搬走仍有效的数据，并按擦除块回收空间。
    after: 主机可见的写入量与闪存实际编程量可能不同。内核的页缓存页和 NAND 页也不要求等大。
    proof: 主机统计只能看到提交给设备的工作。继续到硬件篇理解写放大。
  - id: hdd
    row: 7
    col: 2
    name: 机械盘 HDD
    short: HDD
    sub: 寻道 · 旋转 · 盘片
    chapter: 7
    anchor: media
    ask: 为什么随机读比顺序读更吃亏？
    before: 机械盘也接收逻辑块地址，控制器在设备内部定位数据。
    job: 需要访问盘片时，磁头移动到相应磁道并等待目标扇区转到磁头下方，再传输数据。
    after: 连续读有机会摊薄机械等待，零散的小读则可能反复定位。页缓存命中可直接省去这一趟。
    proof: 对照同样读取量下的请求数、平均请求大小和等待时间。
  lessons:
  - [app, "Python 文件对象", "用户缓冲 → 系统调用 → VFS"]
  - [vfs, "VFS", "路径与 inode → 打开状态 → 文件系统"]
  - [cache, "页缓存", "缓冲读写 → 页缓存 → 读未命中或写回时定位区段"]
  - [sync, "fsync", "用户缓冲 → 文件同步 → 目录同步"]
  - [extent, "文件系统", "文件偏移 → 区段映射 → 块设备地址"]
  - [block, "块层", "块设备地址 → 请求队列 → 驱动"]
  - [driver, "设备驱动", "请求 → 设备命令 → 控制器与介质"]
  - [direct, "I/O 方式", "提交方式、缓存路径、持久性可以分别选择"]
  - [observe, "跨层观测", "对齐应用、进程与块设备的统计时间窗"]
  paths:
  - id: hot
    label: 读命中
    nodes: [app, vfs, fs, cache]
    title: 命中页缓存，读到这里就可以返回
    start: 假设文件已经打开，Python 自己没有预读数据。read 通过 fd 找到文件，请求交给具体文件系统。
    middle: 需要的字节都在有效缓存页中。内核从内存复制到用户缓冲，Python 得到这 8 字节。
    end: 目标数据无需下发块请求。其他预读或元数据活动仍可能使整盘计数变化。
    chapter: 1
    anchor: io-hot
  - id: cold
    label: 读未命中
    nodes: [app, vfs, fs, cache, extent, block, driver, device, ssd, dma, completion]
    title: 缺了数据，沿主线找到 SSD
    start: 假设已打开普通文件，目标范围有实际数据，文件系统位于单块本地 SSD。页缓存缺少要读的内容。
    middle: 文件系统查区段，块层组织请求，驱动通知控制器读取。这里用 SSD 举例，换成机械盘时上层接口相同。
    end: 数据通过 DMA 填入内存。读完成后，内核再从页缓存复制到用户缓冲。预读还可能带回相邻内容。
    chapter: 1
    anchor: io-cold
  - id: write
    label: 缓冲写
    nodes: [buffer, app, vfs, fs, cache]
    title: 写入内存，何时能被别人读到？
    start: Python 的 write 先收下短记录。flush 触发底层 write 系统调用。
    middle: 普通缓冲写把字节复制到页缓存，修改的页被标脏。假设本次完整写入成功，其他普通读者就能读到新内容。
    end: 系统调用可以先返回。稍后由后台写回，或主动请求同步。切换到「写回」看下一段。
    chapter: 1
    anchor: buffer
  - id: back
    label: 写回
    nodes: [cache, extent, block, driver, dma, completion, device, ssd]
    title: 应用已经返回，脏页仍要继续走
    start: 这次从页缓存开始。内存压力、脏页积累或定时写回都可能让内核把脏数据送往下层。
    middle: 文件系统找到或分配区段，提交块 I/O。驱动安排设备从主机内存获取数据，这里仍以本地 SSD 为例。
    end: 成功完成且没有再次修改时，页可保持干净。设备仍可能用易失缓存，完成写回并不单独保证掉电安全。
    chapter: 3
    anchor: writeback
  - id: sync
    label: fsync
    nodes: [app, sync, vfs, fs, cache, extent, journal, block, driver, device, ssd, completion, dma]
    title: 从内核可见到满足同步要求
    start: 假设 Python 已经 flush，ext4 上还有脏数据。应用以文件 fd 调用 fsync，请求等待文件同步。
    middle: 文件系统安排数据写回与必要的日志提交。根据设备能力，可能需要 FLUSH 或 FUA。如果已完成相关工作，这些步骤可以缩短。
    end: 成功返回时，相关内容应已进入设备承诺的持久域。新文件名或替换关系还要单独同步父目录。
    chapter: 4
    anchor: recipe
  - id: map
    label: mmap
    nodes: [app, vfs, fs, mmap, cache]
    skip: fs-cache
    title: 把文件映射成可访问的内存
    start: 建立文件映射时，应用通过 fd 指定文件范围。之后用 CPU 访问虚拟地址，无需每次都发起 read。
    middle: 图中选取首次访问、页表尚未建立而文件数据已经在页缓存中的情况。缺页处理可将缓存页映射给进程。
    end: 如果缓存也缺数据，就从页缓存继续走「读未命中」的下半段。已有有效页表项时直接访问内存。
    chapter: 3
    anchor: mapping
  - id: direct
    label: 直接 I/O
    nodes: [app, vfs, fs, direct, extent, block, driver, device, ssd, completion, dma]
    title: 绕过页缓存，还得查区段
    start: 假设使用支持 O_DIRECT 的文件系统、已对齐的用户缓冲和已分配的文件区段。这里选择一次直接读。
    middle: 文件系统验证请求并映射区段，数据路径绕过普通文件页缓存。块层、驱动和设备仍然参与。
    end: 数据通常直接送到用户缓冲。直接与异步是两个维度，直接写与持久写也应分开判断。
    chapter: 8
    anchor: direct
---

# Linux 存储栈

程序读写文件，磁盘读写数据块。中间这段路，Linux 替你做了什么？

<div data-first-read></div>

## 一行训练结果，究竟写到哪儿了？ { #first-read }

第 30 轮训练结束，损失降到了 0.18。你让训练脚本把 `30,0.18` 追加到 `metrics.csv`。另一个脚本每隔几秒重新打开文件，画一条曲线。

训练脚本说写完了，曲线却还停在第 29 轮。你让训练脚本把攒着的内容交出去，第 30 个点就出现了。**既然另一个程序已经读到了，现在突然断电，这个点还能找回来吗？**

<div data-first-figure></div>

### 先确认，读写的是哪份文件的哪一段？ { #which-file }

你想到的是「第 30 轮」，Linux 看到的却是「这个文件里，从某个位置开始的几个字节」。哪几个字节代表一行、逗号后面是损失值，这些由你的程序解释。

排查时，可以先让两个脚本都打印文件的完整路径。两个叫 `metrics.csv` 的文件可能分别在不同目录。即使路径一直相同，文件也可能被换过，早已打开它的读者还在读旧版。

### 再想，最新的字节现在在哪里？ { #where-now }

假设两个脚本确实在访问同一份文件。为了少做小写入，Python 可以先把几行攒在训练进程自己的内存里。画图脚本看不到这里。让写者执行 `flush()`，这些字节就会交给 Linux。

Linux 也会在内存里保留文件内容。这部分内存叫**页缓存**，可以由两个进程共享。画图脚本重新打开文件，就可能直接从内存里读到第 30 轮。到这里，磁盘甚至可能还没收到这次更新。

所以，关掉画图脚本再启动，第二次读取仍可能很快。脚本退出了，Linux 留在内存里的那份内容还在。

**如果内存里没有呢？** 磁盘按编号读写一块块数据。Linux 要先[查出那段字节对应哪些块](filesystem.md)，再[决定分几次读](blocks.md)，最后[把请求交给设备](device.md)。数据回到内存，脚本才拿到那一行。

### 最后问，谁承诺了什么？ { #what-returned }

画面更新让你知道，新的数据**已经可见**。断电会清空普通内存，所以要让它在断电后仍能找回，还得等 Linux 把更新送到能安全保存的地方。对已经存在的本地文件，写者可以先交出 Python 缓冲的内容，再要求 Linux 同步这个文件，等它报告成功。

为什么不每写一行就等？因为要付出等待时间。实时曲线可以偶尔少一个点，训练重启时依赖的进度文件却可能决定你要不要重算几个小时。**系统把「可以读」和「可以恢复」分开，程序才有机会按代价选择在何处等待。**

这里假设是普通本地文件，设备会兑现同步承诺。新建或替换文件时还要保护文件名和内容之间的关系，[第 4 篇](durability.md)会接着解释。

<div data-first-recall></div>
