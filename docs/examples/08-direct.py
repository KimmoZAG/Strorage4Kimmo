import mmap
import os
import tempfile
from pathlib import Path

def charged():
    try:
        lines = Path("/proc/self/io").read_text().splitlines()
        return int(dict(s.split(":") for s in lines)["read_bytes"])
    except (OSError, KeyError):
        return None

size = 1024**2
payload = b"z" * size
with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as folder:
    path = Path(folder) / "features.bin"
    with path.open("wb") as f:
        f.write(payload)
        f.flush()
        os.fsync(f.fileno())
    with mmap.mmap(-1, size) as buf:
        for flag in (0, getattr(os, "O_DIRECT", None)):
            if flag is None:
                print("当前 Python 没有 O_DIRECT")
                break
            label = "普通读" if flag == 0 else "尝试直接读"
            try:
                fd = os.open(path, os.O_RDONLY | flag)
                try:
                    for i in (1, 2):
                        start = charged()
                        n = os.preadv(fd, [buf], 0)
                        end = charged()
                        if n != size or buf[:] != payload:
                            raise ValueError("短读或内容不一致")
                        delta = end - start if None not in (start, end) else "?"
                        print(label, i, "收到", n, "存储读取", delta)
                finally:
                    os.close(fd)
            except OSError as error:
                if not flag:
                    raise
                print("直接读未成功", error)
