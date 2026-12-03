"""Offline editorial workspace. No HTTP writes. Run python -m backend.publish --help."""
import argparse
import hashlib
import json
import sys
from collections import Counter
from PIL import Image

from . import catalog, game, storage

ROOT = storage.ROOT
D = ROOT / "backend" / "editorial"

# Editorial bounds for parts of centuries. Never substitute for the source wording.
BOUNDS = {55: (876, 1025), 56: (876, 1050), 64: (1001, 1225),
          88: (1201, 1425), 103: (1376, 1500), 110: (1457, 1469),
          119: (1501, 1525), 137: (1676, 1700)}

TOPICS = {
    "Мәдениет пен білім": [39,46,60,68,71,72,73,89,99,102,129,186,199,211,223,226,228,229,255,259,260,263,264,280,281,288,290,297,318,328,331,332,346,351,365,370,396],
    "Ғылым мен ғарыш": [194,197,307,314,316,317,325,356,401],
    "Археология": [53,330,383,386],
    "Экономика мен көлік": [91,191,215,216,227,270,293,312,321,323,329,334,339,341,371,389],
    "Табиғат пен экология": [212,225,308,320,327,333,343,348,355,398],
    "Қоғам мен қарсылық": [131,144,163,167,172,180,181,195,205,208,217,218,220,230,231,232,233,253,254,262,268,271,276,277,286,287,289,301,313,319,338,345,350],
    "Жорықтар мен шайқастар": [34,49,50,70,81,82,83,96,104,109,127,133,136,142,147,148,158,161,183,188,192,198,201,245,292,299,304,305],
}
EASY = {46,53,68,82,99,102,133,186,199,212,215,227,259,270,271,289,304,308,
        312,316,317,320,325,327,330,332,333,343,345,350,364,371,382,383,389,396,398}
HARD = {32,34,36,37,42,49,55,56,59,60,64,70,73,78,83,84,85,87,88,90,93,103,
        104,109,110,117,118,119,127,128,131,137,138,142,146,147,150,158,161,163,167,
        170,172,173,176,178,180,181,185,188,189,195,203,208,209,220,230,231,233,
        237,239,241,245,246,250,253,256,257,262,268,277,284,286,287,301,338,351,354,365,370,377,379,402}
OLD_REASONS = {
 52: ("Оңтүстік Қазақстан", "Қарлұқ билігінің қалаларға таралуы дала мен қала байланысын танытады."),
 148: ("Жетісу", "Бұл жеңіс жоңғар соғыстарындағы қазақ жасақтарының рөлін бағалауға көмектеседі."),
 308: ("Шығыс Қазақстан", "Полигондағы алғашқы сынақтың халық пен табиғатқа тигізген ұзақ зардабын түсіну маңызды."),
 330: ("Жетісу", "Қазба сақ мұрасын бүгінгі археология арқылы тануға мүмкіндік береді."),
 359: ("Жетісу", "Конституциялық заң Қазақстанның тәуелсіз мемлекеттілігінің бастауын белгілейді."),
}

def read(path):
    return json.loads(path.read_text("utf-8-sig"))

