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
from pydantic import BaseModel, ConfigDict, Field

from . import catalog, game, progress, sessions, storage

ROUND_SECONDS = int(os.getenv("ROUND_SECONDS", "120"))
if ROUND_SECONDS < 1:
    raise ValueError("ROUND_SECONDS оң сан болуы керек")
SESSION_SECONDS = 365 * 86400
DAILY_ZONE = ZoneInfo(os.getenv("DAILY_TIMEZONE", "Asia/Qyzylorda"))
COOKIE = "qq_session"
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


Year = Annotated[int, Field(ge=552, le=2006)]


class Draft(Input):
    revision: int = Field(gt=0, le=2**53-1)
    year: Year | None
    point: Point | None


class Submit(Input):
    year: Year
    point: Point


class Start(Input):
    mode: Literal["classic", "practice", "daily"] = "classic"
    era: str | None = None
    topic: str | None = None
    region: str | None = None
    canonical_event_id: str | None = None


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def day_key(now):
    return datetime.fromtimestamp(now, DAILY_ZONE).date().isoformat()


def profile_key(request):
    return digest(request.cookies.get(COOKIE, ""))


def retain_cookie(request, response, token):
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, path="/api",
                        secure=request.url.scheme == "https", httponly=True, samesite="strict")


@app.get("/api/info")
def info():
    with storage.transaction() as db:
        events = list(catalog.ready_events(db))
        day = day_key(time())
        locked = db.execute("SELECT 1 FROM daily_games WHERE day=?", (day,)).fetchone()
        return dict(ready_count=len(events), round_seconds=ROUND_SECONDS,
                    filters=catalog.filter_options(events), daily_key=day,
                    daily_timezone=DAILY_ZONE.key, daily_available=bool(locked) or len(events) >= game.ROUNDS)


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
        return progress.history(db, profile_key(request), catalog.ready_events(db))


@app.post("/api/game")
def create(request: Request, response: Response, options: Start | None = None):
    options = options or Start()
    filters = {k: v for k, v in options.model_dump(exclude={"mode"}).items() if v}
    if options.mode == "daily" and filters:
        raise HTTPException(422, "Күндік тапсырмаға сүзгі қолданылмайды.")
    if options.canonical_event_id and options.mode != "practice":
        raise HTTPException(422, "Жеке оқиғаны жаттығуда таңдауға болады.")
    token = request.cookies.get(COOKIE)
    with storage.transaction(write=True) as db:
        if not token or not db.execute("SELECT 1 FROM profiles WHERE token_hash=?", (digest(token),)).fetchone():
            token = secrets.token_urlsafe(32)
        now = time()
        day = day_key(now) if options.mode == "daily" else None
        try:
            data = sessions.start(db, digest(token), options.mode, filters, day, now,
                                  ROUND_SECONDS, now + SESSION_SECONDS)
        except sessions.InsufficientEvents as error:
            needed, available = error.args
            if filters:
                raise HTTPException(409, f"Сүзгіге сай {available} оқиға бар. "
                                    f"Кемінде {needed} оқиға керек. Сүзгіні өзгертіңіз.")
            raise HTTPException(503, f"Ойынға кемінде {needed} тексерілген көрініс керек.")
    retain_cookie(request, response, token)
    return game.public_state(data, now)


def act(request, action, game_id=None, number=None, payload=None):
    profile = profile_key(request)
    with storage.transaction(write=True) as db:
        now = time()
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
    if state:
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
