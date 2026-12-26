import subprocess
import sys
import tempfile
from pathlib import Path

# 这段字符串只交给新建的 Python 子进程执行。
writer = """
import os
import sys
from pathlib import Path

folder, phase = Path(sys.argv[1]), sys.argv[2]
target = folder / "latest"
pending = folder / "pending"
out = target if phase == "overwrite" else pending
with out.open("wb") as f:
    f.write(b"new-")
    f.flush()
    if phase == "overwrite":
        os._exit(17)
    f.write(b"complete")
    f.flush()
    os.fsync(f.fileno())
if phase == "before":
    os._exit(17)
os.replace(pending, target)
os._exit(17)
"""

for phase in ("overwrite", "before", "after"):
    with tempfile.TemporaryDirectory() as d:
        target = Path(d) / "latest"
        target.write_bytes(b"old-complete")
        p = subprocess.run([sys.executable, "-c", writer, d, phase])
        assert p.returncode == 17
        print(phase, target.read_bytes(), (Path(d) / "pending").exists())
