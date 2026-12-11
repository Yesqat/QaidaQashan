"""Operator dashboard data: how the site is used and which scenes players flag as wrong.

Only the single admin account (ADMIN_EMAIL) may read this; the route layer enforces that.
Every query here is read-only and touches no game or account logic. No new data is collected:
the counts come from accounts, saved progress and the existing scene reports, so the site keeps
its promise of no analytics and no tracking cookies.
"""
from datetime import datetime, timedelta

from . import catalog

DAYS = 14         # recent-activity window shown as a small chart
WEEK = 7 * 86400


def _event_labels(db):
    """A short label for every event, drafts included, so a report names its scene."""
    labels = {}
    for event in catalog.events(db):
        cid = event.get("canonical_event_id") or event.get("id")
        if not cid or cid in labels:
            continue
        labels[cid] = dict(
            title=event.get("title_kk") or cid,
            location=event.get("location_label") or event.get("source_location_text") or "",
            date=event.get("source_date_text") or "",
        )
    return labels


def _reports(db, labels):
    """Every scene report, grouped by event, most-reported first, newest message first."""
    groups = {}
    for cid, asset_id, mode, message, created in db.execute(
            "SELECT canonical_event_id, asset_id, mode, message, created "
            "FROM event_reports ORDER BY created DESC"):
        group = groups.get(cid)
        if group is None:
            label = labels.get(cid, {})
            group = groups[cid] = dict(
                canonical_event_id=cid, asset_id=asset_id,
                title=label.get("title") or cid, location=label.get("location", ""),
                date=label.get("date", ""), count=0, last=created, messages=[])
        group["count"] += 1
        group["last"] = max(group["last"], created)
        group["messages"].append(dict(message=message, mode=mode, created=created))
    return sorted(groups.values(), key=lambda g: (-g["count"], -g["last"]))


def _count(db, sql, params=()):
    return db.execute(sql, params).fetchone()[0]


def _activity(db, now, zone):
    """Rounds answered per day over the recent window, and today's and this week's totals.

    Read from the saved progress timestamps, so it shows real play without any extra tracking."""
    def day_of(ts):
        return datetime.fromtimestamp(ts, zone).date().isoformat()

    today = day_of(now)
    cutoff = now - DAYS * 86400
    counts = {}
    week = 0
    for (played_at,) in db.execute("SELECT played_at FROM attempts WHERE played_at IS NOT NULL AND played_at>=?",
                                    (cutoff,)):
        counts[day_of(played_at)] = counts.get(day_of(played_at), 0) + 1
        if played_at >= now - WEEK:
            week += 1
    start = datetime.fromtimestamp(now, zone).date() - timedelta(days=DAYS - 1)
    by_day = [dict(day=(start + timedelta(days=i)).isoformat(),
                   count=counts.get((start + timedelta(days=i)).isoformat(), 0)) for i in range(DAYS)]
    return by_day, counts.get(today, 0), week


def overview(db, now, zone):
    """Usage counts, recent activity and the grouped scene reports."""
    labels = _event_labels(db)
    reports = _reports(db, labels)
    by_day, rounds_today, rounds_week = _activity(db, now, zone)
    stats = dict(
        # Registered accounts still signed up: a deleted account keeps a row with a NULL e-mail.
        accounts=_count(db, "SELECT COUNT(*) FROM users WHERE email IS NOT NULL"),
        teachers=_count(db, "SELECT COUNT(*) FROM users WHERE role='teacher' AND email IS NOT NULL"),
        # One profile per browser or account that has started a game: unique players.
        players=_count(db, "SELECT COUNT(*) FROM profiles"),
        # Progress rows are kept forever, so these are cumulative, not just the live games.
        games=_count(db, "SELECT COUNT(DISTINCT game_key) FROM attempts"),
        rounds=_count(db, "SELECT COUNT(*) FROM attempts"),
        rounds_today=rounds_today,
        rounds_week=rounds_week,
        classes=_count(db, "SELECT COUNT(*) FROM classes"),
        reports=_count(db, "SELECT COUNT(*) FROM event_reports"),
        flagged_scenes=len(reports),
    )
    return dict(stats=stats, reports=reports, activity_by_day=by_day)
