"""Game transitions and server-side scoring. Times are Unix seconds."""
import hashlib
import math
import secrets

from . import catalog

ROUNDS = 5
BLITZ_SECONDS = 20  # Fast solo and two-player rounds. Classic timing comes from ROUND_SECONDS.
SCORING_POLICY = "qq-v1"
ANSWER_FIELDS = [
    "preview", "title_kk", "description_kk", "source_date_text", "source_location_text",
    "date_status", "date_kind", "year_start", "year_end", "accepted_years", "scene_time_basis",
    "location_label", "location_precision", "accepted_radius_km", "latitude", "longitude",
    "art_note", "source_links",
]
EDITORIAL_FIELDS = [
    "event_geography", "scene_location", "importance_reason_kk", "explanation_kk", "visible_clues",
    "period", "category", "time_scale_years",
]


def facts(event):
    return {
        **catalog.card(event), **{key: event[key] for key in ANSWER_FIELDS},
        **{key: event[key] for key in EDITORIAL_FIELDS if key in event},
        "asset": catalog.asset(event),
    }


def haversine(lat1, lon1, lat2, lon2):
    a, b = math.radians(lat1), math.radians(lat2)
    c = math.radians(lon1 - lon2)
    h = math.sin((a-b)/2)**2 + math.cos(a) * math.cos(b) * math.sin(c/2)**2
    return 2 * 6371.0088 * math.asin(math.sqrt(max(0, min(h, 1))))


def score(event, year, point):
    delta = distance = effective = None
    location = time = 0
    if year is not None:
        if event["date_kind"] == "alternatives":
            delta = min(abs(year - y) for y in event["accepted_years"])
        else:
            delta = max(0, event["year_start"] - year, year - event["year_end"])
        time = round(2500 * math.exp(-delta / event["time_scale_years"]))
    if point is not None:
        distance = haversine(point["lat"], point["lng"], event["latitude"], event["longitude"])
        effective = max(0, distance - event["accepted_radius_km"])
        location = round(2500 * math.exp(-effective / 150))
    return dict(year_error=delta, distance_km=distance, effective_distance_km=effective,
                time_score=time, location_score=location, round_score=time + location)


class InvalidTransition(Exception):
    pass


def load_round(game, number):
    game.update(round=number, status="loading", deadline=None,
                draft={"year": None, "point": None, "revision": 0})


def choose(events, count, seen):
    """Draw unseen, varied events first. Then revisit least recently played."""
    rng = secrets.SystemRandom()
    fresh = [e for e in events if e["canonical_event_id"] not in seen]
    picks = []
    while fresh and len(picks) < count:
        # Reward diversity without making a rare topic mandatory every time.
        novelty = [1 + sum(all(e[k] != p[k] for p in picks)
                           for k in ("era", "topic", "difficulty")) for e in fresh]
        event = rng.choices(fresh, weights=[n*n for n in novelty])[0]
        picks.append(event)
        fresh.remove(event)
    if len(picks) < count:
        previous = sorted((e for e in events if e["canonical_event_id"] in seen),
                          key=lambda e: seen[e["canonical_event_id"]])
        picks.extend(previous[:count-len(picks)])
    rng.shuffle(picks)
    return picks


def snapshot(events, seconds):
    return dict(events=events, round_seconds=seconds, scoring_policy=SCORING_POLICY,
                content_version=catalog.version([event["content_version"] for event in events]))


def create(snapshot, mode, filters, daily_key):
    # Daily snapshots are already in the shared order. Never reshuffle a saved day.
    game = dict(game_id=secrets.token_hex(16), results=[], mode=mode,
                filters=filters, daily_key=daily_key, **snapshot)
    load_round(game, 1)
    return game


def current(game):
    return game["events"][game["round"] - 1]


def finalize(game, timed_out):
    guess = {key: game["draft"][key] for key in ("point", "year")}
    event = current(game)
    result = facts(event)
    # Add future scoring versions here without changing qq-v1 for saved games.
    scorer = {"qq-v1": score}[game.get("scoring_policy", "qq-v1")]
    result.update(round=game["round"], timed_out=timed_out, guess=guess, **scorer(event, **guess))
    game["results"].append(result)
    game["status"] = "round_result"


