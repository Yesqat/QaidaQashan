import asyncio
import hashlib
import os
import re
import secrets
import socket
from contextlib import asynccontextmanager
from datetime import datetime
from time import time
from typing import Annotated, Literal
from urllib.parse import quote
from zoneinfo import ZoneInfo

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from . import (accounts, admin, catalog, class_report, classes, cleanup, duels, game, mail, progress,
               ratelimit, round_cache, sessions, storage)

ROUND_SECONDS = int(os.getenv("ROUND_SECONDS", "120"))
if ROUND_SECONDS < 1:
    raise ValueError("ROUND_SECONDS оң сан болуы керек")
SESSION_SECONDS = 365 * 86400
DAILY_ZONE = ZoneInfo(os.getenv("DAILY_TIMEZONE", "Asia/Qyzylorda"))
COOKIE = "qq_session"
LOGIN = "qq_login"
# The one account that may open the admin dashboard, by its e-mail address. Set in the server's
# environment (never in the code), so the address stays out of the public repository. Empty means
# no admin, and the dashboard stays closed to everyone.
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "").strip().lower()
# OAuth client ID of a Google Cloud "Web application". Empty hides the Google button.
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()
# The address students open from a lesson QR code, such as https://qaidaqashan.kz.
# Empty means this server's own address, or its local network address when opened on localhost.
PUBLIC_URL = os.getenv("PUBLIC_URL", "").strip().rstrip("/")
DIST = storage.ROOT / "frontend" / "dist"
# Content-Security-Policy: "report-only" (default) logs violations in the browser console,
# "enforce" blocks them, "off" sends no policy.
CSP_MODE = os.getenv("CONTENT_SECURITY_POLICY", "report-only").strip().lower()
if CSP_MODE not in ("report-only", "enforce", "off"):
    raise ValueError("CONTENT_SECURITY_POLICY: report-only, enforce немесе off болуы керек")
# The street map layer's tile server, as set by VITE_TILE_URL when the frontend was built.
TILE_ORIGINS = os.getenv("CSP_TILE_ORIGINS", "https://tile.openstreetmap.org").split()
GOOGLE_GSI = "https://accounts.google.com/gsi/"
CSP = "; ".join([
    "default-src 'self'",
    f"script-src 'self' {GOOGLE_GSI}client",
    # Leaflet, Photo Sphere Viewer and Google's button set inline styles.
    f"style-src 'self' 'unsafe-inline' {GOOGLE_GSI}style",
    # The panorama viewer decodes textures through blob: and data: URLs.
    "img-src " + " ".join(["'self'", "data:", "blob:", *TILE_ORIGINS]),
    "font-src 'self' data:",
    f"connect-src 'self' {GOOGLE_GSI}",
    f"frame-src {GOOGLE_GSI}",
    "worker-src 'self' blob:",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
])
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    # Students scan the lesson QR code with the phone's own camera app, not with this site.
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
}


@asynccontextmanager
async def lifespan(_app):
    storage.initialize()
    # Warm the validation cache so a cold decode cannot consume any round time.
    with storage.transaction() as db:
        list(catalog.ready_events(db))
    purge()
    task = asyncio.create_task(purge_hourly())
    yield
    task.cancel()


def purge():
    with storage.transaction(write=True) as db:
        return cleanup.purge(db, time())


async def purge_hourly():
    while True:
        await asyncio.sleep(cleanup.INTERVAL)
        try:
            await asyncio.to_thread(purge)
        except Exception as exc:  # A busy database must not stop later purges.
            print("Ескі деректерді тазалау сәтсіз аяқталды:", exc)


app = FastAPI(lifespan=lifespan, openapi_url=None)


