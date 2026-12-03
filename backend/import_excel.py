"""Import the workbook's Хронология sheet. Uninterpreted rows remain private drafts."""
import argparse
import math
import re
import sys
from datetime import date
from pathlib import Path

from openpyxl import load_workbook

from . import catalog, storage

SHEET = "Хронология"
FIELDS = {
    "title_kk": "Оқиға атауы",
    "description_kk": "Түсіндірме",
    "source_date_text": "Мерзімі",
    "source_location_text": "Болған жері",
    "period": "Кезең",
    "category": "Оқиға түрі",
    "date_status": "Мерзім мәртебесі",
}
LINKS = [f"Дереккөз {i}" for i in range(1, 4)]
HEADERS = ["№", "Реттік жыл", *FIELDS.values(), *LINKS]


def text(value):
    if isinstance(value, date):
        return value.strftime("%d.%m.%Y")
    return "" if value is None else str(value).strip()


def header(value):
    return re.sub(r"\s+", " ", text(value).lower())


def sort_number(value):
    try:
        n = float(str(value).replace(",", "."))
        return n if math.isfinite(n) else None
    except ValueError:
        return None


def century_number(token):
    if token.isdigit():
        return int(token)
    values = [dict(i=1, v=5, x=10)[ch] for ch in token]
    return sum(-n if n < nxt else n for n, nxt in zip(values, values[1:] + [0]))


def parse_date(raw, status=""):
    value = raw.lower().translate(str.maketrans("–—−‑", "----"))
    result = dict(date_kind="approximate", year_start=None, year_end=None, accepted_years=[],
                  date_granularity="unknown", needs_review=True)
    if not value or value.startswith("="):
        return result
    if re.search(r"б\.?\s*з\.?\s*б\b|б\.?\s*д\.?\s*д\b|біздің заманымызға дейін", value):
        result["before_common_era"] = True
        return result

    # Match centuries only adjacent to ғасыр / ғ.; day and month numbers are never years.
    roman = value.translate(str.maketrans("іх", "ix"))
    centuries = re.findall(r"\b([ivx]+|\d{1,2})(?:\s*-\s*([ivx]+|\d{1,2}))?\s*ғ(?:асыр|ғ?\.|\b)", roman)
    if centuries:
        start = century_number(centuries[0][0])
        end = century_number(centuries[-1][1] or centuries[-1][0])
        if 0 < start <= end:
            result.update(date_granularity="century", year_start=(start - 1) * 100 + 1, year_end=end * 100)
        return result

    years = list(dict.fromkeys(map(int, re.findall(r"(?<!\d)\d{3,4}(?!\d)", value))))
    if not years:
        return result
    combined = value + " " + status.lower()
    result.update(year_start=min(years), year_end=max(years), date_granularity="year")
    decades = re.findall(r"(\d{2,3}0)\s*-\s*жылдар", value)
    if decades:
        result.update(year_end=max(max(years), max(map(int, decades))+9), date_granularity="decade")
        return result
    if len(years) > 2 and "-" in value:
        return result  # mixed alternative endpoints, e.g. 1312/1313–1341
    if re.search(r"шама|жуық|төңірег|болжам|шартты|дейін|кейін|бастап|ерте|~|≈|\?", combined):
        return result
    if len(years) == 1:
        if re.search(r"\d0\s*-?\s*жылдар", value):
            result.update(year_end=years[0]+9, date_granularity="decade")
            return result
        result.update(date_kind="exact", needs_review=False)
    elif re.search(r"немесе|яки|балама|кей дерек|нұсқа|/", combined):
        result.update(date_kind="alternatives", accepted_years=sorted(years), needs_review=False)
    elif len(years) == 2 and years[0] < years[1] and ("-" in value or "аралық" in combined):
        result.update(date_kind="range", needs_review=False)
    return result


