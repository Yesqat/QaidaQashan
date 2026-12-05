"""Lesson rooms. A teacher opens a room and students join it with a QR code, without an account.

Every student keeps an ordinary timed game on the room's shared snapshot, so scoring,
deadlines and progress follow exactly the same rules as a classic game. The room adds
a rating of the students, which is frozen when the teacher finishes the lesson.
"""
import datetime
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


def answer_year(event):
    """The year a four-choice question shows as the right answer."""
    return event["accepted_years"][0] if event["date_kind"] == "alternatives" else event["year_start"]


def year_options(event, rng, latest):
    """The right year and three wrong ones up to the latest year, spaced by the event's time scale and shuffled."""
    right, step = answer_year(event), max(2, round(event["time_scale_years"]))

    def wrong(y):
        return (-4999 <= y <= latest and not event["year_start"] <= y <= event["year_end"]
                and y not in event["accepted_years"])
    picks = []
    for _ in range(300):
        # Uneven gaps on both sides, so the right answer is not simply the middle one.
        y = right + round(rng.choice((-3, -2, -1, 1, 2, 3)) * step * rng.uniform(.7, 1.3))
        if wrong(y) and all(abs(y - p) >= max(1, step // 2) for p in picks):
            picks.append(y)
        if len(picks) == 3:
            break
    k = 1
    while len(picks) < 3:
        for y in (right - k * step, right + k * step):
            if len(picks) < 3 and wrong(y) and y not in picks:
                picks.append(y)
        k += 1
    years = [right, *picks]
    rng.shuffle(years)
    return years


def place_options(event, events, rng):
    """The event's place and three other places from the catalog, far enough to be clearly wrong."""
    right = dict(label=event["location_label"], lat=event["latitude"], lng=event["longitude"])
    far = max(150, 2 * event["accepted_radius_km"])
    others = {}
    for e in events:
        if e["location_label"] != right["label"]:
            others.setdefault(e["location_label"], dict(label=e["location_label"], lat=e["latitude"], lng=e["longitude"]))
    pool = list(others.values())
    rng.shuffle(pool)
    km = lambda a, b: game.haversine(a["lat"], a["lng"], b["lat"], b["lng"])
    picks = []
    for rule in ((far, 100), (0, 0)):
        for place in pool:
            if len(picks) < 3 and place not in picks and km(place, right) >= rule[0] \
                    and all(km(place, p) >= rule[1] for p in picks):
                picks.append(place)
    places = [right, *picks]
    rng.shuffle(places)
    return places


def create(db, teacher, title, filters, rounds, seconds, now, events=None, answers="map", latest=None):
    """Open a lesson. The teacher either filters the catalog or picks the events in order.
    With four-choice answers, every student sees the same options for each round.
    latest is the current year in the daily time zone, the newest year a wrong option may show.
    Without it, the server's local date is used."""
    latest = latest or datetime.date.today().year
    title = clean_title(title)
    ready = list(catalog.ready_events(db))
    if events:
        if filters:
            raise RoomError(422, "Оқиғаларды каталогтан таңдағанда сүзгі қолданылмайды.")
        by_id = {e["canonical_event_id"]: e for e in ready}
        if any(i not in by_id for i in events):
            raise RoomError(409, "Таңдалған кейбір оқиғалар қазір қолжетімсіз. Каталогтан қайта таңдаңыз.")
        picks = [by_id[i] for i in events]
    else:
        pool = catalog.filtered(ready, filters)
        if len(pool) < rounds:
            if filters:
                raise RoomError(409, f"Сүзгіге сай {len(pool)} оқиға бар. "
                                     f"Кемінде {rounds} оқиға керек. Сүзгіні өзгертіңіз.")
            raise RoomError(503, f"Ойынға кемінде {rounds} тексерілген көрініс керек.")
        # Students have different histories, so the lesson simply draws a varied set.
        picks = game.choose(pool, rounds, {})
    snapshot = game.snapshot(picks, seconds)
    if answers == "choices":
        rng = secrets.SystemRandom()
        snapshot["choices"] = [dict(years=year_options(e, rng, latest), places=place_options(e, ready, rng)) for e in picks]
    while True:
        code = "".join(secrets.choice(ALPHABET) for _ in range(6))
        if not db.execute("SELECT 1 FROM classes WHERE code=?", (code,)).fetchone():
            break
    settings = dict(filters=filters, rounds=len(picks), seconds=seconds, answers=answers, picked=bool(events))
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


def running(db, teacher_id):
    """Whether the teacher has a lesson that students are playing now."""
    return bool(db.execute("SELECT 1 FROM classes WHERE teacher=? AND status='playing'", (teacher_id,)).fetchone())


def delete_all(db, teacher_id):
    """Delete a teacher's lessons with their students and lesson games, when the account is deleted.

    Students' answers stay in their own progress records. A student whose active game was a deleted
    lesson game simply has no active game."""
    codes = [code for (code,) in db.execute("SELECT code FROM classes WHERE teacher=?", (teacher_id,))]
    for code in codes:
        db.execute("DELETE FROM games WHERE daily_key=?", (run_key(code),))
        db.execute("DELETE FROM class_players WHERE class=?", (code,))
        db.execute("DELETE FROM classes WHERE code=?", (code,))
    return len(codes)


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
CLOSED = "Мұғалім сабақты аяқтады. Қорытынды рейтинг бекітілді."


def closed(db, code):
    """True when the teacher has finished the lesson. Its games stop then."""
    row = db.execute("SELECT status FROM classes WHERE code=?", (code,)).fetchone()
    return bool(row) and row[0] == "finished"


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
    if room["status"] == "finished":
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
                answers=room["settings"].get("answers", "map"), picked=room["settings"].get("picked", False),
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
