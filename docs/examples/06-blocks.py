import os
import tempfile
from pathlib import Path

def counters(stat_path):
    try:
        fields = stat_path.read_text().split()
        return tuple(map(int, fields[:3]))
    except OSError:
        return None

size = 8 * 1024**2
with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as folder:
    path = Path(folder) / "features.bin"
    with path.open("w+b") as f:
        f.write(b"x" * size)
        f.flush()
        fd = f.fileno()
        os.fsync(fd)
        dev = os.fstat(fd).st_dev
        key = f"{os.major(dev)}:{os.minor(dev)}"
        node = Path("/sys/dev/block") / key
        print("文件系统设备号", key, "节点", node.resolve().name)
        try:
            os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
        except (AttributeError, OSError):
            print("未能建议回收，首读也可能命中")
        for i in (1, 2):
            before = counters(node / "stat")
            data = os.pread(fd, size, 0)
            after = counters(node / "stat")
            print("第", i, "遍，应用收到", len(data))
            if before is None or after is None:
                print("没有对应的块设备统计")
                continue
            reads, merges, sectors = [b - a for a, b in zip(before, after)]
            if min(reads, merges, sectors) < 0:
                print("计数器重置，请重测")
                continue
            print("完成读", reads, "合并读", merges, "读扇区", sectors)
            if reads:
                print("平均请求 KiB", round(sectors * 512 / reads / 1024, 1))
