"""Registered players and their login sessions. Passwords are hashed with scrypt.

Players register with a name, an e-mail address and a password, or with Google.
Accounts created earlier with a username can still log in with it.
Every account is a player or a teacher, chosen once at registration. Teachers can also open lesson rooms.
"""
import hashlib
import hmac
import json
import re
import secrets
import urllib.error
import urllib.parse
import urllib.request

EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
SCRYPT = dict(n=2**14, r=8, p=1, dklen=32)
GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")
GOOGLE_TOKENINFO = "https://oauth2.googleapis.com/tokeninfo"
ROLES = ("player", "teacher")
DELETED_NAME = "Жойылған аккаунт"
RESET_SECONDS = 30 * 60
# Deleting a Google-only account needs a Google sign-in made within this many seconds.
GOOGLE_FRESH_SECONDS = 600
# Lesson and two-player games. Other players' views and the teacher's report read them.
SHARED_GAMES = "(daily_key LIKE 'class:%' OR daily_key LIKE 'duel:%')"


class AccountError(Exception):
    """A rejected registration or login, with a message for the player."""


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def hash_password(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, **SCRYPT)
    return f"scrypt${salt.hex()}${key.hex()}"


def check_password(password, stored):
    _, salt, key = stored.split("$")
    return hmac.compare_digest(hash_password(password, bytes.fromhex(salt)).split("$")[2], key)


def public(row):
    return dict(id=row[0], name=row[1], role=row[2])


def clean_name(name):
    name = " ".join(name.split())
    if not 2 <= len(name) <= 40 or not any(c.isalpha() for c in name):
        raise AccountError("Атыңызды жазыңыз: 2–40 таңба.")
    return name


def clean_email(email):
    email = email.strip().lower()
    if len(email) > 254 or not EMAIL.fullmatch(email):
        raise AccountError("Эл. пошта мекенжайын тексеріңіз.")
    return email


def own_profile(db, profile):
    """Adopt the caller's anonymous profile unless an account already owns it."""
    if not profile or db.execute("SELECT 1 FROM users WHERE profile=?", (profile,)).fetchone():
        return secrets.token_hex(32)
    return profile


def create(db, handle, name, email, password, google, profile, now, role):
    cursor = db.execute(
        "INSERT INTO users(handle,name,password,profile,created,email,google,role) VALUES (?,?,?,?,?,?,?,?)",
        (handle, name, password, profile, now, email, google, role))
    return dict(id=cursor.lastrowid, name=name, role=role)


def register(db, name, email, password, profile, now, role="player"):
    name, email = clean_name(name), clean_email(email)
    if not 6 <= len(password) <= 128:
        raise AccountError("Құпиясөз кемінде 6 таңбадан тұруы керек.")
    if db.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
        raise AccountError("Бұл эл. поштамен аккаунт бар. «Кіру» бөлімін ашыңыз.")
    # Old usernames cannot contain "@", so an e-mail handle never collides with them.
    return create(db, email, name, email, hash_password(password), None, own_profile(db, profile), now, role)


def login(db, key, password):
    key = key.strip()
    row = (db.execute("SELECT id,name,role,password FROM users WHERE email=?", (key.lower(),)) if "@" in key
           else db.execute("SELECT id,name,role,password FROM users WHERE handle=?", (key.casefold(),))).fetchone()
    if row and not row[3]:
        raise AccountError("Бұл аккаунт Google арқылы ашылған. «Google арқылы кіру» батырмасын басыңыз.")
    if not row or not check_password(password, row[3]):
        raise AccountError("Эл. пошта немесе құпиясөз қате.")
    return public(row)


def google_claims(token, client_id, now):
    """Ask Google to verify an ID token from the Sign in with Google button."""
    url = GOOGLE_TOKENINFO + "?" + urllib.parse.urlencode({"id_token": token})
    try:
        with urllib.request.urlopen(url, timeout=10) as response:
            claims = json.load(response)
    except urllib.error.HTTPError:
        raise AccountError("Google арқылы кіру расталмады. Қайта көріңіз.")
    except (urllib.error.URLError, TimeoutError, ValueError):
        raise AccountError("Google-мен байланыс болмады. Интернетті тексеріп, қайта көріңіз.")
    if (claims.get("aud") != client_id or claims.get("iss") not in GOOGLE_ISSUERS
            or not claims.get("sub") or float(claims.get("exp", 0)) < now):
        raise AccountError("Google арқылы кіру расталмады. Қайта көріңіз.")
    return claims


