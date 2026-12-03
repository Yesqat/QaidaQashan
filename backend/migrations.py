"""Additive migrations, run inside one transaction at startup or before import."""
import json

from .progress import record


def profiles(db):
    # The original games.token_hash remains the private key of each game.
    # Legacy profile tokens and their active pointer use that same hash initially.
    db.execute("ALTER TABLE games ADD COLUMN profile TEXT")
    db.execute("ALTER TABLE games ADD COLUMN daily_key TEXT")
    db.execute("CREATE UNIQUE INDEX daily_run ON games(profile,daily_key)")
    db.execute("CREATE TABLE profiles(token_hash TEXT PRIMARY KEY, active_game TEXT NOT NULL)")
    db.execute("CREATE TABLE daily_games(day TEXT PRIMARY KEY, data TEXT NOT NULL)")
    db.execute("""CREATE TABLE attempts (
        game_key TEXT NOT NULL, round INTEGER NOT NULL, profile TEXT NOT NULL,
        canonical_event_id TEXT NOT NULL, score INTEGER NOT NULL, played_at REAL,
        card TEXT NOT NULL, PRIMARY KEY(game_key,round)
    )""")
    db.execute("CREATE INDEX profile_history ON attempts(profile,canonical_event_id)")
    db.execute("UPDATE games SET profile=token_hash")
    db.execute("INSERT INTO profiles SELECT token_hash,token_hash FROM games")
    for token, raw in db.execute("SELECT token_hash,data FROM games"):
        saved = json.loads(raw)
        for result in saved["results"]:
            # The old schema lacks per-attempt timestamps. Leave them unknown.
            record(db, token, token, saved, result, None)


MIGRATIONS = [profiles]


def migrate(db):
    version = db.execute("PRAGMA user_version").fetchone()[0]
    if version > len(MIGRATIONS):
        raise ValueError("Бұл дерекқор жаңа нұсқада жасалған.")
    for step in MIGRATIONS[version:]:
        step(db)
        version += 1
        db.execute(f"PRAGMA user_version={version}")
