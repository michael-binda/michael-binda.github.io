#!/usr/bin/env python3
"""Synchronise les biens depuis la page conseiller WeInvest vers data/biens.json.

- Lit la page conseiller (biens à vendre + biens vendus).
- Lit la fiche de chaque bien en vente pour la description, les photos, le DPE...
- En cas d'échec ou de résultat incohérent, conserve les dernières données valides
  et sort avec un code d'erreur (ce qui déclenche l'e-mail d'alerte GitHub).

Aucune dépendance : Python 3 standard uniquement.
"""
import html
import json
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
OUT = ROOT / "data" / "biens.json"
BASE = "https://weinvest.fr"
UA = "Mozilla/5.0 (compatible; site-conseiller-sync/1.0)"
DETAIL_MAX_AGE_H = 12  # on ne relit une fiche inchangée que toutes les 12 h


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "fr"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read().decode("utf-8", "replace")


def text(fragment):
    fragment = re.sub(r"<svg.*?</svg>", "", fragment, flags=re.S)
    fragment = re.sub(r"<[^>]+>", " ", fragment)
    return re.sub(r"\s+", " ", html.unescape(fragment)).strip()


def first(pattern, s, flags=re.S):
    m = re.search(pattern, s, flags)
    return m.group(1) if m else None


def number(s):
    """'52,3 m²' -> 52.3 ; '150 000 €' -> 150000"""
    if not s:
        return None
    m = re.search(r"\d[\d\s  .]*(?:,\d+)?", s)
    if not m:
        return None
    v = re.sub(r"[\s  .]", "", m.group(0)).replace(",", ".")
    try:
        f = float(v)
    except ValueError:
        return None
    return int(f) if f == int(f) else f


def raw_image(url):
    """Retire le préfixe de redimensionnement du CDN pour garder l'URL d'origine."""
    return re.sub(r"/cdn-cgi/image/[^/]+", "", url)


def parse_cards(page):
    parts = re.split(r'(?=<a [^>]*class="wi-property-card")', page)[1:]
    biens, seen = [], set()
    for c in parts:
        href = first(r'<a [^>]*href="(/[^"]+)"', c[:600])
        if not href or href in seen:
            continue
        seen.add(href)
        head = c[: c.find("wi-property-card__specs")] if "wi-property-card__specs" in c else c
        vendu = "wi-property-card__banner" in head and "endu" in (first(r'wi-property-card__banner">([^<]*)<', head) or "")
        addr = text(first(r'wi-property-card__address-line">(.*?)</span>', c) or "")
        m = re.match(r"(\d{5})\s+(.*)", addr)
        specs = [text(s) for s in re.findall(r'wi-property-card__spec-value">(.*?)</span>', c)]
        surface = next((number(s) for s in specs if "m²" in s), None)
        chambres = next((number(s) for s in specs if "chambre" in s), None)
        img = first(r'<img class="wi-property-carousel__img" src="([^"]+)"', c)
        slug = href.rstrip("/").split("/")[-1]
        biens.append({
            "slug": slug,
            "url": BASE + href,
            "type": text(first(r'wi-ribbon-title__text">(.*?)</span>', c) or "Bien"),
            "statut": "vendu" if vendu else "en_vente",
            "badge": text(first(r'wi-qualifier-pill[^"]*">(.*?)</span>', head) or "") or None,
            "prix": None if vendu else number(first(r'wi-property-card__price">(.*?)</p>', c)),
            "cp": m.group(1) if m else "",
            "ville": m.group(2) if m else addr,
            "surface": surface,
            "chambres": chambres,
            "dpe": (first(r'wi-energy-badge" data-grade="([a-g])"', c) or "").upper() or None,
            "photos": [raw_image(html.unescape(img))] if img else [],
        })
    return biens


