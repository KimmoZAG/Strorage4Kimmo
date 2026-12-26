import os
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as d:
    for size in (8192, 0):
        p = Path(d) / f"metrics-{size}.csv"
        with p.open("wb", buffering=size) as f:
            for line in (b"1,0.8\n", b"2,0.5\n", b"3,0.2\n"):
                f.write(line)
            print(size, "before", p.stat().st_size)
            f.flush()
            print(size, "after", p.stat().st_size)
            os.fsync(f.fileno())
