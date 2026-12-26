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