def parse_detail(page):
    d = {}
    for raw in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', page, re.S):
        try:
            j = json.loads(raw)
        except ValueError:
            continue
        if isinstance(j, dict) and j.get("@type") == "RealEstateListing":
            about = j.get("about") or {}
            geo = about.get("geo") or {}
            imgs = j.get("image") or []
            d["titre"] = j.get("name")
            d["photos"] = [imgs] if isinstance(imgs, str) else list(imgs)
            d["date_publication"] = j.get("datePosted")
            d["pieces"] = about.get("numberOfRooms") or None
            if about.get("numberOfBedrooms"):
                d["chambres"] = about["numberOfBedrooms"]
            if (about.get("yearBuilt") or 0) > 1000:
                d["annee"] = about["yearBuilt"]
            if geo.get("latitude"):
                d["lat"], d["lon"] = geo["latitude"], geo["longitude"]
            price = (j.get("offers") or {}).get("price")
            if price:
                d["prix"] = int(price)

    prose = first(r'class="wi-property-description__prose"[^>]*>(.*?)</div>', page)
    if prose:
        prose = re.sub(r"<br\s*/?>|</p>|</li>", "\n", prose)
        lines = [text(l) for l in prose.split("\n")]
        d["description"] = "\n".join(l for l in lines if l)

    specs = {}
    for label, value in re.findall(
        r'wi-property-specs__label">(.*?)</dt>.*?wi-property-specs__value">(.*?)</dd>', page, re.S
    ):
        specs[text(label)] = text(value)
    for label, value in re.findall(
        r'wi-property-specs__financial-label">(.*?)</d[td]>.*?wi-property-specs__financial-value">(.*?)</d[td]>',
        page, re.S,
    ):
        specs[text(label)] = text(value)
    for k in ("Type de bien", "Ville", "Prix"):
        specs.pop(k, None)
    d["caracteristiques"] = specs
    d["reference"] = specs.get("Référence")

    meta = first(r'class="wi-property-hero__price-meta"[^>]*>(.*?)</\w+>', page)
    if meta:
        d["prix_mention"] = text(meta).split("·")[0].strip()

    i = page.find('class="wi-property-energy__panels"')
    if i > 0:
        energy = text(page[i : i + 12000])
        kwh = first(r"(\d+)\s*kWh", energy, 0)
        co2 = first(r"(\d+)\s*kg\s*CO", energy, 0)
        if kwh:
            d["dpe_kwh"] = int(kwh)
        if co2:
            d["ges_kg"] = int(co2)
    return d


def load_previous():
    try:
        return json.loads(OUT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def main():
    previous = load_previous()
    prev_by_slug = {b["slug"]: b for b in (previous or {}).get("biens", [])}
    now = datetime.now(timezone.utc)

    try:
        page = fetch(CONFIG["weinvest_url"])
        biens = parse_cards(page)
    except Exception as e:  # réseau, page indisponible...
        print(f"ECHEC : page conseiller illisible ({e}). Données précédentes conservées.")
        return 1

    en_vente = [b for b in biens if b["statut"] == "en_vente"]
    prev_en_vente = [b for b in prev_by_slug.values() if b["statut"] == "en_vente"]
    # Garde-fou : une page qui ne renvoie plus rien, ou qui perd d'un coup plus de
    # la moitié des biens, signale un changement du site source, pas une vraie mise à jour.
    if not biens or (len(prev_en_vente) >= 4 and len(en_vente) < len(prev_en_vente) / 2):
        print(f"ECHEC : résultat incohérent ({len(en_vente)} biens en vente contre "
              f"{len(prev_en_vente)} avant). Données précédentes conservées.")
        return 1

    erreurs = 0
    for b in en_vente:
        old = prev_by_slug.get(b["slug"])
        fresh = False
        if old and old.get("detail_lu"):
            age = (now - datetime.fromisoformat(old["detail_lu"])).total_seconds() / 3600
            fresh = age < DETAIL_MAX_AGE_H and old.get("prix") == b["prix"] and old.get("badge") == b["badge"]
        if fresh:
            keep = {k: v for k, v in old.items() if k not in b or k in ("photos", "chambres")}
            b.update(keep)
            continue
        try:
            time.sleep(0.6)
            detail = parse_detail(fetch(b["url"]))
            if not detail.get("photos"):
                detail.pop("photos", None)
            b.update({k: v for k, v in detail.items() if v not in (None, "", {})})
            b["detail_lu"] = now.isoformat()
        except Exception as e:
            erreurs += 1
            print(f"  fiche illisible : {b['slug']} ({e})")
            if old:  # on garde l'ancienne fiche détaillée
                b.update({k: v for k, v in old.items() if k not in b})

    for b in biens:
        old = prev_by_slug.get(b["slug"])
        b["premiere_vue"] = (old or {}).get("premiere_vue") or now.isoformat()
        if not b.get("pieces"):
            n = first(r"-(\d+)-pieces?-", b["slug"], 0)
            if n:
                b["pieces"] = int(n)
        if not b.get("titre"):
            b["titre"] = (f"{b['type']} {b['pieces']} pièces à {b['ville']}" if b.get("pieces")
                          else f"{b['type']} à {b['ville']}")
        if b["statut"] == "vendu" and old:
            # un bien passé en "vendu" garde son titre et sa date d'origine
            for k in ("titre", "pieces", "date_publication"):
                if old.get(k) and not b.get(k):
                    b[k] = old[k]

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "mis_a_jour": now.isoformat(),
        "source": CONFIG["weinvest_url"],
        "biens": biens,
    }, ensure_ascii=False, indent=1), encoding="utf-8")

    nouveaux = [b["slug"] for b in biens if b["slug"] not in prev_by_slug]
    print(f"OK : {len(en_vente)} biens en vente, {len(biens) - len(en_vente)} vendus, "
          f"{len(nouveaux) if previous else 0} nouveau(x), {erreurs} fiche(s) en erreur.")
    return 1 if erreurs > len(en_vente) / 2 else 0


if __name__ == "__main__":
    sys.exit(main())
