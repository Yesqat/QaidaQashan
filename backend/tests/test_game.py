import tempfile
from datetime import datetime
import unittest
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from backend import catalog, game, main, sessions, storage
from backend.check_release import names


def center(event):
    return {"lat": event["latitude"], "lng": event["longitude"]}


class ScoringTest(unittest.TestCase):
    def test_year_rules(self):
        events = catalog.manifest()
        for number, years in ((148, (1729, 1730)), (330, (1969, 1970))):
            event = events[number]
            for year in years:
                self.assertEqual(game.score(event, year, center(event))["round_score"], 5000)
            for year in [min(years)-1, max(years)+1]:
                self.assertEqual(game.score(event, year, None)["year_error"], 1)
        gap = dict(events[148], accepted_years=[1725, 1730])
        self.assertEqual(game.score(gap, 1728, None)["year_error"], 2)
        interval = dict(events[330], year_end=1980)
        self.assertEqual(game.score(interval, 1975, None)["year_error"], 0)

    def test_decay_and_radius(self):
        event = catalog.manifest()[52]
        near = game.score(event, 766, dict(center(event), lat=event["latitude"] + .02))
        first = game.score(event, 841, dict(center(event), lat=event["latitude"] + 1))
        second = game.score(event, 916, dict(center(event), lat=event["latitude"] + 2))
        self.assertEqual(near["round_score"], 5000)
        self.assertEqual(first["time_score"], 920)
        self.assertAlmostEqual(first["distance_km"], 111.195, places=2)
        for key in ("location_score", "time_score"):
            self.assertLess(second[key], first[key])
            self.assertLess(first[key], near[key])
        self.assertEqual(game.score(event, None, None)["round_score"], 0)


