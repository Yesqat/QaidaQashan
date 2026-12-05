import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import catalog, main, storage


class SecurityHeadersTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(storage, "DB_PATH", Path(directory) / "test.sqlite3"))
        self.enterContext(patch.object(catalog, "available", return_value=True))

    def test_headers_on_api_and_images(self):
        with TestClient(main.app) as client:
            for path in ("/api/info", "/assets/web/a1/preview.webp", "/api/nothing"):
                response = client.get(path)
                self.assertEqual(response.headers["x-content-type-options"], "nosniff", path)
                self.assertEqual(response.headers["x-frame-options"], "DENY")
                self.assertEqual(response.headers["referrer-policy"], "strict-origin-when-cross-origin")
                self.assertIn("camera=()", response.headers["permissions-policy"])
                # Report-only by default, so a missed source cannot break the game.
                self.assertIn("accounts.google.com/gsi/client", response.headers["content-security-policy-report-only"])
                self.assertNotIn("content-security-policy", response.headers)
                # Plain HTTP, as when playing locally: no HSTS.
                self.assertNotIn("strict-transport-security", response.headers)
            self.assertEqual(client.get("/api/info").headers["cache-control"], "no-store")
            self.assertEqual(client.get("/assets/web/a1/preview.webp").headers["cache-control"], "public, max-age=3600")
        with TestClient(main.app, base_url="https://qaidaqashan.test") as client:
            self.assertEqual(client.get("/api/info").headers["strict-transport-security"], "max-age=31536000")

    def test_policy_modes(self):
        with patch.object(main, "CSP_MODE", "enforce"), TestClient(main.app) as client:
            headers = client.get("/api/info").headers
            self.assertIn("frame-ancestors 'none'", headers["content-security-policy"])
            self.assertNotIn("content-security-policy-report-only", headers)
        with patch.object(main, "CSP_MODE", "off"), TestClient(main.app) as client:
            headers = client.get("/api/info").headers
            self.assertFalse({"content-security-policy", "content-security-policy-report-only"} & set(headers))
            self.assertEqual(headers["x-content-type-options"], "nosniff")


if __name__ == "__main__":
    unittest.main()