def chosen(game, payload):
    """With four-choice answers, only the round's options are accepted."""
    options = game["choices"][game["round"] - 1]
    year, point = payload.get("year"), payload.get("point")
    return (year is None or year in options["years"]) and (point is None or any(
        point["lat"] == p["lat"] and point["lng"] == p["lng"] for p in options["places"]))


def transition(game, now, action, payload=None):
    phase = game["status"]
    if phase == "playing" and game["deadline"] is not None and now >= game["deadline"]:
        # Late writes cannot change the draft. Always show the result before advancing.
        finalize(game, timed_out=True)
        return
    if action == "resume":
        return
    if action in ("draft", "submit") and phase == "playing" and game.get("choices") and not chosen(game, payload):
        raise InvalidTransition
    if action == "ready" and phase in ("loading", "playing"):
        if phase == "loading":
            deadline = None if game.get("mode") == "practice" else now + game["round_seconds"]
            game.update(status="playing", deadline=deadline)
    elif action == "draft" and phase == "playing":
        if payload["revision"] > game["draft"]["revision"]:
            game["draft"] = payload
    elif action == "submit" and phase == "playing":
        game["draft"].update(payload)
        finalize(game, timed_out=False)
    elif action == "submit" and phase == "round_result":
        return
    elif action == "next" and phase == "round_result":
        if game["round"] == len(game["events"]):
            game["status"] = "game_summary"
        else:
            load_round(game, game["round"] + 1)
    else:
        raise InvalidTransition


SCORED = ("round_result", "game_summary")


def round_asset(game):
    """The current panorama, as the player may see it.

    Until a round is scored, timed modes get image URLs scoped to this game and round, and an
    opaque id. Nothing in them maps to the catalog, which shows answers. There is no preview
    either: the round's own images are re-encoded copies, but the small preview is not. Practice
    and scored rounds reveal the event anyway, so they keep the public asset.
    """
    event = current(game)
    if game.get("mode") == "practice" or game["status"] in SCORED:
        return catalog.asset(event)
    base = f"/api/game/{game['game_id']}/{game['round']}/panorama/"
    opaque = hashlib.sha256(f"{game['game_id']}:{game['round']}".encode()).hexdigest()[:16]
    return dict(asset_id=opaque, **{key: base + variant + ".webp" for key, variant in catalog.VARIANTS.items()
                                    if key != "preview"},
                initial_yaw=event["initial_yaw"], initial_pitch=event["initial_pitch"])


def round_image(game, number, variant):
    """The published file behind a game-scoped panorama URL. Only the current and earlier rounds,
    and the preview only once its round is scored. The caller serves round copies of the rest."""
    if variant not in catalog.VARIANTS.values() or not 1 <= number <= game["round"]:
        return None
    if variant == "preview" and number == game["round"] and game["status"] not in SCORED:
        return None
    path = catalog.ASSETS / game["events"][number - 1]["asset_id"] / (variant + ".webp")
    return path if path.is_file() else None


def public_state(game, now):
    state = {k: game[k] for k in ("game_id", "status", "round", "round_seconds",
                                  "draft", "results", "deadline")}
    state.update(mode=game.get("mode", "classic"), round_count=len(game["events"]),
                 daily_key=game.get("daily_key"), filters=game.get("filters", {}))
    for room in ("duel", "class"):
        if game.get(room):
            state[room] = game[room]
    state["asset"] = round_asset(game)
    if game.get("choices"):
        state["choices"] = game["choices"][game["round"] - 1]
    if state["mode"] == "practice":
        keys = ("id", "description_kk", "supports", "yaw", "pitch", "importance", "basis")
        state["hints"] = [{k: c[k] for k in keys} for c in current(game)["visible_clues"]]
    state["server_time"] = now
    state["total_score"] = sum(result["round_score"] for result in state["results"])
    return state
