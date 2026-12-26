import sqlite3
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as d:
    path = Path(d) / "runs.db"
    a = sqlite3.connect(path, isolation_level=None)
    b = sqlite3.connect(path, isolation_level=None)
    try:
        mode = a.execute("PRAGMA journal_mode=WAL").fetchone()[0]
        assert mode == "wal", mode
        a.execute("CREATE TABLE metrics (loss REAL)")
        a.execute("INSERT INTO metrics VALUES (0.23)")
        a.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        b.execute("PRAGMA synchronous=FULL")
        b.execute("PRAGMA wal_autocheckpoint=0")

        def read(conn):
            return conn.execute("SELECT loss FROM metrics").fetchone()[0]

        a.execute("BEGIN")
        print("A, first", read(a))
        b.execute("UPDATE metrics SET loss=0.18")
        print("B, after commit", read(b))
        print("A, still open", read(a))
        print("passive", b.execute("PRAGMA wal_checkpoint(PASSIVE)").fetchone())
        a.execute("COMMIT")
        print("A, new snapshot", read(a))
        print("truncate", b.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone())
    finally:
        a.close()
        b.close()