@app.middleware("http")
async def cache_policy(request, call_next):
    response = await call_next(request)
    # Game-scoped panoramas set their own private caching. Every other API response is fresh.
    if request.url.path.startswith("/api/") and "cache-control" not in response.headers:
        response.headers["Cache-Control"] = "no-store"
    return response


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    for name, value in SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    if CSP_MODE != "off":
        name = "Content-Security-Policy" + ("-Report-Only" if CSP_MODE == "report-only" else "")
        response.headers.setdefault(name, CSP)
    # Only over HTTPS: behind a proxy, uvicorn --proxy-headers sets the scheme the visitor used.
    if request.url.scheme == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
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
    mode: Literal["classic", "blitz", "practice", "daily", "duel", "class"] = "classic"
    era: str | None = None
    topic: str | None = None
    region: str | None = None
    canonical_event_id: str | None = None
    room: str | None = Field(default=None, max_length=16)


class OpenRoom(Input):
    mode: Literal["classic", "blitz"] = "classic"


Role = Literal["player", "teacher"]


class Registration(Input):
    name: str = Field(max_length=80)
    email: str = Field(max_length=320)
    password: str = Field(max_length=256)
    role: Role = "player"


class Credentials(Input):
    # An e-mail address, or the username of an account created before e-mail sign-in.
    email: str = Field(max_length=320)
    password: str = Field(max_length=256)


class GoogleToken(Input):
    credential: str = Field(max_length=8192)
    # Used only when Google sign-in creates a new account.
    role: Role = "player"


class ResetRequest(Input):
    email: str = Field(max_length=320)


class NewPassword(Input):
    token: str = Field(max_length=128)
    password: str = Field(max_length=256)


class Deletion(Input):
    # The account's password, or a fresh Google ID token for an account that signs in with Google.
    password: str | None = Field(None, max_length=256)
    credential: str | None = Field(None, max_length=8192)


class Lesson(Input):
    title: str = Field(max_length=200)
    era: str | None = Field(default=None, max_length=200)
    topic: str | None = Field(default=None, max_length=200)
    region: str | None = Field(default=None, max_length=200)
    rounds: Literal[5, 10] = 5
    seconds: Literal[60, 90, 120, 180] = 120
    # Events the teacher picked in the catalog, in round order. They replace the filters and rounds.
    events: list[Annotated[str, Field(max_length=80)]] | None = Field(default=None, min_length=1, max_length=10)
    answers: Literal["map", "choices"] = "map"


class Student(Input):
    name: str = Field(max_length=80)
    avatar: str | None = Field(default=None, max_length=40)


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


def require_teacher(request, db, now):
    user = viewer(request, db, now)
    if not user:
        raise HTTPException(401, "Сабақ бөлмесін ашу үшін мұғалім ретінде аккаунтқа кіріңіз.")
    if user["role"] != "teacher":
        raise HTTPException(403, "Бұл бөлім мұғалім ретінде тіркелген аккаунттарға арналған.")
    return user


def is_admin(db, user):
    """True only for the single account whose e-mail matches ADMIN_EMAIL. There is no other way
    to become admin, and no endpoint grants it, so exactly one admin can ever exist."""
    return bool(user and ADMIN_EMAIL and db.execute(
        "SELECT 1 FROM users WHERE id=? AND lower(email)=?", (user["id"], ADMIN_EMAIL)).fetchone())


def require_admin(request, db, now):
    # A non-admin must not even learn the admin area exists, so this looks like a missing page.
    if not is_admin(db, viewer(request, db, now)):
        raise HTTPException(404, "Бет табылмады.")


def known_token(db, token):
    """An anonymous token this server issued: it has played, or joined a lesson."""
    profile = token and digest(token)
    return bool(profile and (
        db.execute("SELECT 1 FROM profiles WHERE token_hash=?", (profile,)).fetchone()
        or db.execute("SELECT 1 FROM class_players WHERE profile=?", (profile,)).fetchone()))


def lan_address():
    """This computer's address in the local network. A UDP connect sends no packets."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("10.255.255.255", 1))
            address = probe.getsockname()[0]
    except OSError:
        return None
    return None if address.startswith("127.") else address


def share_origin(request):
    """Where students' phones can open this site. None means the address the teacher uses."""
    if PUBLIC_URL:
        return PUBLIC_URL
    if request.url.hostname in ("localhost", "127.0.0.1", "::1"):
        address = lan_address()
        if address:
            port = f":{request.url.port}" if request.url.port else ""
            return f"{request.url.scheme}://{address}{port}"
    return None


