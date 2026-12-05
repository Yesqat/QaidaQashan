import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import catalog, main, ratelimit, storage


class RateLimitTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(storage, "DB_PATH", Path(directory) / "test.sqlite3"))
        self.enterContext(patch.object(catalog, "available", return_value=True))
        self.clock = self.enterContext(patch.object(main, "time", return_value=10_000))
        self.client = self.client_at("203.0.113.7")

    def client_at(self, ip):
        return self.enterContext(TestClient(main.app, client=(ip, 50000)))

    def register(self, client, name, role="player", email=None):
        return client.post("/api/auth/register", json=dict(
            name=name, email=email or f"user{abs(hash(name))}@school.kz", password="secret1", role=role))

    def login(self, client, email, password="wrong-1"):
        return client.post("/api/auth/login", json=dict(email=email, password=password))

    def assert_limited(self, response):
        self.assertEqual(response.status_code, 429, response.text)
        self.assertIn("Әрекет тым жиі қайталанды", response.json()["detail"])
        self.assertGreater(int(response.headers["retry-after"]), 0)

    def test_login_is_limited_per_account_and_per_address(self):
        self.assertEqual(self.register(self.client_at("198.51.100.1"), "Айгерім", email="aigerim@school.kz").status_code, 200)
        for _ in range(ratelimit.LOGIN_ACCOUNT[0]):
            self.assertEqual(self.login(self.client, "aigerim@school.kz").status_code, 401)
        # Even the right password waits, and the e-mail is matched without case.
        self.assert_limited(self.login(self.client, " AIGERIM@school.kz", "secret1"))
        # Another address may still sign in to that account.
        self.assertEqual(self.login(self.client_at("198.51.100.2"), "aigerim@school.kz", "secret1").status_code, 200)
        self.clock.return_value += ratelimit.LOGIN_ACCOUNT[1]
        self.assertEqual(self.login(self.client, "aigerim@school.kz", "secret1").status_code, 200)

        # One address trying many accounts.
        self.clock.return_value += ratelimit.LOGIN_IP[1]
        for n in range(ratelimit.LOGIN_IP[0]):
            self.assertEqual(self.login(self.client, f"user{n}@school.kz").status_code, 401)
        self.assert_limited(self.login(self.client, "other@school.kz"))

    def test_registration_is_limited_per_address(self):
        for n in range(ratelimit.REGISTER_IP[0]):
            self.assertEqual(self.register(self.client, f"Оқушы{'а' * (n + 1)}").status_code, 200)
        self.assert_limited(self.register(self.client, "Тағыбір"))
        self.assertEqual(self.register(self.client_at("198.51.100.9"), "Басқамекен").status_code, 200)
        self.clock.return_value += ratelimit.REGISTER_IP[1]
        self.assertEqual(self.register(self.client, "Тағыбір").status_code, 200)

    def test_a_class_behind_one_address_joins_together(self):
        teacher = self.client_at("198.51.100.20")
        self.assertEqual(self.register(teacher, "Мұғалім", "teacher").status_code, 200)
        codes = [teacher.post("/api/classes", json=dict(title=f"{n}-сынып")).json()["code"] for n in (7, 8)]
        school = "192.0.2.50"

        def join(args):
            code, n = args
            student = TestClient(main.app, client=(school, 50000 + n))
            with student:
                return student.post(f"/api/class/{code}/join", json=dict(name=f"Оқушы {n}")).status_code

        # Two classes of 20 in the same school join at the same moment.
        with ThreadPoolExecutor(8) as pool:
            results = list(pool.map(join, [(code, n) for code in codes for n in range(1, 21)]))
        self.assertEqual(results, [200] * 40)
        for code in codes:
            self.assertEqual(teacher.get(f"/api/class/{code}").json()["count"], 20)

        # Guessing codes from one address is stopped.
        guesser = self.client_at("192.0.2.99")
        for _ in range(ratelimit.LESSON_JOIN[0]):
            self.assertEqual(guesser.post("/api/class/ZZZZZZ/join", json=dict(name="Бөтен")).status_code, 404)
        self.assert_limited(guesser.post("/api/class/ZZZZZZ/join", json=dict(name="Бөтен")))
        for _ in range(ratelimit.DUEL_JOIN[0]):
            self.assertEqual(guesser.post("/api/duel/ZZZZZZ/join").status_code, 401)
        self.assert_limited(guesser.post("/api/duel/ZZZZZZ/join"))

    def test_opening_rooms_is_limited(self):
        teacher = self.client_at("198.51.100.30")
        self.assertEqual(self.register(teacher, "Мұғалім", "teacher").status_code, 200)
        for n in range(ratelimit.ROOMS_IP[0] // 2):
            self.assertEqual(teacher.post("/api/classes", json=dict(title=f"Сабақ {n}")).status_code, 200)
            self.assertEqual(teacher.post("/api/duel").status_code, 200)
        self.assert_limited(teacher.post("/api/classes", json=dict(title="Артық")))
        self.assert_limited(teacher.post("/api/duel"))
        self.clock.return_value += ratelimit.ROOMS_IP[1]
        self.assertEqual(teacher.post("/api/duel").status_code, 200)

    def test_old_windows_are_purged(self):
        self.login(self.client, "a@school.kz")
        started = 10_000 // 600 * 600
        with storage.transaction(write=True) as db:
            ratelimit.purge(db, started + ratelimit.KEEP_SECONDS)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM rate_limits").fetchone()[0], 2)
            ratelimit.purge(db, started + ratelimit.KEEP_SECONDS + 1)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM rate_limits").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
