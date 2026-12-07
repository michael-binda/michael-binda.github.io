#!/usr/bin/env python3
"""Calcule les prix au m² réels du secteur à partir des données ouvertes DVF
(Demandes de valeurs foncières, data.gouv.fr) et écrit data/prix.json.

À lancer de temps en temps (les données DVF ne changent que deux fois par an).
Note : la Moselle (57) n'est pas couverte par DVF (régime du livre foncier) ;
ces communes utilisent la référence du secteur.
"""
import csv
import io
import json
import statistics
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
OUT = ROOT / "data" / "prix.json"
NB_ANNEES = 3
TYPES = {"Maison": "maison", "Appartement": "appartement"}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "site-conseiller-dvf/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def commune_info(nom):
    q = urllib.parse.urlencode({"nom": nom, "fields": "code,nom,codesPostaux,codeDepartement,population",
                                "boost": "population", "limit": 8})
    for c in json.loads(get("https://geo.api.gouv.fr/communes?" + q)):
        if c["codeDepartement"] in CONFIG["communes_departements"] and c["nom"].lower() == nom.lower():
            return c
    return None


def ventes(code, annee):
    url = f"https://files.data.gouv.fr/geo-dvf/latest/csv/{annee}/communes/{code[:2]}/{code}.csv"
    try:
        data = get(url)
    except Exception:
        return None
    mutations = {}
    for row in csv.DictReader(io.StringIO(data)):
        mutations.setdefault(row["id_mutation"], []).append(row)
    out = []
    for rows in mutations.values():
        if any(r["nature_mutation"] != "Vente" for r in rows):
            continue
        # une vente = un seul logement (les dépendances sont ignorées)
        logements = {(r["type_local"], r["surface_reelle_bati"], r["id_parcelle"], r["lot1_numero"])
                     for r in rows if r["type_local"] in TYPES}
        if len(logements) != 1:
            continue
        type_local, surface, _, _ = next(iter(logements))
        try:
            prix, surface = float(rows[0]["valeur_fonciere"]), float(surface)
        except ValueError:
            continue
        if surface < 12 or prix < 10000:
            continue
        m2 = prix / surface
        if 250 <= m2 <= 8000:
            out.append((TYPES[type_local], m2))
    return out


def resume(valeurs):
    if len(valeurs) < 8:
        return None
    q = statistics.quantiles(valeurs, n=4)
    return {"median": round(q[1]), "bas": round(q[0]), "haut": round(q[2]), "ventes": len(valeurs)}


def main():
    annee_max = datetime.now().year
    communes, secteur, annees_utilisees = {}, {"maison": [], "appartement": []}, set()
    for nom in CONFIG["communes"]:
        info = commune_info(nom)
        if not info:
            print(f"  commune introuvable : {nom}")
            continue
        par_type, trouvees = {"maison": [], "appartement": []}, 0
        for annee in range(annee_max, annee_max - 6, -1):
            if trouvees == NB_ANNEES:
                break
            v = ventes(info["code"], annee)
            if v is None:
                continue
            trouvees += 1
            annees_utilisees.add(annee)
            for t, m2 in v:
                par_type[t].append(m2)
        entry = {"nom": info["nom"], "cp": info["codesPostaux"][0], "population": info.get("population")}
        for t, vals in par_type.items():
            secteur[t] += vals
            r = resume(vals)
            if r:
                entry[t] = r
        communes[info["code"]] = entry
        print(f"  {info['nom']:24s} maisons={len(par_type['maison']):4d} apparts={len(par_type['appartement']):4d}")

    if not secteur["maison"]:
        print("ECHEC : aucune donnée DVF récupérée. Fichier précédent conservé.")
        return 1
    OUT.write_text(json.dumps({
        "mis_a_jour": datetime.now(timezone.utc).isoformat(),
        "annees": sorted(annees_utilisees),
        "secteur": {t: resume(v) for t, v in secteur.items()},
        "communes": communes,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print("OK :", json.dumps({t: resume(v) for t, v in secteur.items()}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