def retain_cookie(request, response, token, name=COOKIE):
    response.set_cookie(name, token, max_age=SESSION_SECONDS, path="/api",
                        secure=request.url.scheme == "https", httponly=True, samesite="strict")


def client_ip(request):
    # With --proxy-headers, uvicorn already replaced the proxy's address with the visitor's.
    return request.client.host if request.client else "unknown"


def wait_text(seconds):
    return f"{seconds} секундтан" if seconds < 60 else f"{(seconds + 59) // 60} минуттан"


def limit(request, *rules, shared=()):
    """Count this request against (bucket, extra key, rule) limits keyed by the client's IP,
    and against shared (bucket, key, rule) limits that apply from every address."""
    ip = client_ip(request)
    keyed = [(bucket, ip + ("|" + key if key else ""), rule) for bucket, key, rule in rules]
    try:
        ratelimit.check(keyed + list(shared), time())
    except ratelimit.Limited as error:
        raise HTTPException(429, f"Әрекет тым жиі қайталанды. {wait_text(error.retry_after)} кейін қайта көріңіз.",
                            headers={"Retry-After": str(error.retry_after)})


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
                    google_client_id=GOOGLE_CLIENT_ID or None, password_reset=reset_enabled())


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
        if not user:
            return None
        stored, avatar = db.execute("SELECT password,avatar FROM users WHERE id=?", (user["id"],)).fetchone()
        # A Google-only account confirms its deletion with Google instead of a password.
        return dict(id=user["id"], name=user["name"], role=user["role"], has_password=bool(stored),
                    avatar=avatar, admin=is_admin(db, user))


@app.get("/api/admin/overview")
def admin_overview(request: Request):
    """Usage counts, recent activity and the grouped scene reports, for the admin account only."""
    now = time()
    with storage.transaction() as db:
        require_admin(request, db, now)
        return admin.overview(db, now, DAILY_ZONE)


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
    limit(request, ("register", "", ratelimit.REGISTER_IP))
    with storage.transaction(write=True) as db:
        now = time()
        profile = anonymous_profile(request, db)
        try:
            user = accounts.register(db, body.name, body.email, body.password, profile, now, body.role)
        except accounts.AccountError as error:
            raise HTTPException(409, str(error))
        return signed_in(request, response, db, user, profile, now)


@app.post("/api/auth/login")
def login(request: Request, response: Response, body: Credentials):
    limit(request, ("login", "", ratelimit.LOGIN_IP),
          ("login-account", body.email.strip().casefold(), ratelimit.LOGIN_ACCOUNT))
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
    limit(request, ("google", "", ratelimit.GOOGLE_IP))
    now = time()
    # Verify with Google before taking the database lock.
    try:
        claims = accounts.google_claims(body.credential, GOOGLE_CLIENT_ID, now)
    except accounts.AccountError as error:
        raise HTTPException(401, str(error))
    with storage.transaction(write=True) as db:
        profile = anonymous_profile(request, db)
        user = accounts.google(db, claims, profile, now, body.role)
        return signed_in(request, response, db, user, profile, now)


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(LOGIN)
    if token:
        with storage.transaction(write=True) as db:
            accounts.close_session(db, token)
    response.delete_cookie(LOGIN, path="/api")
    return None


def reset_enabled():
    # The link in the e-mail must point at the public address, never at a Host header from the request.
    return mail.ENABLED and bool(PUBLIC_URL)


def send_reset(email, name, token):
    text = (f"Сәлеметсіз бе, {name}!\n\n"
            "QaidaQashan аккаунтыңыздың құпиясөзін өзгерту үшін мына сілтемені ашыңыз:\n"
            f"{PUBLIC_URL}/#reset/{token}\n\n"
            f"Сілтеме {accounts.RESET_SECONDS // 60} минут жарамды және бір рет қана жұмыс істейді.\n"
            "Құпиясөзді өзгертуді сұрамаған болсаңыз, бұл хатты елемеңіз. Құпиясөзіңіз өзгермейді.\n")
    try:
        mail.send(email, "QaidaQashan: құпиясөзді қалпына келтіру", text)
    except Exception as exc:  # The reply was already sent. Log the failure for the operator.
        print("Құпиясөз хаты жіберілмеді:", type(exc).__name__, exc)


