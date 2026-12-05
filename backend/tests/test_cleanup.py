import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import anyio
from fastapi.testclient import TestClient

from backend import catalog, game, main, sessions, storage


class CleanupTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(storage, "DB_PATH", Path(directory) / "test.sqlite3"))
        self.enterContext(patch.object(main, "ROUND_SECONDS", 120))
        self.enterContext(patch.object(main, "GOOGLE_CLIENT_ID", ""))
        self.enterContext(patch.object(catalog, "available", return_value=True))
        self.clock = self.enterContext(patch.object(main, "time", return_value=1000))

    def client(self):
        # Entering a client runs the app's startup, which purges with the patched clock.
        return self.enterContext(TestClient(main.app))

    def post(self, client, path, payload=None, status=200):
        result = client.post(path, json=payload)
        self.assertEqual(result.status_code, status, result.text)
        return result.json()

    def get(self, client, path, status=200):
        result = client.get(path)
        self.assertEqual(result.status_code, status, result.text)
        return result.json()

    def play_round(self, client, state):
        state = self.post(client, f"/api/game/{state['game_id']}/{state['round']}/ready")
        with storage.transaction() as db:
            event = game.current(sessions.active(db, main.digest(client.cookies[main.COOKIE]))[1])
        answer = dict(year=event["year_start"], point=dict(lat=event["latitude"], lng=event["longitude"]))
        self.post(client, f"/api/game/{state['game_id']}/{state['round']}/submit", answer)
        return self.post(client, f"/api/game/{state['game_id']}/{state['round']}/next")

    def count(self, sql, *args):
        with storage.transaction() as db:
            return db.execute(sql, args).fetchone()[0]

    def test_purge_keeps_active_lesson_and_duel_games(self):
        teacher = self.client()
        self.post(teacher, "/api/auth/register",
                  dict(name="Мұғалім", email="teacher@school.kz", password="secret1", role="teacher"))
        code = self.post(teacher, "/api/classes", dict(title="Тарих"))["code"]
        student = self.client()
        self.post(student, f"/api/class/{code}/join", dict(name="Ару"))
        self.post(teacher, f"/api/classes/{code}/start")
        state = self.post(student, "/api/game", dict(mode="class", room=code))
        for _ in range(5):
            state = self.play_round(student, state)
        self.post(teacher, f"/api/classes/{code}/finish")
        # The student moves on, so the lesson game is no longer the active one.
        self.post(student, "/api/game", dict(mode="classic"))
        report = self.get(teacher, f"/api/classes/{code}/report")

        # An abandoned classic game, a daily game and a game left mid-round.
        player = self.client()
        abandoned = self.post(player, "/api/game", dict(mode="classic"))
        self.play_round(player, abandoned)
        self.post(player, "/api/game", dict(mode="daily"))
        resumer = self.client()
        paused = self.post(resumer, "/api/game", dict(mode="classic"))
        paused = self.post(resumer, f"/api/game/{paused['game_id']}/1/ready")
        progress = self.get(player, "/api/progress")
        with storage.transaction(write=True) as db:
            # A two-player game read by the room view. Expired, and not the profile's active game.
            db.execute("INSERT INTO games(token_hash,expires,data,profile,daily_key) VALUES ('duel',0,'{}','x','duel:ABC')")
        before = self.count("SELECT COUNT(*) FROM games")
        self.assertGreater(self.count("SELECT COUNT(*) FROM rate_limits"), 0)

        # Nothing is purged while it is still valid.
        self.client()
        self.assertEqual(self.count("SELECT COUNT(*) FROM games"), before)
        self.assertEqual(self.count("SELECT COUNT(*) FROM logins"), 1)

        self.clock.return_value += main.SESSION_SECONDS + 1
        self.client()
        self.assertEqual(self.count("SELECT COUNT(*) FROM logins"), 0)
        self.assertEqual(self.count("SELECT COUNT(*) FROM rate_limits"), 0)
        self.assertEqual(self.count("SELECT COUNT(*) FROM games WHERE token_hash IN "
                                    "(SELECT active_game FROM profiles)"), 3)
        with storage.transaction() as db:
            kept = {k for (k,) in db.execute("SELECT daily_key FROM games WHERE daily_key IS NOT NULL")}
        self.assertLessEqual({f"class:{code}", "duel:ABC"}, kept)
        # The abandoned classic game is gone. The daily game is the player's active one and stays.
        self.assertEqual(self.count("SELECT COUNT(*) FROM games"), before - 1)
        self.assertEqual(self.count("SELECT COUNT(*) FROM daily_games"), 1)

        # The expired login no longer works; signing in again shows the same report.
        self.assertIsNone(self.get(teacher, "/api/me"))
        self.post(teacher, "/api/auth/login", dict(email="teacher@school.kz", password="secret1"))
        self.assertEqual(self.get(teacher, f"/api/classes/{code}/report")["students"], report["students"])
        self.assertEqual(self.get(player, "/api/progress"), progress)

        # The paused game resumes: its round timed out and is scored as before.
        state = self.get(resumer, "/api/game")
        self.assertEqual((state["game_id"], state["status"]), (paused["game_id"], "round_result"))

    def test_purge_runs_hourly(self):
        calls = []
        with patch.object(main, "purge", side_effect=lambda: calls.append(1)), \
                patch.object(main.cleanup, "INTERVAL", 0.01):
            with TestClient(main.app) as client:
                client.portal.call(anyio.sleep, 0.1)
        self.assertGreater(len(calls), 2)
