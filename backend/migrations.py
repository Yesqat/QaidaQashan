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


def accounts(db):
    # A registered player owns one profile key. Anonymous profiles keep working unchanged.
    db.execute("""CREATE TABLE users (
        id INTEGER PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
        password TEXT NOT NULL, profile TEXT NOT NULL UNIQUE, created REAL NOT NULL
    )""")
    db.execute("""CREATE TABLE logins (
        token_hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id), expires REAL NOT NULL
    )""")
    # Two-player rooms. The shared snapshot is written when the second player joins.
    db.execute("""CREATE TABLE rooms (
        code TEXT PRIMARY KEY, host INTEGER NOT NULL REFERENCES users(id),
        guest INTEGER REFERENCES users(id), created REAL NOT NULL, data TEXT
    )""")


def sign_in_methods(db):
    # Accounts now sign in with an e-mail address or Google. Earlier username accounts keep working.
    db.execute("ALTER TABLE users ADD COLUMN email TEXT")
    db.execute("ALTER TABLE users ADD COLUMN google TEXT")
    db.execute("CREATE UNIQUE INDEX users_email ON users(email) WHERE email IS NOT NULL")
    db.execute("CREATE UNIQUE INDEX users_google ON users(google) WHERE google IS NOT NULL")


def classrooms(db):
    # Teachers open lesson rooms. Students join with a QR code and play without an account.
    db.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'player'")
    db.execute("""CREATE TABLE classes (
        code TEXT PRIMARY KEY, teacher INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL,
        settings TEXT NOT NULL, data TEXT NOT NULL, status TEXT NOT NULL, created REAL NOT NULL,
        started REAL, finished REAL, final TEXT
    )""")
    db.execute("CREATE INDEX class_teacher ON classes(teacher,created)")
    db.execute("""CREATE TABLE class_players (
        id INTEGER PRIMARY KEY, class TEXT NOT NULL REFERENCES classes(code), profile TEXT NOT NULL,
        name TEXT NOT NULL, name_key TEXT NOT NULL, joined REAL NOT NULL,
        UNIQUE(class,profile), UNIQUE(class,name_key)
    )""")
    db.execute("CREATE INDEX class_member ON class_players(profile)")


def class_removals(db):
    # A removed student keeps a row, so the same browser cannot rejoin, but frees the name.
    db.execute("ALTER TABLE class_players ADD COLUMN removed REAL")


def class_avatars(db):
    # Lesson students pick an avatar. Two students in a lesson cannot share one.
    db.execute("ALTER TABLE class_players ADD COLUMN avatar TEXT")
    db.execute("""CREATE UNIQUE INDEX class_avatar ON class_players(class,avatar)
                  WHERE avatar IS NOT NULL AND removed IS NULL""")


def rate_limits(db):
    # Request counts per client and time window, shared by every server worker.
    db.execute("""CREATE TABLE rate_limits (
        bucket TEXT NOT NULL, key TEXT NOT NULL, started REAL NOT NULL, count INTEGER NOT NULL,
        PRIMARY KEY(bucket,key,started)
    )""")


def password_resets(db):
    # Single-use password reset links sent by e-mail. Only a hash of each token is stored.
    db.execute("""CREATE TABLE password_resets (
        token_hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id), expires REAL NOT NULL
    )""")
    db.execute("CREATE INDEX password_reset_user ON password_resets(user)")


def player_avatars(db):
    # Registered players may choose a profile avatar. Unlike lesson students, two accounts
    # may share one, so there is no uniqueness index. Students still keep theirs on class_players.
    db.execute("ALTER TABLE users ADD COLUMN avatar TEXT")


def event_reports(db):
    # Players report a wrong 360° scene for a round. Kept for the operator to review by hand;
    # these rows are never purged automatically.
    db.execute("""CREATE TABLE event_reports (
        id INTEGER PRIMARY KEY, canonical_event_id TEXT NOT NULL, asset_id TEXT,
        profile TEXT NOT NULL, mode TEXT, message TEXT NOT NULL, created REAL NOT NULL
    )""")
    db.execute("CREATE INDEX event_report_event ON event_reports(canonical_event_id, created)")


def duel_modes(db):
    # The host picks the two-player game type when opening a room: classic timing or a fast
    # "blitz" round. Existing rooms keep classic timing.
    db.execute("ALTER TABLE rooms ADD COLUMN mode TEXT NOT NULL DEFAULT 'classic'")


MIGRATIONS = [profiles, accounts, sign_in_methods, classrooms, class_removals, class_avatars, rate_limits,
              password_resets, player_avatars, event_reports, duel_modes]


def migrate(db):
    version = db.execute("PRAGMA user_version").fetchone()[0]
    if version > len(MIGRATIONS):
        raise ValueError("Бұл дерекқор жаңа нұсқада жасалған.")
    for step in MIGRATIONS[version:]:
        step(db)
        version += 1
        db.execute(f"PRAGMA user_version={version}")