@app.post("/api/auth/reset/request")
def request_reset(request: Request, body: ResetRequest, tasks: BackgroundTasks):
    if not reset_enabled():
        raise HTTPException(404, "Құпиясөзді қалпына келтіру бапталмаған.")
    email = body.email.strip().lower()
    limit(request, ("reset", "", ratelimit.RESET_IP), shared=[("reset-account", email, ratelimit.RESET_ACCOUNT)])
    with storage.transaction(write=True) as db:
        found = accounts.start_reset(db, email, time())
    # The same reply whether or not the address has an account. The e-mail is sent after it.
    if found:
        token, name = found
        tasks.add_task(send_reset, email, name, token)
    return None


@app.post("/api/auth/reset")
def reset_password(request: Request, response: Response, body: NewPassword):
    if not reset_enabled():
        raise HTTPException(404, "Құпиясөзді қалпына келтіру бапталмаған.")
    limit(request, ("reset-finish", "", ratelimit.LOGIN_IP))
    with storage.transaction(write=True) as db:
        try:
            accounts.finish_reset(db, body.token, body.password, time())
        except accounts.AccountError as error:
            raise HTTPException(400, str(error))
    # Every session of the account was closed, including one in this browser.
    response.delete_cookie(LOGIN, path="/api")
    return None


class AvatarChoice(Input):
    # One of the shared avatar ids, or null to use none. See backend/classes.py AVATARS.
    avatar: str | None = Field(default=None, max_length=40)


@app.post("/api/account/avatar")
def account_avatar(request: Request, body: AvatarChoice):
    """Set the signed-in player's profile avatar from the shared set, or clear it.
    Unlike lesson students, two accounts may share one avatar."""
    with storage.transaction(write=True) as db:
        now = time()
        user = require_login(request, db, now)
        if body.avatar is not None and body.avatar not in classes.AVATARS:
            raise HTTPException(422, "Белгісіз аватар.")
        accounts.set_avatar(db, user["id"], body.avatar)
        stored, avatar = db.execute("SELECT password,avatar FROM users WHERE id=?", (user["id"],)).fetchone()
        return dict(id=user["id"], name=user["name"], role=user["role"], has_password=bool(stored), avatar=avatar)


@app.post("/api/account/delete")
def delete_account(request: Request, response: Response, body: Deletion):
    now = time()
    with storage.transaction() as db:
        user = viewer(request, db, now)
    if not user:
        raise HTTPException(401, "Алдымен аккаунтқа кіріңіз.")
    limit(request, ("login", "", ratelimit.LOGIN_IP),
          shared=[("delete-account", str(user["id"]), ratelimit.LOGIN_ACCOUNT)])
    claims = None
    if body.credential and GOOGLE_CLIENT_ID:
        # Verify with Google before taking the database lock.
        try:
            claims = accounts.google_claims(body.credential, GOOGLE_CLIENT_ID, now)
        except accounts.AccountError as error:
            raise HTTPException(403, str(error))
    with storage.transaction(write=True) as db:
        user = viewer(request, db, now)
        if not user:
            raise HTTPException(401, "Алдымен аккаунтқа кіріңіз.")
        try:
            accounts.confirm(db, user["id"], body.password, claims, now)
        except accounts.AccountError as error:
            raise HTTPException(403, str(error))
        if user["role"] == "teacher":
            # Students would lose a game in progress. The teacher finishes the lesson first.
            if classes.running(db, user["id"]):
                raise HTTPException(409, "Алдымен жүріп жатқан сабақты аяқтаңыз. Содан кейін аккаунтты жоюға болады.")
            classes.delete_all(db, user["id"])
        accounts.delete(db, user["id"])
    response.delete_cookie(LOGIN, path="/api")
    return None


