"""Lesson rooms. A teacher opens a room and students join it with a QR code, without an account.

Every student keeps an ordinary timed game on the room's shared snapshot, so scoring,
deadlines and progress follow exactly the same rules as a classic game. The room adds
a rating of the students, which is frozen when the teacher finishes the lesson.
"""
import json
import secrets

from . import catalog, game, sessions
from .duels import ALPHABET, RoomError
from .storage import encode

LIMIT = 20
LISTED = 30
# A round's rating opens when every student who started has answered it. A student who left
# cannot hold it back for longer than one round plus this many seconds after the first answer.
REVEAL_GRACE = 30
# Lesson avatars in Kazakh historical dress: 15 for boys, then 15 for girls.
# The drawings live in frontend/src/avatars.tsx under the same ids.
AVATARS = (
    "altyn-adam", "saq-jauynger", "batyr", "khan", "bi", "qalpaqty", "tymaqty", "burkitshi",
    "dombyrashy", "sadaqshy", "gun-jauynger", "naizager", "aidarly", "seri", "shapandy",
    "tomyris", "altyn-aru", "saukeleli", "ukili", "borikti", "kimeshekti", "batyr-qyz", "sadaqshy-qyz",
    "qusbegi", "qyryq-burym", "alqaly", "hanshaiym", "kuishi", "tymaqty-qyz", "saq-qyzy",
)


def run_key(code):
    """The per-profile run key stored in games.daily_key, unique for each lesson."""
    return "class:" + code


def clean_title(title):
    title = " ".join(title.split())
    if not 2 <= len(title) <= 80:
        raise RoomError(422, "Сабақтың атауын жазыңыз: 2–80 таңба.")
    return title


def clean_student(name):
    name = " ".join(name.split())
    if not 2 <= len(name) <= 24 or not any(c.isalpha() for c in name):
        raise RoomError(422, "Атыңызды жазыңыз: 2–24 таңба.")
    return name


def load(db, code):
    row = db.execute("""SELECT code,teacher,title,settings,data,status,created,final
                        FROM classes WHERE code=?""", ((code or "").strip().upper(),)).fetchone()
    if not row:
        return None
    return dict(code=row[0], teacher=row[1], title=row[2], settings=json.loads(row[3]),
                snapshot=json.loads(row[4]), status=row[5], created=row[6],
                final=json.loads(row[7]) if row[7] else None, kind="class")


def create(db, teacher, title, filters, rounds, seconds, now):
    title = clean_title(title)
    events = catalog.filtered(catalog.ready_events(db), filters)
    if len(events) < rounds:
        if filters:
            raise RoomError(409, f"Сүзгіге сай {len(events)} оқиға бар. "
                                 f"Кемінде {rounds} оқиға керек. Сүзгіні өзгертіңіз.")
        raise RoomError(503, f"Ойынға кемінде {rounds} тексерілген көрініс керек.")
    # Students have different histories, so the lesson simply draws a varied set.
    snapshot = game.snapshot(game.choose(events, rounds, {}), seconds)
    while True:
        code = "".join(secrets.choice(ALPHABET) for _ in range(6))
        if not db.execute("SELECT 1 FROM classes WHERE code=?", (code,)).fetchone():
            break
    settings = dict(filters=filters, rounds=rounds, seconds=seconds)
    db.execute("INSERT INTO classes(code,teacher,title,settings,data,status,created) VALUES (?,?,?,?,?,?,?)",
               (code, teacher["id"], title, encode(settings), encode(snapshot), "waiting", now))
    return load(db, code)


def listing(db, teacher):
    rows = db.execute("""SELECT c.code, c.title, c.status, c.created, COUNT(p.id)
                         FROM classes c LEFT JOIN class_players p ON p.class=c.code AND p.removed IS NULL
                         WHERE c.teacher=? GROUP BY c.code ORDER BY c.created DESC LIMIT ?""",
                      (teacher["id"], LISTED))
    return [dict(code=code, title=title, status=status, created=created, count=count)
            for code, title, status, created, count in rows]


