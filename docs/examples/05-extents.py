import os
import shutil
import subprocess
import tempfile
from pathlib import Path

def mapping(path):
    if not shutil.which("filefrag"):
        return "未安装 filefrag"
    result = subprocess.run(["filefrag", "-v", str(path)],
                            env={**os.environ, "LC_ALL": "C"},
                            text=True, capture_output=True)
    if result.returncode:
        return "不支持 filefrag"
    rows = [line for line in result.stdout.splitlines()
            if line.strip().split(":")[0].isdigit()]
    print(*rows, sep="\n")
    return "有 delalloc" if "delalloc" in result.stdout else "未见 delalloc"

with tempfile.TemporaryDirectory(dir=os.getenv("TMPDIR") or "/tmp") as folder:
    path = Path(folder) / "features.bin"
    with path.open("w+b") as f:
        f.write(b"HEAD")
        f.seek(8 * 1024**2)
        f.write(b"TAIL")
        f.flush()
        print("同步前", mapping(path))
        os.fsync(f.fileno())
        print("同步后", mapping(path))
        s = path.stat()
        print("逻辑与分配", s.st_size, s.st_blocks * 512)
        print("中间四字节", os.pread(f.fileno(), 4, 1024**2))
        try:
            hole = os.lseek(f.fileno(), 0, os.SEEK_HOLE)
            data = os.lseek(f.fileno(), hole, os.SEEK_DATA)
            print("空洞起点与下一段数据", hole, data)
        except (AttributeError, OSError):
            print("文件系统未报告可定位的空洞")
