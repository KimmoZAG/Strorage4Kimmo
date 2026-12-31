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
    question: 再读这一行，磁盘还要忙吗？
    outcome: 读到了这 8 字节，目标数据没有再读盘。
    compare_with: cold
    contrast: 换成缓存里没有
    flow:
      - ["app","vfs","ctl","Python 要读一行","文件已经打开。程序交出文件编号，要求读出这 8 个字节。"]
      - ["vfs","fs","ctl","把请求交给管这份文件的人","Linux 查到打开的是哪份文件，请对应的文件系统来读。"]
      - ["fs","cache","ctl","先找内存里的那份","这一行所在的页都在内存里，内容也有效。这里就可以往回走。"]
      - ["cache","app","data","直接从内存交给 Python","内核把这 8 个字节复制给程序。这次不用为它们找磁盘。"]
    nodes: [app, vfs, fs, cache]
    title: 命中页缓存，读到这里就可以返回
    start: 假设文件已经打开，Python 自己没有预读数据。read 通过 fd 找到文件，请求交给具体文件系统。
    middle: 需要的字节都在有效缓存页中。内核从内存复制到用户缓冲，Python 得到这 8 字节。
    end: 目标数据无需下发块请求。其他预读或元数据活动仍可能使整盘计数变化。
    chapter: 1
    anchor: io-hot
  - id: cold
    label: 读未命中
    question: 内存里没有，数据怎么回来？
    outcome: 请求一路向下，设备把数据送进内存，Python 最后拿到一行。
    compare_with: hot
    contrast: 再读，假设缓存还在
    flow:
      - ["app","vfs","ctl","Python 要读一行","画图脚本打开了文件，要读第 30 轮的 8 个字节。先看请求往哪儿走。"]
      - ["vfs","fs","ctl","找到这份文件","Linux 根据打开的文件编号，把读取任务交给对应的文件系统。"]
      - ["fs","cache","ctl","先查内存，没找到","这一次，页缓存里缺了目标内容。换成「读命中」，走到这里就能返回。"]
      - ["cache","extent","ctl","查出盘上的位置","文件系统把缺失的文件范围换成磁盘上的块号。这里假设文件确实分配了空间。"]
      - ["extent","block","ctl","把范围整理成请求","块层按设备限制合并或拆分任务。读一行也可能需要读入整页。"]
      - ["block","driver","ctl","准备设备能执行的命令","驱动拿到块地址，还要告诉设备把读出的数据放到哪段内存。"]
      - ["driver","device","ctl","把读命令交给控制器","到这里传下来的主要是地址、长度和要求。文件内容接下来才开始回来。"]
      - ["device","ssd","ctl","盘里找到要读的内容","以本地固态盘为例。控制器按盘内的地址映射找到数据。"]
      - ["ssd","dma","data","数据开始返回","控制器借助 DMA 搬运数据。留意接下来的箭头，它不用把内容逐层复制回来。"]
      - ["dma","cache","data","把内容填进内存","设备把数据放到内核准备的缓存页。这时画图脚本还在等待。"]
      - ["device","completion","ok","设备报告读完了","设备报告这次命令的结果。完成消息很小，真正的数据已送进内存。"]
      - ["completion","cache","ok","确认这一页可以使用","驱动、块层和文件系统处理完成消息，确认读取成功，唤醒等待的读者。"]
      - ["cache","app","data","交给 Python 要的 8 字节","内核把这一行复制给画图脚本。其余读入的内容可以留给下次使用。"]
    nodes: [app, vfs, fs, cache, extent, block, driver, device, ssd, dma, completion]
    title: 缺了数据，沿主线找到 SSD
    start: 假设已打开普通文件，目标范围有实际数据，文件系统位于单块本地 SSD。页缓存缺少要读的内容。
    middle: 文件系统查区段，块层组织请求，驱动通知控制器读取。这里用 SSD 举例，换成机械盘时上层接口相同。
    end: 数据通过 DMA 填入内存。读完成后，内核再从页缓存复制到用户缓冲。预读还可能带回相邻内容。
    chapter: 1
    anchor: io-cold
  - id: write
    label: 缓冲写
    question: 写了一行，别人什么时候看得到？
    outcome: 写者交出缓冲后，别人能读到新内容。断电能否保留还不确定。
    compare_with: back
    contrast: 接着看后台写回
    flow:
      - ["app","buffer","data","Python 先把一行攒起来","训练脚本写下 30,0.18 和换行符。这次只放进进程自己的缓冲，别人还读不到。"]
      - ["buffer","vfs","ctl","让 Python 把字节交出去","调用 flush()，底层向 Linux 发出写请求，指明待写数据在哪里。"]
      - ["vfs","fs","ctl","确认写到哪里","Linux 找到对应的文件系统。这里假设是给一个已有文件追加一行。"]
      - ["buffer","cache","data","新内容到了页缓存","文件系统把字节从程序复制到内存里的文件页，标记这一页还需要写回。"]
      - ["cache","app","ok","这次写入可以返回","假设整行写入成功，重新打开文件的画图脚本能看到新点。磁盘可能还没动。"]
    nodes: [buffer, app, vfs, fs, cache]
    title: 写入内存，何时能被别人读到？
    start: Python 的 write 先收下短记录。flush 触发底层 write 系统调用。
    middle: 普通缓冲写把字节复制到页缓存，修改的页被标脏。假设本次完整写入成功，其他普通读者就能读到新内容。
    end: 系统调用可以先返回。稍后由后台写回，或主动请求同步。切换到「写回」看下一段。
    chapter: 1
    anchor: buffer
  - id: back
    label: 写回
    question: 程序已经返回，谁来写盘？
    outcome: 后台写回完成。设备里若有易失缓存，断电保护仍要另看。
    compare_with: sync
    contrast: 如果我需要等到安全呢
    flow:
      - ["cache","extent","ctl","从还没写回的页开始","Linux 选出有修改的缓存页，文件系统查出或分配磁盘空间。训练脚本无需再调用写入。"]
      - ["extent","block","ctl","安排哪些块需要写","文件系统交出磁盘地址和内存里的数据范围。多次小修改可以合在一起处理。"]
      - ["block","driver","ctl","准备这次写命令","块层整理好请求，驱动为设备准备读取主机内存所需的地址。"]
      - ["driver","device","ctl","告诉控制器从哪里取数据","设备收到写命令。对照读盘，这一次数据要从内存流向设备。"]
      - ["cache","dma","data","从缓存页取出内容","控制器通过 DMA 读取主机内存中要写回的数据。"]
      - ["dma","ssd","data","数据送到固态盘","设备接收这些内容。它可能先存进自己的临时缓存。"]
      - ["device","completion","ok","设备答复写入完成","普通写命令成功，并不保证易失缓存里的内容在断电后还能保留。"]
      - ["completion","cache","ok","这一轮写回结束","内核结束等待。没有再次修改的页可以保持干净，后续读取仍能用它。"]
    nodes: [cache, extent, block, driver, dma, completion, device, ssd]
    title: 应用已经返回，脏页仍要继续走
    start: 这次从页缓存开始。内存压力、脏页积累或定时写回都可能让内核把脏数据送往下层。
    middle: 文件系统找到或分配区段，提交块 I/O。驱动安排设备从主机内存获取数据，这里仍以本地 SSD 为例。
    end: 成功完成且没有再次修改时，页可保持干净。设备仍可能用易失缓存，完成写回并不单独保证掉电安全。
    chapter: 3
    anchor: writeback
  - id: sync
    label: fsync
    question: 要让这行在断电后还能找到，等到哪一步？
    outcome: 文件同步成功。新建或替换文件，还需要单独同步父目录。
    compare_with: write
    contrast: 对照普通缓冲写
    flow:
      - ["app","sync","ctl","这次明确要求等到安全","已有文件已经执行过 flush()。训练脚本再调用 fsync，要求保存刚写的内容。"]
      - ["sync","vfs","ctl","找到要同步的文件","这是等待数据保存的请求。应用无需把刚才那一行再交一次。"]
      - ["vfs","fs","ctl","文件系统接手","以 ext4 上还有未写回数据为例。已经完成的工作可以跳过。"]
      - ["fs","cache","ctl","找出还要保存的内容","内核检查哪些页有修改，哪些写入已经在路上。"]
      - ["cache","extent","ctl","查出或分配磁盘位置","这段和后台写回做的是同一件事。这里应用会等它完成。"]
      - ["extent","block","ctl","组织写请求","把文件范围对应的磁盘地址和内存页交给块层。"]
      - ["block","driver","ctl","准备设备命令","驱动接过请求，准备让设备读取主机内存。"]
      - ["driver","device","ctl","提交写入","控制器收到写命令，知道要写到哪里、从哪里拿数据。"]
      - ["cache","dma","data","取出内存里的这一页","控制器通过 DMA 从页缓存取数据。"]
      - ["dma","ssd","data","送到设备","文件内容到了固态盘。接下来还要处理恢复文件所需的记录。"]
      - ["device","completion","ok","文件数据写入完成","收到普通写入的完成报告，文件系统继续检查是否还要等待其他工作。"]
      - ["completion","journal","ctl","等必要的日志提交","本例需要提交记录文件变化的日志。日志帮助系统重启后找回一致的文件状态。"]
      - ["journal","device","ctl","要求设备兑现持久化","这里合并画出日志写入和必要的缓存刷新。文件系统会按设备能力安排顺序。"]
      - ["device","sync","ok","确认同步要求已经满足","下层逐级传回成功。假设设备遵守承诺，文件数据和必要的记录已能抵抗断电。"]
      - ["sync","app","ok","这时才告诉 Python 同步成功","对这份已有文件，程序等到了恢复所需的保证。若还改了名字，别忘了同步父目录。"]
    nodes: [app, sync, vfs, fs, cache, extent, journal, block, driver, device, ssd, completion, dma]
    title: 从内核可见到满足同步要求
    start: 假设 Python 已经 flush，ext4 上还有脏数据。应用以文件 fd 调用 fsync，请求等待文件同步。
    middle: 文件系统安排数据写回与必要的日志提交。根据设备能力，可能需要 FLUSH 或 FUA。如果已完成相关工作，这些步骤可以缩短。
    end: 成功返回时，相关内容应已进入设备承诺的持久域。新文件名或替换关系还要单独同步父目录。
    chapter: 4
    anchor: recipe
  - id: map
    label: mmap
    question: 按下标取值时，数据从哪里来？
    outcome: 这次直接访问了已有的缓存页，既没重新读盘，也没把整份文件复制进数组。
    compare_with: cold
    contrast: 如果页缓存也缺数据
    flow:
      - ["app","vfs","ctl","先申请一段映射","程序说明要把文件的哪段内容当作内存访问。暂时还没读取整张表。"]
      - ["vfs","fs","ctl","检查这份文件能否映射","内核找到管理这份文件的文件系统，确认支持这种访问。"]
      - ["fs","mmap","ctl","把地址范围和文件关联起来","内核记住哪段内存地址对应文件的哪段字节。建立关系以后，程序可以按地址访问。"]
      - ["app","mmap","ctl","第一次真的用到第 30 行","计算这一行的平均值时，处理器发现地址还没有对应的内存页，请内核补上。"]
      - ["mmap","cache","ctl","文件内容恰好已经在内存","地址还没对应好，内容却可以已经在页缓存中。本例内核让这个地址指向已有的页。"]
      - ["cache","app","data","处理器直接读这页的值","重新执行刚才的访问，程序就能读到值。这里是共享同一页，没有复制整页给程序。"]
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
    question: 绕过页缓存，哪些事还得做？
    outcome: 普通文件页缓存被绕过了。找位置、交给设备、等待完成依然要做。
    compare_with: cold
    contrast: 对照普通读未命中
    flow:
      - ["app","vfs","ctl","发起一次直接读","本例文件以 O_DIRECT 打开，支持直接读，位置、长度和内存都符合对齐要求。"]
      - ["vfs","fs","ctl","找到对应的文件","直接读仍然要通过文件系统，程序给出的是文件位置。"]
      - ["fs","direct","ctl","选直接读这条路","文件系统检查条件，安排缓存一致性。本例的文件数据不经普通页缓存。"]
      - ["direct","extent","ctl","查出磁盘块号","绕开缓存，依然要知道数据在哪块盘、什么位置。"]
      - ["extent","block","ctl","整理成块请求","文件系统把地址和要接收数据的内存范围交给块层。"]
      - ["block","driver","ctl","准备设备命令","驱动把它翻译成设备能执行的读命令。"]
      - ["driver","device","ctl","把命令交给控制器","控制器准备读取，目标是程序给出的那块内存。"]
      - ["device","ssd","ctl","在盘上找内容","本例读取已经分配的文件范围。固态盘按地址找到内容。"]
      - ["ssd","dma","data","把内容搬回主机","这里展示设备可以直接向应用内存传输的情形。"]
      - ["dma","app","data","放进程序提供的内存","数据到了接收区。等到读取完成，程序才可以使用这块内存里的结果。"]
      - ["device","completion","ok","确认命令执行结果","设备通知内核检查是否成功、实际完成了多少。"]
      - ["completion","app","ok","程序拿到完成结果","这次选的是同步读，调用仍然要等待。能绕过缓存和能否同时做别的事是两个问题。"]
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
