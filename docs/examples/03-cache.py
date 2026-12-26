import os
import shutil
import subprocess
import tempfile
from pathlib import Path

def resident(path):
    if not shutil.which("fincore"):
        return "?"
    cmd = ["fincore", "-n", "-o", "PAGES", str(path)]
    run = subprocess.run(cmd, capture_output=True, text=True)
    return run.stdout.strip() if run.returncode == 0 else "?"

def disk_read():
    try:
        fields = dict(s.split(":") for s in Path("/proc/self/io").read_text().splitlines())
        return int(fields["read_bytes"])
    except (OSError, KeyError):
        return None

page = os.sysconf("SC_PAGE_SIZE")
print("页大小", page)
with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as d:
    path = Path(d) / "features.bin"
    with path.open("w+b") as f:
        f.write(b"x" * (8 * 1024**2))
        f.flush()
        fd = f.fileno()
        os.fsync(fd)
        print("刚写完的驻留页", resident(path))
        try:
            os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
        except (AttributeError, OSError):
            print("系统未接受回收建议")
        print("建议回收后", resident(path))
        for i in (1, 2):
            before = disk_read()
            data = os.pread(fd, 8, page - 2)
            after = disk_read()
            delta = after - before if None not in (before, after) else "?"
            print(i, "返回", len(data), "存储读取", delta, "驻留页", resident(path))
