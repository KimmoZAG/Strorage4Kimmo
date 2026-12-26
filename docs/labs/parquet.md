---
title: "用 PyArrow 数一数实际请求的字节"
description: "构建有序和打乱的数据，测量列投影、行组统计和过滤对读取量的影响。"
kind: lesson
part: 4
number: 5
minutes: 12
---

# 用 PyArrow 数一数实际请求的字节

同一条查询、同样的输出行数，为什么底层读取量能差五倍以上？我们构造两份数据完全相同、行顺序不同的 Parquet 文件，用一个带计数器的内存文件观察 PyArrow 的读取请求。

[下载 parquet.py](../examples/parquet.py){: download="parquet.py" .download } [下载全部实验 Notebook](../examples/storage-labs.ipynb){: download="storage-labs.ipynb" .download }

## 先定实验条件 { #setup }

使用 Python 3.11 或更新版本、NumPy 与 PyArrow。本例在 Python 3.13、PyArrow 27.0.0、NumPy 2.5.5 下验证。若环境尚未安装依赖，可以在项目的独立虚拟环境里执行以下命令。

```bash
python3 -m pip install numpy pyarrow
```

- 每份文件有 65,536 行、8 个 64 位整数列，每 8192 行构成一个行组，共 8 个行组。
- 关闭压缩和字典编码，保留行组统计。固定随机种子减少每次排列的差异。
- 两份文件分别按 id 递增和打乱写入。其他列由 id 确定，因此打乱不会改变记录本身。
- 各轮用新的计数对象。禁用预缓冲和多线程读取，减少请求合并与并发行为对这次观察的影响。

## 运行四组读取 { #run }

保存为 `parquet.py` 并运行 `python3 parquet.py`。测试数据都在当前进程内存中，脚本不会连接远端存储。最后两次查询都验证返回的 id 正好是 0 到 4095。

```python
import io
import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

class Counted(io.BytesIO):
    def __init__(self, data):
        super().__init__(data)
        self.total = 0

    def read(self, n=-1):
        chunk = super().read(n)
        self.total += len(chunk)
        return chunk

def make_file(ids):
    cols = {"id": ids}
    for j in range(1, 8):
        cols[f"v{j}"] = ids * j + j
    buf = io.BytesIO()
    pq.write_table(
        pa.table(cols), buf, row_group_size=8192,
        compression=None, use_dictionary=False, write_statistics=True
    )
    return buf.getvalue()

def run(label, data, columns=None, filters=None):
    src = Counted(data)
    result = pq.read_table(
        src, columns=columns, filters=filters,
        pre_buffer=False, use_threads=False
    )
    print(label, result.num_rows, result.num_columns, src.total)
    if filters:
        assert sorted(result["id"].to_pylist()) == list(range(4096))

ids = np.arange(65536, dtype=np.int64)
ordered = make_file(ids)
shuffled = make_file(np.random.default_rng(42).permutation(ids))
fields = ["id", "v1"]
condition = [("id", "<", 4096)]
run("all", ordered)
run("two", ordered, fields)
run("ordered", ordered, fields, condition)
run("shuffled", shuffled, fields, condition)
```

## 结果要分两次比较 { #compare }

四列分别是试验名、结果行数、结果列数、计数器累计返回的字节。不同 PyArrow 版本的元数据处理、读取合并和预取策略可能改变精确数值。

```text
all       65536 8 4264960
two       65536 2 1115392
ordered    4096 2  196768
shuffled   4096 2 1115392
```

<div class="byte-bars" role="img" aria-label="全部列读取约 4.26 MB，有序两列约 1.12 MB，有序筛选约 0.20 MB，打乱后筛选约 1.12 MB">
  <div><span>全部 8 列</span><i style="--w:100%"></i><b>4.26 MB</b></div>
  <div><span>投影 2 列</span><i style="--w:26.15%"></i><b>1.12 MB</b></div>
  <div><span>有序筛选</span><i style="--w:4.61%"></i><b>0.20 MB</b></div>
  <div><span>打乱筛选</span><i style="--w:26.15%"></i><b>1.12 MB</b></div>
</div>

**第一次只比较 all 与 two**。两者行数相同，跳过 6 个列块集合后，读取量下降约 73.8%。它没有严格降为原来的四分之一，因为还要读取尾部、元数据与其他固定开销。

**第二次只比较 ordered 与 shuffled**。两者投影和谓词都相同。前者只有首个行组可能满足条件，后面 7 个行组都可以排除。打乱以后，符合条件的行散布在每个行组中。两次都返回相同的 4096 个 id，前者少请求了约 82.4% 的字节。

## 计数器没有测量什么 { #limit }

`Counted.read` 加总的是 Python 文件接口每次返回的数据长度。如果引擎两次读取同一段，这些字节会被计算两次。内存中没有真实磁盘寻道、网络请求计费或设备缓存，因此结果不能直接替代 Block I/O、S3 下载流量或真实查询时间。想测远端访问，还需要结合客户端请求日志和服务端指标。

若结果为零或和示例差异很大，先看读取器是否改走了其他接口、是否仍使用给定的 Python 对象。再检查 PyArrow 版本、列类型和统计信息。实验的核心是逐项控制变量，不能从固定答案反推环境正确。

## 自己再改一次 { #variation }

把 `row_group_size` 从 8192 改成 32,768。预测有序文件中第一个可能命中的行组会变大，候选列块也变大。再改为 1024，观察列块减少和元数据变多之间的平衡。最后把 `write_statistics` 改成 `False`，检查缺少统计时两个版本的差距。

??? question "如果把 filters 去掉，只在转换成 pandas 后筛选，还能提前跳过同样的行组吗？"
    通常不能。PyArrow 在读取阶段没有拿到筛选条件，就要先交付所有候选行。转换后的布尔筛选会改变结果，但来不及阻止之前的文件读取。

## 参考资料 { #sources }

- [Parquet 与 Iceberg](../systems/parquet.md)把文件内的行组裁剪放回完整的表查询流程。
- [PyArrow 写入参数](https://arrow.apache.org/docs/python/generated/pyarrow.parquet.write_table.html)与[读取参数](https://arrow.apache.org/docs/python/generated/pyarrow.parquet.read_table.html)可查行组大小、统计、过滤和预缓冲。
