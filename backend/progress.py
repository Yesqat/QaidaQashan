"""Private per-profile history, with at most one attempt per game and round."""
import json

from .catalog import card
from .storage import encode


def record(db, profile, game_key, data, result, played_at):
    summary = card(data["events"][result["round"]-1])
    db.execute("""INSERT INTO attempts VALUES (?,?,?,?,?,?,?)
                  ON CONFLICT(game_key,round) DO NOTHING""",
               (game_key, result["round"], profile, summary["canonical_event_id"],
                result["round_score"], played_at, encode(summary)))


def seen(db, profile):
    return dict(db.execute("""SELECT canonical_event_id, MAX(rowid)
        FROM attempts WHERE profile=? GROUP BY canonical_event_id""", (profile,)))


def history(db, profile, events):
    ready = {event["canonical_event_id"] for event in events}
    rows = db.execute("""
        SELECT a.canonical_event_id, a.card, a.score, a.played_at, s.best, s.n
        FROM (
            SELECT MAX(rowid) latest, MAX(score) best, COUNT(*) n
            FROM attempts WHERE profile=? GROUP BY canonical_event_id
        ) s JOIN attempts a ON a.rowid=s.latest ORDER BY s.latest DESC
    """, (profile,))
    items = [dict(json.loads(data), attempts=n, best_score=best, last_score=score,
                  last_played=when, available=key in ready)
             for key, data, score, when, best, n in rows]
    return dict(played_count=len(items), attempts=sum(e["attempts"] for e in items),
                best_score=max((e["best_score"] for e in items), default=0), events=items)
