import hashlib
import os
import re
import secrets
from contextlib import asynccontextmanager
from datetime import datetime
from time import time
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from . import accounts, catalog, duels, game, progress, sessions, storage

ROUND_SECONDS = int(os.getenv("ROUND_SECONDS", "120"))
if ROUND_SECONDS < 1:
    raise ValueError("ROUND_SECONDS оң сан болуы керек")
SESSION_SECONDS = 365 * 86400
DAILY_ZONE = ZoneInfo(os.getenv("DAILY_TIMEZONE", "Asia/Qyzylorda"))
COOKIE = "qq_session"
LOGIN = "qq_login"
# OAuth client ID of a Google Cloud "Web application". Empty hides the Google button.
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()
DIST = storage.ROOT / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_app):
    storage.initialize()
    # Warm the validation cache so a cold decode cannot consume any round time.
    with storage.transaction() as db:
        list(catalog.ready_events(db))
    yield


app = FastAPI(lifespan=lifespan, openapi_url=None)


@app.middleware("http")
async def cache_policy(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def invalid_input(_request, _exc):
    return JSONResponse({"detail": "Сұрау қате. Орын мен жылды тексеріңіз."}, status_code=422)


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Point(Input):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


# Years use astronomical numbering: 1 BC is 0 and 5000 BC is -4999, so year differences stay exact.
MIN_YEAR = -4999


def not_future(year):
    # The upper limit is the current year and moves forward every January.
    if year > datetime.now(DAILY_ZONE).year:
        raise ValueError("future year")
    return year


Year = Annotated[int, Field(ge=MIN_YEAR), AfterValidator(not_future)]


class Draft(Input):
    revision: int = Field(gt=0, le=2**53-1)
    year: Year | None
    point: Point | None


class Submit(Input):
    year: Year
    point: Point


class Start(Input):
    mode: Literal["classic", "practice", "daily", "duel"] = "classic"
    era: str | None = None
    topic: str | None = None
    region: str | None = None
    canonical_event_id: str | None = None
    room: str | None = Field(default=None, max_length=16)


class Registration(Input):
    name: str = Field(max_length=80)
    email: str = Field(max_length=320)
    password: str = Field(max_length=256)


class Credentials(Input):
    # An e-mail address, or the username of an account created before e-mail sign-in.
    email: str = Field(max_length=320)
    password: str = Field(max_length=256)


class GoogleToken(Input):
    credential: str = Field(max_length=8192)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def day_key(now):
    return datetime.fromtimestamp(now, DAILY_ZONE).date().isoformat()


def viewer(request, db, now):
    return accounts.current(db, request.cookies.get(LOGIN), now)


def profile_key(request, db, now):
    """A logged-in player uses the account profile. Everyone else stays anonymous."""
    user = viewer(request, db, now)
    return user["profile"] if user else digest(request.cookies.get(COOKIE, ""))


def require_login(request, db, now):
    user = viewer(request, db, now)
    if not user:
        raise HTTPException(401, "Екі адамдық режим үшін тіркеліңіз немесе аккаунтқа кіріңіз.")
    return user


def retain_cookie(request, response, token, name=COOKIE):
    response.set_cookie(name, token, max_age=SESSION_SECONDS, path="/api",
                        secure=request.url.scheme == "https", httponly=True, samesite="strict")


def room_error(error):
    return HTTPException(error.status, str(error))


@app.get("/api/info")
def info():
    with storage.transaction() as db:
        events = list(catalog.ready_events(db))
        day = day_key(time())
        locked = db.execute("SELECT 1 FROM daily_games WHERE day=?", (day,)).fetchone()
        return dict(ready_count=len(events), round_seconds=ROUND_SECONDS,
                    filters=catalog.filter_options(events), daily_key=day,
                    daily_timezone=DAILY_ZONE.key, daily_available=bool(locked) or len(events) >= game.ROUNDS,
                    google_client_id=GOOGLE_CLIENT_ID or None)


@app.get("/api/catalog")
def list_catalog(era: str = "", topic: str = "", region: str = "", q: str = ""):
    query = q.strip().casefold()
    with storage.transaction() as db:
        events = catalog.filtered(catalog.ready_events(db), dict(era=era, topic=topic, region=region))
        events.sort(key=lambda e: (e["year_start"], e.get("sort_year") or 0))
        return [catalog.card(e) for e in events if not query or any(
            query in e[key].casefold() for key in ("title_kk", "location_label", "source_date_text", *catalog.FILTERS)
        )]


@app.get("/api/catalog/{canonical_event_id}")
def details(canonical_event_id: str):
    with storage.transaction() as db:
        for event in catalog.ready_events(db):
            if event["canonical_event_id"] == canonical_event_id:
                return game.facts(event)
    raise HTTPException(404, "Көрініс қазір қолжетімсіз.")


@app.get("/api/progress")
def history(request: Request):
    with storage.transaction() as db:
        return progress.history(db, profile_key(request, db, time()), catalog.ready_events(db))


@app.get("/api/me")
def me(request: Request):
    with storage.transaction() as db:
        user = viewer(request, db, time())
        return user and dict(id=user["id"], name=user["name"])


def anonymous_profile(request, db):
    """This browser's anonymous profile, if it has played. A new account carries it over."""
    anonymous = request.cookies.get(COOKIE)
    profile = anonymous and digest(anonymous)
    if profile and db.execute("SELECT 1 FROM profiles WHERE token_hash=?", (profile,)).fetchone():
        return profile
    return None


def signed_in(request, response, db, user, profile, now):
    token = accounts.open_session(db, user["id"], now + SESSION_SECONDS)
    retain_cookie(request, response, token, LOGIN)
    owner = db.execute("SELECT profile FROM users WHERE id=?", (user["id"],)).fetchone()[0]
    if profile and owner == profile:
        # The account now owns that history. After logout this browser starts a new anonymous profile.
        response.delete_cookie(COOKIE, path="/api")
    return user


@app.post("/api/auth/register")
def register(request: Request, response: Response, body: Registration):
    with storage.transaction(write=True) as db:
        now = time()
        profile = anonymous_profile(request, db)
        try:
            user = accounts.register(db, body.name, body.email, body.password, profile, now)
        except accounts.AccountError as error:
            raise HTTPException(409, str(error))
        return signed_in(request, response, db, user, profile, now)


@app.post("/api/auth/login")
def login(request: Request, response: Response, body: Credentials):
    with storage.transaction(write=True) as db:
        try:
            user = accounts.login(db, body.email, body.password)
        except accounts.AccountError as error:
            raise HTTPException(401, str(error))
        return signed_in(request, response, db, user, None, time())


@app.post("/api/auth/google")
def google_login(request: Request, response: Response, body: GoogleToken):
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(404, "Google арқылы кіру бапталмаған.")
    now = time()
    # Verify with Google before taking the database lock.
    try:
        claims = accounts.google_claims(body.credential, GOOGLE_CLIENT_ID, now)
    except accounts.AccountError as error:
        raise HTTPException(401, str(error))
    with storage.transaction(write=True) as db:
        profile = anonymous_profile(request, db)
        user = accounts.google(db, claims, profile, now)
        return signed_in(request, response, db, user, profile, now)


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(LOGIN)
    if token:
        with storage.transaction(write=True) as db:
            accounts.close_session(db, token)
    response.delete_cookie(LOGIN, path="/api")
    return None


@app.post("/api/duel")
def open_room(request: Request):
    with storage.transaction(write=True) as db:
        now = time()
        user = require_login(request, db, now)
        try:
            room = duels.create(db, user, now)
        except duels.RoomError as error:
            raise room_error(error)
        return duels.view(db, user, room, now)


@app.post("/api/duel/{code}/join")
def join_room(request: Request, code: str):
    with storage.transaction(write=True) as db:
        now = time()
        user = require_login(request, db, now)
        try:
            room = duels.join(db, user, code, now, ROUND_SECONDS)
        except duels.RoomError as error:
            raise room_error(error)
        return duels.view(db, user, room, now)


@app.get("/api/duel/{code}")
def room_state(request: Request, code: str):
    # A write lock lets the view settle an opponent's expired round.
    with storage.transaction(write=True) as db:
        now = time()
        user = require_login(request, db, now)
        try:
            room = duels.member(db, user, code)
        except duels.RoomError as error:
            raise room_error(error)
        return duels.view(db, user, room, now)


@app.post("/api/game")
def create(request: Request, response: Response, options: Start | None = None):
    options = options or Start()
    filters = {k: v for k, v in options.model_dump(exclude={"mode", "room"}).items() if v}
    if options.mode == "daily" and filters:
        raise HTTPException(422, "Күндік тапсырмаға сүзгі қолданылмайды.")
    if options.mode == "duel" and filters:
        raise HTTPException(422, "Екі адамдық ойынға сүзгі қолданылмайды.")
    if options.canonical_event_id and options.mode != "practice":
        raise HTTPException(422, "Жеке оқиғаны жаттығуда таңдауға болады.")
    if bool(options.room) != (options.mode == "duel"):
        raise HTTPException(422, "Бөлме коды тек екі адамдық режимде беріледі.")
    token = request.cookies.get(COOKIE)
    with storage.transaction(write=True) as db:
        now = time()
        user = viewer(request, db, now)
        room = None
        if options.mode == "duel":
            user = require_login(request, db, now)
            try:
                room = duels.member(db, user, options.room)
            except duels.RoomError as error:
                raise room_error(error)
            if not room["snapshot"]:
                raise HTTPException(409, "Екінші ойыншы әлі қосылмады.")
        if user:
            profile, token = user["profile"], None
        else:
            if not token or not db.execute("SELECT 1 FROM profiles WHERE token_hash=?", (digest(token),)).fetchone():
                token = secrets.token_urlsafe(32)
            profile = digest(token)
        day = day_key(now) if options.mode == "daily" else None
        try:
            data = sessions.start(db, profile, options.mode, filters, day, now,
                                  ROUND_SECONDS, now + SESSION_SECONDS, room)
        except sessions.InsufficientEvents as error:
            needed, available = error.args
            if filters:
                raise HTTPException(409, f"Сүзгіге сай {available} оқиға бар. "
                                    f"Кемінде {needed} оқиға керек. Сүзгіні өзгертіңіз.")
            raise HTTPException(503, f"Ойынға кемінде {needed} тексерілген көрініс керек.")
    if token:
        retain_cookie(request, response, token)
    return game.public_state(data, now)


def act(request, action, game_id=None, number=None, payload=None):
    with storage.transaction(write=True) as db:
        now = time()
        profile = profile_key(request, db, now)
        key, data = sessions.active(db, profile)
        if not data and action == "resume":
            return None
        if not data or (game_id is not None and game_id != data["game_id"]):
            raise HTTPException(404, "Ойын табылмады.")
        if number is not None and number != data["round"]:
            raise HTTPException(409, "Раунд өзгерді. Бетті жаңартыңыз.")
        try:
            sessions.advance(db, profile, key, data, now, action, payload)
        except game.InvalidTransition:
            raise HTTPException(409, "Бұл әрекет қазір қолжетімсіз. Бетті жаңартыңыз.")
        return game.public_state(data, now)


@app.get("/api/game")
def resume(request: Request, response: Response):
    state = act(request, "resume")
    if state and COOKIE in request.cookies:
        retain_cookie(request, response, request.cookies[COOKIE])
    return state


@app.post("/api/game/{game_id}/{number}/ready")
def ready(request: Request, game_id: str, number: int):
    return act(request, "ready", game_id, number)


@app.post("/api/game/{game_id}/{number}/draft")
def draft(request: Request, game_id: str, number: int, body: Draft):
    return act(request, "draft", game_id, number, body.model_dump())


@app.post("/api/game/{game_id}/{number}/submit")
def submit(request: Request, game_id: str, number: int, body: Submit):
    return act(request, "submit", game_id, number, body.model_dump())


@app.post("/api/game/{game_id}/{number}/next")
def advance(request: Request, game_id: str, number: int):
    return act(request, "next", game_id, number)


@app.get("/assets/web/{asset_id}/{variant}.webp")
def panorama(asset_id: str, variant: str):
    if not re.fullmatch(r"[a-z0-9-]+", asset_id) or variant not in catalog.VARIANTS.values():
        raise HTTPException(404)
    path = catalog.ASSETS / asset_id / (variant + ".webp")
    if not path.is_file():
        raise HTTPException(404)
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "public, max-age=3600"})


if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True))
