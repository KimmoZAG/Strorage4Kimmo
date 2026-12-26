import os
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as folder:
    path = Path(folder) / "metrics.csv"
    path.write_bytes(b"30,0.18\n")
    with path.open("rb", buffering=0) as a, path.open("rb", buffering=0) as b:
        fd = a.fileno()
        with os.fdopen(os.dup(fd), "rb", buffering=0) as twin:
            print("同一文件", os.path.sameopenfile(fd, b.fileno()))
            print("依次读", a.read(2), twin.read(2), b.read(2))
            print("读取位置", a.tell(), twin.tell(), b.tell())
            print("定点读", os.pread(fd, 2, 0))
            print("原位置", a.tell(), "继续读", a.read(2))
