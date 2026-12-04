"""Two-player rooms. Registered players play the same five events on their own devices.

Each player keeps an ordinary timed game. The room stores only the shared snapshot,
so scoring, deadlines and progress follow exactly the same rules as a classic game.
"""
import json
import secrets

from . import catalog, game, progress, sessions
from .storage import encode

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
WAIT_SECONDS = 3600


class RoomError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def run_key(code):
    """The per-profile run key stored in games.daily_key, unique for each room."""
    return "duel:" + code


def load(db, code):
    row = db.execute("SELECT code,host,guest,created,data FROM rooms WHERE code=?",
                     (code.strip().upper(),)).fetchone()
    if not row:
        return None
    return dict(code=row[0], host=row[1], guest=row[2], created=row[3],
                snapshot=json.loads(row[4]) if row[4] else None)


def create(db, user, now):
    if len(list(catalog.ready_events(db))) < game.ROUNDS:
        raise RoomError(503, f"Ойынға кемінде {game.ROUNDS} тексерілген көрініс керек.")
    # A player waits in one room at a time. Rooms that already started are kept.
    db.execute("DELETE FROM rooms WHERE host=? AND guest IS NULL", (user["id"],))
    while True:
        code = "".join(secrets.choice(ALPHABET) for _ in range(6))
        if not db.execute("SELECT 1 FROM rooms WHERE code=?", (code,)).fetchone():
            break
    db.execute("INSERT INTO rooms(code,host,created) VALUES (?,?,?)", (code, user["id"], now))
    return load(db, code)


def join(db, user, code, now, seconds):
    room = load(db, code)
    if not room or (room["guest"] is None and now - room["created"] > WAIT_SECONDS):
        raise RoomError(404, "Бөлме табылмады немесе күту мерзімі өтті. Кодты тексеріңіз.")
    if user["id"] in (room["host"], room["guest"]):
        return room
    if room["guest"] is not None:
        raise RoomError(409, "Бұл бөлмеде екі ойыншы бар.")
    events = list(catalog.ready_events(db))
    if len(events) < game.ROUNDS:
        raise RoomError(503, f"Ойынға кемінде {game.ROUNDS} тексерілген көрініс керек.")
    # Prefer events neither player has seen, then the ones both saw least recently.
    host = db.execute("SELECT profile FROM users WHERE id=?", (room["host"],)).fetchone()[0]
    seen = progress.seen(db, host)
    for key, order in progress.seen(db, user["profile"]).items():
        seen[key] = max(seen.get(key, order), order)
    snapshot = game.snapshot(game.choose(events, game.ROUNDS, seen), seconds)
    db.execute("UPDATE rooms SET guest=?, data=? WHERE code=?",
               (user["id"], encode(snapshot), room["code"]))
    room.update(guest=user["id"], snapshot=snapshot)
    return room


def member(db, user, code):
    room = load(db, code or "")
    if not room or user["id"] not in (room["host"], room["guest"]):
        raise RoomError(404, "Бөлме табылмады.")
    return room


def view(db, user, room, now):
    """Scores and progress of both players. Guesses and answers stay private."""
    players = []
    for uid in (room["host"], room["guest"]):
        if uid is None:
            continue
        name, profile = db.execute("SELECT name,profile FROM users WHERE id=?", (uid,)).fetchone()
        entry = dict(name=name, me=uid == user["id"], host=uid == room["host"],
                     status="joined", round=0, scores=[], total=0, finished=False)
        row = db.execute("SELECT token_hash,data FROM games WHERE profile=? AND daily_key=?",
                         (profile, run_key(room["code"]))).fetchone()
        if row:
            key, data = row[0], json.loads(row[1])
            # Settle an expired deadline, as the owner's own refresh would.
            sessions.advance(db, profile, key, data, now)
            scores = [result["round_score"] for result in data["results"]]
            entry.update(status=data["status"], round=data["round"], scores=scores,
                         total=sum(scores), finished=len(scores) == len(data["events"]))
        players.append(entry)
    waiting = room["guest"] is None
    status = ("waiting" if waiting else
              "finished" if all(p["finished"] for p in players) else "playing")
    return dict(code=room["code"], status=status, round_count=game.ROUNDS, players=players,
                expires=room["created"] + WAIT_SECONDS if waiting else None, server_time=now)
