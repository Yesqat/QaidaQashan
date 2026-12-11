"""Limits on sign-in, registration, room creation and joins, shared by every worker through SQLite.

Each rule counts requests in fixed time windows. A limit is checked in its own short transaction
before the request's work, so a failed login, whose own transaction rolls back, still counts.
Clients are keyed by IP address. Behind a reverse proxy, uvicorn must run with --proxy-headers,
so that the address is the visitor's, not the proxy's.
"""
from . import storage

# (requests, window in seconds)
LOGIN_ACCOUNT = (10, 600)   # one IP trying one account
LOGIN_IP = (50, 600)
REGISTER_IP = (5, 3600)
GOOGLE_IP = (30, 600)
# A school puts a whole class behind one address: 20 students join one lesson together.
LESSON_JOIN = (30, 60)      # one IP joining one lesson
JOIN_IP = (120, 60)         # one IP joining any lesson or two-player room
DUEL_JOIN = (30, 60)
ROOMS_IP = (20, 600)        # opening two-player rooms and lesson rooms
RESET_IP = (5, 3600)        # password reset e-mails
RESET_ACCOUNT = (3, 3600)
REPORT_IP = (30, 3600)      # reporting a wrong scene
# Windows older than this are purged. It must exceed the longest window above.
KEEP_SECONDS = 86400


class Limited(Exception):
    def __init__(self, retry_after):
        super().__init__(retry_after)
        self.retry_after = retry_after


def hit(db, bucket, key, rule, now):
    limit, window = rule
    start = now // window * window
    db.execute("""INSERT INTO rate_limits(bucket,key,started,count) VALUES (?,?,?,1)
                  ON CONFLICT(bucket,key,started) DO UPDATE SET count=count+1""", (bucket, key, start))
    count = db.execute("SELECT count FROM rate_limits WHERE bucket=? AND key=? AND started=?",
                       (bucket, key, start)).fetchone()[0]
    if count > limit:
        raise Limited(max(1, int(start + window - now + .999)))


def check(rules, now):
    """Count one request against each (bucket, key, rule). Raises Limited when any is exceeded."""
    with storage.transaction(write=True) as db:
        for bucket, key, rule in rules:
            hit(db, bucket, key, rule, now)


def purge(db, now):
    db.execute("DELETE FROM rate_limits WHERE started < ?", (now - KEEP_SECONDS,))