def owned(db, teacher, code):
    room = load(db, code)
    if not room or room["teacher"] != teacher["id"]:
        raise RoomError(404, "Сабақ табылмады.")
    return room


def member(db, room, profile):
    """The student's row id in this lesson, or None."""
    row = db.execute("SELECT id FROM class_players WHERE class=? AND profile=? AND removed IS NULL",
                     (room["code"], profile)).fetchone()
    return row and row[0]


REMOVED = "Мұғалім сізді бұл сабақтан шығарды."


def excluded(db, code, profile):
    """True when the teacher removed this profile from the lesson."""
    return bool(db.execute("SELECT 1 FROM class_players WHERE class=? AND profile=? AND removed IS NOT NULL",
                           (code, profile)).fetchone())


def find(db, code):
    room = load(db, code)
    if not room:
        raise RoomError(404, "Сабақ табылмады. Кодты тексеріңіз.")
    return room


def taken(db, room):
    """Avatars that students in the lesson already chose."""
    return [row[0] for row in db.execute("""SELECT avatar FROM class_players
                                            WHERE class=? AND removed IS NULL AND avatar IS NOT NULL
                                            ORDER BY id""", (room["code"],))]


def join(db, room, profile, name, now, user=None, avatar=None):
    joined = member(db, room, profile)
    if joined:
        return joined
    if user and user["id"] == room["teacher"]:
        raise RoomError(409, "Бұл — сіздің сабағыңыз. Оқушылар QR-код немесе сабақ коды арқылы қосылады.")
    if excluded(db, room["code"], profile):
        raise RoomError(409, REMOVED)
    if room["status"] == "finished":
        raise RoomError(409, "Бұл сабақ аяқталды.")
    name = clean_student(name)
    count = db.execute("SELECT COUNT(*) FROM class_players WHERE class=? AND removed IS NULL",
                       (room["code"],)).fetchone()[0]
    if count >= LIMIT:
        raise RoomError(409, f"Сабақта бос орын жоқ: {LIMIT} оқушы қосылды.")
    key = name.casefold()
    if db.execute("SELECT 1 FROM class_players WHERE class=? AND name_key=?", (room["code"], key)).fetchone():
        raise RoomError(409, "Бұл атпен оқушы қосылып қойған. Тегіңізді немесе басқа атты жазыңыз.")
    if avatar is not None:
        if avatar not in AVATARS:
            raise RoomError(422, "Мұндай аватар жоқ. Тізімнен таңдаңыз.")
        if avatar in taken(db, room):
            raise RoomError(409, "Бұл аватарды басқа оқушы таңдап қойды. Басқасын таңдаңыз.")
    cursor = db.execute("INSERT INTO class_players(class,profile,name,name_key,joined,avatar) VALUES (?,?,?,?,?,?)",
                        (room["code"], profile, name, key, now, avatar))
    return cursor.lastrowid


def playable(db, code, profile):
    """The lesson a student may start or resume a game in."""
    room = load(db, code)
    if room and excluded(db, room["code"], profile):
        raise RoomError(410, REMOVED)
    if not room or not member(db, room, profile):
        raise RoomError(404, "Сабаққа қосылмағансыз. QR-кодты қайта сканерлеңіз.")
    if room["status"] == "waiting":
        raise RoomError(409, "Мұғалім ойынды әлі бастаған жоқ.")
    started = db.execute("SELECT 1 FROM games WHERE profile=? AND daily_key=?",
                         (profile, run_key(room["code"]))).fetchone()
    if room["status"] == "finished" and not started:
        raise RoomError(409, "Сабақ аяқталды.")
    return room


def start(db, room, now):
    if room["status"] == "waiting":
        db.execute("UPDATE classes SET status='playing', started=? WHERE code=?", (now, room["code"]))
        room["status"] = "playing"
    return room


def finish(db, room, now):
    if room["status"] != "finished":
        final = board(db, room, now)
        db.execute("UPDATE classes SET status='finished', finished=?, final=? WHERE code=?",
                   (now, encode(final), room["code"]))
        room.update(status="finished", final=final)
    return room


