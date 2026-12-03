"""Workbook facts are keyed by №. Scene configuration is separate and never overwritten."""
import hashlib
import json
import math
import re
from collections import Counter
from datetime import date
from functools import lru_cache
from pathlib import Path

from PIL import Image

from .storage import ROOT

MANIFEST = Path(__file__).with_name("manifest.json")
ASSETS = ROOT / "assets" / "web"
VARIANTS = {"panorama_desktop": "desktop", "panorama_mobile": "mobile", "preview": "preview"}
PUBLIC_ASSET = ["asset_id", *VARIANTS, "initial_yaw", "initial_pitch"]
SOURCE_FILE = "Qazaqstan_tarihy_hronologiya(1).xlsx"
FILTERS = ("era", "topic", "region")
STAGES = ("candidate", "selected", "brief_ready", "generated", "review_required", "ready")
ERAS = (
    "Түркі дәуірі мен ерте орта ғасырлар", "Жошы ұлысы мен Қазақ хандығы",
    "Жоңғар соғыстары мен саяси өзгерістер", "XIX ғасыр",
    "Ұлттық ояну мен Алаш", "1921–1945 жылдар", "Соғыстан кейінгі кезең",
    "Тәуелсіз Қазақстан",
)


def era(event):
    year = event.get("year_start")
    if year is None:
        return None
    # A century often straddles a period boundary. Classify by the middle
    # of its editorial interval without changing any accepted year.
    if event.get("date_granularity") == "century" and event.get("year_end"):
        year = (year + event["year_end"]) // 2
    for i, limit in enumerate((1219, 1680, 1800, 1900, 1921, 1946, 1991)):
        if year < limit:
            return ERAS[i]
    if year > 1991:
        return ERAS[-1]
    # Excel may use "16.12.1991" or "1991, 16 желтоқсан". Sort fractions
    # do not encode a reliable calendar date. Bare 1991 needs editorial review.
    raw = event["source_date_text"].lower()
    months = "қаңтар ақпан наурыз сәуір мамыр маусым шілде тамыз қыркүйек қазан қараша желтоқсан".split()
    if match := re.search(r"(\d{1,2})\.(\d{1,2})\.1991", raw):
        day, month = map(int, match.groups())
    elif match := re.search(r"1991-(\d{2})-(\d{2})", raw):
        month, day = map(int, match.groups())
    elif match := re.search(r"\b(\d{1,2})\s+(" + "|".join(months) + r")", raw):
        day, month = int(match[1]), months.index(match[2])+1
    else:
        return event.get("era") if event.get("era") in ERAS[-2:] else None
    try:
        return ERAS[-1] if date(1991, month, day) >= date(1991, 12, 16) else ERAS[-2]
    except ValueError:
        return None


def version(data):
    raw = json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()


def asset(event):
    return {key: event[key] for key in PUBLIC_ASSET}


def card(event):
    # Legacy snapshots predate the editorial fields.
    return dict(
        canonical_event_id=event.get("canonical_event_id") or event["id"],
        title_kk=event["title_kk"], source_date_text=event["source_date_text"],
        location_label=event["location_label"], preview=event["preview"],
        era=event.get("era") or era(event), topic=event.get("topic") or event.get("category") or "",
        region=event.get("region") or event["location_label"], difficulty=event.get("difficulty", "medium"),
    )


def filter_options(events):
    groups = Counter(tuple(e[k] for k in FILTERS) for e in events)
    return [dict(zip(FILTERS, labels), count=groups[labels])
            for labels in sorted(groups, key=lambda x: (ERAS.index(x[0]), *x[1:]))]


def filtered(events, filters):
    return [e for e in events if all(e[key] == value for key, value in filters.items() if value)]


def manifest():
    entries = json.loads(MANIFEST.read_text(encoding="utf-8-sig"))
    scenes = {e["source_number"]: e for e in entries}
    if len(scenes) != len(entries) or len({e["asset_id"] for e in entries}) != len(entries):
        raise ValueError("Көрініс нөмірі не актив коды қайталанды")
    return scenes


@lru_cache(maxsize=2048)
def _valid_webp(path, modified, size, expected):
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        return False
    # The publisher decodes every pixel before recording the checked release.
    # Match those bytes on startup without unpacking 600 textures again.
    with Image.open(path) as img:
        return img.format == "WEBP" and img.width == img.height * 2


def available(asset_id):
    if not asset_id or not re.fullmatch(r"[a-z0-9-]+", asset_id):
        return False
    folder = ASSETS / asset_id
    try:
        approval = (folder / "verified").read_text("utf-8-sig").partition("\n")[0].strip().lower()
        metadata = (folder / "metadata.json").read_text("utf-8")
        if hashlib.sha256(metadata.encode()).hexdigest() != approval:
            return False
        exports = json.loads(metadata)["exports"]
        for variant in VARIANTS.values():
            path = folder / (variant + ".webp")
            expected = exports[variant]["sha256"]
            stat = path.stat()
            if not _valid_webp(path, stat.st_mtime_ns, stat.st_size, expected):
                return False
    except (OSError, ValueError, KeyError, TypeError):
        return False
    return True


def _finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def _text(value):
    return isinstance(value, str) and bool(value.strip())


