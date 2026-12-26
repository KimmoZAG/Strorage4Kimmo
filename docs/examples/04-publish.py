import os
import tempfile
from pathlib import Path

def publish(target: Path, payload: bytes) -> None:
    parent = target.parent
    dir_fd = os.open(parent, os.O_RDONLY | os.O_DIRECTORY)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(
            dir=parent, prefix=".pending-", delete=False
        ) as f:
            tmp = Path(f.name)
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())

        os.replace(tmp, target)
        tmp = None                 # 原临时名字已经不存在
        os.fsync(dir_fd)           # 在 Linux 上同步父目录
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)
        os.close(dir_fd)

with tempfile.TemporaryDirectory() as folder:
    target = Path(folder) / "latest.bin"
    publish(target, b"epoch=29")
    with target.open("rb") as old:
        publish(target, b"epoch=30")
        print("旧句柄", old.read(), "新路径", target.read_bytes())
        print("指向同一文件", os.path.samestat(os.fstat(old.fileno()), target.stat()))
