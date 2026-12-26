import os
import tempfile
import time
from pathlib import Path

def read_bytes():
    data = Path("/proc/self/io").read_text().splitlines()
    return int(dict(row.split(": ") for row in data)["read_bytes"])

def scan(path):
    before = read_bytes()
    start = time.perf_counter()
    received = 0
    buf = bytearray(1024**2)
    with path.open("rb", buffering=0) as src:
        while n := src.readinto(buf):
            received += n
    elapsed = time.perf_counter() - start
    print(received, read_bytes() - before, f"{elapsed * 1000:.2f} ms")

with tempfile.TemporaryDirectory(dir="/tmp") as d:
    p = Path(d) / "samples.bin"
    with p.open("wb") as f:
        for _ in range(32):
            f.write(os.urandom(1024**2))
        f.flush()
        os.fsync(f.fileno())
        os.posix_fadvise(f.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
    scan(p)
    scan(p)
