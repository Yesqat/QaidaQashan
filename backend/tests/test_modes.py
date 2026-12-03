import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from copy import deepcopy
from datetime import datetime
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient

from backend import catalog, game, main, progress, sessions, storage


def scenes():
    # Synthetic fixtures, confined to the test process. Use the real source
    # shape, unrelated IDs, one topic with five events and one with just two.
    base = catalog.manifest()[52]
    clues = [dict(id=role, supports=role, yaw=i*90, pitch=0, basis="reconstruction",
                  description_kk="Белгі", reveal_text_kk="Түсіндірме", importance="primary", visible=True)
             for i, role in enumerate(("event", "location", "time"))]
    return {n: dict(base, canonical_event_id=f"event-{n}", asset_id=f"fixture-{n}",
                    source_number=n, source_row=n+7, source_refs=[dict(
                        source_number=n, source_row=n+7, source_sheet="Хронология", source_file="fixture.xlsx")],
                    content_status="ready", importance_reason_kk="Мысал", difficulty="medium",
                    scene_brief="assets/prompts/a1.txt", clue_plan=clues, visible_clues=clues,
                    topic="Бірінші" if n <= 5 else "Екінші", region="Оңтүстік")
            for n in range(1, 8)}


class ModesTest(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(storage, "DB_PATH", root / "test.sqlite3"))
        self.fixtures = scenes()
        self.enterContext(patch.object(catalog, "manifest", side_effect=lambda: deepcopy(self.fixtures)))
        self.enterContext(patch.object(catalog, "available", return_value=True))
        zone = ZoneInfo("Asia/Qyzylorda")
        self.enterContext(patch.object(main, "DAILY_ZONE", zone))
        self.now = self.enterContext(patch.object(main, "time", return_value=
            datetime(2026, 12, 3, 23, 59, 58, tzinfo=zone).timestamp()))
        self.client = self.enterContext(TestClient(main.app))

    def start(self, client=None, **options):
        result = (client or self.client).post("/api/game", json=options)
        self.assertEqual(result.status_code, 200, result.text)
        return result.json()

    def data(self, client=None):
        token = (client or self.client).cookies.get(main.COOKIE)
        with storage.transaction() as db:
            return sessions.active(db, main.digest(token))[1]

    def action(self, state, action, payload=None, client=None):
        path = f"/api/game/{state['game_id']}/{state['round']}/{action}"
        result = (client or self.client).post(path, json=payload)
        self.assertEqual(result.status_code, 200, result.text)
        return result.json()

    def solve(self, state):
        state = self.action(state, "ready")
        event = game.current(self.data())
        answer = dict(year=event["year_start"], point=dict(lat=event["latitude"], lng=event["longitude"]))
        state = self.action(state, "submit", answer)
        again = self.action(state, "submit", answer)
        self.assertEqual(again["total_score"], state["total_score"])
        return self.action(state, "next")

    def test_era_boundary(self):
        before, after = catalog.ERAS[-2:]
        for text, expected in [
            ("1991, 10 желтоқсан", before), ("1991, 29 тамыз", before),
            ("15.12.1991", before), ("16.12.1991", after), ("1991, 16 желтоқсан", after),
            ("1991-12-25", after), ("1991", None),
        ]:
            self.assertEqual(catalog.era(dict(year_start=1991, source_date_text=text,
                                              sort_year=1991.9999)), expected)

    def test_readiness_and_duplicate(self):
        for patch_fields in (
            {"asset_id": None}, {"year_end": 2007}, {"content_status": "generated"},
            {"scene_brief": "missing"}, {"clue_plan": []}, {"accepted_radius_km": -1},
            {"time_scale_years": 0}, {"visible_clues": self.fixtures[1]["visible_clues"][:2]},
        ):
            event = catalog.resolve(1, dict(self.fixtures[1], **patch_fields))
            self.assertEqual(event["status"], "draft", patch_fields)
        self.fixtures[6]["canonical_event_id"] = self.fixtures[7]["canonical_event_id"]
        self.assertEqual(self.client.get("/api/info").json()["ready_count"], 6)
        cards = self.client.get("/api/catalog").json()
        self.assertEqual(len({c["canonical_event_id"] for c in cards}), 6)

    def test_approximate_date_review_only_for_approved_text(self):
        approved = dict(self.fixtures[1], reviewed_date_text="766 шамасы", date_kind="approximate")
        imported = dict(source_date_text="766 шамасы", year_start=760, year_end=770, needs_review=True)
        event = catalog.resolve(1, approved, imported)
        self.assertEqual((event["status"], event["year_start"], event["historical_date"]),
                         ("ready", 766, "766 шамасы"))
        imported["source_date_text"] = "770 шамасы"
        self.assertEqual(catalog.resolve(1, approved, imported)["status"], "draft")

    def test_catalog_and_practice(self):
        cards = self.client.get("/api/catalog", params={"topic": "Екінші", "q": "тараз"}).json()
        self.assertEqual(len(cards), 2)
        key = cards[0]["canonical_event_id"]
        facts = self.client.get("/api/catalog/" + key).json()
        self.assertEqual(facts["canonical_event_id"], key)
        self.assertIn("event_geography", facts)
        self.assertNotIn("scene_brief", facts)
        self.assertEqual(self.client.get("/api/catalog/not-ready").status_code, 404)
        state = self.start(mode="practice", canonical_event_id=key)
        self.assertEqual(state["round_count"], 1)
        self.assertEqual(len(state["hints"]), 3)
        self.assertNotIn("reveal_text_kk", state["hints"][0])
        state = self.action(state, "ready")
        self.assertIsNone(state["deadline"])
        self.now.return_value += 60000
        self.assertEqual(self.client.get("/api/game").json()["status"], "playing")
        state = self.solve(state)
        self.assertEqual((state["status"], state["total_score"]), ("game_summary", 5000))
        self.assertEqual(state["results"][0]["visible_clues"], facts["visible_clues"])
        self.start(mode="classic")
        with patch.object(catalog, "available", return_value=False):
            history = self.client.get("/api/progress").json()
        self.assertEqual((history["played_count"], history["attempts"]), (1, 1))
        self.assertEqual(history["events"][0]["canonical_event_id"], key)
        self.assertFalse(history["events"][0]["available"])

    def test_progress_survives_restart_and_prioritizes_unseen(self):
        state = self.start(topic="Бірінші")
        self.assertEqual(state["filters"], {"topic": "Бірінші"})
        self.assertNotIn("hints", state)
        for _ in range(5):
            state = self.solve(state)
        token = self.client.cookies[main.COOKIE]
        with TestClient(main.app) as reconnected:
            self.assertEqual(reconnected.get("/api/progress").json()["attempts"], 0)
            reconnected.cookies.set(main.COOKIE, token, domain="testserver.local", path="/api")
            history = reconnected.get("/api/progress").json()
            self.assertEqual((history["attempts"], history["played_count"]), (5, 5))
            self.assertEqual(reconnected.get("/api/game").json()["total_score"], 25000)
            self.assertEqual(reconnected.post("/api/game", json={"topic":"Екінші"}).status_code, 409)
            self.assertEqual(reconnected.get("/api/game").json()["status"], "game_summary")
            self.start(client=reconnected)
            events = self.data(reconnected)["events"]
            ids = {e["canonical_event_id"] for e in events}
            self.assertEqual(len(ids), 5)
            self.assertTrue({"event-6", "event-7"} <= ids)
            self.assertEqual(reconnected.cookies[main.COOKIE], token)
            self.assertEqual(reconnected.get("/api/progress").json()["attempts"], 5)

    def test_daily_snapshot_and_local_midnight(self):
        first = self.start(mode="daily")
        self.assertEqual(first["daily_key"], "2026-12-03")
        self.assertNotIn("hints", first)
        initial = self.data()
        self.action(first, "ready")
        self.start(mode="practice")
        same = self.start(mode="daily")
        self.assertEqual((same["game_id"], same["status"]), (first["game_id"], "playing"))
        for event in self.fixtures.values():
            event["time_scale_years"] = 41
            event["title_kk"] = "Жаңартылған атау"
        with patch.object(main, "ROUND_SECONDS", 149), TestClient(main.app) as other:
            self.start(client=other, mode="daily")
            shared = self.data(other)
            for key in ("events", "scoring_policy", "content_version", "round_seconds"):
                self.assertEqual(initial[key], shared[key])
            self.assertNotEqual(initial["game_id"], shared["game_id"])
            self.now.return_value += 2
            self.assertEqual(other.get("/api/info").json()["daily_key"], "2026-12-04")
            next_day = self.start(client=other, mode="daily")
            self.assertEqual(next_day["round_seconds"], 149)
            self.assertNotEqual(initial["content_version"], self.data(other)["content_version"])
        self.assertEqual(self.client.post("/api/game", json={"mode":"daily", "topic":"Екінші"}).status_code, 422)
        self.assertEqual(self.client.post("/api/game", json={"canonical_event_id":"event-1"}).status_code, 422)
        self.assertEqual(self.client.get("/api/game").json()["daily_key"], "2026-12-03")

    def test_legacy_migration(self):
        legacy = storage.DB_PATH.with_name("legacy.db")
        event = catalog.resolve(1, self.fixtures[1])
        del event["canonical_event_id"]
        row = json.dumps(dict(game_id="old", events=[event], results=[dict(round=1, round_score=91)]))
        with closing(sqlite3.connect(legacy)) as db, db:
            db.execute("CREATE TABLE games(token_hash TEXT PRIMARY KEY,expires REAL NOT NULL,data TEXT NOT NULL)")
            db.execute("INSERT INTO games VALUES('profile',100,?)", (row,))
        with patch.object(storage, "DB_PATH", legacy):
            storage.initialize()
            storage.initialize()
            with storage.transaction() as db:
                self.assertEqual(db.execute("SELECT data FROM games").fetchone()[0], row)
                self.assertEqual(sessions.active(db, "profile")[1]["game_id"], "old")
                saved = progress.history(db, "profile", [])
                self.assertEqual(saved["attempts"], 1)
                self.assertEqual(saved["events"][0]["last_score"], 91)
                self.assertIsNone(saved["events"][0]["last_played"])
