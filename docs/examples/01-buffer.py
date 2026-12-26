import os
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as folder:
    path = Path(folder) / "metrics.csv"

    def check(stage):
        with path.open("rb", buffering=0) as reader:
            print(stage, path.stat().st_size, reader.read(8))

    with path.open("wb", buffering=8192) as writer:
        n = writer.write(b"30,0.18\n")
        print("Python 接受", n)
        check("write 后")
        writer.flush()
        check("flush 后")
        os.fsync(writer.fileno())
        check("fsync 后")