class APITest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(storage, "DB_PATH", Path(directory) / "test.sqlite3"))
        self.enterContext(patch.object(main, "ROUND_SECONDS", 120))
        self.enterContext(patch.object(catalog, "available", return_value=True))
        self.clock = self.enterContext(patch.object(main, "time", return_value=1000))
        self.client = self.enterContext(TestClient(main.app))
        self.events = {event["asset_id"]: event for event in catalog.manifest().values()}
        self.assertIsNone(self.resume())
        result = self.client.post("/api/game")
        self.assertEqual(result.status_code, 200)
        self.assertIn("HttpOnly", result.headers["set-cookie"])
        self.game_id = result.json()["game_id"]

    def resume(self):
        return self.client.get("/api/game").json()

    def action(self, action, payload=None, number=1, code=200):
        response = self.client.post(f"/api/game/{self.game_id}/{number}/{action}", json=payload)
        self.assertEqual(response.status_code, code, response.text)
        return response.json()

    def event(self, client=None):
        """The current event of the active game, read on the server: the state does not name it."""
        with storage.transaction() as db:
            profile = main.digest((client or self.client).cookies[main.COOKIE])
            return game.current(sessions.active(db, profile)[1])

    def correct(self, _state=None):
        event = self.event()
        return {"year": event["year_start"], "point": center(event)}

    def test_full_game_and_no_leaks(self):
        seen = set()
        for n in range(1, 6):
            state = self.resume()
            self.assertEqual(state["status"], "loading")
            self.assertEqual(state["draft"], {"year": None, "point": None, "revision": 0})
            self.assertEqual(set(state), {"asset", "status", "results", "deadline", "draft",
                                          "game_id", "round", "round_seconds", "server_time", "total_score",
                                          "filters", "mode", "round_count", "daily_key"})
            # An unscored round has no preview: that small image is the catalog's own file.
            self.assertEqual(set(state["asset"]), {"asset_id", "initial_pitch",
                                                   "initial_yaw", "panorama_mobile", "panorama_desktop"})
            seen.add(state["asset"]["asset_id"])
            self.assertEqual(len(seen), n)
            self.assertEqual(len(state["results"]), n-1)
            self.action("ready", number=n)
            self.action("draft", {"year": 552, "point": {"lat": 0, "lng": 0}, "revision": 2}, n)
            result = self.action("submit", self.correct(state), n)
            self.assertEqual(result["total_score"], n * 5000)
            self.assertEqual(result["results"][-1]["guess"], self.correct(state))
            self.assertEqual(self.action("submit", self.correct(state), n), result)
            self.action("next", number=n)
            self.action("next", number=n, code=409)
        summary = self.resume()
        self.assertEqual(summary["status"], "game_summary")
        self.assertEqual(summary["total_score"], 25000)
        self.assertEqual(len(summary["results"]), 5)

    def test_loading_deadline_and_out_of_order_drafts(self):
        self.clock.return_value += 240
        self.assertIsNone(self.resume()["deadline"])
        state = self.action("ready")
        self.assertEqual(state["deadline"], 1360)
        self.clock.return_value += 80
        self.assertEqual(self.action("ready")["deadline"], 1360)
        self.assertEqual(self.resume()["deadline"], 1360)
        answer = self.correct(state)
        saved = dict(answer, year=None, revision=3)
        self.action("draft", saved)
        self.action("draft", dict(answer, revision=2))
        self.assertEqual(self.resume()["draft"], saved)
        self.clock.return_value = 1360
        state = self.action("submit", answer)
        self.assertEqual(state["total_score"], 2500)
        self.assertTrue(state["results"][0]["timed_out"])
        self.assertIsNone(state["results"][0]["year_error"])
        self.action("draft", dict(answer, revision=4), code=409)
        self.assertEqual(self.action("submit", answer), state)

    def test_timeout_empty_then_year_only(self):
        self.action("ready")
        self.clock.return_value += 121
        self.assertEqual(self.resume()["results"][0]["round_score"], 0)
        self.action("next")
        state = self.action("ready", number=2)
        saved = dict(self.correct(state), revision=1, point=None)
        self.action("draft", saved, 2)
        self.clock.return_value += 121
        state = self.action("draft", dict(self.correct(state), revision=2), 2)
        self.assertEqual(state["results"][-1]["round_score"], 2500)
        self.assertIsNone(state["results"][-1]["distance_km"])

    def test_validation_and_session_isolation(self):
        self.action("next", code=409)
        self.action("ready", number=2, code=409)
        answer = self.correct(self.action("ready"))
        # 5001 BC and next year are outside the range. Astronomical years: 1 BC is 0.
        future = datetime.now(main.DAILY_ZONE).year + 1
        for invalid in ({"year": -5000}, {"year": future}, {"year": 1888.5}, {"year": None},
                        {"point": {"lat": 91, "lng": 45}}, {"point": {"lat": 43, "lng": -181}},
                        {"round_score": 5000}):
            self.action("submit", dict(answer, **invalid), code=422)
        self.assertEqual(self.resume()["status"], "playing")
        with TestClient(main.app) as other:
            self.assertIsNone(other.get("/api/game").json())
            other.post("/api/game")
            self.assertEqual(other.post(f"/api/game/{self.game_id}/1/ready").status_code, 404)
        for path in ("/backend/manifest.json", "/assets/web/a1/metadata.json",
                     "/assets/web/b2/verified", "/backend/game.sqlite3"):
            self.assertEqual(self.client.get(path).status_code, 404)

    def test_parallel_submit(self):
        answer = self.correct(self.action("ready"))
        with ThreadPoolExecutor(2) as pool:
            tasks = [pool.submit(self.action, "submit", answer) for _ in range(2)]
            for task in tasks:
                self.assertEqual(task.result()["total_score"], 5000)
        self.assertEqual(len(self.resume()["results"]), 1)

    def assert_hidden(self, state, event):
        """Nothing in an unscored round's state can be matched to the catalog."""
        self.assertFalse(names(state, event))
        # Earlier rounds are scored, so only their results may link to the catalog.
        self.assertNotIn("/assets/web/", str(dict(state, results=None)))

    def test_round_panorama_is_scoped_to_the_game(self):
        state = self.resume()
        event = self.event()
        self.assert_hidden(state, event)
        asset = state["asset"]
        self.assertEqual(set(asset), set(catalog.PUBLIC_ASSET) - {"preview"})
        self.assertEqual((asset["initial_yaw"], asset["initial_pitch"]), (event["initial_yaw"], event["initial_pitch"]))
        for key, variant in (("panorama_desktop", "desktop"), ("panorama_mobile", "mobile")):
            self.assertEqual(asset[key], f"/api/game/{self.game_id}/1/panorama/{variant}.webp")
            image = self.client.get(asset[key])
            self.assertEqual(image.status_code, 200)
            self.assertEqual(image.headers["content-type"], "image/webp")
            self.assertEqual(image.headers["cache-control"], "private, max-age=86400")
            # A valid WebP of the same size, but never the published bytes, which the catalog names.
            source = catalog.ASSETS / event["asset_id"] / f"{variant}.webp"
            self.assertNotEqual(sha256(image.content).digest(), sha256(source.read_bytes()).digest())
            with Image.open(BytesIO(image.content)) as copy, Image.open(source) as original:
                self.assertEqual((copy.format, copy.size), ("WEBP", original.size))
        preview = f"/api/game/{self.game_id}/1/panorama/preview.webp"
        self.assertEqual(self.client.get(preview).status_code, 404)
        self.assert_hidden(self.action("ready"), event)
        self.assertEqual(self.client.get(preview).status_code, 404)
        self.assert_hidden(self.action("draft", {"year": 900, "point": None, "revision": 1}), event)
        # A later round, an unknown variant, another game id and another player get nothing.
        base = f"/api/game/{self.game_id}"
        for path in (f"{base}/2/panorama/desktop.webp", f"{base}/0/panorama/desktop.webp",
                     f"{base}/1/panorama/metadata.webp", f"/api/game/{'0'*32}/1/panorama/desktop.webp"):
            self.assertEqual(self.client.get(path).status_code, 404, path)
        with TestClient(main.app) as other:
            self.assertEqual(other.get(asset["panorama_desktop"]).status_code, 404)
            other.post("/api/game")
            self.assertEqual(other.get(asset["panorama_desktop"]).status_code, 404)

        # Once scored, the result and the state reveal the event as before.
        result = self.action("submit", self.correct())
        self.assertEqual(result["status"], "round_result")
        self.assertEqual(result["asset"]["asset_id"], event["asset_id"])
        self.assertEqual(result["results"][0]["asset"]["asset_id"], event["asset_id"])
        self.assertEqual(result["results"][0]["latitude"], event["latitude"])
        self.assertEqual(self.client.get(asset["panorama_mobile"]).status_code, 200)
        scored = self.client.get(preview)
        self.assertEqual(scored.status_code, 200)
        self.assertEqual(scored.content, (catalog.ASSETS / event["asset_id"] / "preview.webp").read_bytes())
        state = self.action("next")
        self.assert_hidden(state, self.event())
        self.assertEqual(state["asset"]["panorama_desktop"], f"/api/game/{self.game_id}/2/panorama/desktop.webp")
        self.assertNotEqual(state["asset"]["asset_id"], asset["asset_id"])
        # Earlier rounds stay available for the results page, and the new round hides its preview.
        self.assertEqual(self.client.get(asset["panorama_desktop"]).status_code, 200)
        self.assertEqual(self.client.get(preview).status_code, 200)
        self.assertEqual(self.client.get(f"/api/game/{self.game_id}/2/panorama/preview.webp").status_code, 404)

    def test_daily_rounds_hide_the_answer_and_practice_keeps_it(self):
        daily = self.client.post("/api/game", json={"mode": "daily"}).json()
        self.assert_hidden(daily, self.event())
        practice = self.client.post("/api/game", json={"mode": "practice"}).json()
        event = self.event()
        self.assertEqual(practice["asset"]["asset_id"], event["asset_id"])
        self.assertEqual(practice["asset"]["panorama_desktop"], f"/assets/web/{event['asset_id']}/desktop.webp")

    def test_insufficient_ready_content(self):
        with patch.object(catalog, "available", return_value=False):
            self.assertEqual(self.client.get("/api/info").json()["ready_count"], 0)
            self.assertEqual(self.client.post("/api/game").status_code, 503)
