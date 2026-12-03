import json
import os
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / os.getenv("DATABASE_PATH", "backend/game.sqlite3")


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False)


def initialize():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(DB_PATH)) as db:
        db.executescript("""
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS events (
                source_number INTEGER PRIMARY KEY, data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS games (
                token_hash TEXT PRIMARY KEY, expires REAL NOT NULL, data TEXT NOT NULL
            );
        """)
        from .migrations import migrate
        with db:
            db.execute("BEGIN IMMEDIATE")
            migrate(db)


@contextmanager
def transaction(write=False):
    with closing(sqlite3.connect(DB_PATH, timeout=10)) as db, db:
        # Serialize all read-modify-write transitions, including timeout on resume.
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield db
