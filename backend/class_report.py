"""Lesson results for the teacher: statistics by student and by round, and an Excel export.

Everything is read from the students' saved lesson games, so the report uses the same scores
as the rating. Removed students are left out, as they are in the rating.
"""
import datetime
import io
import json
from statistics import mean

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from . import classes

ROUND_MAX = 5000
STATUS = {"waiting": "Басталмаған", "playing": "Жүріп жатыр", "finished": "Аяқталған"}
MODES = {"map": "Жыл жүгірткісі мен карта", "choices": "4 нұсқадан таңдау"}


def year_label(year):
    if year is None:
        return None
    return f"{1-year} б.з.д." if year <= 0 else str(year)


def average(values):
    values = [v for v in values if v is not None]
    return round(mean(values)) if values else None


def place_label(room, number, point):
    """In four-choice lessons, the name of the place the student chose."""
    choices = room["snapshot"].get("choices")
    if not choices or not point:
        return None
    for place in choices[number-1]["places"]:
        if place["lat"] == point["lat"] and place["lng"] == point["lng"]:
            return place["label"]
    return None


def answer(room, result):
    guess = result["guess"]
    answered = guess["year"] is not None or guess["point"] is not None
    distance = result["distance_km"]
    return dict(
        round=result["round"], event=result["title_kk"], date=result["source_date_text"],
        location=result["location_label"], year=guess["year"], year_text=year_label(guess["year"]),
        year_error=result["year_error"], distance_km=None if distance is None else round(distance),
        place=place_label(room, result["round"], guess["point"]),
        exact_year=result["year_error"] == 0, exact_place=result["effective_distance_km"] == 0,
        time_score=result["time_score"], location_score=result["location_score"],
        score=result["round_score"], timed_out=result["timed_out"], answered=answered,
    )


def student_stats(player, answers, rounds):
    scored = [a for a in answers if a["answered"]]
    best = max(answers, key=lambda a: a["score"], default=None)
    worst = min(answers, key=lambda a: a["score"], default=None)
    return dict(
        id=player["id"], name=player["name"], avatar=player.get("avatar"), rank=player["rank"],
        total=player["total"], percent=round(100 * player["total"] / (rounds * ROUND_MAX)) if rounds else 0,
        answered=len(answers), finished=len(answers) == rounds,
        average=round(player["total"] / len(answers)) if answers else None,
        time_score=sum(a["time_score"] for a in answers), location_score=sum(a["location_score"] for a in answers),
        year_error=average(a["year_error"] for a in scored), distance_km=average(a["distance_km"] for a in scored),
        exact_years=sum(a["exact_year"] for a in answers), exact_places=sum(a["exact_place"] for a in answers),
        timeouts=sum(a["timed_out"] for a in answers),
        best=best and dict(round=best["round"], event=best["event"], score=best["score"]),
        worst=worst and len(answers) > 1 and dict(round=worst["round"], event=worst["event"], score=worst["score"]),
        rounds=answers,
    )


def round_stats(room, students):
    rows = []
    for number, event in enumerate(room["snapshot"]["events"], 1):
        answers = [(s, a) for s in students for a in s["rounds"] if a["round"] == number]
        top = max((a["score"] for _, a in answers), default=None)
        rows.append(dict(
            round=number, event=event["title_kk"], date=event["source_date_text"],
            location=event["location_label"], answered=len(answers),
            average=average(a["score"] for _, a in answers),
            time_score=average(a["time_score"] for _, a in answers),
            location_score=average(a["location_score"] for _, a in answers),
            exact_years=sum(a["exact_year"] for _, a in answers),
            exact_places=sum(a["exact_place"] for _, a in answers),
            best=[s["name"] for s, a in answers if a["score"] == top] if answers else [],
            best_score=top,
        ))
    return rows