@app.post("/api/duel")
def open_room(request: Request, options: OpenRoom | None = None):
    options = options or OpenRoom()
    limit(request, ("rooms", "", ratelimit.ROOMS_IP))
    with storage.transaction(write=True) as db:
        now = time()
        user = require_login(request, db, now)
        try:
            room = duels.create(db, user, now, options.mode)
        except duels.RoomError as error:
            raise room_error(error)
        return duels.view(db, user, room, now)


@app.post("/api/duel/{code}/join")
def join_room(request: Request, code: str):
    limit(request, ("join", "", ratelimit.JOIN_IP), ("duel-join", "", ratelimit.DUEL_JOIN))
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


def lesson(fn):
    """Run a lesson action under the write lock and turn room errors into HTTP errors."""
    with storage.transaction(write=True) as db:
        try:
            return fn(db, time())
        except duels.RoomError as error:
            raise room_error(error)


@app.get("/api/classes")
def my_lessons(request: Request):
    with storage.transaction() as db:
        return classes.listing(db, require_teacher(request, db, time()))


@app.post("/api/classes")
def open_lesson(request: Request, body: Lesson):
    limit(request, ("rooms", "", ratelimit.ROOMS_IP))

    def run(db, now):
        teacher = require_teacher(request, db, now)
        filters = {k: v for k, v in body.model_dump(include={"era", "topic", "region"}).items() if v}
        if body.events and len(set(body.events)) != len(body.events):
            raise HTTPException(422, "Бір оқиға екі рет таңдалды.")
        room = classes.create(db, teacher, body.title, filters, body.rounds, body.seconds, now,
                              body.events, body.answers, latest=datetime.fromtimestamp(now, DAILY_ZONE).year)
        return dict(classes.view(db, room, now, teacher=True), share_origin=share_origin(request))
    return lesson(run)


def teacher_action(request, code, change):
    def run(db, now):
        room = classes.owned(db, require_teacher(request, db, now), code)
        change(db, room, now)
        return dict(classes.view(db, room, now, teacher=True), share_origin=share_origin(request))
    return lesson(run)


@app.post("/api/classes/{code}/start")
def start_lesson(request: Request, code: str):
    return teacher_action(request, code, classes.start)


@app.post("/api/classes/{code}/finish")
def finish_lesson(request: Request, code: str):
    return teacher_action(request, code, classes.finish)


@app.get("/api/classes/{code}/report")
def lesson_report(request: Request, code: str):
    """Statistics of one lesson by student and by round. Only the lesson's teacher sees them."""
    def run(db, now):
        room = classes.owned(db, require_teacher(request, db, now), code)
        return class_report.report(db, room, now, DAILY_ZONE)
    return lesson(run)


@app.get("/api/classes/{code}/report.xlsx")
def lesson_workbook(request: Request, code: str):
    def run(db, now):
        room = classes.owned(db, require_teacher(request, db, now), code)
        return class_report.report(db, room, now, DAILY_ZONE)
    data = lesson(run)
    name = quote(f"QaidaQashan-сабақ-{data['code']}.xlsx")
    return Response(class_report.workbook(data),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f"attachment; filename=\"QaidaQashan-{data['code']}.xlsx\"; "
                                                    f"filename*=UTF-8''{name}", "Cache-Control": "no-store"})


@app.post("/api/classes/{code}/players/{player}/remove")
def remove_student(request: Request, code: str, player: int):
    return teacher_action(request, code, lambda db, room, now: classes.remove(db, room, player, now))


@app.get("/api/class/{code}")
def lesson_state(request: Request, code: str):
    # A write lock lets the rating settle a student's expired round.
    def run(db, now):
        room = classes.find(db, code)
        user = viewer(request, db, now)
        if user and user["id"] == room["teacher"]:
            return dict(classes.view(db, room, now, teacher=True), share_origin=share_origin(request))
        profile = profile_key(request, db, now)
        if classes.excluded(db, room["code"], profile):
            return dict(classes.summary(db, room), removed=True)
        me = classes.member(db, room, profile)
        return classes.view(db, room, now, me) if me else classes.summary(db, room)
    return lesson(run)


