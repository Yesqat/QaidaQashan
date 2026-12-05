"""Removes expired rows that nothing reads any more. Runs at startup and then hourly.

Kept on purpose:
- every daily snapshot (daily_games), lesson, two-player room and progress record (attempts);
- each profile's active game, even past its expiry, so a returning player can still resume it;
- lesson and two-player games (daily_key "class:…" or "duel:…"). The lesson board, the lesson
  report and the two-player view read players' scores from games.data.
"""
from . import ratelimit

INTERVAL = 3600


def purge(db, now):
    """Delete expired logins, reset links, rate-limit windows and games. Returns the counts."""
    logins = db.execute("DELETE FROM logins WHERE expires<=?", (now,)).rowcount
    resets = db.execute("DELETE FROM password_resets WHERE expires<=?", (now,)).rowcount
    limits = db.execute("SELECT COUNT(*) FROM rate_limits WHERE started<?",
                        (now - ratelimit.KEEP_SECONDS,)).fetchone()[0]
    ratelimit.purge(db, now)
    games = db.execute("""DELETE FROM games WHERE expires<=?
                          AND token_hash NOT IN (SELECT active_game FROM profiles)
                          AND (daily_key IS NULL
                               OR (daily_key NOT LIKE 'class:%' AND daily_key NOT LIKE 'duel:%'))""",
                       (now,)).rowcount
    return dict(logins=logins, password_resets=resets, rate_limits=limits, games=games)
