#!/usr/bin/env python3
"""Lager docs/exercises.js, øvelsesregisteret i Styrkelogg.

Kilder:
  * Løft (loftapp.no): øvelsesbanken som ren tekst, https://loftapp.no/llms-full.txt.
    Løft skriver der: «Innholdet er fritt å bruke som kilde. Lenk gjerne tilbake
    til øvelsens egen side.» Hver øvelse lenker derfor til sin side på loftapp.no.
  * NHS (nhs.uk): 20 øvelser fra NHS sine treningssider, lagret i tools/nhs-ovelser.json.

Bare øvelser som kan gjøres hjemme tas med: utstyret må være kroppsvekt,
manualer, kettlebell eller strikk. Tøyning, skumrulle og mobilitet tas ikke med.

Bruk:
  python3 tools/lag-ovelser.py              # henter llms-full.txt fra loftapp.no
  python3 tools/lag-ovelser.py fil.txt      # bruker en lokal kopi
"""

import json
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOFT_URL = "https://loftapp.no/llms-full.txt"
HOME_EQUIPMENT = {"Kroppsvekt", "Manualer", "Kettlebells", "Strikk"}
NOT_STRENGTH = ["tøyning", "strekk", "stretch", "skumrull", "mobilit"]
# Øvelser der du holder en stilling, får tid som standard i stedet for antall.
HOLD_WORDS = ["planke", "plank", "veggsitt", "wall sit", "l-sit", "hold", "statisk", "isometrisk", "dead hang"]
# … men ikke disse, som har bevegelse (f.eks. «hang clean», «planke med skulderklapp»).
MOVING_WORDS = ["clean", "push-up til", "hofteløft", "skulderklapp", "vindusvisk"]

# Løft sine muskelgrupper samlet i de samme gruppene som Løft bruker på sine sider
# (/brystovelser, /ryggovelser osv.). Første hovedmuskel bestemmer gruppen.
CATEGORIES = [
    ("bryst", "Bryst", "Brystmuskler", ["Bryst"]),
    ("rygg", "Rygg", "Brede ryggmuskler, midtrygg og trapes", ["Brede ryggmuskler", "Midtrygg", "Trapes"]),
    ("skuldre", "Skuldre", "Skuldre og nakke", ["Skuldre", "Nakke"]),
    ("armer", "Armer", "Biceps, triceps og underarmer", ["Biceps", "Triceps", "Underarmer"]),
    ("bein", "Bein", "Framside lår, hamstrings, innside og utside lår", ["Framside lår", "Hamstrings", "Adduktorer", "Abduktorer"]),
    ("rumpe", "Rumpe", "Setemuskler", ["Setemuskler"]),
    ("mage", "Mage", "Magemuskler, også skrå", ["Mage"]),
    ("legger", "Legger", "Leggmuskler", ["Legger"]),
    ("korsrygg", "Korsrygg", "Nedre del av ryggen", ["Korsrygg"]),
    ("balanse", "Balanse", "Stabilitet og kontroll (NHS)", []),
]
MUSCLE_TO_CAT = {m: key for key, _, _, muscles in CATEGORIES for m in muscles}


def parse_loft(text):
    out = []
    for block in re.split(r"\n### ", text)[1:]:
        lines = block.strip().split("\n")
        e = {"name": lines[0].strip(), "steps": []}
        in_steps = False
        for line in lines[1:]:
            if line.startswith("URL: "):
                e["url"] = line[5:].strip()
            elif line.startswith("Engelsk navn: "):
                e["name_en"] = line[14:].strip()
            elif line.startswith("Hovedmuskler: "):
                e["muscles"] = [x.strip() for x in line[14:].split(",")]
            elif line.startswith("Støttemuskler: "):
                e["support"] = [x.strip() for x in line[15:].split(",")]
            elif line.startswith("Utstyr: "):
                e["equipment"] = [x.strip() for x in line[8:].split(",")]
            elif line.startswith("Nivå: "):
                e["level"] = line[6:].strip()
            elif line.startswith("Utførelse:"):
                in_steps = True
            elif in_steps and re.match(r"^\d+\. ", line):
                e["steps"].append(re.sub(r"^\d+\. ", "", line).strip())
        out.append(e)
    return out