@app.post("/api/class/{code}/join")
def join_lesson(request: Request, response: Response, code: str, body: Student):
    limit(request, ("join", "", ratelimit.JOIN_IP), ("lesson-join", code.strip().upper(), ratelimit.LESSON_JOIN))
    token = request.cookies.get(COOKIE)

    def run(db, now):
        nonlocal token
        user = viewer(request, db, now)
        if user:
            profile, token = user["profile"], None
        else:
            # Students need no account. Their browser keeps an anonymous profile.
            if not known_token(db, token):
                token = secrets.token_urlsafe(32)
            profile = digest(token)
        room = classes.find(db, code)
        me = classes.join(db, room, profile, body.name, now, user, body.avatar)
        return classes.view(db, room, now, me)
    state = lesson(run)
    if token:
        retain_cookie(request, response, token)
    return state


@app.post("/api/game")
def create(request: Request, response: Response, options: Start | None = None):
    options = options or Start()
    filters = {k: v for k, v in options.model_dump(exclude={"mode", "room"}).items() if v}
    if options.mode == "daily" and filters:
        raise HTTPException(422, "Күндік тапсырмаға сүзгі қолданылмайды.")
    if options.mode == "duel" and filters:
        raise HTTPException(422, "Екі адамдық ойынға сүзгі қолданылмайды.")
    if options.mode == "class" and filters:
        raise HTTPException(422, "Сабақ ойынының сүзгісін мұғалім таңдайды.")
    if options.canonical_event_id and options.mode != "practice":
        raise HTTPException(422, "Жеке оқиғаны жаттығуда таңдауға болады.")
    if bool(options.room) != (options.mode in ("duel", "class")):
        raise HTTPException(422, "Бөлме коды тек екі адамдық режимде және сабақта беріледі.")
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
            if not known_token(db, token):
                token = secrets.token_urlsafe(32)
            profile = digest(token)
        if options.mode == "class":
            try:
                room = classes.playable(db, options.room, profile)
            except duels.RoomError as error:
                raise room_error(error)
        day = day_key(now) if options.mode == "daily" else None
        # Blitz plays like a classic solo game but with a short round. Two-player rounds
        # take their length from the room instead (set when the host opens it).
        seconds = game.BLITZ_SECONDS if options.mode == "blitz" else ROUND_SECONDS
        try:
            data = sessions.start(db, profile, options.mode, filters, day, now,
                                  seconds, now + SESSION_SECONDS, room)
        except sessions.InsufficientEvents as error:
            needed, available = error.args
            if filters:
                raise HTTPException(409, f"Сүзгіге сай {available} оқиға бар. "
                                    f"Кемінде {needed} оқиға керек. Сүзгіні өзгертіңіз.")
            raise HTTPException(503, f"Ойынға кемінде {needed} тексерілген көрініс керек.")
    if token:
        retain_cookie(request, response, token)
    return game.public_state(data, now)


def room_progress(db, data, kind, now):
    """(cleared_rounds, answered_per_round, started) for the player's duel or lesson.

    A round is cleared once everyone has answered it (and, in a duel, both asked to move on), or it
    went overdue. Reuses the same rules that reveal each room's shared rating, so advancing in step
    and the rating opening stay in sync."""
    if kind == "duel":
        room = duels.load(db, data["duel"])
        return duels.cleared(db, room, now) if room else (0, [], 0)
    room = classes.load(db, data["class"])
    if not room:
        return (0, [], 0)
    return classes.reveal(db, room, classes.board(db, room, now), now)


