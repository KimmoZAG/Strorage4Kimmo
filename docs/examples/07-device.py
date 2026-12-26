import os
import tempfile
from pathlib import Path
from time import perf_counter_ns

def field(path):
    try:
        return path.read_text().strip()
    except OSError:
        return "?"

def flush_count(device):
    fields = field(device / "stat").split()
    return int(fields[15]) if len(fields) >= 17 else None

with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as folder:
    root = Path(folder)
    dev = root.stat().st_dev
    node = (Path("/sys/dev/block") / f"{os.major(dev)}:{os.minor(dev)}").resolve()
    if (node / "partition").exists():
        node = node.parent
    print("统计节点", node.name, "写缓存", field(node / "queue/write_cache"),
          "FUA", field(node / "queue/fua"))
    payload = b"x" * 4096
    for batch in (1, 8):
        with (root / f"batch-{batch}").open("wb", buffering=0) as f:
            before = flush_count(node)
            syncs = 0
            start = perf_counter_ns()
            for i in range(1, 9):
                if f.write(payload) != len(payload):
                    raise IOError("短写")
                if i % batch == 0:
                    os.fsync(f.fileno())
                    syncs += 1
            ms = (perf_counter_ns() - start) / 1e6
            after = flush_count(node)
            n = after - before if None not in (before, after) and after >= before else "?"
            print("每批", batch, "fsync", syncs, "设备刷新增量", n, "毫秒", round(ms, 2))
