"""Release acceptance test using an isolated database and the production ASGI app."""
import hashlib
import os
import sys
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient

from . import catalog, game, round_cache, sessions, storage
from .import_excel import import_workbook
from .main import COOKIE, app, digest
from .publish import inputs


def names(state, event):
    """Whether a state names the event: as a value, or inside a URL path. Short ids such as
    "e5" can appear by chance inside random hex ids, so substrings alone prove nothing.
    Results of earlier rounds are scored and public, and their clue ids look like "c3"."""
    state = {key: value for key, value in state.items() if key != "results"}
    found = []
    def walk(value):
        if isinstance(value, dict):
            for item in value.values():
                walk(item)
        elif isinstance(value, list):
            for item in value:
                walk(item)
        elif isinstance(value, str):
            found.append(value)
    walk(state)
    return any(text in (event["asset_id"], event["canonical_event_id"]) or f"/{event['asset_id']}/" in text
               for text in found)


def verify(workbook=None):
    scenes = catalog.manifest()
    source, _, _, _ = inputs()
    count = len(scenes)
    assert count >= 200
    assert len({e["asset_id"] for e in scenes.values()}) == len({e["canonical_event_id"] for e in scenes.values()}) == count
    assert len({e["title_kk"] for e in scenes.values()}) == count
    assert all(catalog.era(scenes[n]) == catalog.ERAS[-2] for n in (355,356,357))
    assert catalog.era(scenes[359]) == catalog.ERAS[-1]
    assert catalog.era(scenes[91]) == catalog.ERAS[1]
    assert catalog.era(scenes[137]) == catalog.ERAS[2]
    assert scenes[401]["year_start"] == scenes[402]["year_start"] == 2006
    for n, e in scenes.items():
        for key in ("source_sheet", "source_row", "title_kk", "description_kk",
                    "source_date_text", "source_location_text", "source_links", "date_status"):
            assert e[key] == source[n][key], (n, key)
        assert len(e["visible_clues"]) >= 5
    if workbook:
        imported = import_workbook(workbook)
        assert import_workbook(workbook) == imported
        print("Import:", imported, flush=True)
    with TestClient(app) as client:
        def get(path):
            res = client.get(path)
            res.raise_for_status()
            return res.json()

        def act(path, data=None):
            res = client.post(path, json=data or {})
            res.raise_for_status()
            return res.json()

        assert get("/api/info")["ready_count"] == count
        assert len(get("/api/catalog")) == count
        # Make the round copies in parallel first. One at a time, 400 encodes take minutes.
        assert round_cache.prepare(min(8, os.cpu_count() or 1)) == 2*count
        published = {hashlib.sha256((catalog.ASSETS / s["asset_id"] / (v + ".webp")).read_bytes()).hexdigest()
                     for s in scenes.values() for v in catalog.VARIANTS.values()}
        seen = set()
        eras = Counter()
        games = (count+4)//5
        for i in range(games):
            state = act("/api/game")
            drawn = set()
            fresh_needed = min(5, count-len(seen))
            for j in range(1,6):
                assert state["status"] == "loading" and state["deadline"] is None
                assert set(state["asset"]) == set(catalog.PUBLIC_ASSET) - {"preview"}
                assert not {"visible_clues", "hints", "year_start", "latitude", "title_kk"} & state.keys()
                # The round names no asset. Read the event on the server, as scoring does.
                with storage.transaction() as db:
                    event = game.current(sessions.active(db, digest(client.cookies[COOKIE]))[1])
                key = event["canonical_event_id"]
                assert not names(state, event) and "/assets/web/" not in str(dict(state, results=None)), key
                assert key not in drawn
                drawn.add(key)
                if key not in seen:
                    eras[catalog.era(event)] += 1
                    for variant in ("panorama_desktop", "panorama_mobile"):
                        response = client.get(state["asset"][variant])
                        response.raise_for_status()
                        assert response.headers["content-type"] == "image/webp"
                        assert response.content[:4] == b"RIFF"
                        # No published image has the same bytes as the round's image.
                        assert hashlib.sha256(response.content).hexdigest() not in published, key
                    assert client.get(f"/api/game/{state['game_id']}/{j}/panorama/preview.webp").status_code == 404
                path = f"/api/game/{state['game_id']}/{j}/"
                act(path+"ready")
                guess = dict(point=dict(lat=event["latitude"],lng=event["longitude"]),year=event["year_end"])
                result = act(path+"submit", guess)
                assert result["results"][-1]["canonical_event_id"] == key
                assert result["total_score"] == 5000*j
                assert act(path+"submit", guess)["total_score"] == 5000*j
                state = act(path+"next")
            assert len(drawn-seen)==fresh_needed
            assert state["status"] == "game_summary"
            seen.update(drawn)
        assert len(seen) == get("/api/progress")["played_count"] == count
        assert get("/api/progress")["attempts"] == 5*games
        print("PASS:",games,"games,",count,"unique events,",count*2,"round images, none matching",
              len(published),"published files.",flush=True)
        for name in catalog.ERAS:
            print(name, eras[name])


if __name__=="__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    with TemporaryDirectory() as scratch:
        storage.DB_PATH=Path(scratch)/"test.sqlite3"
        verify(sys.argv[1] if len(sys.argv)>1 else None)