def report(db, room, now, zone):
    players = classes.board(db, room, now)
    code = room["code"]
    rounds = len(room["snapshot"]["events"])
    profiles = dict(db.execute("SELECT id, profile FROM class_players WHERE class=?", (code,)))
    students = []
    for player in players:
        row = db.execute("SELECT data FROM games WHERE profile=? AND daily_key=?",
                         (profiles[player["id"]], classes.run_key(code))).fetchone()
        results = json.loads(row[0])["results"] if row else []
        # A finished lesson keeps the rating frozen at the finish; its games stopped then too.
        results = results[:len(player["scores"])]
        students.append(student_stats(player, [answer(room, r) for r in results], rounds))
    by_round = round_stats(room, students)
    played = [s for s in students if s["answered"]]
    marked = [r for r in by_round if r["average"] is not None]
    # With one answered round there is nothing to compare.
    hardest = min(marked, key=lambda r: r["average"]) if len(marked) > 1 else None
    easiest = max(marked, key=lambda r: r["average"]) if len(marked) > 1 else None
    started, finished = db.execute("SELECT started, finished FROM classes WHERE code=?", (code,)).fetchone()
    when = lambda t: t and datetime.datetime.fromtimestamp(t, zone).strftime("%d.%m.%Y %H:%M")
    return dict(
        code=code, title=room["title"], teacher_name=classes.teacher_name(db, room), status=room["status"],
        created=room["created"], created_text=when(room["created"]),
        started_text=when(started), finished_text=when(finished),
        round_count=rounds, round_seconds=room["snapshot"]["round_seconds"],
        answers=room["settings"].get("answers", "map"), filters=room["settings"]["filters"],
        max_total=rounds * ROUND_MAX, generated_text=when(now),
        summary=dict(
            students=len(students), played=len(played), finished=sum(s["finished"] for s in students),
            average=average(s["total"] for s in played), median=sorted(s["total"] for s in played)[len(played)//2] if played else None,
            percent=average(s["percent"] for s in played),
            best=[s["name"] for s in played if s["rank"] == 1],
            hardest=hardest and dict(round=hardest["round"], event=hardest["event"], average=hardest["average"]),
            easiest=easiest and dict(round=easiest["round"], event=easiest["event"], average=easiest["average"]),
        ),
        students=students, rounds=by_round,
    )


# Excel ---------------------------------------------------------------------------------------

INK = "17292D"
HEAD = PatternFill("solid", fgColor=INK)
BAND = PatternFill("solid", fgColor="F6EFE1")
LINE = Border(bottom=Side(style="thin", color="DED6C9"))


def table(sheet, top, headers, rows, widths):
    for column, (title, width) in enumerate(zip(headers, widths), 1):
        cell = sheet.cell(row=top, column=column, value=title)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEAD
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        letter = get_column_letter(column)
        sheet.column_dimensions[letter].width = max(sheet.column_dimensions[letter].width or 0, width)
    sheet.row_dimensions[top].height = 32
    for offset, values in enumerate(rows, 1):
        for column, value in enumerate(values, 1):
            cell = sheet.cell(row=top+offset, column=column, value=value)
            cell.border = LINE
            cell.alignment = Alignment(vertical="top", wrap_text=isinstance(value, str) and len(value) > 18)
            if isinstance(value, int) and not isinstance(value, bool):
                cell.number_format = "#,##0"
            if offset % 2 == 0:
                cell.fill = BAND
    end = get_column_letter(len(headers))
    sheet.auto_filter.ref = f"A{top}:{end}{top+max(len(rows), 1)}"
    sheet.freeze_panes = sheet.cell(row=top+1, column=1)


def yes(value):
    return "иә" if value else ""


def workbook(data):
    book = Workbook()
    sheet = book.active
    sheet.title = "Қорытынды"
    summary = data["summary"]
    facts = [
        ("Сабақ", data["title"]), ("Мұғалім", data["teacher_name"]), ("Сабақ коды", data["code"]),
        ("Күйі", STATUS[data["status"]]), ("Ашылған уақыты", data["created_text"]),
        ("Аяқталған уақыты", data["finished_text"] or "—"),
        ("Раунд саны", data["round_count"]), ("Бір раунд уақыты, сек", data["round_seconds"]),
        ("Жауап беру тәсілі", MODES[data["answers"]]), ("Ең жоғары мүмкін ұпай", data["max_total"]),
        ("Оқушылар", summary["students"]), ("Барлық раундты аяқтағандар", summary["finished"]),
        ("Орташа ұпай", summary["average"]), ("Орташа нәтиже, %", summary["percent"]),
        ("Ең қиын раунд", summary["hardest"] and f"{summary['hardest']['round']}. {summary['hardest']['event']}" or "—"),
        ("Ең оңай раунд", summary["easiest"] and f"{summary['easiest']['round']}. {summary['easiest']['event']}" or "—"),
        ("Есеп жасалған уақыты", data["generated_text"]),
    ]
    sheet["A1"] = "QaidaQashan · Сабақ нәтижесі"
    sheet["A1"].font = Font(bold=True, size=15, color=INK)
    for index, (label, value) in enumerate(facts, 3):
        sheet.cell(row=index, column=1, value=label).font = Font(bold=True)
        cell = sheet.cell(row=index, column=2, value=value)
        cell.alignment = Alignment(horizontal="left")
        if isinstance(value, int):
            cell.number_format = "#,##0"
    top = len(facts) + 5
    sheet.cell(row=top-1, column=1, value="Рейтинг").font = Font(bold=True, size=13, color=INK)
    table(sheet, top,
          ["Орын", "Оқушы", "Жалпы ұпай", "Нәтиже, %", "Жауап берген раунд", "Раундтағы орташа ұпай",
           "Жыл бойынша ұпай", "Орын бойынша ұпай", "Жылды дәл тапқаны", "Орынды дәл тапқаны",
           "Орташа жыл қателігі", "Орташа қашықтық, км", "Уақыты біткен раунд"],
          [[s["rank"], s["name"], s["total"], s["percent"], f"{s['answered']} / {data['round_count']}",
            s["average"], s["time_score"], s["location_score"], s["exact_years"], s["exact_places"],
            s["year_error"], s["distance_km"], s["timeouts"]] for s in data["students"]],
          [24, 24, 14, 11, 14, 15, 14, 14, 13, 13, 14, 15, 14])
    sheet.column_dimensions["A"].width = 28
    sheet.column_dimensions["B"].width = 32
    sheet.freeze_panes = None

    detail = book.create_sheet("Оқушылар бойынша")
    choices = data["answers"] == "choices"
    table(detail, 1,
          ["Оқушы", "Орын", "Раунд", "Оқиға", "Дұрыс күні", "Оқушы таңдаған жыл", "Жыл қателігі",
           "Дұрыс орны", "Оқушы таңдаған орын" if choices else "Қашықтық, км",
           "Жыл ұпайы", "Орын ұпайы", "Раунд ұпайы", "Жылы дәл", "Орны дәл", "Уақыты бітті"],
          [[s["name"], s["rank"], a["round"], a["event"], a["date"], a["year_text"], a["year_error"],
            a["location"], a["place"] if choices else a["distance_km"], a["time_score"], a["location_score"],
            a["score"], yes(a["exact_year"]), yes(a["exact_place"]), yes(a["timed_out"])]
           for s in data["students"] for a in s["rounds"]],
          [24, 7, 8, 38, 18, 13, 11, 26, 18, 11, 11, 12, 9, 9, 10])

    rounds = book.create_sheet("Раундтар бойынша")
    table(rounds, 1,
          ["Раунд", "Оқиға", "Күні", "Орны", "Жауап бергендер", "Орташа ұпай", "Орташа жыл ұпайы",
           "Орташа орын ұпайы", "Жылды дәл тапқандар", "Орынды дәл тапқандар", "Ең жақсы нәтиже", "Ең жақсы ұпай"],
          [[r["round"], r["event"], r["date"], r["location"], r["answered"], r["average"], r["time_score"],
            r["location_score"], r["exact_years"], r["exact_places"], ", ".join(r["best"]), r["best_score"]]
           for r in data["rounds"]],
          [8, 40, 18, 26, 13, 12, 14, 14, 14, 14, 28, 12])
    for page in book.worksheets:
        page.sheet_view.zoomScale = 110
        page.page_setup.orientation = "landscape"
        page.page_setup.fitToWidth = 1
        page.page_setup.fitToHeight = 0
        page.sheet_properties.pageSetUpPr.fitToPage = True
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()
