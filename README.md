# 存储系统手册 · Strorage4Kimmo

[在线阅读](https://kimmozag.github.io/Strorage4Kimmo/) · [全部章节](https://kimmozag.github.io/Strorage4Kimmo/contents/) · [Linux 分层实验](https://kimmozag.github.io/Strorage4Kimmo/linux/#experiments) · [五个专题实验](https://kimmozag.github.io/Strorage4Kimmo/labs/) · [专题实验 Notebook](docs/examples/storage-labs.ipynb)

一本面向 Python 与数据分析读者的中文存储手册。以训练数据、检查点与特征查询为例，从 Linux 本地文件读写一直讲到分布式存储和分析表格式。阅读只需浏览器，无需安装内核开发环境。

| 专题 | 入口 | 内容 |
| --- | --- | --- |
| Linux 存储栈 | [9 篇](https://kimmozag.github.io/Strorage4Kimmo/linux/) | Python 读写、VFS、页缓存、持久化、文件系统、块层、驱动与设备缓存、直接 I/O 与排查 |
| 存储硬件 | [7 篇](https://kimmozag.github.io/Strorage4Kimmo/hardware/) | 性能度量、机械硬盘、SSD、NVMe、RAID、寿命与 fio |
| 系统架构 | [13 篇](https://kimmozag.github.io/Strorage4Kimmo/systems/) | SQLite、RocksDB、Dynamo、Raft、HDFS、Ceph、S3、Bigtable、Spanner、Iceberg |
| 动手实验 | [5 个](https://kimmozag.github.io/Strorage4Kimmo/labs/) | Python 缓冲、页缓存、进程中断、WAL 快照和 Parquet 列裁剪 |

在页面按 `/` 或 `Ctrl/⌘ + K` 搜索中文术语、英文缩写与命令。收藏、阅读位置、已读状态、主题与字号保存在当前浏览器，可在“全部章节”中筛选。站点没有账号、分析脚本或云端进度同步。

## 第一次读，先掌握三个判断

1. [Linux 动态架构图](https://kimmozag.github.io/Strorage4Kimmo/linux/#stack-path-cold)中，先看一次需要读盘的请求，再对照读命中。能说清字节途经哪里，看到新值和断电后能恢复有什么区别，就可以先停。
2. [存储硬件](https://kimmozag.github.io/Strorage4Kimmo/hardware/#first-read)中，改变每次读取的大小，看同一批数据需要发多少次请求。先判断耗时主要花在等待还是传输。
3. [系统架构](https://kimmozag.github.io/Strorage4Kimmo/systems/#first-read)中，观察第 30 版上传到一半时，扫描目录和按清单读取分别会拿到什么。先判断谁决定哪一版生效。

每篇入门正文用一个例子回答一个问题。实现细节、算例和实验默认收在选读区。目录时长按正文估算，选读区另标时长。旧链接会直接打开所在段落。

## 从 Python 读写到磁盘

第一次读，先花约 3 分钟看[一行训练结果的去向](https://kimmozag.github.io/Strorage4Kimmo/linux/#first-read)。跟着训练脚本和画图脚本，反复问自己，读写的是哪份文件的哪一段，数据现在在哪里，这一步成功能保证什么。读完就可以停下来，也可以[按问题选一篇](https://kimmozag.github.io/Strorage4Kimmo/linux/#questions)。每篇先给出一个短例子，再把实现和实验放在选读区。

例如，想知道 NumPy 的数组和 Linux 有什么关系，可以先读[只取一行数组](https://kimmozag.github.io/Strorage4Kimmo/linux/async/#array-access)，再对照[用普通读取和文件映射取出同一段字节](https://kimmozag.github.io/Strorage4Kimmo/linux/cache/#mapping)。

总图提供读命中、读未命中、缓冲写、写回、文件同步、文件映射和直接读七个场景。播放时，箭头从描边框指向实心框，区分请求、数据和确认。可以逐步前进、后退、拖动进度、调速和重播，也可以展开步骤清单跳到某一步。播放时间用于阅读讲解，不对应真实设备耗时。偏好减少动态效果时，选场景后由读者手动启动，取消沿线移动。

需要查某个组件时，打开 [Linux 存储栈架构总图](https://kimmozag.github.io/Strorage4Kimmo/linux/#architecture)，对照[读命中](https://kimmozag.github.io/Strorage4Kimmo/linux/#stack-path-hot)、[读未命中](https://kimmozag.github.io/Strorage4Kimmo/linux/#stack-path-cold)与[直接读](https://kimmozag.github.io/Strorage4Kimmo/linux/#stack-path-direct)分别经过哪些组件。节点编号对应章节，点进任一篇后都可以从顶栏“总图”回到当前位置。另有[高清图片](docs/images/linux-stack.png)和[带章节链接的单页 PDF](docs/images/linux-stack.pdf)。

运行[第一篇的 8 字节示例](https://kimmozag.github.io/Strorage4Kimmo/linux/io-path/#three-lines)，再切换[缓冲写入和同步](https://kimmozag.github.io/Strorage4Kimmo/linux/io-path/#io-write)、[读未命中](https://kimmozag.github.io/Strorage4Kimmo/linux/io-path/#io-cold)与[读命中](https://kimmozag.github.io/Strorage4Kimmo/linux/io-path/#io-hot)。每一步都可以跳到相应实验。

- [九个分层实验](https://kimmozag.github.io/Strorage4Kimmo/linux/#experiments)可逐篇下载，也可使用 [Linux Notebook](docs/examples/linux-io.ipynb) 或[完整实验包](https://kimmozag.github.io/Strorage4Kimmo/examples/linux-io.zip)。
- 实验使用 Linux 或 WSL 2 和 Python 3.10+ 标准库。数据只写进自己的临时目录。可选的 `strace`、`fincore` 和 `filefrag` 提供额外证据。建议选择本地 ext4，预留 32 MiB 临时空间。
- 解压后运行 `python3 09-correlate.py`，把四行测量结果粘到[读写对照图](https://kimmozag.github.io/Strorage4Kimmo/linux/observe/#measurements)。页面只在本机解析数据。WSL 中的设备计数反映虚拟磁盘，不能直接推断宿主机物理介质的工作量。

## 经典存储系统架构

[图解目录](https://kimmozag.github.io/Strorage4Kimmo/systems/#maps)收录 21 组图解，覆盖存储系统、协议、数据格式和训练平台案例。每组可以切换架构图、读取流程和写入流程。在正文末尾点选“读取”或“写入”可直接播放对应流程。点选箭头或使用上一步、下一步，查看这一轮请求传递的内容、确认条件与失败后果。图下的“设计取舍”可展开阅读。

- 从 [GFS 写入流程](https://kimmozag.github.io/Strorage4Kimmo/systems/gfs/#fig-gfs-write)看数据传输和写入排序如何分工，再和 [HDFS](https://kimmozag.github.io/Strorage4Kimmo/systems/#compare) 对照。
- 用[双栏对比](https://kimmozag.github.io/Strorage4Kimmo/systems/?left=postgres&right=rocksdb#compare)比较 PostgreSQL 和 RocksDB，也可以自行选择两个对象。切换视图或对比对象后，复制网址即可分享。
- 图解由 Zensical 在构建时生成，不依赖第三方图表服务。关闭 JavaScript 仍可阅读三种视图和逐步说明。S3 图只描述公开接口及应用侧的读写约定。

## 预览与构建

采用 [Zensical](https://github.com/zensical/zensical) 生成静态 HTML、导航、目录、站点地图和 `search.json`。自定义界面在 `overrides/`，样式与交互脚本在 `docs/styles/`、`docs/scripts/`。无需前端打包工具。

建议使用 Python 3.12。以下命令适用于 Linux、WSL 或 macOS。

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
zensical serve
```

Windows PowerShell 中可以用 `py -3.12 -m venv .venv` 创建虚拟环境，再运行 `.\.venv\Scripts\Activate.ps1`。按终端输出的本地网址预览。请通过 HTTP 服务访问页面，搜索需要读取同目录下的索引。

```bash
python scripts/lab_assets.py --check
python scripts/linux_labs.py --check
zensical build --clean --strict
python scripts/check_site.py
python scripts/check_diagrams.py
python scripts/check_linux.py
python scripts/check_stack.py
python scripts/check_reading.py
```

静态产物在 `site/`。校验会检查页面、锚点、资源、规范网址、搜索位置和实验下载文件。图示为教学模型，延迟计算器不会访问设备。案例里的假设数值与 Linux 实验实测样本已分别注明。

## 内容维护

- 修改 `docs/` 中的 Markdown。新增章节时更新 `zensical.toml` 中的导航和文章头部的 `part`、`number`、`minutes`。专题入口依据导航顺序生成。
- 硬件和系统架构的文章用 `<div data-reading-more></div>` 分隔入门与选读。`first_question` 用于问题目录，`focus_on` 指向导读里的问题，`topics` 补充搜索术语，`more` 说明什么时候需要展开。硬件的 `try_first` 指定练习入口，系统的 `watch` 指出看图时关注的那一步。
- 架构图、时序步骤和对比内容在 `docs/systems/` 各章的 YAML 头部 `diagrams` 中维护。正文用 `<div data-diagram="gfs"></div>` 指定插入位置。`id` 是分享链接的一部分，`peer` 指向推荐对比的另一组图解。校验脚本检查节点连通性、步骤参与者、对比链接与生成结果。
- Linux 架构总图的文字和路径在 `docs/linux/index.md` 的 `stack` 字段中，入口页与阅读弹窗共用 `overrides/stack.html`。每条路径的 `flow` 按顺序列出起点、终点、类型、动作和说明。`ctl` 表示请求，`data` 表示数据访问，`ok` 表示状态或确认。修改图后，先严格构建，再在装有中文字体、Node.js、Playwright 和 Chromium 的开发环境中运行 `node scripts/export_stack.cjs`，最后重新构建并校验。可用环境变量 `CHROME_CHANNEL=chrome` 选择已安装的 Chrome。常规部署直接发布仓库内的 PNG 和 PDF。
- Linux 各篇在 `docs/linux/` 中维护。`focus_on` 关联入口页的一个问题，`<div data-linux-more></div>` 分隔简短正文和按需展开的实现说明，原有段落锚点可直接打开选读内容。`more` 是选读区标题。
- Linux 实验由对应文章生成，`lab` 定义实验入口，`routes` 与 `trace` 记录流程图。修改正文实验后运行 `python scripts/linux_labs.py`，同步生成九个脚本、独立 Notebook 与 ZIP。Linux 上可以用 `python scripts/linux_labs.py --check --smoke` 检查附件并逐个运行脚本。
- 五个专题实验以 `docs/labs/` 里的 Markdown 为单一来源。修改实验后运行 `python scripts/lab_assets.py`，将更新后的五份脚本和 Notebook 同时提交。
- 实验一到四使用 Linux 和 Python 标准库，系统调用跟踪使用 `strace`。实验五另外需要 NumPy 和 PyArrow。硬件专题中的 fio 示例另需 Flexible I/O Tester 和支持直接读取的文件系统。
- 图片为本项目生成的教学插画。[Lucide / Feather 图标声明](docs/notices/lucide.txt)与 [Font Awesome 图标声明](docs/notices/fontawesome.txt)随站点发布。各章附原始论文和官方文档链接。

## GitHub Pages

仓库 Pages 来源为 GitHub Actions。推送到 `main` 后，[构建工作流](.github/workflows/docs.yml)先检查下载文件、严格构建并验证站内链接，再上传 `site/` 并部署。拉取请求仅执行检查。若更改仓库名或部署域名，请同步更新 `zensical.toml` 的 `site_url` 和 `repo_url`、重新生成实验附件并修改这里的入口链接。
