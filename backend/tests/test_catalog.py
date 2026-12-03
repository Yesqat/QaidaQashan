import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from openpyxl import Workbook
from PIL import Image

from backend import catalog, storage
from backend.import_excel import HEADERS, import_workbook, parse_date


class CatalogTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(storage, "DB_PATH", self.root / "db"))
        self.enterContext(patch.object(catalog, "ASSETS", self.root))

    def test_webp_integrity_and_approval(self):
        folder = self.root / "a1"
        folder.mkdir()
        exports = {}
        for name in catalog.VARIANTS.values():
            path = folder / (name + ".webp")
            Image.new("RGB", (20, 10)).save(path)
            exports[name] = {"sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
        self.assertFalse(catalog.available("a1"))
        metadata = json.dumps(dict(exports=exports), indent=2)
        (folder / "metadata.json").write_text(metadata, newline="\r\n")
        self.assertFalse(catalog.available("a1"))
        (folder / "verified").write_text(hashlib.sha256(metadata.encode()).hexdigest() + "\nChecked")
        self.assertTrue(catalog.available("a1"))
        (folder / "metadata.json").write_text(metadata + " ")
        self.assertFalse(catalog.available("a1"))
        (folder / "metadata.json").write_text(metadata)
        (folder / "mobile.webp").write_bytes(b"changed")
        self.assertFalse(catalog.available("a1"))
        (folder / "preview.webp").unlink()
        self.assertFalse(catalog.available("a1"))

    def test_date_classification(self):
        for text, kind, start, end in (
            ("12.04.2006", "exact", 2006, 2006),
            ("1729 немесе 1730", "alternatives", 1729, 1730),
            ("940/942 ж.", "alternatives", 940, 942),
            ("1969–1970 жылдар", "range", 1969, 1970),
            ("1040 ж. шамасы", "approximate", 1040, 1040),
            ("IX ғ. соңы – XI ғ. басы", "approximate", 801, 1100),
            ("VІІІ–ІХ ғғ.", "approximate", 701, 900),
            ("1312/1313–1341 жж.", "approximate", 1312, 1341),
            ("1360–1370-жылдар", "approximate", 1360, 1379),
            ("белгісіз", "approximate", None, None),
        ):
            parsed = parse_date(text)
            self.assertEqual((parsed["date_kind"], parsed["year_start"], parsed["year_end"]),
                             (kind, start, end), text)
            self.assertEqual(parsed["needs_review"], kind == "approximate")

    def test_reimport_by_number_preserves_links_and_asset(self):
        file = self.root / "fixture.xlsx"
        book = Workbook()
        sheet = book.active
        sheet.title = "Хронология"
        book.create_sheet("Түсіндірме")
        order = list(reversed(HEADERS))
        sheet.append(["Хронология"])
        sheet.append([None, *order])
        sheet.append([None, "Бос жол"])
        for number, value, sort in [(52, "766 ж.", 766), (901, "12.04.2006", 2006.0412),
                                    (902, "2007 ж.", 2007), (903, "Белгісіз", 1234),
                                    (904, "551", 551), (905, "552 ж.", 552)]:
            data = {"№": number, "Оқиға атауы": "Мысал", "Мерзімі": value, "Реттік жыл": sort,
                    "Болған жері": "Тараз", "Түсіндірме": "Дерек", "Дереккөз 1": "Сілтеме"}
            sheet.append([None, *(data.get(key) for key in order)])
        sheet.cell(4, order.index("Дереккөз 1") + 2).hyperlink = "https://example.org/source"
        book.save(file)
        with patch.object(catalog, "available", return_value=True):
            for _ in range(2):
                self.assertEqual(import_workbook(file), dict(read=6, included=4, draft=3, review=[7]))
            with storage.transaction() as db:
                rows = {n: json.loads(d) for n, d in db.execute("SELECT source_number, data FROM events")}
                ready = {e["source_number"]: e for e in catalog.ready_events(db)}
                drafts = {e["source_number"] for e in catalog.events(db) if e["status"] == "draft"}
            self.assertEqual(set(rows), {52, 901, 903, 905})
            self.assertEqual(drafts & set(rows), {901, 903, 905})
            self.assertEqual(rows[901]["sort_year"], 2006.0412)
            self.assertIsNone(rows[903]["year_start"])
            self.assertEqual(rows[903]["source_date_text"], "Белгісіз")
            self.assertNotIn(901, ready)
            self.assertEqual(ready[52]["source_row"], 4)
            self.assertEqual(ready[52]["title_kk"], "Мысал")
            self.assertEqual(ready[52]["asset_id"], "a1")
            self.assertEqual(ready[52]["source_links"][0]["url"], "https://example.org/source")
            sheet.cell(4, order.index("Мерзімі") + 2).value = "777"
            book.save(file)
            self.assertEqual(import_workbook(file)["review"], [4, 7])
            with storage.transaction() as db:
                self.assertNotIn(52, [e["source_number"] for e in catalog.ready_events(db)])