def is_home(e):
    eq = set(e.get("equipment", []))
    name = e["name"].lower()
    return (
        bool(eq & HOME_EQUIPMENT)
        and not (eq - HOME_EQUIPMENT - {"Annet"})
        and not any(w in name for w in NOT_STRENGTH)
        and e.get("url", "").startswith("https://loftapp.no/")
        and e.get("muscles")
        and e["steps"]
    )


def loft_exercise(e):
    name = e["name"].lower()
    is_hold = any(w in name for w in HOLD_WORDS) and not any(w in name for w in MOVING_WORDS)
    out = {
        "name": e["name"],
        "url": e["url"],
        "src": "loft",
        "category": MUSCLE_TO_CAT[e["muscles"][0]],
        "muscles": e["muscles"],
        "equipment": [x for x in e["equipment"] if x != "Annet"],
        "level": e.get("level", ""),
        # Løft oppgir ikke mengde; NHS sitt generelle råd er 8–12 reps per sett.
        "mode": "tid" if is_hold else "reps",
        "value": 30 if is_hold else 10,
        "steps": e["steps"],
    }
    if e.get("name_en"):
        out["name_en"] = e["name_en"]
    return out


def nhs_exercise(e):
    return {
        "name": e["name"],
        "name_en": e["name_en"],
        "url": e["url"],
        "src": "nhs",
        "category": e["category"],
        "muscles": [],
        "equipment": ["Kroppsvekt"],
        "level": "Nybegynner",
        "mode": e["mode"],
        "value": e["value"],
        "how": e["how"],
    }


def main():
    if len(sys.argv) > 1:
        text = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
    else:
        req = urllib.request.Request(LOFT_URL, headers={"User-Agent": "Styrkelogg/1.0"})
        text = urllib.request.urlopen(req, timeout=60).read().decode("utf-8")

    loft = [loft_exercise(e) for e in parse_loft(text) if is_home(e)]
    nhs = [nhs_exercise(e) for e in json.loads((ROOT / "tools/nhs-ovelser.json").read_text(encoding="utf-8"))]

    categories = []
    for key, label, description, _ in CATEGORIES:
        items = [{k: v for k, v in e.items() if k != "category"} for e in nhs + loft if e["category"] == key]
        items.sort(key=lambda e: (e["src"] != "nhs", e["name"].lower()))
        categories.append({"key": key, "label": label, "description": description, "exercises": items})

    data = {
        "sources": {
            "nhs": {"name": "NHS", "url": "https://www.nhs.uk/live-well/exercise/", "short": "nhs.uk"},
            "loft": {"name": "Løft", "url": "https://loftapp.no/styrkeovelser", "short": "loftapp.no"},
        },
        "equipment": ["Kroppsvekt", "Manualer", "Kettlebells", "Strikk"],
        "categories": categories,
    }
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    js = f"""// exercises.js — øvelsesregisteret i Styrkelogg. LAGET AUTOMATISK, ikke rediger for hånd:
// kjør  python3 tools/lag-ovelser.py  for å lage den på nytt.
//
// Kilder: Løft (https://loftapp.no/styrkeovelser, «fritt å bruke som kilde») og
// NHS (https://www.nhs.uk/live-well/exercise/). Bare øvelser med kroppsvekt,
// manualer, kettlebell eller strikk. Mengden er et utgangspunkt (NHS: 8–12 reps).

(function (root) {{
  "use strict";
  const Exercises = {body};
  if (typeof module !== "undefined" && module.exports) module.exports = Exercises;
  else root.Exercises = Exercises;
}})(typeof window !== "undefined" ? window : globalThis);
"""
    (ROOT / "docs/exercises.js").write_text(js, encoding="utf-8")
    counts = ", ".join(f"{c['label']} {len(c['exercises'])}" for c in categories)
    print(f"{len(loft)} fra Løft + {len(nhs)} fra NHS = {len(loft) + len(nhs)} øvelser: {counts}")


if __name__ == "__main__":
    main()
