import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import accounts, catalog, game, mail, main, ratelimit, sessions, storage

CLIENT_ID = "client.apps.googleusercontent.com"


class LifecycleTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(storage, "DB_PATH", Path(directory) / "test.sqlite3"))
        self.enterContext(patch.object(main, "ROUND_SECONDS", 120))
        self.enterContext(patch.object(main, "GOOGLE_CLIENT_ID", ""))
        self.enterContext(patch.object(main, "PUBLIC_URL", ""))
        self.enterContext(patch.object(mail, "ENABLED", False))
        self.enterContext(patch.object(catalog, "available", return_value=True))
        self.clock = self.enterContext(patch.object(main, "time", return_value=1000))
        self.client = self.other()

    def other(self, ip="203.0.113.7"):
        return self.enterContext(TestClient(main.app, client=(ip, 50000)))

    def post(self, client, path, payload=None, status=200):
        result = client.post(path, json=payload)
        self.assertEqual(result.status_code, status, result.text)
        return result.json()

    def get(self, client, path, status=200):
        result = client.get(path)
        self.assertEqual(result.status_code, status, result.text)
        return result.json()

    def register(self, client, name, email, role="player"):
        return self.post(client, "/api/auth/register", dict(name=name, email=email, password="secret1", role=role))

    def play_round(self, client, state):
        state = self.post(client, f"/api/game/{state['game_id']}/{state['round']}/ready")
        with storage.transaction() as db:
            event = game.current(sessions.active(db, main.profile_key(client, db, main.time()))[1])
        answer = dict(year=event["year_start"], point=dict(lat=event["latitude"], lng=event["longitude"]))
        self.post(client, f"/api/game/{state['game_id']}/{state['round']}/submit", answer)
        return self.post(client, f"/api/game/{state['game_id']}/{state['round']}/next")

    def rows(self, sql, *args):
        with storage.transaction() as db:
            return db.execute(sql, args).fetchall()

    def test_player_deletes_account(self):
        aru, phone = self.client, self.other()
        self.register(aru, "Ару", "aru@school.kz")
        self.post(phone, "/api/auth/login", dict(email="aru@school.kz", password="secret1"))
        self.assertTrue(self.get(aru, "/api/me")["has_password"])
        profile = self.rows("SELECT profile FROM users WHERE email='aru@school.kz'")[0][0]

        # A finished classic round, a two-player game and a lesson game.
        self.play_round(aru, self.post(aru, "/api/game", dict(mode="classic")))
        dias = self.other()
        self.register(dias, "Диас", "dias@school.kz")
        code = self.post(dias, "/api/duel")["code"]
        self.post(aru, f"/api/duel/{code}/join")
        self.play_round(aru, self.post(aru, "/api/game", dict(mode="duel", room=code)))
        waiting = self.post(aru, "/api/duel")["code"]
        teacher = self.other()
        self.register(teacher, "Мұғалім", "teacher@school.kz", role="teacher")
        lesson = self.post(teacher, "/api/classes", dict(title="Тарих"))["code"]
        self.post(aru, f"/api/class/{lesson}/join", dict(name="Ару С."))
        self.post(teacher, f"/api/classes/{lesson}/start")
        self.play_round(aru, self.post(aru, "/api/game", dict(mode="class", room=lesson)))
        report = self.get(teacher, f"/api/classes/{lesson}/report")
        duel = self.get(dias, f"/api/duel/{code}")
        self.assertEqual(len(self.rows("SELECT * FROM attempts WHERE profile=?", profile)), 3)

        # Signed out, a wrong password or a Google token for a password account do nothing.
        self.post(self.other(), "/api/account/delete", dict(password="secret1"), status=401)
        self.assertEqual(self.post(aru, "/api/account/delete", dict(password="wrong-1"), status=403)["detail"],
                         "Құпиясөз қате.")
        self.post(aru, "/api/account/delete", dict(), status=403)
        self.post(aru, "/api/account/delete", dict(credential="token"), status=403)
        self.assertEqual(self.get(phone, "/api/me")["name"], "Ару")

        self.assertIsNone(self.post(aru, "/api/account/delete", dict(password="secret1")))
        self.assertNotIn(main.LOGIN, aru.cookies)
        # Signed out on every device. The e-mail and name are gone and the e-mail is free again.
        self.assertIsNone(self.get(phone, "/api/me"))
        self.post(self.other(), "/api/auth/login", dict(email="aru@school.kz", password="secret1"), status=401)
        self.assertEqual(self.rows("SELECT name,email,google,password FROM users WHERE profile=?", profile),
                         [(accounts.DELETED_NAME, None, None, "")])
        self.assertEqual(self.rows("SELECT * FROM logins l JOIN users u ON u.id=l.user WHERE u.profile=?", profile), [])
        self.assertEqual(self.rows("SELECT * FROM profiles WHERE token_hash=?", profile), [])
        self.assertEqual(self.rows("SELECT code FROM rooms WHERE code=?", waiting), [])
        # Only the shared games and their answers remain, under a key no account or browser holds.
        self.assertEqual(sorted(k for (k,) in self.rows("SELECT daily_key FROM games WHERE profile=?", profile)),
                         [f"class:{lesson}", f"duel:{code}"])
        self.assertEqual(len(self.rows("SELECT * FROM attempts WHERE profile=?", profile)), 2)
        self.register(self.other(), "Ару", "aru@school.kz")

        # The teacher's report and the other player's room still show the same results.
        self.assertEqual(self.get(teacher, f"/api/classes/{lesson}/report")["students"], report["students"])
        after = self.get(dias, f"/api/duel/{code}")
        self.assertEqual([p["total"] for p in after["players"]], [p["total"] for p in duel["players"]])
        self.assertEqual([p["name"] for p in after["players"]], ["Диас", accounts.DELETED_NAME])
        self.assertIsNone(self.get(aru, "/api/me"))
        self.assertEqual(self.get(aru, "/api/progress")["played_count"], 0)

    def test_google_account_confirms_with_a_fresh_sign_in(self):
        self.enterContext(patch.object(main, "GOOGLE_CLIENT_ID", CLIENT_ID))
        claims = dict(sub="g-1", email="dana@gmail.com", email_verified="true", name="Дана",
                      aud=CLIENT_ID, iss="https://accounts.google.com", exp="9999999999", iat="1000")
        verify = self.enterContext(patch.object(accounts, "google_claims", return_value=claims))
        self.post(self.client, "/api/auth/google", dict(credential="token"))
        self.assertFalse(self.get(self.client, "/api/me")["has_password"])
        self.post(self.client, "/api/account/delete", dict(password="anything"), status=403)

        # A sign-in older than ten minutes, or to another Google account, is not enough.
        self.clock.return_value += accounts.GOOGLE_FRESH_SECONDS + 1
        self.post(self.client, "/api/account/delete", dict(credential="token"), status=403)
        verify.return_value = dict(claims, sub="g-2", iat=str(self.clock.return_value))
        self.post(self.client, "/api/account/delete", dict(credential="token"), status=403)
        verify.side_effect = accounts.AccountError("Google арқылы кіру расталмады. Қайта көріңіз.")
        self.post(self.client, "/api/account/delete", dict(credential="token"), status=403)
        verify.side_effect = None
        verify.return_value = dict(claims, iat=str(self.clock.return_value - 30))
        self.assertIsNone(self.post(self.client, "/api/account/delete", dict(credential="token")))
        verify.assert_called_with("token", CLIENT_ID, self.clock.return_value)
        self.assertEqual(self.rows("SELECT COUNT(*) FROM users WHERE google IS NOT NULL"), [(0,)])
        # Signing in with the same Google account later opens a new, empty account.
        self.assertEqual(self.post(self.other(), "/api/auth/google", dict(credential="token"))["name"], "Дана")

    def test_teacher_deletes_account_with_lessons(self):
        teacher, other = self.client, self.other()
        self.register(teacher, "Мұғалім", "teacher@school.kz", role="teacher")
        self.register(other, "Басқа мұғалім", "other@school.kz", role="teacher")
        finished = self.post(teacher, "/api/classes", dict(title="Аяқталған"))["code"]
        waiting = self.post(teacher, "/api/classes", dict(title="Күтіп тұр"))["code"]
        kept = self.post(other, "/api/classes", dict(title="Басқа сабақ"))["code"]
        aru, dias = self.other(), self.other()
        self.post(aru, f"/api/class/{finished}/join", dict(name="Ару"))
        self.post(aru, f"/api/class/{kept}/join", dict(name="Ару"))
        self.post(dias, f"/api/class/{waiting}/join", dict(name="Диас"))
        self.post(teacher, f"/api/classes/{finished}/start")
        self.post(other, f"/api/classes/{kept}/start")
        aru_profile = main.digest(aru.cookies[main.COOKIE])
        self.play_round(aru, self.post(aru, "/api/game", dict(mode="class", room=kept)))
        self.play_round(aru, self.post(aru, "/api/game", dict(mode="class", room=finished)))
        kept_report = self.get(other, f"/api/classes/{kept}/report")

        # Not while students play: the teacher finishes the lesson first.
        result = self.post(teacher, "/api/account/delete", dict(password="secret1"), status=409)
        self.assertIn("сабақты аяқтаңыз", result["detail"])
        self.assertEqual(self.get(teacher, "/api/me")["role"], "teacher")
        self.post(teacher, "/api/account/delete", dict(password="wrong-1"), status=403)
        self.post(teacher, f"/api/classes/{finished}/finish")

        self.assertIsNone(self.post(teacher, "/api/account/delete", dict(password="secret1")))
        self.assertIsNone(self.get(teacher, "/api/me"))
        for code in (finished, waiting):
            self.get(aru, f"/api/class/{code}", status=404)
            self.assertEqual(self.rows("SELECT COUNT(*) FROM class_players WHERE class=?", code), [(0,)])
            self.assertEqual(self.rows("SELECT COUNT(*) FROM games WHERE daily_key=?", f"class:{code}"), [(0,)])
        self.assertEqual(self.rows("SELECT COUNT(*) FROM classes"), [(1,)])
        self.assertEqual(self.rows("SELECT name,email FROM users WHERE id=?", 1), [(accounts.DELETED_NAME, None)])
        # Students keep their progress, and another teacher's lesson is untouched.
        self.assertEqual(len(self.rows("SELECT * FROM attempts WHERE profile=?", aru_profile)), 2)
        self.assertEqual(self.get(aru, "/api/progress")["played_count"], 2)
        self.assertEqual(self.get(other, f"/api/classes/{kept}/report"), kept_report)
        # The student whose active game was in the deleted lesson can start a new game.
        self.assertIsNone(self.get(aru, "/api/game"))
        self.post(aru, "/api/game", dict(mode="classic"))
        self.register(self.other(), "Мұғалім", "teacher@school.kz", role="teacher")

    def test_password_reset_is_off_by_default(self):
        self.assertFalse(self.get(self.client, "/api/info")["password_reset"])
        self.post(self.client, "/api/auth/reset/request", dict(email="aru@school.kz"), status=404)
        self.post(self.client, "/api/auth/reset", dict(token="x", password="secret2"), status=404)
        # SMTP alone is not enough: the link needs the site's public address.
        self.enterContext(patch.object(mail, "ENABLED", True))
        self.assertFalse(self.get(self.client, "/api/info")["password_reset"])

    def test_password_reset(self):
        self.enterContext(patch.object(mail, "ENABLED", True))
        self.enterContext(patch.object(main, "PUBLIC_URL", "https://qaidaqashan.kz"))
        send = self.enterContext(patch.object(mail, "send"))
        self.assertTrue(self.get(self.client, "/api/info")["password_reset"])
        aru, phone = self.client, self.other()
        self.register(aru, "Ару", "aru@school.kz")
        self.post(phone, "/api/auth/login", dict(email="aru@school.kz", password="secret1"))

        # The reply is the same whether or not the address has an account.
        unknown = self.other().post("/api/auth/reset/request", json=dict(email="nobody@school.kz"))
        known = self.other().post("/api/auth/reset/request", json=dict(email=" ARU@school.kz"))
        self.assertEqual((unknown.status_code, unknown.content), (known.status_code, known.content))
        self.assertEqual(send.call_count, 1)
        to, subject, text = send.call_args.args
        self.assertEqual(to, "aru@school.kz")
        link = next(line for line in text.splitlines() if line.startswith("https://qaidaqashan.kz/#reset/"))
        token = link.rsplit("/", 1)[1]
        # Only a hash of the token is stored.
        self.assertEqual(self.rows("SELECT COUNT(*) FROM password_resets WHERE token_hash=?", token), [(0,)])
        self.assertEqual(self.rows("SELECT COUNT(*) FROM password_resets WHERE token_hash=?",
                                   accounts.digest(token)), [(1,)])

        self.post(aru, "/api/auth/reset", dict(token="wrong", password="secret2"), status=400)
        self.post(aru, "/api/auth/reset", dict(token=token, password="short"), status=400)
        self.assertIsNone(self.post(aru, "/api/auth/reset", dict(token=token, password="secret2")))
        # The link works once, and every session of the account is closed.
        self.post(aru, "/api/auth/reset", dict(token=token, password="secret3"), status=400)
        self.assertIsNone(self.get(phone, "/api/me"))
        self.assertIsNone(self.get(aru, "/api/me"))
        self.post(phone, "/api/auth/login", dict(email="aru@school.kz", password="secret1"), status=401)
        self.post(phone, "/api/auth/login", dict(email="aru@school.kz", password="secret2"))

        # A link expires after 30 minutes and is then purged.
        self.post(self.other(), "/api/auth/reset/request", dict(email="aru@school.kz"))
        token = send.call_args.args[2].split("#reset/")[1].split()[0]
        self.clock.return_value += accounts.RESET_SECONDS
        self.post(aru, "/api/auth/reset", dict(token=token, password="secret4"), status=400)
        self.other()
        self.assertEqual(self.rows("SELECT COUNT(*) FROM password_resets"), [(0,)])

    def test_failed_e_mail_does_not_change_the_reply(self):
        self.enterContext(patch.object(mail, "ENABLED", True))
        self.enterContext(patch.object(main, "PUBLIC_URL", "https://qaidaqashan.kz"))
        self.enterContext(patch.object(mail, "send", side_effect=OSError("connection refused")))
        self.register(self.client, "Ару", "aru@school.kz")
        with patch("builtins.print") as log:
            self.assertIsNone(self.post(self.other(), "/api/auth/reset/request", dict(email="aru@school.kz")))
        self.assertIn("connection refused", " ".join(map(str, log.call_args.args)))

    def test_reset_requests_are_limited_per_address_and_per_account(self):
        self.enterContext(patch.object(mail, "ENABLED", True))
        self.enterContext(patch.object(main, "PUBLIC_URL", "https://qaidaqashan.kz"))
        send = self.enterContext(patch.object(mail, "send"))
        self.register(self.client, "Ару", "aru@school.kz")
        for n in range(ratelimit.RESET_ACCOUNT[0]):
            self.post(self.other(f"198.51.100.{n}"), "/api/auth/reset/request", dict(email="aru@school.kz"))
        # From any address, the same account gets no more e-mails this hour.
        result = self.post(self.other("198.51.100.99"), "/api/auth/reset/request",
                           dict(email="Aru@school.kz"), status=429)
        self.assertIn("Әрекет тым жиі қайталанды", result["detail"])
        self.assertEqual(send.call_count, ratelimit.RESET_ACCOUNT[0])
        for n in range(ratelimit.RESET_IP[0]):
            self.post(self.client, "/api/auth/reset/request", dict(email=f"user{n}@school.kz"))
        self.post(self.client, "/api/auth/reset/request", dict(email="other@school.kz"), status=429)


class MailTest(unittest.TestCase):
    def test_send_uses_tls(self):
        settings = dict(HOST="smtp.example.kz", USER="game", PASSWORD="pass", SENDER="QaidaQashan <game@example.kz>")
        for port, kind in ((587, "SMTP"), (465, "SMTP_SSL")):
            with patch.multiple(mail, PORT=port, **settings), patch.object(mail.smtplib, kind) as smtp:
                mail.send("aru@school.kz", "Тақырып", "Мәтін")
                session = smtp.return_value
                self.assertEqual(session.starttls.called, port == 587)
                session.login.assert_called_once_with("game", "pass")
                message = session.send_message.call_args.args[0]
                self.assertEqual((message["To"], message["Subject"]), ("aru@school.kz", "Тақырып"))
                self.assertIn("Мәтін", message.get_content())


if __name__ == "__main__":
    unittest.main()