def act(request, action, game_id=None, number=None, payload=None):
    with storage.transaction(write=True) as db:
        now = time()
        profile = profile_key(request, db, now)
        key, data = sessions.active(db, profile)
        if data and data.get("class") and (classes.excluded(db, data["class"], profile)
                                           or classes.closed(db, data["class"])):
            # The teacher removed this student or finished the lesson: the lesson game stops for good.
            if action == "resume":
                return None
            raise HTTPException(410, classes.REMOVED if classes.excluded(db, data["class"], profile)
                                else classes.CLOSED)
        if not data and action == "resume":
            return None
        if not data or (game_id is not None and game_id != data["game_id"]):
            raise HTTPException(404, "Ойын табылмады.")
        if number is not None and number != data["round"]:
            raise HTTPException(409, "Раунд өзгерді. Бетті жаңартыңыз.")
        kind = "duel" if data.get("duel") else "class" if data.get("class") else None
        # Two-player and lesson rounds advance together. A player who answered waits on the result
        # screen; pressing "next" marks them ready. The round advances for them once everyone has
        # answered (and, in a duel, both are ready), or once it goes overdue so no one stays stuck.
        # The last round opens the summary with no wait.
        gated = (kind and action in ("next", "resume") and data["status"] == "round_result"
                 and data["round"] < len(data["events"]))
        progress_state = None
        if gated:
            n = data["round"]
            if action == "next" and data.get("await") != n:
                data["await"] = n
                db.execute("UPDATE games SET data=? WHERE token_hash=?", (storage.encode(data), key))
            if data.get("await") == n:
                progress_state = room_progress(db, data, kind, now)
                if progress_state[0] >= n:
                    data.pop("await", None)
                    sessions.advance(db, profile, key, data, now, "next")
                    progress_state = None  # advanced to the next round; nothing to wait on
        else:
            try:
                sessions.advance(db, profile, key, data, now, action, payload)
            except game.InvalidTransition:
                raise HTTPException(409, "Бұл әрекет қазір қолжетімсіз. Бетті жаңартыңыз.")
        state = game.public_state(data, now)
        if kind and data["status"] == "round_result":
            if progress_state is None:
                progress_state = room_progress(db, data, kind, now)
            _, answered, total = progress_state
            n = data["round"]
            state["sync"] = dict(waiting=data.get("await") == n and n < len(data["events"]),
                                 answered=answered[n - 1] if 0 < n <= len(answered) else 0,
                                 total=total, round=n)
        return state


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


class Report(Input):
    message: str = Field(max_length=500)


@app.post("/api/game/{game_id}/{number}/report")
def report_scene(request: Request, game_id: str, number: int, body: Report):
    """A player reports a wrong 360° scene for one round of their active game. The round is named
    by its number, so the server records the event without the client revealing a timed round."""
    limit(request, ("report", "", ratelimit.REPORT_IP))
    message = " ".join(body.message.split())
    if not message:
        raise HTTPException(422, "Хабарлама жазыңыз.")
    with storage.transaction(write=True) as db:
        now = time()
        profile = profile_key(request, db, now)
        _, data = sessions.active(db, profile)
        if not data or data["game_id"] != game_id:
            raise HTTPException(404, "Ойын табылмады.")
        if not 1 <= number <= len(data["events"]):
            raise HTTPException(409, "Раунд табылмады.")
        event = data["events"][number - 1]
        db.execute("""INSERT INTO event_reports(canonical_event_id,asset_id,profile,mode,message,created)
                      VALUES (?,?,?,?,?,?)""",
                   (event["canonical_event_id"], event.get("asset_id"), profile, data.get("mode"), message, now))
    return None


@app.get("/api/game/{game_id}/{number}/panorama/{variant}.webp")
def round_panorama(request: Request, game_id: str, number: int, variant: str):
    """A panorama of the caller's active game, so a round's state need not name its asset.
    Desktop and mobile images are round copies whose bytes differ from the catalog's."""
    with storage.transaction() as db:
        _, data = sessions.active(db, profile_key(request, db, time()))
    path = data and data["game_id"] == game_id and game.round_image(data, number, variant)
    if not path:
        raise HTTPException(404, "Көрініс табылмады.")
    if variant != "preview":
        try:
            path = round_cache.copy(path)
        except Exception as exc:
            # Never fall back to the published file: its checksum would name the event again.
            print("Раунд суретінің көшірмесі жасалмады:", path, type(exc).__name__, exc)
            raise HTTPException(503, "Көрініс әзірге дайын емес. Бетті жаңартып, қайта көріңіз.")
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "private, max-age=86400"})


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