def remove(db, room, player, now):
    """Take a student out of the lesson. Their game stops and the same browser cannot rejoin."""
    if room["status"] == "finished":
        raise RoomError(409, "Аяқталған сабақтың рейтингі өзгермейді.")
    # The row stays to block the profile; its name key is freed for another student.
    db.execute("""UPDATE class_players SET removed=?, name_key='#'||id
                  WHERE class=? AND id=? AND removed IS NULL""", (now, room["code"], player))


def board(db, room, now):
    """Students ranked by total score. Guesses and answers stay private."""
    if room["final"] is not None:
        return room["final"]
    players = []
    rows = db.execute("""SELECT id,name,profile,avatar FROM class_players
                         WHERE class=? AND removed IS NULL ORDER BY joined,id""",
                      (room["code"],)).fetchall()
    for pid, name, profile, avatar in rows:
        entry = dict(id=pid, name=name, avatar=avatar, status="joined", round=0, scores=[], total=0,
                     finished=False)
        row = db.execute("SELECT token_hash,data FROM games WHERE profile=? AND daily_key=?",
                         (profile, run_key(room["code"]))).fetchone()
        if row:
            key, data = row[0], json.loads(row[1])
            # Settle an expired deadline, as the student's own refresh would.
            sessions.advance(db, profile, key, data, now)
            scores = [result["round_score"] for result in data["results"]]
            entry.update(status=data["status"], round=data["round"], scores=scores,
                         total=sum(scores), finished=len(scores) == len(data["events"]))
        players.append(entry)
    # Python's sort is stable, so equal totals keep the joining order.
    players.sort(key=lambda p: -p["total"])
    for index, entry in enumerate(players):
        tied = index and players[index-1]["total"] == entry["total"]
        entry["rank"] = players[index-1]["rank"] if tied else index + 1
    return players


def teacher_name(db, room):
    return db.execute("SELECT name FROM users WHERE id=?", (room["teacher"],)).fetchone()[0]


def summary(db, room):
    """What anyone with the code may see before joining. Student names stay hidden."""
    count = db.execute("SELECT COUNT(*) FROM class_players WHERE class=? AND removed IS NULL",
                       (room["code"],)).fetchone()[0]
    return dict(code=room["code"], title=room["title"], teacher_name=teacher_name(db, room),
                status=room["status"], round_count=len(room["snapshot"]["events"]),
                round_seconds=room["snapshot"]["round_seconds"], filters=room["settings"]["filters"],
                limit=LIMIT, count=count, teacher=False, me=None, players=[],
                taken=[] if room["status"] == "finished" else taken(db, room))


def reveal(db, room, players, now):
    """How many rounds of the rating students may see, and how many answered each round."""
    rounds = len(room["snapshot"]["events"])
    started = [p for p in players if p["status"] != "joined"]
    answered = [sum(len(p["scores"]) >= n for p in started) for n in range(1, rounds + 1)]
    if room["status"] == "finished":
        return rounds, answered, len(started)
    first = dict(db.execute("""SELECT a.round, MIN(a.played_at) FROM attempts a
                               JOIN games g ON g.token_hash=a.game_key
                               JOIN class_players p ON p.profile=g.profile AND p.class=? AND p.removed IS NULL
                               WHERE g.daily_key=? GROUP BY a.round""", (room["code"], run_key(room["code"]))))
    wait = room["snapshot"]["round_seconds"] + REVEAL_GRACE
    revealed = 0
    for n in range(1, rounds + 1):
        everyone = started and answered[n-1] == len(started)
        overdue = first.get(n) is not None and now - first[n] >= wait
        if not (everyone or overdue):
            break
        revealed = n
    return revealed, answered, len(started)


def view(db, room, now, me=None, teacher=False):
    players = board(db, room, now)
    revealed, answered, active = reveal(db, room, players, now)
    state = summary(db, room)
    state.update(teacher=teacher, me=me, count=len(players), revealed=revealed, answered=answered,
                 active=active, players=[dict(p, me=p["id"] == me) for p in players], server_time=now)
    return state
