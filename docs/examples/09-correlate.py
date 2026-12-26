import os
import tempfile
from pathlib import Path
from time import perf_counter_ns

def sample(reading):
    try:
        lines = Path("/proc/self/io").read_text().splitlines()
        key = "read_bytes" if reading else "write_bytes"
        process = int(dict(s.split(":") for s in lines)[key])
    except (KeyError, OSError):
        process = None
    try:
        stats = stat_file.read_text().split()
        pos = 0 if reading else 4
        requests, sectors = int(stats[pos]), int(stats[pos + 2])
    except (OSError, IndexError):
        requests = sectors = None
    return process, requests, sectors

def measure(name, operation):
    reading = name.startswith("read")
    before = sample(reading)
    start = perf_counter_ns()
    app = operation()
    us = (perf_counter_ns() - start) // 1000
    after = sample(reading)
    diff = [b - a if None not in (a, b) and b >= a else "?"
            for a, b in zip(before, after)]
    print(name, app, *diff, us)

size = 8 * 1024**2
payload = b"x" * size
with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as folder:
    path = Path(folder) / "features.bin"
    with path.open("w+b") as f:
        fd = f.fileno()
        dev = os.fstat(fd).st_dev
        stat_file = Path(f"/sys/dev/block/{os.major(dev)}:{os.minor(dev)}/stat")

        def write_data():
            n = f.write(payload)
            f.flush()
            if n != size:
                raise IOError("短写")
            return n

        def sync_data():
            os.fsync(fd)
            return 0

        buf = bytearray(size)

        def read_data():
            f.seek(0)
            n = f.readinto(buf)
            if n != size:
                raise IOError("短读")
            return n

        print("阶段 应用B 进程B 完成请求 扇区 耗时us")
        measure("write", write_data)
        measure("sync", sync_data)
        try:
            os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
        except (AttributeError, OSError):
            pass  # 首读也可能命中
        for label in ("read1", "read2"):
            measure(label, read_data)
            if buf != payload:
                raise ValueError("内容发生变化")
