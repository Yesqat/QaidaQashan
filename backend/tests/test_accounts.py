import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import accounts, catalog, game, main, sessions, storage


class AccountsTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(storage, "DB_PATH", Path(directory) / "test.sqlite3"))
        self.enterContext(patch.object(main, "ROUND_SECONDS", 120))
        self.enterContext(patch.object(catalog, "available", return_value=True))
        self.clock = self.enterContext(patch.object(main, "time", return_value=1000))
        self.client = self.enterContext(TestClient(main.app))

    def other(self):
        return self.enterContext(TestClient(main.app))

    def register(self, client, name, password="secret1"):
        result = client.post("/api/auth/register",
                             json=dict(name=name, email=name + "@example.com", password=password))
        self.assertEqual(result.status_code, 200, result.text)
        return result.json()

    def data(self, name):
        with storage.transaction() as db:
            profile = db.execute("SELECT profile FROM users WHERE name=?", (name,)).fetchone()[0]
            return sessions.active(db, profile)[1]

    def post(self, client, path, payload=None, status=200):
        result = client.post(path, json=payload)
        self.assertEqual(result.status_code, status, result.text)
        return result.json()

    def play_round(self, client, name, state, exact=True):
        state = self.post(client, f"/api/game/{state['game_id']}/{state['round']}/ready")
        event = game.current(self.data(name))
        answer = dict(year=event["year_start"], point=dict(lat=event["latitude"], lng=event["longitude"]))
        if not exact:
            # 500 BC, stored as the astronomical year -499.
            answer["year"] = -499
        state = self.post(client, f"/api/game/{state['game_id']}/{state['round']}/submit", answer)
        return self.post(client, f"/api/game/{state['game_id']}/{state['round']}/next")

    def test_register_keeps_anonymous_history_and_login_moves_it(self):
        state = self.post(self.client, "/api/game")
        state = self.post(self.client, f"/api/game/{state['game_id']}/1/ready")
        state = self.post(self.client, f"/api/game/{state['game_id']}/1/submit",
                          dict(year=1900, point=dict(lat=45.0, lng=70.0)))
        self.assertIsNone(self.client.get("/api/me").json())
        result = self.client.post("/api/auth/register", json=dict(
            name="  Айгерім   Сәрсен ", email=" Aigerim@Example.KZ ", password="secret1"))
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json()["name"], "Айгерім Сәрсен")
        cookies = result.headers.get_list("set-cookie")
        self.assertTrue(any(c.startswith(main.LOGIN + "=") and "HttpOnly" in c for c in cookies))
        self.assertNotIn(main.COOKIE, self.client.cookies)
        self.assertEqual(self.client.get("/api/me").json()["name"], "Айгерім Сәрсен")
        self.assertEqual(self.client.get("/api/progress").json()["attempts"], 1)
        self.assertEqual(self.client.get("/api/game").json()["game_id"], state["game_id"])

        for name, email, password in (("Басқа", "aigerim@example.kz", "another1"), ("А", "a@b.kz", "secret1"),
                                      ("Бекзат", "bekzat@b.kz", "12345"), ("Бекзат", "not-an-email", "secret1"),
                                      ("123", "num@b.kz", "secret1")):
            # One attempt an hour stays under the registration limit, which has its own test.
            self.clock.return_value += 3600
            response = self.client.post("/api/auth/register", json=dict(name=name, email=email, password=password))
            self.assertEqual(response.status_code, 409, email)
            self.assertIn("detail", response.json())
        self.post(self.client, "/api/auth/register", dict(name="Айгерім", password="secret1"), status=422)

        self.post(self.client, "/api/auth/logout")
        self.assertIsNone(self.client.get("/api/me").json())
        self.assertEqual(self.client.get("/api/progress").json()["attempts"], 0)
        self.assertIsNone(self.client.get("/api/game").json())

        phone = self.other()
        self.post(phone, "/api/auth/login", dict(email="aigerim@example.kz", password="wrong-1"), status=401)
        self.post(phone, "/api/auth/login", dict(email="AIGERIM@example.kz", password="secret1"))
        self.assertEqual(phone.get("/api/progress").json()["attempts"], 1)
        self.assertEqual(phone.get("/api/game").json()["game_id"], state["game_id"])
        with storage.transaction() as db:
            stored = db.execute("SELECT password FROM users").fetchone()[0]
        self.assertTrue(stored.startswith("scrypt$") and "secret1" not in stored)

    def test_legacy_username_still_logs_in(self):
        with storage.transaction(write=True) as db:
            db.execute("INSERT INTO users(handle,name,password,profile,created) VALUES (?,?,?,?,?)",
                       ("асан", "Асан", accounts.hash_password("secret1"), "legacy-profile", 1))
        self.post(self.client, "/api/auth/login", dict(email="Асан", password="wrong-1"), status=401)
        self.assertEqual(self.post(self.client, "/api/auth/login", dict(email="АСАН", password="secret1"))["name"], "Асан")

    def test_google_sign_in(self):
        # The server's own GOOGLE_CLIENT_ID must not leak into this test.
        self.enterContext(patch.object(main, "GOOGLE_CLIENT_ID", ""))
        self.post(self.client, "/api/auth/google", dict(credential="token"), status=404)
        self.assertIsNone(self.client.get("/api/info").json()["google_client_id"])
        self.enterContext(patch.object(main, "GOOGLE_CLIENT_ID", "client.apps.googleusercontent.com"))
        self.assertEqual(self.client.get("/api/info").json()["google_client_id"], "client.apps.googleusercontent.com")
        claims = dict(sub="g-1", email="Dana@Gmail.com", email_verified="true", name="Дана Әли",
                      aud="client.apps.googleusercontent.com", iss="https://accounts.google.com", exp="9999999999")
        with patch.object(accounts.urllib.request, "urlopen", side_effect=accounts.urllib.error.URLError("offline")):
            self.post(self.client, "/api/auth/google", dict(credential="token"), status=401)
        verify = self.enterContext(patch.object(accounts, "google_claims", return_value=claims))

        # Anonymous progress moves into the new Google account.
        state = self.post(self.client, "/api/game")
        self.assertEqual(self.post(self.client, "/api/auth/google", dict(credential="token"))["name"], "Дана Әли")
        verify.assert_called_with("token", "client.apps.googleusercontent.com", 1000)
        self.assertNotIn(main.COOKIE, self.client.cookies)
        self.assertEqual(self.client.get("/api/game").json()["game_id"], state["game_id"])
        # Without a password it signs in only with Google. Signing in again finds the same account.
        self.post(self.other(), "/api/auth/login", dict(email="dana@gmail.com", password="anything"), status=401)
        laptop = self.other()
        self.post(laptop, "/api/auth/google", dict(credential="token"))
        self.assertEqual(laptop.get("/api/game").json()["game_id"], state["game_id"])
        self.post(self.other(), "/api/auth/register",
                  dict(name="Дана", email="dana@gmail.com", password="secret1"), status=409)

        # A verified Google e-mail links to an existing e-mail account instead of creating another.
        self.register(self.other(), "bota")
        verify.return_value = dict(claims, sub="g-2", email="bota@example.com", name="Бота Google")
        self.assertEqual(self.post(self.other(), "/api/auth/google", dict(credential="token"))["name"], "bota")
        with storage.transaction() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM users").fetchone()[0], 2)

    def test_duel_room(self):
        anonymous = self.client
        self.post(anonymous, "/api/duel", status=401)
        self.post(anonymous, "/api/game", dict(mode="duel"), status=422)
        self.post(anonymous, "/api/game", dict(mode="classic", room="ABCDEF"), status=422)

        host, guest, third = self.other(), self.other(), self.other()
        self.register(host, "host")
        self.register(guest, "guest")
        self.register(third, "third")
        room = self.post(host, "/api/duel")
        code = room["code"]
        self.assertEqual((room["status"], len(room["players"]), len(code)), ("waiting", 1, 6))
        self.post(anonymous, "/api/game", dict(mode="duel", room=code), status=401)
        self.post(host, "/api/game", dict(mode="duel", room=code), status=409)
        self.post(host, "/api/game", dict(mode="duel", room=code, topic="x"), status=422)

        room = self.post(guest, f"/api/duel/{code.lower()}/join")
        self.assertEqual(room["status"], "playing")
        self.assertEqual([p["me"] for p in room["players"]], [False, True])
        self.post(guest, f"/api/duel/{code}/join")  # Joining again is harmless.
        self.post(third, f"/api/duel/{code}/join", status=409)
        self.assertEqual(third.get(f"/api/duel/{code}").status_code, 404)
        self.post(third, "/api/game", dict(mode="duel", room=code), status=404)

        first = self.post(host, "/api/game", dict(mode="duel", room=code))
        second = self.post(guest, "/api/game", dict(mode="duel", room=code))
        self.assertEqual((first["mode"], first["duel"], first["round_count"]), ("duel", code, 5))
        self.assertNotEqual(first["game_id"], second["game_id"])
        self.assertEqual(self.data("host")["events"], self.data("guest")["events"])
        self.assertNotIn("hints", first)

        first = self.play_round(host, "host", first)
        # The host answered round 1 and now waits on the result until the guest has answered too.
        self.assertTrue(first["sync"]["waiting"])
        view = host.get(f"/api/duel/{code}").json()
        self.assertEqual([p["scores"] for p in view["players"]], [[5000], []])
        self.assertNotIn("guess", str(view))

        # The guest lets round 1 time out. Their deadline is settled by the host's view.
        self.post(guest, f"/api/game/{second['game_id']}/1/ready")
        self.clock.return_value += 121
        view = host.get(f"/api/duel/{code}").json()
        self.assertEqual(view["players"][1]["scores"], [0])
        resumed = self.post(guest, "/api/game", dict(mode="duel", room=code))
        self.assertEqual((resumed["game_id"], resumed["status"]), (second["game_id"], "round_result"))
        # Both answered round 1 and both move on, so each advances to round 2 in step.
        second = self.post(guest, f"/api/game/{second['game_id']}/1/next")
        self.assertEqual((second["status"], second["round"]), ("loading", 2))
        first = host.get("/api/game").json()
        self.assertEqual((first["status"], first["round"]), ("loading", 2))

        # Rounds 2-5 are played in step: neither starts the next round before both have answered.
        for number in range(2, 6):
            first = self.play_round(host, "host", first)
            second = self.play_round(guest, "guest", second, exact=False)
            if number < 5:
                first = host.get("/api/game").json()
                second = guest.get("/api/game").json()
        self.assertEqual(first["status"], "game_summary")
        view = guest.get(f"/api/duel/{code}").json()
        self.assertEqual(view["status"], "finished")
        host_total, guest_total = (p["total"] for p in view["players"])
        self.assertEqual(host_total, 25000)
        self.assertLess(guest_total, host_total)
        self.assertEqual(host.get("/api/progress").json()["attempts"], 5)

        late = self.post(third, "/api/duel")
        self.clock.return_value += 3601
        self.post(guest, f"/api/duel/{late['code']}/join", status=404)


if __name__ == "__main__":
    unittest.main()