def google(db, claims, profile, now, role="player"):
    """Log in with Google, linking an account with the same verified e-mail, or create one.

    The role applies only to a new account. An existing account keeps its role."""
    sub = claims["sub"]
    row = db.execute("SELECT id,name,role FROM users WHERE google=?", (sub,)).fetchone()
    if row:
        return public(row)
    verified = claims.get("email_verified") in (True, "true")
    email = (claims.get("email") or "").strip().lower() if verified else ""
    if email:
        row = db.execute("SELECT id,name,role FROM users WHERE email=?", (email,)).fetchone()
        if row:
            db.execute("UPDATE users SET google=? WHERE id=?", (sub, row[0]))
            return public(row)
    name = " ".join((claims.get("name") or email.split("@")[0] or "Ойыншы").split())[:40]
    # An empty password means this account signs in only with Google.
    return create(db, "google:" + sub, name, email or None, "", sub, own_profile(db, profile), now, role)


def set_avatar(db, user_id, avatar):
    """Set or clear a registered player's profile avatar. Two accounts may share one."""
    db.execute("UPDATE users SET avatar=? WHERE id=?", (avatar, user_id))


def open_session(db, user_id, expires):
    token = secrets.token_urlsafe(32)
    db.execute("INSERT INTO logins VALUES (?,?,?)", (digest(token), user_id, expires))
    return token


def close_session(db, token):
    db.execute("DELETE FROM logins WHERE token_hash=?", (digest(token),))


def confirm(db, user_id, password, claims, now):
    """Check the account's password, or a fresh Google sign-in to the same Google account."""
    stored, google_id = db.execute("SELECT password,google FROM users WHERE id=?", (user_id,)).fetchone()
    if stored:
        if password is not None and check_password(password, stored):
            return
        if not (google_id and claims):
            raise AccountError("Құпиясөз қате.")
    if (claims and google_id and claims.get("sub") == google_id
            and now - float(claims.get("iat", 0)) <= GOOGLE_FRESH_SECONDS):
        return
    raise AccountError("Google арқылы растау сәтсіз аяқталды. Қайта көріңіз.")


def delete(db, user_id):
    """Erase an account's personal data, sessions, progress and private games.

    Lesson and two-player games stay without the account's name, so the teacher's report and the
    other player's results keep working. The row remains as a nameless placeholder that holds the
    random profile key of those games. Nobody can sign in to it."""
    profile = db.execute("SELECT profile FROM users WHERE id=?", (user_id,)).fetchone()[0]
    db.execute(f"""DELETE FROM attempts WHERE profile=? AND game_key NOT IN
                    (SELECT token_hash FROM games WHERE profile=? AND {SHARED_GAMES})""", (profile, profile))
    db.execute(f"DELETE FROM games WHERE profile=? AND (daily_key IS NULL OR NOT {SHARED_GAMES})", (profile,))
    db.execute("DELETE FROM profiles WHERE token_hash=?", (profile,))
    db.execute("DELETE FROM logins WHERE user=?", (user_id,))
    db.execute("DELETE FROM password_resets WHERE user=?", (user_id,))
    # A two-player room that nobody joined is of no use to anyone.
    db.execute("DELETE FROM rooms WHERE host=? AND guest IS NULL", (user_id,))
    db.execute("UPDATE users SET handle=?, name=?, password='', email=NULL, google=NULL WHERE id=?",
               (f"deleted:{user_id}", DELETED_NAME, user_id))


def start_reset(db, email, now):
    """A reset token and the name for the account with this e-mail, or None."""
    row = db.execute("SELECT id,name FROM users WHERE email=?", (email.strip().lower(),)).fetchone()
    if not row:
        return None
    token = secrets.token_urlsafe(32)
    db.execute("INSERT INTO password_resets VALUES (?,?,?)", (digest(token), row[0], now + RESET_SECONDS))
    return token, row[1]


def finish_reset(db, token, password, now):
    """Set a new password, spend every reset link of the account and close all its sessions."""
    if not 6 <= len(password) <= 128:
        raise AccountError("Құпиясөз кемінде 6 таңбадан тұруы керек.")
    row = db.execute("SELECT user FROM password_resets WHERE token_hash=? AND expires>?",
                     (digest(token), now)).fetchone()
    if not row:
        raise AccountError("Сілтеме жарамсыз немесе оның мерзімі өтіп кеткен. Жаңа сілтеме сұратыңыз.")
    db.execute("UPDATE users SET password=? WHERE id=?", (hash_password(password), row[0]))
    db.execute("DELETE FROM password_resets WHERE user=?", (row[0],))
    db.execute("DELETE FROM logins WHERE user=?", (row[0],))


def current(db, token, now):
    """The logged-in player for a session token, with their private profile key."""
    if not token:
        return None
    row = db.execute("""SELECT u.id, u.name, u.profile, u.role FROM logins l JOIN users u ON u.id=l.user
                        WHERE l.token_hash=? AND l.expires>?""", (digest(token), now)).fetchone()
    return dict(id=row[0], name=row[1], profile=row[2], role=row[3]) if row else None