def in_scope(event):
    if event.get("before_common_era"):
        return False
    if event["year_start"] is not None:
        return event["year_end"] >= 552 and event["year_start"] <= 2006
    # A fractional sort value may help select a draft. Never turn it into a scored date.
    sort = event["sort_year"]
    return None if sort is None else 552 <= math.floor(sort) <= 2006


def source(cell):
    title = text(cell.value)
    url = cell.hyperlink.target if cell.hyperlink else None
    link = re.match(r'=HYPERLINK\(\s*"([^"]+)"(?:\s*[,;]\s*"([^"]*)")?', title, re.I)
    if link:
        url, title = link[1], link[2] or link[1]
    elif not url and re.match(r"^https?://", title, re.I):
        url = title
    return dict(title=title or url, url=url) if title or url else None


def read_events(sheet):
    order = None
    seen = set()
    for index, row in enumerate(sheet.iter_rows(), start=1):
        if order is None:
            positions = {header(c.value): i for i, c in enumerate(row)}
            if all(header(h) in positions for h in HEADERS):
                order = {name: positions[header(name)] for name in HEADERS}
            continue
        cells = {name: row[pos] for name, pos in order.items()}
        number = text(cells["№"].value)
        if not re.fullmatch(r"[0-9]+(?:\.0)?", number):
            continue
        number = int(number.split(".")[0])
        if number in seen:
            raise ValueError(f"{index}-жолда №{number} қайталанды. Импорт тоқтатылды.")
        seen.add(number)
        event = {key: text(cells[name].value) for key, name in FIELDS.items()}
        event.update(source_number=number, source_sheet=sheet.title, source_row=index,
                     sort_year=sort_number(cells["Реттік жыл"].value),
                     source_links=[link for name in LINKS if (link := source(cells[name]))])
        event.update(parse_date(event["source_date_text"], event["date_status"]))
        if not event["title_kk"] or not event["source_location_text"]:
            event["needs_review"] = True
        event["in_cutoff"] = in_scope(event)
        yield event
    if order is None:
        raise ValueError("Хронология парағында міндетті баған атаулары табылмады.")


def import_workbook(path):
    storage.initialize()
    scenes = catalog.manifest()
    read = included = draft = 0
    review = []
    book = load_workbook(path, keep_links=False)
    try:
        if SHEET not in book:
            raise ValueError("Хронология парағы табылмады.")
        with storage.transaction(write=True) as db:
            for event in read_events(book[SHEET]):
                event["source_file"] = Path(path).name
                number = event["source_number"]
                read += 1
                if event["in_cutoff"] is False and number not in scenes:
                    # Keep existing out-of-range records but never publish them.
                    db.execute("UPDATE events SET data=? WHERE source_number=?",
                               (storage.encode(event), number))
                    continue
                included += int(bool(event["in_cutoff"]))
                resolved = catalog.resolve(number, scenes.get(number), event)
                draft += int(resolved["status"] == "draft")
                if resolved["needs_review"]:
                    review.append(event["source_row"])
                db.execute("INSERT INTO events VALUES(?,?) ON CONFLICT(source_number) "
                           "DO UPDATE SET data=excluded.data", (number, storage.encode(event)))
    finally:
        book.close()
    return dict(read=read, included=included, draft=draft, review=review)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("path", nargs="?", type=Path, default=Path("Qazaqstan_tarihy_hronologiya(1).xlsx"))
    args = parser.parse_args()
    if not args.path.is_file():
        sys.exit(f"Excel файлы табылмады — {args.path}")
    try:
        report = import_workbook(args.path)
    except ValueError as error:
        sys.exit(str(error))
    print(f"Оқылған оқиға саны — {report['read']}. 552–2006 аралығында — {report['included']}. "
          f"Жоба күйінде қалғаны — {report['draft']}.")
    print("Қолмен тексерілетін Excel жолдары —", ", ".join(map(str, report["review"])) or "жоқ")


if __name__ == "__main__":
    # Redirected Windows consoles may default to a code page without Kazakh letters.
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    main()