def valid_clues(clues):
    if not isinstance(clues, list) or len(clues) < 3:
        return False
    ids, supports = set(), set()
    for clue in clues:
        if not isinstance(clue, dict) or clue.get("visible") is not True:
            return False
        if not all(_text(clue.get(k)) for k in ("id", "description_kk", "reveal_text_kk", "supports")):
            return False
        if (clue.get("importance") not in ("primary", "supporting")
                or clue.get("basis") not in ("reconstruction", "reference", "excel")
                or not _finite(clue.get("yaw")) or not -360 <= clue["yaw"] <= 360
                or not _finite(clue.get("pitch")) or not -90 <= clue["pitch"] <= 90):
            return False
        ids.add(clue["id"])
        supports.add(clue["supports"])
    return len(ids) == len(clues) and supports == {"location", "time", "event"}


def valid_rules(event):
    start, end = event.get("year_start"), event.get("year_end")
    if type(start) is not int or type(end) is not int or not 552 <= start <= end <= 2006:
        return False
    kind = event.get("date_kind")
    if kind == "alternatives":
        years = event.get("accepted_years")
        if (not years or not all(type(y) is int for y in years)
                or min(years) != start or max(years) != end):
            return False
    elif kind not in ("exact", "range", "approximate") or (kind == "exact" and start != end):
        return False
    for key in ("latitude", "longitude", "accepted_radius_km", "time_scale_years",
                "initial_yaw", "initial_pitch"):
        if not _finite(event.get(key)):
            return False
    return (-90 <= event["latitude"] <= 90 and -180 <= event["longitude"] <= 180
            and event["accepted_radius_km"] >= 0 and event["time_scale_years"] > 0
            and -90 <= event["initial_pitch"] <= 90
            and event["location_precision"] in ("site", "settlement", "region"))


def complete(event):
    for field in ("canonical_event_id", "asset_id", "source_sheet", "title_kk", "source_date_text",
                  "source_location_text", "event_geography", "scene_location", "location_label",
                  "explanation_kk", "scene_time_basis", "importance_reason_kk",
                  "scene_brief", "art_note", *FILTERS):
        if not _text(event.get(field)):
            return False
    brief = (ROOT / event["scene_brief"]).resolve()
    return (event["source_row"] and event["source_refs"] and event.get("clue_plan")
            and event.get("difficulty") in ("easy", "medium", "hard")
            and brief.is_relative_to(ROOT) and brief.is_file() and brief.stat().st_size > 0
            and valid_clues(event.get("visible_clues")) and valid_rules(event))


def resolve(number, scene, imported=None):
    event = {
        "id": f"event-{number}", "source_number": number, "source_sheet": None, "source_row": None,
        "period": None, "category": None, "date_status": None, "sort_year": None, "source_links": [],
        "scene_time_basis": "event", "needs_review": False, "in_cutoff": True,
        "location_label": None, "latitude": None, "longitude": None, "location_precision": None,
        "accepted_radius_km": None, "time_scale_years": None,
        **dict.fromkeys(PUBLIC_ASSET), **(scene or {}), **(imported or {}),
        "status": "draft",
    }
    event.setdefault("canonical_event_id", event["id"])
    event.setdefault("content_status", "candidate")
    main_ref = dict(source_file=event.get("source_file", SOURCE_FILE), source_sheet=event["source_sheet"],
                    source_row=event["source_row"], source_number=number, role="main")
    event["source_refs"] = [main_ref] + [
        ref for ref in event.get("source_refs", []) if ref["source_number"] != number]
    event["historical_date"] = event["source_date_text"]
    event.setdefault("event_geography", event["source_location_text"])
    event.setdefault("scene_location", event["location_label"])
    event.setdefault("asset_versions", [event["asset_id"]] if event["asset_id"] else [])
    if not scene:
        return event
    requested = scene.get("content_status")
    if requested == "ready":
        event["content_status"] = "review_required"
    for key, variant in VARIANTS.items():
        event[key] = f"/assets/web/{scene['asset_id']}/{variant}.webp"
    if imported:
        if (event["year_start"], event["year_end"]) != (scene["year_start"], scene["year_end"]):
            event["needs_review"] = True
        if not event["description_kk"]:
            event["description_kk"] = scene["description_kk"]
    if scene.get("reviewed_date_text") == event["source_date_text"]:
        # Explicit editorial interpretation applies only to this exact source text.
        event.update(needs_review=False, year_start=scene["year_start"], year_end=scene["year_end"])
    event["era"] = era(event)
    event.setdefault("explanation_kk", event["description_kk"])
    if (event["needs_review"] or not event["in_cutoff"]
            or not event["title_kk"] or not event["source_location_text"]):
        return event
    # Preserve authored rules, including alternatives versus continuous ranges.
    event["date_kind"] = scene["date_kind"]
    event["accepted_years"] = scene["accepted_years"]
    if requested == "ready" and complete(event) and available(scene["asset_id"]):
        event.update(status="ready", content_status="ready")
        event["content_version"] = version(event)
    return event


def events(db):
    """Full private catalog including drafts. Status is derived, never stale on disk."""
    scenes = manifest()
    for number, data in db.execute("SELECT source_number, data FROM events ORDER BY source_number"):
        yield resolve(number, scenes.pop(number, None), json.loads(data))
    for number, scene in scenes.items():
        yield resolve(number, scene)


def ready_events(db):
    # Only linked rows can be playable. Avoid loading the entire workbook on each request.
    seen = set()
    for number, scene in manifest().items():
        row = db.execute("SELECT data FROM events WHERE source_number=?", (number,)).fetchone()
        event = resolve(number, scene, json.loads(row[0]) if row else None)
        if event["status"] == "ready" and event["canonical_event_id"] not in seen:
            seen.add(event["canonical_event_id"])
            yield event
