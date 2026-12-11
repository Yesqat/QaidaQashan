import io
import random
import re
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from unittest.mock import patch

from fastapi.testclient import TestClient
from openpyxl import load_workbook

from backend import accounts, catalog, classes, game, main, storage
from backend.check_release import names


class ClassesTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(storage, "DB_PATH", Path(directory) / "test.sqlite3"))
        self.enterContext(patch.object(main, "ROUND_SECONDS", 120))
        self.enterContext(patch.object(main, "GOOGLE_CLIENT_ID", ""))
        self.enterContext(patch.object(main, "PUBLIC_URL", ""))
        self.enterContext(patch.object(catalog, "available", return_value=True))
        self.clock = self.enterContext(patch.object(main, "time", return_value=1000))
        self.client = self.enterContext(TestClient(main.app))

    def other(self):
        return self.enterContext(TestClient(main.app))

    def post(self, client, path, payload=None, status=200):
        result = client.post(path, json=payload)
        self.assertEqual(result.status_code, status, result.text)
        return result.json()

    def get(self, client, path, status=200):
        result = client.get(path)
        self.assertEqual(result.status_code, status, result.text)
        return result.json()

    def teacher(self, name="Мұғалім"):
        client = self.other()
        user = self.post(client, "/api/auth/register", dict(
            name=name, email=f"{len(name)}{id(client)}@school.kz", password="secret1", role="teacher"))
        self.assertEqual(user["role"], "teacher")
        return client

    def student_event(self, client):
        """The current event of a student's active game, read from the database."""
        with storage.transaction() as db:
            profile = main.digest(client.cookies[main.COOKIE])
            from backend import sessions
            return game.current(sessions.active(db, profile)[1])

    def play_round(self, client, state, exact=True):
        state = self.post(client, f"/api/game/{state['game_id']}/{state['round']}/ready")
        event = self.student_event(client)
        answer = dict(year=event["year_start"] if exact else -499,
                      point=dict(lat=event["latitude"], lng=event["longitude"]))
        self.post(client, f"/api/game/{state['game_id']}/{state['round']}/submit", answer)
        return self.post(client, f"/api/game/{state['game_id']}/{state['round']}/next")

    def test_roles(self):
        player = self.other()
        user = self.post(player, "/api/auth/register",
                         dict(name="Ойыншы", email="player@school.kz", password="secret1"))
        self.assertEqual(user["role"], "player")
        self.assertEqual(self.get(player, "/api/me")["role"], "player")
        self.post(player, "/api/auth/register",
                  dict(name="Ойыншы", email="p2@school.kz", password="secret1", role="admin"), status=422)
        self.post(player, "/api/classes", dict(title="Тарих"), status=403)
        self.get(player, "/api/classes", status=403)
        self.post(self.client, "/api/classes", dict(title="Тарих"), status=401)

        # The role is chosen only at registration. A player cannot become a teacher later.
        self.assertIn(player.post("/api/me/role", json=dict(role="teacher")).status_code, (404, 405))
        self.assertEqual(self.get(player, "/api/me")["role"], "player")
        laptop = self.other()
        self.assertEqual(self.post(laptop, "/api/auth/login",
                                   dict(email="player@school.kz", password="secret1"))["role"], "player")
        teacher = self.other()
        self.post(teacher, "/api/auth/register",
                  dict(name="Мұғалім", email="teacher@school.kz", password="secret1", role="teacher"))
        self.assertEqual(self.get(teacher, "/api/classes"), [])

        # Google applies the chosen role only when it creates the account.
        self.enterContext(patch.object(main, "GOOGLE_CLIENT_ID", "client"))
        claims = dict(sub="g-1", email="t@gmail.com", email_verified="true", name="Мұғалім Google")
        verify = self.enterContext(patch.object(accounts, "google_claims", return_value=claims))
        self.assertEqual(self.post(self.other(), "/api/auth/google",
                                   dict(credential="x", role="teacher"))["role"], "teacher")
        self.assertEqual(self.post(self.other(), "/api/auth/google", dict(credential="x"))["role"], "teacher")
        verify.return_value = dict(claims, sub="g-2", email="s@gmail.com")
        self.assertEqual(self.post(self.other(), "/api/auth/google", dict(credential="x"))["role"], "player")

    def test_lesson(self):
        teacher = self.teacher()
        self.post(teacher, "/api/classes", dict(title=" "), status=422)
        self.post(teacher, "/api/classes", dict(title="Тарих", rounds=7), status=422)
        self.post(teacher, "/api/classes", dict(title="Тарих", seconds=30), status=422)
        self.post(teacher, "/api/classes", dict(title="Тарих", topic="жоқ тақырып"), status=409)
        room = self.post(teacher, "/api/classes", dict(title="  7-сынып   тарихы ", seconds=60))
        code = room["code"]
        self.assertEqual((room["title"], room["status"], room["round_count"], room["round_seconds"], room["limit"]),
                         ("7-сынып тарихы", "waiting", 5, 60, classes.LIMIT))
        self.assertTrue(room["teacher"])
        self.assertEqual([r["code"] for r in self.get(teacher, "/api/classes")], [code])
        self.post(teacher, f"/api/class/{code}/join", dict(name="Мұғалім"), status=409)

        # Anyone with the code sees the lesson, but not the students' names.
        anonymous = self.other()
        preview = self.get(anonymous, f"/api/class/{code.lower()}")
        self.assertEqual((preview["teacher_name"], preview["count"], preview["players"]), ("Мұғалім", 0, []))
        self.get(anonymous, "/api/class/NOCODE", status=404)

        # Students join without an account. Names are cleaned and unique in the lesson.
        aru, dias, late = self.other(), self.other(), self.other()
        for name in ("", "1", "Ә" * 25):
            self.post(aru, f"/api/class/{code}/join", dict(name=name), status=422)
        state = self.post(aru, f"/api/class/{code}/join", dict(name="  Ару  Серік "))
        self.assertIn(main.COOKIE, aru.cookies)
        self.assertEqual([(p["name"], p["me"]) for p in state["players"]], [("Ару Серік", True)])
        self.assertEqual(self.post(aru, f"/api/class/{code}/join", dict(name="Басқа ат"))["me"], state["me"])
        self.post(dias, f"/api/class/{code}/join", dict(name="ару серік"), status=409)
        self.post(dias, f"/api/class/{code}/join", dict(name="Диас"))
        self.assertIsNone(self.get(aru, "/api/me"))

        # Nobody plays before the teacher starts, and students cannot choose filters.
        self.post(aru, "/api/game", dict(mode="class", room=code), status=409)
        self.post(aru, "/api/game", dict(mode="class", room=code, era="x"), status=422)
        self.post(aru, "/api/game", dict(mode="class"), status=422)
        self.post(anonymous, "/api/game", dict(mode="class", room=code), status=404)
        self.post(dias, f"/api/classes/{code}/start", status=401)
        self.post(self.teacher("Басқа мұғалім"), f"/api/classes/{code}/start", status=404)
        self.assertEqual(self.post(teacher, f"/api/classes/{code}/start")["status"], "playing")

        first = self.post(aru, "/api/game", dict(mode="class", room=code))
        second = self.post(dias, "/api/game", dict(mode="class", room=code))
        self.assertEqual((first["mode"], first["class"], first["round_seconds"]), ("class", code, 60))
        self.assertNotIn("hints", first)
        self.assertNotEqual(first["game_id"], second["game_id"])
        self.assertEqual(self.post(aru, "/api/game", dict(mode="class", room=code))["game_id"], first["game_id"])

        first = self.play_round(aru, first)
        board = self.get(teacher, f"/api/class/{code}")
        self.assertEqual([(p["name"], p["total"], p["rank"]) for p in board["players"]],
                         [("Ару Серік", 5000, 1), ("Диас", 0, 2)])
        self.assertNotIn("guess", str(board))
        self.assertIn("share_origin", board)

        # Dias leaves during round 1. The rating settles the expired round.
        self.post(dias, f"/api/game/{second['game_id']}/1/ready")
        self.clock.return_value += 61
        board = self.get(aru, f"/api/class/{code}")
        self.assertEqual(board["players"][1]["scores"], [0])
        self.assertFalse(board["teacher"])
        self.post(dias, f"/api/game/{second['game_id']}/1/next")
        second = self.post(dias, "/api/game", dict(mode="class", room=code))

        # Everyone has answered round 1, so Aru, who was waiting, moves on to round 2 as well.
        self.assertTrue(first["sync"]["waiting"])
        first = self.get(aru, "/api/game")
        self.assertEqual((first["status"], first["round"]), ("loading", 2))

        # A late student joins while the lesson is running. The teacher removes a third one.
        self.post(late, f"/api/class/{code}/join", dict(name="Кеш келген"))
        extra = self.other()
        removed = self.post(extra, f"/api/class/{code}/join", dict(name="Артық"))["me"]
        board = self.post(teacher, f"/api/classes/{code}/players/{removed}/remove")
        self.assertEqual(len(board["players"]), 3)
        self.post(extra, "/api/game", dict(mode="class", room=code), status=410)

        # Round 2: both answer, then both move on together.
        first = self.play_round(aru, first)
        second = self.play_round(dias, second, exact=False)
        first = self.get(aru, "/api/game")
        self.assertEqual(first["round"], 3)

        # Dias leaves for good after round 2; Aru finishes the last rounds through the timeout escape.
        for _ in range(2):
            first = self.play_round(aru, first)
            self.assertTrue(first["sync"]["waiting"])
            self.clock.return_value += 60 + classes.REVEAL_GRACE
            first = self.get(aru, "/api/game")
        first = self.play_round(aru, first)
        self.assertEqual(first["status"], "game_summary")
        board = self.post(teacher, f"/api/classes/{code}/finish")
        self.assertEqual(board["status"], "finished")
        totals = [p["total"] for p in board["players"]]
        self.assertEqual(totals[0], 25000)
        self.assertEqual(totals, sorted(totals, reverse=True))
        self.assertEqual([p["rank"] for p in board["players"]][-1], 3)

        # After the finish every lesson game stops, the rating is frozen and nobody new joins or starts.
        self.post(dias, f"/api/game/{second['game_id']}/{second['round']}/ready", status=410)
        self.post(dias, f"/api/game/{second['game_id']}/{second['round']}/next", status=410)
        self.assertIsNone(self.get(dias, "/api/game"))
        self.assertIsNone(self.get(aru, "/api/game"))
        self.clock.return_value += 1000
        self.assertEqual(self.get(teacher, f"/api/class/{code}")["players"], board["players"])
        self.post(late, "/api/game", dict(mode="class", room=code), status=409)
        self.post(self.other(), f"/api/class/{code}/join", dict(name="Жаңа"), status=409)
        self.post(dias, "/api/game", dict(mode="class", room=code), status=409)
        # Students keep playing ordinary games.
        self.assertEqual(self.post(dias, "/api/game", dict(mode="classic"))["mode"], "classic")
        self.post(teacher, f"/api/classes/{code}/players/{board['players'][0]['id']}/remove", status=409)
        self.assertEqual(self.get(aru, "/api/progress")["attempts"], 5)

    def test_picked_events_and_four_choices(self):
        teacher = self.teacher()
        ids = [c["canonical_event_id"] for c in self.get(teacher, "/api/catalog")][:12]
        picked = [ids[4], ids[1], ids[7]]
        self.post(teacher, "/api/classes", dict(title="Тарих", events=picked, era="x"), status=422)
        self.post(teacher, "/api/classes", dict(title="Тарих", events=[ids[0], ids[0]]), status=422)
        self.post(teacher, "/api/classes", dict(title="Тарих", events=ids[:11]), status=422)
        self.post(teacher, "/api/classes", dict(title="Тарих", events=["жоқ"]), status=409)
        self.post(teacher, "/api/classes", dict(title="Тарих", answers="guess"), status=422)

        # The teacher's events are played in the chosen order, with four options each.
        room = self.post(teacher, "/api/classes", dict(title="Тарих", events=picked, answers="choices", rounds=10))
        code = room["code"]
        self.assertEqual((room["round_count"], room["picked"], room["answers"], room["filters"]), (3, True, "choices", {}))
        aru = self.other()
        self.assertEqual(self.post(aru, f"/api/class/{code}/join", dict(name="Ару"))["answers"], "choices")
        self.post(teacher, f"/api/classes/{code}/start")
        state = self.post(aru, "/api/game", dict(mode="class", room=code))
        played = []
        for number in range(1, 4):
            state = self.post(aru, f"/api/game/{state['game_id']}/{number}/ready")
            event = self.student_event(aru)
            played.append(event["canonical_event_id"])
            options = state["choices"]
            self.assertEqual((len(set(options["years"])), len({p["label"] for p in options["places"]})), (4, 4))
            self.assertIn(classes.answer_year(event), options["years"])
            right = next(p for p in options["places"] if p["label"] == event["location_label"])
            wrong = next(y for y in options["years"] if y != classes.answer_year(event))
            # Only the round's options are accepted.
            outside = max(options["years"]) + 1 if max(options["years"]) < 2000 else min(options["years"]) - 1
            self.post(aru, f"/api/game/{state['game_id']}/{number}/draft",
                      dict(revision=1, year=outside, point=None), status=409)
            self.post(aru, f"/api/game/{state['game_id']}/{number}/submit",
                      dict(year=classes.answer_year(event), point=dict(lat=1, lng=1)), status=409)
            year = classes.answer_year(event) if number < 3 else wrong
            result = self.post(aru, f"/api/game/{state['game_id']}/{number}/submit",
                               dict(year=year, point=dict(lat=right["lat"], lng=right["lng"])))["results"][-1]
            self.assertEqual(result["location_score"], 2500)
            self.assertEqual(result["time_score"] == 2500, number < 3)
            state = self.post(aru, f"/api/game/{state['game_id']}/{number}/next")
        self.assertEqual(played, picked)
        self.assertEqual(state["status"], "game_summary")

        # Lessons with filters and ordinary games keep the slider and the map.
        filtered = self.post(teacher, "/api/classes", dict(title="Тарих"))
        self.assertEqual((filtered["answers"], filtered["picked"], filtered["round_count"]), ("map", False, 5))
        self.assertNotIn("choices", self.post(aru, "/api/game", dict(mode="classic")))

    def test_avatars_are_unique_in_a_lesson(self):
        self.assertEqual(len(classes.AVATARS), 30)
        self.assertEqual(len(set(classes.AVATARS)), 30)
        # Every avatar the server accepts has a drawing in the app, and no more.
        drawings = (Path(__file__).parents[2] / "frontend/src/avatars.tsx").read_text(encoding="utf-8")
        self.assertEqual(re.findall(r"^  '([a-z-]+)': \{", drawings, re.M), list(classes.AVATARS))

        teacher = self.teacher()
        code = self.post(teacher, "/api/classes", dict(title="Тарих"))["code"]
        aru, dias, third, old = self.other(), self.other(), self.other(), self.other()
        self.assertEqual(self.get(aru, f"/api/class/{code}")["taken"], [])
        self.post(aru, f"/api/class/{code}/join", dict(name="Ару", avatar="жоқ"), status=422)
        state = self.post(aru, f"/api/class/{code}/join", dict(name="Ару", avatar="tomyris"))
        self.assertEqual(state["players"][0]["avatar"], "tomyris")
        self.assertEqual(self.get(dias, f"/api/class/{code}")["taken"], ["tomyris"])
        self.post(dias, f"/api/class/{code}/join", dict(name="Диас", avatar="tomyris"), status=409)
        dias_id = self.post(dias, f"/api/class/{code}/join", dict(name="Диас", avatar="batyr"))["me"]
        # Joining without an avatar still works, as before.
        self.assertIsNone(self.post(old, f"/api/class/{code}/join", dict(name="Ескі"))["players"][-1]["avatar"])
        board = self.get(teacher, f"/api/class/{code}")
        self.assertEqual([p["avatar"] for p in board["players"]], ["tomyris", "batyr", None])
        self.assertEqual(board["taken"], ["tomyris", "batyr"])

        # A removed student's avatar becomes free again.
        self.post(teacher, f"/api/classes/{code}/players/{dias_id}/remove")
        self.post(third, f"/api/class/{code}/join", dict(name="Үшінші", avatar="batyr"))
        self.post(teacher, f"/api/classes/{code}/start")
        final = self.post(teacher, f"/api/classes/{code}/finish")
        self.assertEqual([p["avatar"] for p in final["players"]], ["tomyris", None, "batyr"])
        self.assertEqual(final["taken"], [])

    def test_removed_student_leaves_the_game(self):
        teacher = self.teacher()
        code = self.post(teacher, "/api/classes", dict(title="Тарих", seconds=60))["code"]
        aru, kicked = self.other(), self.other()
        self.post(aru, f"/api/class/{code}/join", dict(name="Ару"))
        player = self.post(kicked, f"/api/class/{code}/join", dict(name="Шығарылған"))["me"]
        self.post(teacher, f"/api/classes/{code}/start")
        first = self.post(aru, "/api/game", dict(mode="class", room=code))
        state = self.post(kicked, "/api/game", dict(mode="class", room=code))
        state = self.post(kicked, f"/api/game/{state['game_id']}/1/ready")

        # The teacher removes a student in the middle of a round.
        board = self.post(teacher, f"/api/classes/{code}/players/{player}/remove")
        self.assertEqual([p["name"] for p in board["players"]], ["Ару"])
        self.assertEqual(board["count"], 1)
        event = self.student_event(kicked)
        answer = dict(year=event["year_start"], point=dict(lat=event["latitude"], lng=event["longitude"]))
        self.post(kicked, f"/api/game/{state['game_id']}/1/submit", answer, status=410)
        self.post(kicked, f"/api/game/{state['game_id']}/1/draft", dict(revision=1, year=1, point=None), status=410)
        self.assertIsNone(self.get(kicked, "/api/game"))
        self.post(kicked, "/api/game", dict(mode="class", room=code), status=410)
        seen = self.get(kicked, f"/api/class/{code}")
        self.assertTrue(seen["removed"])
        self.assertEqual((seen["players"], seen["count"]), ([], 1))

        # The same browser cannot come back, but the name is free for someone else.
        self.post(kicked, f"/api/class/{code}/join", dict(name="Басқа ат"), status=409)
        self.post(self.other(), f"/api/class/{code}/join", dict(name="Шығарылған"))
        self.assertEqual(self.get(teacher, "/api/classes")[0]["count"], 2)

        # The removed student no longer counts for the round reveal or the rating.
        self.play_round(aru, first)
        state = self.get(aru, f"/api/class/{code}")
        self.assertEqual((state["active"], state["revealed"]), (1, 1))
        self.assertNotIn("Шығарылған", [p["name"] for p in state["players"] if p["total"]])
        final = self.post(teacher, f"/api/classes/{code}/finish")
        self.assertEqual(sorted(p["name"] for p in final["players"]), ["Ару", "Шығарылған"])
        self.assertTrue(all(p["id"] != player for p in final["players"]))

        # The student still plays ordinary games.
        self.assertEqual(self.post(kicked, "/api/game", dict(mode="classic"))["mode"], "classic")

    def test_round_rating_opens_after_everyone_answers(self):
        teacher = self.teacher()
        code = self.post(teacher, "/api/classes", dict(title="Тарих", seconds=60))["code"]
        aru, dias, idle = self.other(), self.other(), self.other()
        for client, name in ((aru, "Ару"), (dias, "Диас"), (idle, "Келмеген")):
            self.post(client, f"/api/class/{code}/join", dict(name=name))
        state = self.get(aru, f"/api/class/{code}")
        self.assertEqual((state["revealed"], state["answered"], state["active"]), (0, [0] * 5, 0))
        self.post(teacher, f"/api/classes/{code}/start")
        first = self.post(aru, "/api/game", dict(mode="class", room=code))
        second = self.post(dias, "/api/game", dict(mode="class", room=code))

        # A student who never started does not hold the rating back.
        first = self.play_round(aru, first)
        state = self.get(aru, f"/api/class/{code}")
        self.assertEqual((state["revealed"], state["answered"][:2], state["active"]), (0, [1, 0], 2))
        second = self.play_round(dias, second, exact=False)
        state = self.get(dias, f"/api/class/{code}")
        self.assertEqual((state["revealed"], state["answered"][:2]), (1, [2, 0]))

        # Everyone answered round 1, so Aru, who was waiting, now moves on to round 2.
        self.assertTrue(first["sync"]["waiting"])
        first = self.get(aru, "/api/game")
        self.assertEqual((first["status"], first["round"]), ("loading", 2))
        # Dias stops after round 1. Round 2 opens a round and the grace period after Aru's answer.
        first = self.play_round(aru, first)
        self.assertEqual(self.get(teacher, f"/api/class/{code}")["revealed"], 1)
        self.clock.return_value += 60 + classes.REVEAL_GRACE - 1
        self.assertEqual(self.get(aru, f"/api/class/{code}")["revealed"], 1)
        self.clock.return_value += 1
        self.assertEqual(self.get(aru, f"/api/class/{code}")["revealed"], 2)
        # Round 3 has no answer yet, so it stays closed however long it waits.
        self.clock.return_value += 1000
        self.assertEqual(self.get(aru, f"/api/class/{code}")["revealed"], 2)
        self.assertEqual(self.post(teacher, f"/api/classes/{code}/finish")["revealed"], 5)

    def test_limit_and_duels_unchanged(self):
        teacher = self.teacher()
        code = self.post(teacher, "/api/classes", dict(title="Тарих", rounds=10))["code"]
        with patch.object(classes, "LIMIT", 2):
            self.post(self.other(), f"/api/class/{code}/join", dict(name="Бір"))
            self.post(self.other(), f"/api/class/{code}/join", dict(name="Екі"))
            self.post(self.other(), f"/api/class/{code}/join", dict(name="Үш"), status=409)
        self.assertEqual(self.get(teacher, f"/api/class/{code}")["round_count"], 10)
        # A teacher still plays every ordinary mode, including a classic game.
        self.assertEqual(self.post(teacher, "/api/game")["mode"], "classic")
        self.assertEqual(self.post(teacher, "/api/duel")["status"], "waiting")

    def active_event(self, client):
        """The current event of a player's active game, anonymous or logged in."""
        from backend import sessions
        with storage.transaction() as db:
            user = accounts.current(db, client.cookies.get(main.LOGIN), 1000)
            profile = user["profile"] if user else main.digest(client.cookies[main.COOKIE])
            return game.current(sessions.active(db, profile)[1])

    def assert_hidden(self, state, event, client):
        self.assertFalse(names(state, event))
        self.assertNotIn("/assets/web/", str(dict(state, results=None)))
        image = client.get(state["asset"]["panorama_desktop"])
        self.assertEqual((image.status_code, image.headers["content-type"]), (200, "image/webp"))

    def test_lesson_and_duel_rounds_hide_the_answer(self):
        teacher = self.teacher()
        ids = [c["canonical_event_id"] for c in self.get(teacher, "/api/catalog")][:2]
        for body in (dict(title="Тарих"), dict(title="Тарих", events=ids, answers="choices")):
            code = self.post(teacher, "/api/classes", body)["code"]
            aru, visitor = self.other(), self.other()
            self.post(aru, f"/api/class/{code}/join", dict(name="Ару"))
            self.post(teacher, f"/api/classes/{code}/start")
            state = self.post(aru, "/api/game", dict(mode="class", room=code))
            event = self.active_event(aru)
            self.assert_hidden(state, event, aru)
            self.assert_hidden(self.post(aru, f"/api/game/{state['game_id']}/1/ready"), event, aru)
            # Classmates, visitors and the student's own progress do not name an unanswered event.
            for view in (self.get(aru, f"/api/class/{code}"), self.get(visitor, f"/api/class/{code}"),
                         self.get(aru, "/api/progress")):
                self.assertFalse(names(view, event))

        host, guest = self.other(), self.other()
        for client, name in ((host, "Бірінші"), (guest, "Екінші")):
            self.post(client, "/api/auth/register", dict(name=name, email=f"{name}@duel.kz", password="secret1"))
        code = self.post(host, "/api/duel")["code"]
        self.post(guest, f"/api/duel/{code}/join")
        state = self.post(host, "/api/game", dict(mode="duel", room=code))
        event = self.active_event(host)
        self.assert_hidden(state, event, host)
        self.assertEqual(guest.get(state["asset"]["panorama_desktop"]).status_code, 404)
        for view in (self.get(guest, f"/api/duel/{code}"), self.get(host, f"/api/duel/{code}")):
            self.assertFalse(names(view, event))

    def test_report_and_excel(self):
        teacher = self.teacher("Сабақ мұғалімі")
        code = self.post(teacher, "/api/classes", dict(title="7-сынып тарихы", rounds=5, seconds=60))["code"]
        aru, dias, kicked, late = self.other(), self.other(), self.other(), self.other()
        self.post(aru, f"/api/class/{code}/join", dict(name="Ару", avatar="ukili"))
        self.post(dias, f"/api/class/{code}/join", dict(name="Диас"))
        player = self.post(kicked, f"/api/class/{code}/join", dict(name="Шығарылған"))["me"]
        self.post(late, f"/api/class/{code}/join", dict(name="Кешіккен"))

        # Before the start, everyone is listed with no answers.
        report = self.get(teacher, f"/api/classes/{code}/report")
        self.assertEqual(report["summary"]["students"], 4)
        self.assertEqual(report["summary"]["played"], 0)
        self.assertTrue(all(r["answered"] == 0 for r in report["rounds"]))

        self.post(teacher, f"/api/classes/{code}/start")
        self.post(teacher, f"/api/classes/{code}/players/{player}/remove")
        state = self.post(aru, "/api/game", dict(mode="class", room=code))
        for _ in range(5):
            state = self.play_round(aru, state, exact=True)
        state = self.post(dias, "/api/game", dict(mode="class", room=code))
        state = self.play_round(dias, state, exact=False)
        state = self.play_round(dias, state, exact=True)

        report = self.get(teacher, f"/api/classes/{code}/report")
        self.assertEqual((report["title"], report["teacher_name"], report["round_count"]),
                         ("7-сынып тарихы", "Сабақ мұғалімі", 5))
        names = [s["name"] for s in report["students"]]
        self.assertEqual(names[:2], ["Ару", "Диас"])
        self.assertNotIn("Шығарылған", names)
        aru_stats, dias_stats = report["students"][:2]
        rating = self.get(teacher, f"/api/class/{code}")["players"]
        self.assertEqual([(p["name"], p["total"]) for p in rating], [(s["name"], s["total"]) for s in report["students"]])
        self.assertEqual((aru_stats["answered"], aru_stats["finished"], aru_stats["exact_years"]), (5, True, 5))
        self.assertEqual(aru_stats["percent"], round(100 * aru_stats["total"] / 25000))
        self.assertEqual(aru_stats["time_score"] + aru_stats["location_score"], aru_stats["total"])
        self.assertEqual(aru_stats["avatar"], "ukili")
        self.assertEqual((dias_stats["answered"], dias_stats["finished"]), (2, False))
        self.assertEqual(dias_stats["rounds"][0]["year_text"], "500 б.з.д.")
        self.assertGreater(dias_stats["rounds"][0]["year_error"], 0)
        self.assertEqual([r["round"] for r in dias_stats["rounds"]], [1, 2])
        self.assertEqual(report["students"][2]["answered"], 0)
        self.assertEqual([r["answered"] for r in report["rounds"]], [2, 2, 1, 1, 1])
        self.assertEqual(report["rounds"][0]["best"], ["Ару"])
        self.assertEqual(report["summary"]["played"], 2)
        self.assertEqual(report["summary"]["best"], ["Ару"])
        self.assertIsNone(report["finished_text"])

        # The Excel file has the summary, every answer and the rounds.
        result = teacher.get(f"/api/classes/{code}/report.xlsx")
        self.assertEqual(result.status_code, 200)
        self.assertIn("spreadsheetml", result.headers["content-type"])
        self.assertIn(f"QaidaQashan-{code}.xlsx", result.headers["content-disposition"])
        book = load_workbook(io.BytesIO(result.content))
        self.assertEqual(book.sheetnames, ["Қорытынды", "Оқушылар бойынша", "Раундтар бойынша"])
        cells = [c for row in book["Қорытынды"].iter_rows(values_only=True) for c in row if c is not None]
        self.assertIn("7-сынып тарихы", cells)
        self.assertIn("Ару", cells)
        self.assertNotIn("Шығарылған", cells)
        self.assertEqual(book["Оқушылар бойынша"].max_row, 1 + 5 + 2)
        self.assertEqual(book["Раундтар бойынша"].max_row, 1 + 5)

        # Only the lesson's teacher gets the results.
        other = self.teacher("Басқа мұғалім")
        self.get(other, f"/api/classes/{code}/report", status=404)
        self.assertEqual(other.get(f"/api/classes/{code}/report.xlsx").status_code, 404)
        self.get(aru, f"/api/classes/{code}/report", status=401)
        self.assertEqual(self.other().get(f"/api/classes/{code}/report.xlsx").status_code, 401)

        # After the finish the report matches the frozen rating.
        self.post(teacher, f"/api/classes/{code}/finish")
        final = self.get(teacher, f"/api/classes/{code}/report")
        self.assertEqual(final["status"], "finished")
        self.assertIsNotNone(final["finished_text"])
        self.assertEqual([(s["name"], s["total"]) for s in final["students"]],
                         [(s["name"], s["total"]) for s in report["students"]])

    def test_four_choice_years_end_at_the_current_year_of_the_daily_zone(self):
        # 31 December 2026 at 20:00 UTC is already 1 January 2027 in Qyzylorda.
        self.clock.return_value = datetime(2026, 12, 31, 20, tzinfo=timezone.utc).timestamp()
        self.enterContext(patch.object(main, "DAILY_ZONE", ZoneInfo("Asia/Qyzylorda")))
        options = self.enterContext(patch.object(classes, "year_options", wraps=classes.year_options))
        self.post(self.teacher(), "/api/classes", dict(title="Тарих", answers="choices"))
        self.assertEqual({call.args[2] for call in options.call_args_list}, {2027})
        # A recent event never gets a wrong option from the future.
        event = dict(year_start=2025, year_end=2025, accepted_years=[2025], date_kind="exact", time_scale_years=1)
        for seed in range(50):
            years = classes.year_options(event, random.Random(seed), 2026)
            self.assertEqual((len(set(years)), max(years) <= 2026, 2025 in years), (4, True, True))

    def test_four_choice_report_names_the_chosen_place(self):
        teacher = self.teacher()
        ids = [c["canonical_event_id"] for c in self.get(teacher, "/api/catalog")][:2]
        code = self.post(teacher, "/api/classes", dict(title="Тарих", events=ids, answers="choices"))["code"]
        aru = self.other()
        self.post(aru, f"/api/class/{code}/join", dict(name="Ару"))
        self.post(teacher, f"/api/classes/{code}/start")
        state = self.post(aru, "/api/game", dict(mode="class", room=code))
        state = self.post(aru, f"/api/game/{state['game_id']}/1/ready")
        place = state["choices"]["places"][0]
        self.post(aru, f"/api/game/{state['game_id']}/1/submit",
                  dict(year=state["choices"]["years"][0], point=dict(lat=place["lat"], lng=place["lng"])))
        report = self.get(teacher, f"/api/classes/{code}/report")
        self.assertEqual(report["answers"], "choices")
        self.assertEqual(report["students"][0]["rounds"][0]["place"], place["label"])
        book = load_workbook(io.BytesIO(teacher.get(f"/api/classes/{code}/report.xlsx").content))
        self.assertEqual(book["Оқушылар бойынша"]["I1"].value, "Оқушы таңдаған орын")
        self.assertEqual(book["Оқушылар бойынша"]["I2"].value, place["label"])


if __name__ == "__main__":
    unittest.main()
