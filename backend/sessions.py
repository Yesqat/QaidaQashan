"""SQLite operations performed under the caller's BEGIN IMMEDIATE lock."""
import json
import secrets

from . import catalog, game, progress
from .storage import encode


class InsufficientEvents(Exception):
    pass


def active(db, profile):
    row = db.execute("""
        SELECT g.token_hash, g.data FROM profiles p JOIN games g
        ON p.active_game=g.token_hash AND g.profile=p.token_hash WHERE p.token_hash=?
    """, (profile,)).fetchone()
    return (row[0], json.loads(row[1])) if row else (None, None)


def advance(db, profile, key, data, now, action="resume", payload=None):
    count = len(data["results"])
    game.transition(data, now, action, payload)
    if len(data["results"]) > count:
        progress.record(db, profile, key, data, data["results"][-1], now)
    if action != "resume" or len(data["results"]) > count:
        db.execute("UPDATE games SET data=? WHERE token_hash=?", (encode(data), key))


def select(db, profile, mode, filters, day, seconds):
    if day:
        existing = db.execute("SELECT data FROM daily_games WHERE day=?", (day,)).fetchone()
        if existing:
            return json.loads(existing[0])
    count = 1 if mode == "practice" else game.ROUNDS
    events = catalog.filtered(catalog.ready_events(db), filters)
    if len(events) < count:
        raise InsufficientEvents(count, len(events))
    seen = {} if day else progress.seen(db, profile)
    snapshot = game.snapshot(game.choose(events, count, seen), seconds)
    if day:
        db.execute("INSERT INTO daily_games(day,data) VALUES (?,?)", (day, encode(snapshot)))
    return snapshot


def start(db, profile, mode, filters, day, now, seconds, expires, room=None):
    previous_key, previous = active(db, profile)
    if previous:
        # Settle any expired draft before switching games, including its progress.
        advance(db, profile, previous_key, previous, now)
    # Daily, two-player and lesson games are resumed by their run key instead of restarting.
    kind = room and room.get("kind", "duel")
    run = day or (room and kind + ":" + room["code"])
    existing = run and db.execute(
        "SELECT token_hash,data FROM games WHERE profile=? AND daily_key=?", (profile, run)
    ).fetchone()
    if existing:
        key, data = existing[0], json.loads(existing[1])
        advance(db, profile, key, data, now)
    else:
        snapshot = room["snapshot"] if room else select(db, profile, mode, filters, day, seconds)
        data = game.create(snapshot, mode, filters, day)
        if room:
            data[kind] = room["code"]
        key = secrets.token_hex(32)
        db.execute("INSERT INTO games(token_hash,expires,data,profile,daily_key) VALUES(?,?,?,?,?)",
                   (key, expires, encode(data), profile, run))
    db.execute("""INSERT INTO profiles VALUES (?,?) ON CONFLICT(token_hash)
                  DO UPDATE SET active_game=excluded.active_game""", (profile, key))
    return data