def write(path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    tmp.replace(path)

def inputs():
    source = {e["source_number"]: e for e in read(D / "source.json")}
    old = {e["source_number"]: e for e in read(D / "original.json")}
    plans, geo = {}, {}
    for path in sorted(D.glob("plans*.json")):
        for p in read(path):
            n = int(p["n"])
            if n in plans:
                raise ValueError(f"Repeated plan: {n}")
            plans[n] = p
    for n, e in old.items():
        geo[n] = [e[k] for k in ("latitude","longitude","accepted_radius_km",
                                 "location_precision","location_label")] + list(OLD_REASONS[n])
    for path in sorted(D.glob("geo*.json")):
        geo.update({int(n): value for n,value in read(path).items()})
    for n, changes in read(D / "overrides.json").items():
        plans[int(n)].update(changes)
    return source,old,plans,geo

def compile_scene(e, p, g, review, original):
    n, asset = e["source_number"], p["id"]
    lat,lon,radius,precision,label,region,reason = g
    level = "easy" if n in EASY else "hard" if n in HARD else "medium"
    base = 75 if n<=81 else 48 if n<=134 else 30 if n<=169 else 17 if n<=215 else 8
    if review["asset_id"] != asset:
        raise ValueError(f"{n}: review belongs to another version")
    start,end = BOUNDS.get(n, (e["year_start"],e["year_end"]))
    clues = [dict(id=f"c{i+1}",supports=k,yaw=y,pitch=t,description_kk=s,reveal_text_kk=r,
                  importance="primary" if i<3 else "supporting",basis="reconstruction",visible=True)
             for i,(k,y,t,s,r) in enumerate(review["clues"])]
    topic = next((key for key,ns in TOPICS.items() if n in ns), "Мемлекеттілік")
    scene = dict(e, canonical_event_id=f"event-{n}", asset_id=asset, region=region, topic=topic,
                 importance_reason_kk=reason, difficulty=level, content_status="ready",
                 latitude=lat, longitude=lon, accepted_radius_km=radius,
                 location_label=label, location_precision=precision,
                 time_scale_years=round(base * (1.5 if level=="hard" else 1)),
                 year_start=start,year_end=end, visible_clues=clues,
                 scene_time_basis="discovery" if n in {330,383,386} else "event",
                 scene_brief=f"assets/prompts/{asset}.txt",
                 clue_plan=[dict(id=f"p{i+1}", description_kk=description, sector=sector)
                            for i,(description,sector) in enumerate(zip(p["plan"],
                                 ["front","front","landscape","left","right"]))],
                 initial_yaw=review["initial_yaw"], initial_pitch=review["initial_pitch"],
                 art_note=review.get("art_note","Адамдардың қимылы, заттардың орналасуы мен ауа райы көркем түрде берілген."))
    if e["needs_review"]:
        scene["reviewed_date_text"] = e["source_date_text"]
        scene["needs_review"] = False
        if n in {39,118}:
            scene["date_kind"] = "range"
    if n in original:
        scene.update(original[n])
    if n == 379:
        # Keep the Excel note intact for editors. The public narrative ends in 2006.
        scene["explanation_kk"] = "Жаңа Конституция бүкілхалықтық референдумда қабылданды. Көріністе елдегі дауыс беру орындарының бірі елестетілген."
    if n == 320:
        scene["art_note"] = "Кемелер теңіздің ұзақ уақыт тартылуының салдарын бейнелейді. Бағаланатын уақыт — осы үдеріс күшейген онжылдық."
    if n == 396:
        scene["art_note"] = "Бағаланатын мерзім — жартас суреттерінің ЮНЕСКО тізіміне енген жылы. Жеке бейнелер мен адамдар шартты түрде берілген."
    return scene

def build(publish=False, require=0, queue=False):
    source,old,plans,geo = inputs()
    overlaps = read(D/"overlaps.json")
    selected,reserve = (read(D/"selection.json")[key] for key in ("selected","reserve"))
    if len(selected+reserve)!=len(set(selected+reserve)):
        raise ValueError("Duplicate source selection")
    if any(r["related"] in selected for r in overlaps):
        raise ValueError("A related record cannot be scored twice")
    scenes, inventory, hashes = [], [], {}
    for n in selected+reserve:
        p=plans.get(n)
        row=dict(source_number=n, canonical_event_id=f"event-{n}", title_kk=source[n]["title_kk"],
                 status="selected" if n in selected else "candidate")
        inventory.append(row)
        if n in reserve or not p:
            continue
        asset=row["asset_id"]=p["id"]
        folder=ROOT/"assets/web"/asset
        if (ROOT/"assets/prompts"/(asset+".txt")).is_file():
            row["status"]="brief_ready"
        if not (ROOT/"assets/source"/(asset+".png")).is_file():
            continue
        row["status"]="generated"
        if not (folder/"metadata.json").is_file():
            continue
        row["status"]="review_required"
        rev=D/"reviews"/f"{n}.json"
        if not (rev.is_file() and n in geo):
            row["missing"]="review" if not rev.is_file() else "geography"
            continue
        scene=compile_scene(source[n],p,geo[n],read(rev),old)
        refs = [n] + [o["related"] for o in overlaps if o["main"] == n]
        scene["source_refs"] = [
            dict(source_file=catalog.SOURCE_FILE, source_number=i,
                 source_sheet=source[i]["source_sheet"], source_row=source[i]["source_row"],
                 role="main" if i==n else "context") for i in refs]
        event=catalog.resolve(n,scene,source[n])
        if event["status"]!="ready":
            row["missing"]="invalid rules or approval"
            continue
        metadata = read(folder / "metadata.json")
        sha = metadata["exports"]["desktop"]["sha256"]
        if publish:
            source_file = ROOT / "assets/source" / (asset + ".png")
            if hashlib.sha256(source_file.read_bytes()).hexdigest() != metadata["source"]["sha256"]:
                raise ValueError(f"{asset}: source changed after export")
            for variant in catalog.VARIANTS.values():
                with Image.open(folder / (variant + ".webp")) as img:
                    img.load()
                    record = metadata["exports"][variant]
                    if img.size != (record["width"], record["height"]):
                        raise ValueError(f"{asset}: wrong {variant} dimensions")
        if sha in hashes:
            raise ValueError(f"Identical panoramas: {hashes[sha]}, {n}")
        hashes[sha]=n
        # Exercise the live round logic for each accepted event.
        trial={"events":[event],"round_seconds":120,"results":[]}
        game.load_round(trial,1)
        game.transition(trial,0,"ready")
        game.transition(trial,1,"submit",dict(year=event["year_start"],
                          point=dict(lat=event["latitude"],lng=event["longitude"])))
        if trial["results"][0]["round_score"] != 5000:
            raise ValueError(f"{n}: scoring mismatch")
        row["status"]="ready"
        scenes.append(scene)
    counts=Counter(r["status"] for r in inventory)
    generated = sum(counts[s] for s in ("generated", "review_required", "ready"))
    checked = sum("asset_id" in r and (D/"reviews"/f"{r['source_number']}.json").exists()
                  and catalog.available(r["asset_id"]) for r in inventory)
    print(f"Іріктелгені — {len(selected)}. Суреті бар — {generated}. "
          f"Тексерілгені — {checked}. Жариялауға дайын — {len(scenes)}.")
    print(dict(counts))
    pending=[r for r in inventory if r["status"] not in ("candidate","ready")]
    if queue:
        for row in pending:
            print(row["source_number"], row.get("asset_id","—"),row["status"],row.get("missing",""))
    if len(scenes)<require:
        raise SystemExit(f"Only {len(scenes)} ready events")
    if publish:
        previous=catalog.manifest()
        removed=set(previous)-{e["source_number"] for e in scenes}
        if removed:
            raise SystemExit(f"Refusing to remove published scenes: {removed}")
        write(catalog.MANIFEST,scenes)
        write(D/"inventory.json",inventory)
        print(f"Published {len(scenes)} unique events.")

if __name__=="__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--publish",action="store_true")
    cli.add_argument("--require",type=int,default=0)
    cli.add_argument("--queue",action="store_true")
    build(**vars(cli.parse_args()))
