import tempfile
import threading
import time
import unittest
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from backend import catalog, main, round_cache, storage

SOURCE = catalog.ASSETS / "a1" / "mobile.webp"


class RoundCacheTest(unittest.TestCase):
    def setUp(self):
        self.directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(storage, "DB_PATH", self.directory / "data" / "test.sqlite3"))

    def test_copy_is_a_clean_webp_of_the_same_size_with_other_bytes(self):
        copy = round_cache.copy(SOURCE)
        # The folder is created next to the database, outside assets/web.
        self.assertEqual(copy.parent, self.directory / "data" / "round-cache")
        data = copy.read_bytes()
        self.assertNotEqual(sha256(data).digest(), sha256(SOURCE.read_bytes()).digest())
        # A simple lossy WebP has no extended header, so it has no ICC, EXIF or XMP chunk.
        self.assertEqual((data[:4], data[8:16]), (b"RIFF", b"WEBPVP8 "))
        with Image.open(copy) as image, Image.open(SOURCE) as original:
            self.assertEqual((image.format, image.size, image.mode), ("WEBP", original.size, "RGB"))
        self.assertEqual([p.name for p in copy.parent.iterdir()], [copy.name])

    def test_another_server_cannot_repeat_the_copy(self):
        first = round_cache.copy(SOURCE).read_bytes()
        with patch.object(storage, "DB_PATH", self.directory / "other" / "test.sqlite3"):
            second = round_cache.copy(SOURCE).read_bytes()
        self.assertNotEqual(first, second)

    def test_copy_is_encoded_once_even_for_parallel_requests(self):
        create = round_cache._create

        def slow(*args):
            time.sleep(.3)
            create(*args)
        with patch.object(round_cache, "_create", side_effect=slow) as made:
            start = threading.Barrier(4)

            def request():
                start.wait()
                return round_cache.copy(SOURCE)
            threads, paths = [], []
            for _ in range(4):
                threads.append(threading.Thread(target=lambda: paths.append(request())))
                threads[-1].start()
            for thread in threads:
                thread.join()
            self.assertEqual(made.call_count, 1)
            self.assertEqual(len(set(paths)), 1)
            data = paths[0].read_bytes()
            # Later requests reuse the file on disk.
            self.assertEqual(round_cache.copy(SOURCE).read_bytes(), data)
            self.assertEqual(made.call_count, 1)

    def test_failed_encode_leaves_no_file(self):
        with patch.object(Image.Image, "save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                round_cache.copy(SOURCE)
        self.assertEqual(list((self.directory / "data" / "round-cache").iterdir()), [])


class RoundRouteTest(unittest.TestCase):
    def setUp(self):
        directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(storage, "DB_PATH", directory / "test.sqlite3"))
        self.enterContext(patch.object(catalog, "available", return_value=True))
        self.enterContext(patch.object(main, "time", return_value=1000))
        self.client = self.enterContext(TestClient(main.app))
        self.state = self.client.post("/api/game", json={"mode": "daily"}).json()

    def test_route_serves_the_cached_copy_and_encodes_it_once(self):
        with patch.object(round_cache, "_create", wraps=round_cache._create) as made:
            first = self.client.get(self.state["asset"]["panorama_mobile"])
            second = self.client.get(self.state["asset"]["panorama_mobile"])
        self.assertEqual((first.status_code, second.status_code), (200, 200))
        self.assertEqual(first.content, second.content)
        self.assertEqual(made.call_count, 1)

    def test_failure_is_an_error_never_the_published_file(self):
        with patch.object(round_cache, "_create", side_effect=OSError("disk full")):
            response = self.client.get(self.state["asset"]["panorama_desktop"])
        self.assertEqual(response.status_code, 503)
        self.assertNotEqual(response.headers["content-type"], "image/webp")
        self.assertIn("Көрініс", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
