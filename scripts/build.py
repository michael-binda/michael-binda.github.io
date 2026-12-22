#!/usr/bin/env python3
"""Génère le site statique dans dist/ à partir de data/biens.json, data/prix.json et config.json.
Aucune dépendance : Python 3 standard uniquement.  Usage : python3 scripts/build.py
"""
import html
import json
import re
import shutil
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
C = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
DATA = json.loads((ROOT / "data" / "biens.json").read_text(encoding="utf-8"))
PRIX = json.loads((ROOT / "data" / "prix.json").read_text(encoding="utf-8"))
DIST = ROOT / "dist"
B = C["base_path"].rstrip("/")
SITE = C["site_url"].rstrip("/")
NOW = datetime.now(timezone.utc)
VERSION = NOW.strftime("%Y%m%d%H%M")

e = html.escape
BIENS = DATA["biens"]
EN_VENTE = [b for b in BIENS if b["statut"] == "en_vente"]
VENDUS = [b for b in BIENS if b["statut"] == "vendu"]
NOM, TEL, VILLE = C["nom"], C["telephone"], C["ville"]


def par_commune(biens):
    """Ventes de la ville principale d'abord, puis une vente par commune à tour de rôle."""
    rang, vus = {}, {}
    for b in biens:
        vus[b["ville"]] = vus.get(b["ville"], 0) + 1
        rang[b["slug"]] = vus[b["ville"]]
    return sorted(biens, key=lambda b: (b["ville"].lower() != VILLE.lower(), rang[b["slug"]]))


VENDUS = par_commune(VENDUS)
VENDUS_VILLE = sum(b["ville"].lower() == VILLE.lower() for b in VENDUS)
TEL_HREF = "tel:" + C["telephone_e164"]
PAGES = []  # (chemin, priorité) pour le sitemap
PHOTO = B + "/assets/michael-web.jpg"      # portrait allégé pour le site (michael.jpg reste la source HD des visuels)
PHOTO_PETIT = B + "/assets/michael-petit.jpg"
PHOTO_ABS = SITE + B + "/assets/michael.jpg"
OG_DEFAULT = SITE + B + "/assets/partage-site.jpg"   # 1200 x 630 (LinkedIn, Facebook), généré par scripts/visuel_partage.py
OG_DEFAULT_ALT = f"{C['nom']}, conseiller immobilier We Invest à {C['ville']}"
LOGO_ABS = SITE + B + "/assets/logo-weinvest.png"
GEO = {"lat": 49.5197, "lon": 5.7608}   # centre de Longwy, zone d'intervention

def ico(name):
    """Pictogramme au trait, dans l'esprit de la charte (trait bleu foncé + touche turquoise décalée)."""
    return ('<div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" '
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg></div>')

ICONS = {
    "user": '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
    "pin": '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
    "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
    "network": '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5v4M12 11.5l-5.5 5.2M12 11.5l5.5 5.2"/>',
    "chart": '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
    "target": '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3"/>',
    "home": '<path d="M3 11l9-8 9 8v10H3z"/><path d="M9 21v-7h6v7"/>',
    "building": '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/>',
    "land": '<path d="M3 20h18M5 20l4-9 4 5 3-4 3 8"/><circle cx="17" cy="6" r="2"/>',
    "store": '<path d="M4 9l1-5h14l1 5M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>',
    "doc": '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
    "camera": '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/>',
    "megaphone": '<path d="M3 10v4h3l8 5V5L6 10H3z"/><path d="M17 9a4 4 0 0 1 0 6"/>',
    "search": '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>',
    "pen": '<path d="M4 20l1-4L16 5l3 3L8 19l-4 1z"/><path d="M14 7l3 3"/>',
    "folder": '<path d="M3 6h6l2 2h10v11H3z"/>',
}



def u(path):
    return B + path


def slugify(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def euro(n):
    return f"{int(round(n)):,}".replace(",", " ") + " €"


def nb(n):
    if n is None:
        return ""
    return (f"{n:,.2f}".rstrip("0").rstrip(".") if isinstance(n, float) else f"{n:,}").replace(",", " ").replace(".", ",")


def img(url, w):
    if "cdn.weinvest.fr/" in url and "/cdn-cgi/" not in url:
        return url.replace("cdn.weinvest.fr/", f"cdn.weinvest.fr/cdn-cgi/image/width={w},format=auto,quality=80/")
    return url


def og_photo(url):
    """Photo d'annonce recadrée en 1200 × 630 et forcée en JPEG : les robots de LinkedIn et Facebook
    ne lisent pas toujours le WebP/AVIF que renvoie format=auto."""
    if "cdn.weinvest.fr/" in url and "/cdn-cgi/" not in url:
        return url.replace("cdn.weinvest.fr/", "cdn.weinvest.fr/cdn-cgi/image/width=1200,height=630,fit=cover,format=jpeg,quality=82/")
    return url


def is_new(b):
    d = b.get("date_publication")
    if not d:
        return False
    try:
        return (NOW - datetime.fromisoformat(d.replace("Z", "+00:00"))).days <= 21
    except ValueError:
        return False


def compromis(b):
    return "compromis" in (b.get("badge") or "").lower()


def exclu(b):
    return "exclu" in (b.get("badge") or "").lower()


def commune_slug(nom):
    return "estimation-immobiliere-" + slugify(nom)


COMMUNES = []  # (nom, code INSEE ou None, données DVF ou None)
for _nom in C["communes"]:
    _hit = next(((code, d) for code, d in PRIX["communes"].items() if d["nom"].lower() == _nom.lower()), (None, None))
    COMMUNES.append((_nom, _hit[0], _hit[1]))
ANNEES = f"{PRIX['annees'][0]}–{PRIX['annees'][-1]}"

# --------------------------------------------------------------------------- composants


def card(b, delay=0):
    vendu = b["statut"] == "vendu"
    pills = []
    if vendu:
        pills.append('<span class="pill pill-vendu">Vendu</span>')
    else:
        if is_new(b):
            pills.append('<span class="pill pill-new">Nouveau</span>')
        if exclu(b):
            pills.append('<span class="pill pill-exclu">Exclusivité</span>')
        if compromis(b):
            pills.append('<span class="pill pill-compromis">Sous compromis</span>')
    specs = []
    if b.get("surface"):
        specs.append(f"<li>{nb(b['surface'])} m²</li>")
    if b.get("chambres"):
        specs.append(f"<li>{b['chambres']} chambre{'s' if b['chambres'] > 1 else ''}</li>")
    if b.get("dpe"):
        specs.append(f'<li class="dpe dpe-{b["dpe"]}" title="Classe énergie {b["dpe"]}">DPE {b["dpe"]}</li>')
    photo = img(b["photos"][0], 640) if b.get("photos") else ""
    kind = b["type"] + (f" · {b['pieces']} pièces" if b.get("pieces") else "")
    price = "Vendu" if vendu else euro(b["prix"]) if b.get("prix") else "Prix sur demande"
    tag = "exclu" if exclu(b) else "compromis" if compromis(b) else ""
    inner = f"""<div class="card-media">{f'<img src="{e(photo)}" alt="{e(b["titre"])}" loading="lazy" width="640" height="480">' if photo else ''}<div class="pills">{''.join(pills)}</div></div>
<div class="card-body"><p class="card-type">{e(kind)}</p><p class="card-price">{price}</p><p class="card-loc">{e(b['cp'])} {e(b['ville'])}</p><ul class="card-specs">{''.join(specs)}</ul></div>"""
    attrs = f'data-type="{slugify(b["type"])}" data-tag="{tag}" style="--d:{delay}ms"'
    if vendu:
        return f'<div class="card vendu reveal" {attrs}>{inner}</div>'
    return f'<a class="card reveal" href="{u("/biens/" + b["slug"] + "/")}" {attrs}>{inner}</a>'


def lead_form(kind, title, button, message_label="Votre message", hidden=None, intro="", message=True):
    hid = "".join(f'<input type="hidden" name="{e(k)}" value="{e(v)}">' for k, v in (hidden or {}).items())
    msg = f'<div class="field"><label for="{kind}-message">{message_label}</label><textarea id="{kind}-message" name="message"></textarea></div>' if message else ""
    return f"""<div class="lead-box">
<form class="form" data-lead="{kind}">
  {f'<h3>{title}</h3>' if title else ''}{f'<p class="muted">{intro}</p>' if intro else ''}
  {hid}
  <div class="row"><div class="field"><label for="{kind}-prenom">Prénom</label><input id="{kind}-prenom" name="prenom" required autocomplete="given-name"></div>
  <div class="field"><label for="{kind}-nom">Nom</label><input id="{kind}-nom" name="nom" required autocomplete="family-name"></div></div>
  <div class="row"><div class="field"><label for="{kind}-tel">Téléphone</label><input id="{kind}-tel" name="tel" type="tel" required autocomplete="tel"></div>
  <div class="field"><label for="{kind}-email">E-mail</label><input id="{kind}-email" name="email" type="email" required autocomplete="email"></div></div>
  {msg}
  <input class="hp" name="site_web" tabindex="-1" autocomplete="off" aria-hidden="true" aria-label="Ne pas remplir">
  <label class="consent"><input type="checkbox" name="consentement" value="oui" required>
  <span>J’accepte que mes informations soient utilisées par {NOM} pour me recontacter au sujet de ma demande. <a href="{u('/confidentialite/')}">Politique de confidentialité</a>.</span></label>
  <p class="form-err" role="alert">L’envoi n’a pas abouti. Réessayez ou appelez-moi au {TEL}.</p>
  <button class="btn btn-cta btn-block" type="submit">{button} <span class="arrow">→</span></button>
</form>
<div class="form-ok" role="status"><div class="tick" aria-hidden="true">✓</div><h3>Demande bien reçue</h3><p>Merci. Je vous rappelle sous 24 h ouvrées.<br>Besoin d’une réponse immédiate ? <a class="link" href="{TEL_HREF}">{TEL}</a></p></div>
</div>"""


def cta_band(title="Combien vaut votre bien aujourd’hui ?",
             text="Obtenez une première fourchette en 2 minutes, fondée sur les ventes réelles autour de chez vous. Gratuit et sans engagement."):
    return f"""<section class="section"><div class="wrap"><div class="cta-band reveal">
<div><h2>{title}</h2><p>{text}</p></div>
<div class="actions"><a class="btn btn-light" href="{u('/estimation/')}">Estimer mon bien <span class="arrow">→</span></a>
<a class="btn btn-ghost" href="{TEL_HREF}">{TEL}</a></div></div></div></section>"""


NAV = [("/biens/", "Biens à vendre"), ("/vendus/", "Biens vendus"), ("/vendre/", "Vendre avec moi"),
       ("/a-propos/", "À propos"), ("/contact/", "Contact")]


def page(path, title, description, body, active="", jsonld=None, scripts="", priority="0.6", noindex=False, og_image=None,
         og_alt=None, og_type="website", lastmod=None, preload_img=None, images=None):
    canonical = SITE + B + path
    act = ' class="active" aria-current="page"'
    if og_image:
        og_meta = f'<meta property="og:image" content="{e(og_image)}"><meta property="og:image:alt" content="{e(og_alt or title)}">'
        if "height=630" in og_image or og_image.endswith("partage-estimation.jpg"):
            og_meta += '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
    else:
        og_meta = (f'<meta property="og:image" content="{e(OG_DEFAULT)}"><meta property="og:image:width" content="1200">'
                   f'<meta property="og:image:height" content="630"><meta property="og:image:alt" content="{e(OG_DEFAULT_ALT)}">')
    nav = "".join(f'<a href="{u(h)}"{act if h == active else ""}>{t}</a>' for h, t in NAV)
    ld = "".join(f'<script type="application/ld+json">{json.dumps(j, ensure_ascii=False)}</script>' for j in (jsonld or []))
    towns = "".join(f'<li><a href="{u("/" + commune_slug(n) + "/")}">Estimation à {e(n)}</a></li>' for n, _, _ in COMMUNES[:8])
    maj = datetime.fromisoformat(DATA["mis_a_jour"]).astimezone().strftime("%d/%m/%Y à %Hh%M")
    out = f"""<!doctype html>
<html lang="fr" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(description)}">
{'<meta name="robots" content="noindex">' if noindex else f'<link rel="canonical" href="{e(canonical)}">'}
<meta property="og:type" content="{og_type}"><meta property="og:locale" content="fr_FR"><meta property="og:site_name" content="{e(NOM)} – Conseiller immobilier We Invest">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(description)}">
<meta property="og:url" content="{e(canonical)}">{og_meta}
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#172C40">
<link rel="icon" href="{u('/assets/favicon.svg')}" type="image/svg+xml">
<link rel="preconnect" href="https://cdn.weinvest.fr">
<link rel="preload" href="{u('/assets/fonts/SourceSansPro-Regular.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{u('/assets/fonts/SourceSansPro-SemiBold.woff2')}" as="font" type="font/woff2" crossorigin>
{f'<link rel="preload" href="{e(preload_img)}" as="image" fetchpriority="high">' if preload_img else ''}
<link rel="stylesheet" href="{u('/assets/style.css')}?v={VERSION}">
{ld}
</head>
<body>
<a class="skip" href="#contenu">Aller au contenu</a>
<header class="header"><div class="wrap header-in">
  <a class="brand" href="{u('/')}"><img class="brand-logo" src="{u('/assets/logo-weinvest.png')}" alt="We Invest" width="116" height="30"><span class="brand-name">{NOM}<span class="brand-sub">Conseiller à {VILLE}</span></span></a>
  <nav class="nav" id="nav-principale" aria-label="Navigation principale">{nav}</nav>
  <a class="header-tel" href="{TEL_HREF}">{TEL}</a>
  <a class="btn btn-cta btn-sm" href="{u('/estimation/')}">Estimer mon bien</a>
  <button class="burger" aria-label="Menu" aria-expanded="false" aria-controls="nav-principale"><span></span><span></span><span></span></button>
</div></header>
<main id="contenu">
{body}
</main>
<footer class="footer"><div class="wrap">
  <div class="footer-grid">
    <div><img class="footer-logo" src="{u('/assets/logo-weinvest-blanc.png')}" alt="We Invest" width="170" height="44" loading="lazy">
      <p class="brand-name">{NOM}</p><p>Conseiller en immobilier We Invest France<br>{C['code_postal']} {VILLE} et environs</p>
      <p><a href="{TEL_HREF}"><strong>{TEL}</strong></a></p></div>
    <div><h2 class="footer-h">Le site</h2><ul>{''.join(f'<li><a href="{u(h)}">{t}</a></li>' for h, t in NAV)}<li><a href="{u('/estimation/')}">Estimer mon bien</a></li><li><a href="{u(f'/conseiller-immobilier-{slugify(VILLE)}/')}">Conseiller immobilier à {VILLE}</a></li></ul></div>
    <div><h2 class="footer-h">Estimation par commune</h2><ul>{towns}</ul></div>
    <div><h2 class="footer-h">Informations</h2><ul>
      <li><a href="{e(C['bareme_url'])}" target="_blank" rel="noopener">Barème d’honoraires (PDF)</a></li>
      <li><a href="{u('/mentions-legales/')}">Mentions légales</a></li>
      <li><a href="{u('/confidentialite/')}">Confidentialité</a></li>
      <li><a href="{e(C['weinvest_url'])}" target="_blank" rel="noopener">Ma page We Invest</a></li></ul></div>
  </div>
  <p class="footer-slogan"><img src="{u('/assets/slogan.png')}" alt="Repensons l’immobilier" width="200" height="94" loading="lazy"></p>
  <p class="footer-legal">{NOM}, agent commercial immobilier indépendant — RSAC n° {C['rsac']} — mandataire du réseau We Invest France
  (WIF GROUP, SAS, 3 bis cours de la Gondoire, 77600 Jossigny, carte professionnelle n° CPI 7701 2026 000 000 003 délivrée par la CCI de Seine-et-Marne).
  Les prix affichés s’entendent honoraires inclus. Annonces mises à jour le {maj}.</p>
</div></footer>
<div class="mobile-bar"><a class="btn btn-dark" href="{TEL_HREF}">Appeler</a><a class="btn btn-cta" href="{u('/estimation/')}">Estimer mon bien</a></div>
<script>window.SITE={json.dumps({"base": B, "leadEndpoint": C["lead_endpoint"]})};</script>
<script src="{u('/assets/app.js')}?v={VERSION}" defer></script>
{scripts}
</body>
</html>
"""
    target = DIST / path.strip("/") / "index.html" if path.endswith("/") else DIST / path.strip("/")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(out, encoding="utf-8")
    if not noindex:
        PAGES.append((path, priority, lastmod, images or []))


# --------------------------------------------------------------------------- pages

AGENT_LD = {
    "@context": "https://schema.org", "@type": "RealEstateAgent", "@id": SITE + B + "/#agent",
    "name": f"{NOM} — Conseiller immobilier We Invest à {VILLE}", "url": SITE + B + "/", "image": PHOTO_ABS,
    "telephone": C["telephone_e164"], "email": C["email"], "logo": LOGO_ABS, "priceRange": "€€",
    "description": f"Conseiller immobilier We Invest à {VILLE} : estimation gratuite, vente de maisons et d'appartements dans le Pays-Haut.",
    "address": {"@type": "PostalAddress", "postalCode": C["code_postal"], "addressLocality": VILLE,
                "addressRegion": "Grand Est", "addressCountry": "FR"},
    "geo": {"@type": "GeoCoordinates", "latitude": GEO["lat"], "longitude": GEO["lon"]},
    "knowsLanguage": "fr",
    "founder": {"@type": "Person", "name": NOM, "jobTitle": "Conseiller immobilier", "image": PHOTO_ABS},
    "areaServed": [{"@type": "City", "name": n} for n, _, _ in COMMUNES],
    "parentOrganization": {"@type": "Organization", "name": "We Invest France", "url": "https://weinvest.fr"},
    "sameAs": [C["weinvest_url"]] + C.get("profils", []),
}
WEBSITE_LD = {"@context": "https://schema.org", "@type": "WebSite", "@id": SITE + B + "/#site", "url": SITE + B + "/",
              "name": f"{NOM} – Conseiller immobilier à {VILLE}", "inLanguage": "fr-FR", "publisher": {"@id": SITE + B + "/#agent"}}


def breadcrumb(*items):
    """Fil d'Ariane schema.org : items = (nom, chemin)."""
    return {"@context": "https://schema.org", "@type": "BreadcrumbList",
            "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": SITE + B + p} for i, (n, p) in enumerate(items)]}


def short(text, n=155):
    """Coupe proprement une description trop longue pour Google (≈ 155 caractères)."""
    text = " ".join(text.split())
    return text if len(text) <= n else text[:n - 1].rsplit(" ", 1)[0].rstrip(" ,;:—–-") + "…"

FAQ = [
    ("L’estimation est-elle vraiment gratuite ?",
     "Oui. L’estimation en ligne comme l’estimation sur place sont gratuites et sans engagement. Vous restez libre de vendre ou non, avec moi ou non."),
    ("L’estimation en ligne est-elle fiable ?",
     f"Elle donne une première fourchette, calculée à partir des ventes réellement enregistrées par l’État dans votre commune ({ANNEES}). "
     "Elle ne voit ni votre rue, ni vos travaux, ni la luminosité : c’est pourquoi je l’affine toujours gratuitement lors d’une visite."),
    ("Quel secteur couvrez-vous ?",
     "J’interviens à " + ", ".join(n for n, _, _ in COMMUNES[:9]) + " et dans les communes voisines, côté Meurthe-et-Moselle, Moselle et nord de la Meuse."),
    ("Quels sont vos honoraires ?",
     "Les honoraires suivent le barème We Invest France, consultable librement depuis ce site. Aucun frais n’est dû tant que votre bien n’est pas vendu."),
    ("Beaucoup d’acheteurs travaillent au Luxembourg : comment en tenez-vous compte ?",
     "Le bassin de Longwy attire de nombreux actifs frontaliers du Luxembourg et de la Belgique. J’adapte la présentation et la diffusion de votre bien "
     "à ce public, et chaque visite est précédée d’une étude de financement pour ne vous présenter que des acquéreurs solides."),
    ("Pourquoi passer par un conseiller We Invest ?",
     "Vous avez un interlocuteur unique du premier rendez-vous à la signature chez le notaire, avec les outils et la base d’acheteurs d’un réseau national."),
]

METHODE = [
    ("Estimation sur place", "Je visite votre bien, j’analyse les ventes récentes de votre rue et de votre quartier, et je vous remets un avis de valeur argumenté."),
    ("Stratégie de prix", "Nous fixons ensemble le prix de mise en vente : assez juste pour déclencher des visites dès les premiers jours, sans brader votre bien."),
    ("Mise en valeur", "Photos soignées, home-staging digital et annonce rédigée pour donner envie : votre bien est présenté sous son meilleur jour."),
    ("Diffusion et visites qualifiées", "Diffusion sur les grands portails et auprès des acheteurs du réseau. Chaque visite est précédée d’une étude de financement."),
    ("Négociation et signature", "Je défends votre prix, je sécurise le compromis et je vous accompagne jusqu’à la signature de l’acte chez le notaire."),
]


def avis_block():
    google = (f'<a class="btn btn-dark" href="{e(C["google_avis_url"])}" target="_blank" rel="noopener">Laisser un avis Google</a>'
              if C.get("google_avis_url") else "")
    note = ""
    if C.get("google_note") and C.get("google_avis_nombre"):
        note = (f'<p class="lead"><strong>{e(C["google_note"])}/5 sur Google</strong>, d’après {C["google_avis_nombre"]} avis clients '
                f'({e(C["google_avis_date"])}). <a class="link" href="{e(C["google_fiche_url"])}" target="_blank" rel="noopener">Lire les avis sur Google</a></p>\n')
    return f"""<div class="panel center reveal"><p class="kicker">Avis clients</p><h2>Ce que mes clients pensent de mon travail</h2>
{note}<p>Je recueille aussi des avis contrôlés par Opinion System, organisme indépendant.</p>
<p><iframe src="https://www.opinionsystem.fr/company_rating.php?company_id={e(C['opinion_system_id'])}&professional_activity_id=0&language=fr-FR&text_color=000000"
title="Avis certifiés Opinion System" width="300" height="22" loading="lazy" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" style="border:0;max-width:100%"></iframe></p>
{google}</div>"""


def bars(limit=None):
    rows = [(n, code, d) for n, code, d in COMMUNES if d and d.get("maison")]
    rows.sort(key=lambda r: -r[2]["maison"]["median"])
    top = max(r[2]["maison"]["median"] for r in rows)
    out = []
    for n, _, d in rows[:limit]:
        m = d["maison"]["median"]
        out.append(f'<a class="bar-row" href="{u("/" + commune_slug(n) + "/")}"><span>{e(n)}</span>'
                   f'<span class="bar-track"><span class="bar-fill" style="--w:{round(m / top * 100)}%"></span></span>'
                   f'<span class="bar-val">{nb(m)} €/m²</span></a>')
    return f'<div class="bars reveal">{"".join(out)}</div>'


def home():
    recents = sorted([b for b in EN_VENTE if not compromis(b)], key=lambda b: b.get("date_publication") or "", reverse=True)[:6]
    sold = "".join(card(b) for b in VENDUS[:14]).replace(" reveal", "")
    why = [
        ("user", "Un seul interlocuteur", "De l’estimation à la signature chez le notaire, vous n’avez qu’un contact : moi. Joignable, réactif, impliqué."),
        ("pin", "Le marché local, rue par rue", f"Je vends à {VILLE} et dans les communes voisines toute l’année. Je connais les prix réels, pas les prix affichés."),
        ("globe", "Les acheteurs frontaliers", "Luxembourg et Belgique sont à quelques minutes. Je sais où trouver ces acquéreurs et comment leur parler de votre bien."),
        ("network", "La force d’un réseau national", "Outils digitaux, home-staging virtuel, diffusion maximale et base d’acheteurs We Invest au service de votre vente."),
    ]
    body = f"""
<section class="hero"><div class="wrap hero-grid">
  <div>
    <p class="kicker reveal">Conseiller immobilier à {VILLE} et environs</p>
    <h1 class="reveal" style="--d:80ms">Vendez votre bien <em>au bon prix</em>, sans y passer vos soirées.</h1>
    <p class="lead reveal" style="--d:160ms">Je suis {NOM}. J’estime, je mets en valeur et je vends votre maison ou votre appartement dans le Pays-Haut, avec un seul objectif : le meilleur prix, dans le bon délai.</p>
    <form class="hero-form reveal" style="--d:240ms" action="{u('/estimation/')}" method="get">
      <input name="adresse" placeholder="Adresse de votre bien (ex. 12 rue de Metz, Longwy)" aria-label="Adresse du bien à estimer" autocomplete="off">
      <button class="btn btn-cta" type="submit">Estimer mon bien <span class="arrow">→</span></button>
    </form>
    <div class="hero-note reveal" style="--d:320ms"><span>Gratuit</span><span>Résultat en 2 minutes</span><span>Fondé sur les ventes réelles</span></div>
  </div>
  <div class="hero-visual reveal" style="--d:200ms">
    <div class="hero-photo"><img src="{e(PHOTO)}" alt="{NOM}, conseiller immobilier We Invest à {VILLE}" width="800" height="1200" fetchpriority="high"></div>
    <div class="float-card a"><span class="float-dot"></span><div><strong>{len(VENDUS)}</strong>biens vendus<br>dans le secteur</div></div>
    <div class="float-card b"><div><strong>24 h</strong>pour vous rappeler</div></div>
  </div>
</div></section>

<section class="stats-band"><div class="wrap"><div class="stats reveal">
  <div class="stat"><b data-count="{len(VENDUS)}">{len(VENDUS)}</b><span>biens vendus</span></div>
  <div class="stat"><b data-count="{len(EN_VENTE)}">{len(EN_VENTE)}</b><span>biens actuellement en vente</span></div>
  <div class="stat"><b data-count="{len(COMMUNES)}">{len(COMMUNES)}</b><span>communes couvertes</span></div>
  <div class="stat"><b data-count="{PRIX['secteur']['maison']['ventes'] + PRIX['secteur']['appartement']['ventes']}">{nb(PRIX['secteur']['maison']['ventes'] + PRIX['secteur']['appartement']['ventes'])}</b><span>ventes locales analysées</span></div>
</div></div></section>

<section class="section"><div class="wrap">
  <p class="kicker reveal">Pourquoi me confier votre vente</p>
  <h2 class="reveal">Un mandat, c’est une promesse de résultat.</h2>
  <p class="lead reveal">Vendre un bien, c’est souvent le projet d’une vie. Voici ce que vous obtenez en travaillant avec moi.</p>
  <div class="grid g4" style="margin-top:40px">{''.join(f'<div class="feature reveal" style="--d:{i * 90}ms">{ico(icn)}<h3>{t}</h3><p>{p}</p></div>' for i, (icn, t, p) in enumerate(why))}</div>
</div></section>

<section class="section section-white"><div class="wrap">
  <div class="head-row"><div><p class="kicker reveal">Mes biens à vendre</p><h2 class="reveal">Les dernières annonces</h2></div>
  <a class="btn btn-ghost reveal" href="{u('/biens/')}">Voir les {len(EN_VENTE)} biens <span class="arrow">→</span></a></div>
  <div class="grid g3">{''.join(card(b, i % 3 * 90) for i, b in enumerate(recents))}</div>
</div></section>

<section class="section section-dark"><div class="wrap split">
  <div><p class="kicker reveal">Ma méthode</p><h2 class="reveal">Cinq étapes, un seul cap : vendre au bon prix.</h2>
  <p class="lead reveal">Pas de surprise, pas de zone d’ombre : vous savez à chaque instant où en est votre vente.</p>
  <p class="reveal"><a class="btn btn-cta" href="{u('/estimation/')}">Commencer par l’estimation <span class="arrow">→</span></a></p></div>
  <div class="steps">{''.join(f'<div class="step reveal" style="--d:{i * 110}ms"><h3>{t}</h3><p>{p}</p></div>' for i, (t, p) in enumerate(METHODE))}</div>
</div></section>

<section class="section"><div class="wrap">
  <div class="head-row"><div><p class="kicker reveal">La preuve par l’exemple</p><h2 class="reveal">{len(VENDUS)} biens déjà vendus{f", dont {VENDUS_VILLE} à {VILLE}" if VENDUS_VILLE > 1 else ""}</h2></div>
  <a class="btn btn-ghost reveal" href="{u('/vendus/')}">Voir toutes les ventes <span class="arrow">→</span></a></div>
</div>
<div class="marquee reveal"><div class="marquee-track">{sold}{sold}</div></div></section>

<section class="section section-white"><div class="wrap split">
  <div><p class="kicker reveal">Les prix près de chez vous</p><h2 class="reveal">Le prix réel des maisons, commune par commune</h2>
  <p class="lead reveal">Prix médian au m² des maisons réellement vendues, d’après les actes enregistrés par l’État. Cliquez sur votre commune pour le détail.</p>
  <p class="reveal"><a class="link" href="{u('/estimation/')}">Calculer la valeur de mon bien →</a></p></div>
  <div>{bars(10)}<p class="source">Source : Demandes de valeurs foncières (DVF), data.gouv.fr — ventes {ANNEES}.</p></div>
</div></section>

<section class="section"><div class="wrap">
  <div class="reveal" style="margin-bottom:40px"><h2>Vous cherchez un professionnel de l’immobilier à {VILLE} ?</h2>
  <p class="lead">Je suis {NOM}, conseiller immobilier indépendant du réseau We Invest. J’accompagne les vendeurs et les acheteurs à {VILLE} et dans {len(COMMUNES) - 1} communes voisines. J’ai déjà vendu {len(VENDUS)} biens dans le secteur.</p>
  <p><a class="link" href="{u(f'/conseiller-immobilier-{slugify(VILLE)}/')}">Mon activité, mes ventes et les prix à {VILLE} →</a></p></div>
  {avis_block()}</div></section>

<section class="section section-white"><div class="wrap">
  <div class="center"><p class="kicker reveal">Questions fréquentes</p><h2 class="reveal">Ce que les vendeurs me demandent</h2></div>
  <div class="faq reveal">{''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q, a in FAQ)}</div>
</div></section>
{cta_band()}
"""
    faq_ld = {"@context": "https://schema.org", "@type": "FAQPage",
              "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in FAQ]}
    page("/", f"Conseiller immobilier à {VILLE} – Estimation gratuite | {NOM}",
         short(f"Vendez votre maison ou appartement à {VILLE} et environs avec {NOM}, conseiller We Invest. Estimation gratuite en 2 minutes, {len(VENDUS)} biens vendus."),
         body, jsonld=[AGENT_LD, WEBSITE_LD, faq_ld], priority="1.0", lastmod=DATA["mis_a_jour"], preload_img=PHOTO)


def biens_list():
    ordered = sorted(EN_VENTE, key=lambda b: (compromis(b), -(datetime.fromisoformat((b.get("date_publication") or "2000-01-01T00:00:00+00:00").replace("Z", "+00:00")).timestamp())))
    types = {}
    for b in EN_VENTE:
        types[b["type"]] = types.get(b["type"], 0) + 1
    chips = f'<button class="chip on" data-filter="tous">Tous <small>{len(EN_VENTE)}</small></button>'
    chips += "".join(f'<button class="chip" data-filter="{slugify(t)}">{e(t)}s <small>{n}</small></button>' for t, n in sorted(types.items(), key=lambda x: -x[1]))
    if any(exclu(b) for b in EN_VENTE):
        chips += f'<button class="chip" data-filter="exclu">Exclusivités <small>{sum(exclu(b) for b in EN_VENTE)}</small></button>'
    body = f"""<section class="page-hero"><div class="wrap"><p class="kicker">Biens à vendre</p>
<h1>{len(EN_VENTE)} biens à vendre autour de {VILLE}</h1>
<p class="lead">Maisons, appartements et terrains que je propose actuellement. Les annonces sont synchronisées automatiquement : ce que vous voyez est à jour.</p></div></section>
<section class="section" style="padding-top:0"><div class="wrap">
<div class="filters">{chips}</div>
<div class="grid g3" id="biens">{''.join(card(b, i % 3 * 80) for i, b in enumerate(ordered))}</div>
<p id="biens-vide" class="muted center" hidden>Aucun bien dans cette catégorie pour le moment.</p>
</div></section>
{cta_band("Vous vendez pour acheter ?", "Commencez par connaître la valeur de votre bien actuel : c’est la base de tout projet d’achat serein.")}"""
    page("/biens/", f"Maisons et appartements à vendre à {VILLE} | {NOM}",
         short(f"{len(EN_VENTE)} maisons, appartements et terrains à vendre à {VILLE}, Gorcy, Réhon, Mexy et alentours. Annonces à jour, visites sur rendez-vous."),
         body, active="/biens/", priority="0.9", lastmod=DATA["mis_a_jour"],
         jsonld=[breadcrumb(("Accueil", "/"), ("Biens à vendre", "/biens/")), {
             "@context": "https://schema.org", "@type": "ItemList", "name": f"Biens à vendre à {VILLE} et environs",
             "numberOfItems": len(ordered),
             "itemListElement": [{"@type": "ListItem", "position": i, "url": SITE + B + "/biens/" + b["slug"] + "/", "name": b["titre"]}
                                 for i, b in enumerate(ordered, 1)]}])


def bien_detail(b):
    photos = b.get("photos") or []
    lazy = 'loading="lazy"'
    thumbs = "".join(f'<button type="button" aria-label="Agrandir la photo {i + 1}"><img src="{e(img(p, 1200 if i == 0 else 600))}" alt="{e(b["titre"])} — photo {i + 1}" {'fetchpriority="high"' if i == 0 else lazy}></button>'
                     for i, p in enumerate(photos[:5]))
    gallery = (f'<div class="gallery" data-photos="{e(json.dumps([img(p, 1600) for p in photos]))}">{thumbs}'
               f'<span class="gallery-count">{len(photos)} photos</span></div>') if photos else ""
    facts = []
    if b.get("surface"):
        facts.append(f"{nb(b['surface'])} m²")
    if b.get("pieces"):
        facts.append(f"{b['pieces']} pièces")
    if b.get("chambres"):
        facts.append(f"{b['chambres']} chambre{'s' if b['chambres'] > 1 else ''}")
    if b.get("dpe"):
        facts.append(f"DPE {b['dpe']}")
    if b.get("badge"):
        facts.append(b["badge"])
    car = b.get("caracteristiques") or {}
    specs = "".join(f"<div><dt>{e(k)}</dt><dd>{e(v)}</dd></div>" for k, v in car.items() if k != "Honoraires")
    letters = "ABCDEFG"

    def scale(active):
        return '<div class="scale">' + "".join(f'<span class="dpe-{l}{" on" if l == active else ""}">{l}</span>' for l in letters) + "</div>"

    energy = ""
    if b.get("dpe"):
        energy = f"""<h2 style="margin-top:44px">Performance énergétique</h2><div class="energy">
<div class="panel"><b>Classe énergie (DPE)</b>{scale(b['dpe'])}{f'<p class="muted" style="margin:14px 0 0">{b["dpe_kwh"]} kWh/m²/an</p>' if b.get('dpe_kwh') else ''}</div>
{f'<div class="panel"><b>Émissions de gaz à effet de serre</b><p style="font-family:var(--serif);font-size:1.6rem;margin:10px 0 0">{b["ges_kg"]} kg CO₂/m²/an</p></div>' if b.get('ges_kg') else ''}</div>"""
    status = '<p class="pill pill-compromis" style="display:inline-block">Sous compromis</p>' if compromis(b) else ""
    mention = e(b.get("prix_mention") or "honoraires inclus")
    body = f"""<div class="wrap">
<nav class="crumbs" aria-label="Fil d’Ariane"><a href="{u('/')}">Accueil</a> › <a href="{u('/biens/')}">Biens à vendre</a> › <span aria-current="page">{e(b['titre'])}</span></nav>
{gallery}
<div class="detail">
  <div>
    <p class="kicker">{e(b['type'])} à vendre{' · Réf. ' + e(b['reference']) if b.get('reference') else ''}</p>
    <h1>{e(b['titre'])}</h1>
    <p class="lead" style="margin:0">{e(b['cp'])} {e(b['ville'])}</p>
    {status}
    <p class="detail-price">{euro(b['prix']) if b.get('prix') else 'Prix sur demande'}</p>
    <p class="muted" style="font-size:.9rem">{mention} · <a href="{e(C['bareme_url'])}" target="_blank" rel="noopener">barème d’honoraires</a></p>
    <div class="facts">{''.join(f'<span class="fact">{e(f)}</span>' for f in facts)}</div>
    {f'<h2>Description</h2><div class="prose">{e(b["description"])}</div>' if b.get('description') else ''}
    {f'<h2 style="margin-top:44px">Caractéristiques</h2><dl class="specs">{specs}</dl>' if specs else ''}
    {energy}
    <p style="margin-top:36px"><a class="link" href="{e(b['url'])}" target="_blank" rel="noopener">Voir l’annonce complète sur weinvest.fr →</a></p>
  </div>
  <aside class="sticky"><div class="panel">
    <div class="agent"><img src="{e(PHOTO_PETIT)}" alt="{NOM}" width="62" height="62"><div><b>{NOM}</b><span class="muted">Votre conseiller We Invest</span></div></div>
    <a class="btn btn-dark btn-block" href="{TEL_HREF}" style="margin-bottom:18px">{TEL}</a>
    {lead_form('visite', 'Visiter ce bien', 'Demander une visite', 'Vos disponibilités ou questions', {'bien': b['titre'] + ' — ' + (b.get('reference') or b['slug']), 'bien_url': b['url']})}
  </div></aside>
</div></div>
{cta_band("Vous avez un bien à vendre dans le secteur ?", "Découvrez sa valeur en 2 minutes, à partir des ventes réelles de votre commune.")}"""
    ld = {"@context": "https://schema.org", "@type": "RealEstateListing", "name": b["titre"], "url": SITE + B + "/biens/" + b["slug"] + "/",
          "image": photos[:8],
          "about": {"@type": "Apartment" if b["type"] == "Appartement" else "House" if b["type"] == "Maison" else "Place",
                    "name": b["titre"],
                    "address": {"@type": "PostalAddress", "postalCode": b["cp"], "addressLocality": b["ville"], "addressCountry": "FR"}},
          "offers": {"@type": "Offer", "priceCurrency": "EUR", "businessFunction": "http://purl.org/goodrelations/v1#Sell",
                     "availability": "https://schema.org/LimitedAvailability" if compromis(b) else "https://schema.org/InStock",
                     "offeredBy": {"@id": SITE + B + "/#agent"}}}
    if b.get("prix"):
        ld["offers"]["price"] = b["prix"]
    if b.get("date_publication"):
        ld["datePosted"] = b["date_publication"]
    if b.get("description"):
        ld["description"] = short(b["description"], 300)
    if b.get("lat") and b.get("lon"):
        ld["about"]["geo"] = {"@type": "GeoCoordinates", "latitude": b["lat"], "longitude": b["lon"]}
    if b.get("surface"):
        ld["about"]["floorSize"] = {"@type": "QuantitativeValue", "value": b["surface"], "unitCode": "MTK"}
    if b.get("pieces"):
        ld["about"]["numberOfRooms"] = b["pieces"]
    if b.get("chambres"):
        ld["about"]["numberOfBedrooms"] = b["chambres"]
    prix_txt = f"{euro(b['prix'])} {mention}" if b.get("prix") else "Prix sur demande"
    desc = short(f"{b['titre']} — {prix_txt}. " + (f"{nb(b['surface'])} m²" + (f", {b['chambres']} ch." if b.get("chambres") else "") + ", " if b.get("surface") else "")
                 + (f"DPE {b['dpe']}. " if b.get("dpe") else "") + f"Visite sur rendez-vous avec {NOM}, {TEL}.")
    title = f"{b['titre']} – {euro(b['prix'])}" if b.get("prix") else b["titre"]
    if b.get("reference") and sum(x["titre"] == b["titre"] and x.get("prix") == b.get("prix") for x in EN_VENTE) > 1:
        title += f" (réf. {b['reference']})"  # deux annonces identiques : titres distincts pour Google
    if len(title) + len(NOM) + 3 <= 65:
        title += f" | {NOM}"
    page("/biens/" + b["slug"] + "/", title, desc, body,
         active="/biens/", jsonld=[ld, breadcrumb(("Accueil", "/"), ("Biens à vendre", "/biens/"), (b["titre"], "/biens/" + b["slug"] + "/"))],
         priority="0.8", og_image=og_photo(photos[0]) if photos else None, og_alt=b["titre"],
         lastmod=b.get("date_publication"), images=photos[:10], preload_img=img(photos[0], 1200) if photos else None)


def vendus():
    by_town = {}
    for b in VENDUS:
        by_town[b["ville"]] = by_town.get(b["ville"], 0) + 1
    top = sorted(by_town.items(), key=lambda x: -x[1])
    body = f"""<section class="page-hero"><div class="wrap"><p class="kicker">Biens vendus</p>
<h1>{len(VENDUS)} ventes menées à leur terme</h1>
<p class="lead">Des maisons et des appartements vendus dans {len(by_town)} communes du secteur, dont {top[0][1]} à {e(top[0][0])}. Le vôtre peut être le prochain.</p>
<p><a class="btn btn-cta" href="{u('/estimation/')}">Estimer mon bien <span class="arrow">→</span></a></p></div></section>
<section class="section" style="padding-top:0"><div class="wrap"><div class="grid g4">{''.join(card(b, i % 4 * 70) for i, b in enumerate(VENDUS))}</div></div></section>
{cta_band()}"""
    page("/vendus/", f"Biens vendus à {VILLE} et environs | {NOM}",
         short(f"{len(VENDUS)} maisons et appartements vendus par {NOM} à {', '.join(t for t, _ in top[:5])}. Confiez-moi la vente de votre bien."),
         body, active="/vendus/", priority="0.7", lastmod=DATA["mis_a_jour"],
         jsonld=[breadcrumb(("Accueil", "/"), ("Biens vendus", "/vendus/"))])


def estimation():
    def choice(name, value, label, icon="", small=""):
        svg = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" '
               'stroke-linejoin="round" aria-hidden="true">' + ICONS[icon] + '</svg>') if icon else ""
        return (f'<label class="choice"><input type="radio" name="{name}" value="{value}"><span>'
                f'{svg}{label}{f"<small>{small}</small>" if small else ""}</span></label>')

    def nav(first=False, label="Continuer"):
        back = "" if first else '<button class="est-back" type="button" data-back><span aria-hidden="true">←</span> Retour</button>'
        return (f'<p class="form-err" role="alert"></p><div class="est-nav">{back or "<span></span>"}'
                f'<button class="btn btn-cta" type="button" data-next>{label} <span class="arrow" aria-hidden="true">→</span></button></div>')

    def h2(step, text):
        return f'<h2 id="est-h-{step}" tabindex="-1">{text}</h2>'

    req = '<span class="req" aria-hidden="true">*</span>'
    opt = '<span class="opt">(facultatif)</span>'

    body = f"""<section class="page-hero"><div class="wrap center"><p class="kicker">Estimation gratuite</p>
<h1 style="margin-inline:auto">Combien vaut votre bien ?</h1>
<p class="lead">Six questions, deux minutes. Une fourchette fondée sur les ventes réelles de votre commune.</p></div></section>
<section class="section" style="padding-top:0"><div class="wrap"><div class="est-shell panel" id="estimation">
<div class="progress" role="progressbar" aria-label="Avancement de l’estimation" aria-valuemin="0" aria-valuemax="6" aria-valuenow="1" aria-valuetext="Étape 1 sur 6"><i></i></div>
<div class="progress-label"><span class="progress-n" aria-live="polite">Étape 1 sur 6</span><span>Gratuit · sans engagement</span></div>
<p class="est-legend muted">Les champs marqués {req.replace(' aria-hidden="true"', '')} sont obligatoires.</p>

<div class="est-step active" data-step="adresse" role="group" aria-labelledby="est-h-adresse">{h2('adresse', 'Où se situe votre bien ?')}
<p class="muted" id="est-adresse-aide">L’adresse sert uniquement à retrouver les ventes comparables autour de chez vous.</p>
<div class="field ac"><label for="est-adresse">Adresse du bien {req}</label>
<input id="est-adresse" name="adresse" placeholder="Ex. 12 rue de Metz, Longwy" autocomplete="off" required aria-required="true"
 role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="est-adresse-liste" aria-describedby="est-adresse-aide" enterkeyhint="next">
<div class="ac-list" id="est-adresse-liste" role="listbox" aria-label="Adresses proposées"></div>
<p class="sr-only" aria-live="polite" id="est-adresse-statut"></p></div>
{nav(first=True)}</div>

<div class="est-step" data-step="type" role="group" aria-labelledby="est-h-type">{h2('type', 'Quel type de bien ?')}
<div class="choices c4" role="radiogroup" aria-labelledby="est-h-type" aria-required="true">{choice('type', 'maison', 'Maison', 'home')}{choice('type', 'appartement', 'Appartement', 'building')}{choice('type', 'terrain', 'Terrain', 'land')}{choice('type', 'autre', 'Autre', 'store', 'immeuble, local…')}</div>
{nav()}</div>

<div class="est-step" data-step="surface" role="group" aria-labelledby="est-h-surface">{h2('surface', 'Quelle est sa surface ?')}
<div class="form"><div class="row">
<div class="field" data-only="maison appartement autre"><label for="est-surface">Surface habitable (m²) {req}</label><input id="est-surface" name="surface" type="text" inputmode="decimal" autocomplete="off" required aria-required="true" placeholder="Ex. 95" enterkeyhint="next"></div>
<div class="field" data-only="maison appartement autre"><label for="est-pieces">Nombre de pièces {opt}</label><select id="est-pieces" name="pieces"><option value="">—</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option><option>6</option><option>7 ou plus</option></select></div>
</div><div class="field" data-only="maison terrain"><label for="est-terrain">Surface du terrain (m²) <span data-only="terrain" hidden>{req}</span><span data-only="maison">{opt}</span></label><input id="est-terrain" name="terrain" type="text" inputmode="decimal" autocomplete="off" placeholder="Ex. 450" enterkeyhint="next"></div></div>
{nav()}</div>

<div class="est-step" data-step="etat" role="group" aria-labelledby="est-h-etat">{h2('etat', 'Dans quel état est-il ?')}
<div data-only="maison appartement autre">
<div class="choices" role="radiogroup" aria-labelledby="est-h-etat" aria-required="true">{choice('etat', 'renover', 'À rénover', '', 'gros travaux à prévoir')}{choice('etat', 'rafraichir', 'À rafraîchir', '', 'peintures, sols, décoration')}{choice('etat', 'bon', 'Bon état', '', 'habitable sans travaux')}{choice('etat', 'neuf', 'Refait à neuf ou récent', '', 'rénové il y a moins de 5 ans')}</div>
<div class="form"><div class="row">
<div class="field"><label for="est-dpe">Classe énergie (DPE)</label><select id="est-dpe" name="dpe"><option value="inconnu">Je ne sais pas</option><option value="ab">A ou B</option><option value="cd">C ou D</option><option value="e">E</option><option value="fg">F ou G</option></select></div>
<fieldset class="field atouts"><legend>Les atouts</legend>
<label class="consent"><input type="checkbox" name="garage"><span>Garage ou stationnement privé</span></label>
<label class="consent"><input type="checkbox" name="exterieur"><span>Jardin, terrasse ou balcon</span></label></fieldset>
</div></div></div>
<div data-only="terrain" hidden><div class="field"><label for="est-constructible">Le terrain est-il constructible ?</label><select id="est-constructible" name="constructible"><option value="">Je ne sais pas</option><option>Oui</option><option>Non</option></select></div></div>
{nav()}</div>

<div class="est-step" data-step="projet" role="group" aria-labelledby="est-h-projet">{h2('projet', 'Quand souhaitez-vous vendre ?')}
<div class="choices" role="radiogroup" aria-labelledby="est-h-projet" aria-required="true">{choice('delai', 'Dès que possible', 'Dès que possible', '')}{choice('delai', 'Dans les 6 mois', 'Dans les 6 mois', '')}{choice('delai', 'Dans plus de 6 mois', 'Dans plus de 6 mois', '')}{choice('delai', 'Je me renseigne', 'Je me renseigne', '', 'pas de projet précis')}</div>
<div class="field"><label for="est-proprietaire">Vous êtes…</label><select id="est-proprietaire" name="proprietaire"><option>Propriétaire du bien</option><option>Héritier ou membre de la famille</option><option>Futur acquéreur</option><option>Autre</option></select></div>
{nav()}</div>

<div class="est-step" data-step="contact" role="group" aria-labelledby="est-h-contact">{h2('contact', 'Votre estimation est prête')}
<div class="locked"><b aria-hidden="true">000 000 € – 000 000 €</b><span>Indiquez où vous l’envoyer pour l’afficher</span></div>
<div class="form">
<div class="row"><div class="field"><label for="est-prenom">Prénom {req}</label><input id="est-prenom" name="prenom" autocomplete="given-name" required aria-required="true" enterkeyhint="next"></div><div class="field"><label for="est-nom">Nom {req}</label><input id="est-nom" name="nom" autocomplete="family-name" required aria-required="true" enterkeyhint="next"></div></div>
<div class="row"><div class="field"><label for="est-tel">Téléphone {req}</label><input id="est-tel" name="tel" type="tel" inputmode="tel" autocomplete="tel" required aria-required="true" placeholder="06 12 34 56 78" enterkeyhint="next"></div><div class="field"><label for="est-email">E-mail {req}</label><input id="est-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" required aria-required="true" placeholder="vous@exemple.fr" enterkeyhint="done"></div></div>
<div class="field field-check"><label class="consent"><input type="checkbox" name="consent" id="est-consent" required aria-required="true"><span>J’accepte que {NOM} utilise ces informations, ainsi que la provenance de ma visite (page et lien d’arrivée), pour m’envoyer mon estimation et me recontacter à ce sujet. Aucune revente de données. <a href="{u('/confidentialite/')}" target="_blank" rel="noopener">Politique de confidentialité<span class="sr-only"> (nouvel onglet)</span></a>. {req}</span></label></div>
</div>
{nav(label="Afficher mon estimation")}</div>

<div class="est-step result" data-step="resultat" role="group" aria-labelledby="est-h-resultat"><h2 class="kicker result-hello" id="est-h-resultat" tabindex="-1">Votre première estimation</h2>
<div class="result-body" aria-live="polite"></div>
<div class="send-status" role="status"></div>
<div class="result-actions">
<h3>Affinez-la gratuitement avec une visite</h3>
<div class="field"><label for="est-creneau">Quand puis-je vous appeler ?</label><select id="est-creneau" name="creneau"><option value="">Peu importe</option><option>En matinée</option><option>Entre midi et deux</option><option>En fin d’après-midi</option><option>En soirée</option></select></div>
<p class="form-err" role="alert"></p>
<button class="btn btn-cta btn-block" type="button" id="est-rdv">Être rappelé par {NOM} <span class="arrow" aria-hidden="true">→</span></button>
<a class="btn btn-ghost btn-block" href="{TEL_HREF}">Appeler maintenant : {TEL}</a>
</div></div>

<noscript><p>Pour estimer votre bien, appelez-moi au {TEL} ou utilisez la page <a href="{u('/contact/')}">Contact</a>.</p></noscript>
</div></div></section>

<section class="section section-white"><div class="wrap"><div class="grid g3">
<div class="feature reveal">{ico('chart')}<h3>Des ventes réelles</h3><p>Le calcul part des prix effectivement signés chez le notaire dans votre commune ({ANNEES}), pas des prix affichés dans les annonces.</p></div>
<div class="feature reveal" style="--d:90ms">{ico('target')}<h3>Une fourchette honnête</h3><p>Aucun algorithme ne remplace une visite. La fourchette est volontairement prudente : elle vous situe, elle ne vous promet rien d’irréaliste.</p></div>
<div class="feature reveal" style="--d:180ms">{ico('home')}<h3>Affinée sur place</h3><p>Je me déplace gratuitement pour vous remettre un avis de valeur précis, qui tient compte de tout ce qu’un formulaire ne voit pas.</p></div>
</div></div></section>"""
    prix_js = {"annees": PRIX["annees"], "secteur": PRIX["secteur"],
               "communes": {code: {k: v for k, v in d.items() if k in ("nom", "maison", "appartement")} for code, d in PRIX["communes"].items()}}
    scripts = f'<script>window.PRIX={json.dumps(prix_js, ensure_ascii=False)};</script><script src="{u("/assets/estimation.js")}?v={VERSION}" defer></script>'
    page("/estimation/", f"Estimation immobilière gratuite à {VILLE} | {NOM}",
         short(f"Estimez gratuitement votre maison ou appartement à {VILLE} et environs : une fourchette fondée sur les ventes réelles de votre commune, en 2 minutes."),
         body, scripts=scripts, priority="0.95", jsonld=[breadcrumb(("Accueil", "/"), ("Estimer mon bien", "/estimation/"))],
         og_image=SITE + B + "/assets/partage-estimation.jpg", og_alt=f"Estimation gratuite de votre bien à {VILLE}")


def vendre():
    body = f"""<section class="page-hero"><div class="wrap"><p class="kicker">Vendre avec moi</p>
<h1>Une vente bien menée se joue avant la première visite.</h1>
<p class="lead">Le bon prix, la bonne présentation, les bons acheteurs. Voici comment je travaille, étape par étape.</p></div></section>
<section class="section section-white"><div class="wrap split">
<div class="steps light">{''.join(f'<div class="step reveal" style="--d:{i * 90}ms"><h3>{t}</h3><p>{p}</p></div>' for i, (t, p) in enumerate(METHODE))}</div>
<div class="sticky"><div class="panel reveal" style="background:var(--paper)">
{lead_form('vente', 'Parlons de votre projet de vente', 'Être rappelé sous 24 h', 'Votre bien en quelques mots (commune, type, surface)')}</div></div>
</div></section>
<section class="section"><div class="wrap">
<p class="kicker reveal">Ce qui est inclus</p><h2 class="reveal">Tout ce que je prends en charge pour vous</h2>
<div class="grid g3" style="margin-top:36px">
<div class="feature reveal">{ico('doc')}<h3>Avis de valeur argumenté</h3><p>Une estimation écrite, appuyée sur les ventes comparables de votre quartier.</p></div>
<div class="feature reveal" style="--d:80ms">{ico('camera')}<h3>Mise en valeur</h3><p>Photos soignées et home-staging digital pour que votre bien se démarque dès la première image.</p></div>
<div class="feature reveal" style="--d:160ms">{ico('megaphone')}<h3>Diffusion maximale</h3><p>Grands portails immobiliers, réseau We Invest, acheteurs déjà identifiés et ce site.</p></div>
<div class="feature reveal">{ico('search')}<h3>Acquéreurs vérifiés</h3><p>Une étude de financement avant chaque visite : vous ne recevez que des acheteurs capables d’acheter.</p></div>
<div class="feature reveal" style="--d:80ms">{ico('folder')}<h3>Dossier administratif</h3><p>Je vous guide pour les diagnostics et les pièces à réunir, puis je prépare le dossier pour le notaire.</p></div>
<div class="feature reveal" style="--d:160ms">{ico('pen')}<h3>Jusqu’à la signature</h3><p>Négociation, compromis, suivi du financement de l’acheteur : je reste à vos côtés jusqu’à l’acte.</p></div>
</div>
<p class="muted reveal" style="margin-top:30px">Honoraires selon le <a href="{e(C['bareme_url'])}" target="_blank" rel="noopener">barème We Invest France</a>, dus uniquement en cas de vente.</p>
</div></section>
{cta_band()}"""
    page("/vendre/", f"Vendre sa maison ou son appartement à {VILLE} | {NOM}",
         f"Estimation, mise en valeur, diffusion, visites qualifiées et accompagnement jusqu’au notaire : la méthode de {NOM} pour vendre à {VILLE} au bon prix.",
         body, active="/vendre/", priority="0.8", jsonld=[breadcrumb(("Accueil", "/"), ("Vendre avec moi", "/vendre/"))])


def a_propos():
    body = f"""<section class="page-hero"><div class="wrap split">
<div><p class="kicker">À propos</p><h1>Votre projet immobilier commence ici.</h1>
<p class="lead">Je suis {NOM}, agent mandataire immobilier spécialisé sur le secteur de {VILLE} et ses environs.</p>
<p>Fort d’une parfaite connaissance du marché local, je mets mon expertise à votre service pour concrétiser vos projets d’achat, de vente ou de location.</p>
<p>Mon engagement : vous accompagner à chaque étape avec professionnalisme, transparence et efficacité.</p>
<p>Parce que l’immobilier est bien plus qu’une transaction, c’est un véritable projet de vie, je vous offre un service personnalisé et des conseils adaptés à vos besoins. Que vous soyez vendeur ou acquéreur, je suis là pour vous guider avec passion et détermination.</p>
<div class="big-numbers"><div><b>{len(VENDUS)}</b><span>biens vendus</span></div><div><b>{len(EN_VENTE)}</b><span>biens en vente</span></div><div><b>24 h</b><span>pour vous rappeler</span></div></div>
<p><a class="btn btn-cta" href="{u('/contact/')}">Me contacter <span class="arrow">→</span></a> &nbsp; <a class="btn btn-ghost" href="{TEL_HREF}">{TEL}</a></p></div>
<div class="hero-photo reveal" style="max-width:440px;margin-left:auto"><img src="{e(PHOTO)}" alt="{NOM}, conseiller immobilier We Invest à {VILLE}" width="800" height="1200"></div>
</div></section>
<section class="section section-white"><div class="wrap">
<p class="kicker reveal">Mon secteur</p><h2 class="reveal">Le Pays-Haut, de {VILLE} aux frontières</h2>
<p class="lead reveal">J’interviens dans les communes ci-dessous et leurs voisines. Cliquez sur la vôtre pour connaître les prix réellement pratiqués.</p>
<div class="town-links reveal" style="margin-top:26px">{''.join(f'<a href="{u("/" + commune_slug(n) + "/")}">{e(n)}</a>' for n, _, _ in COMMUNES)}</div>
</div></section>
<section class="section"><div class="wrap">{avis_block()}</div></section>
{cta_band()}"""
    page("/a-propos/", f"{NOM}, conseiller immobilier We Invest à {VILLE}",
         f"Qui est {NOM} ? Agent mandataire immobilier We Invest à {VILLE} : son secteur, sa façon de travailler, ses résultats.",
         body, active="/a-propos/", jsonld=[AGENT_LD, breadcrumb(("Accueil", "/"), ("À propos", "/a-propos/"))], priority="0.6", og_type="profile")


def contact():
    body = f"""<section class="page-hero"><div class="wrap split">
<div><p class="kicker">Contact</p><h1>Parlons de votre projet.</h1>
<p class="lead">Vente, achat, estimation ou simple question : je vous réponds sous 24 h ouvrées.</p>
<div class="big-numbers" style="grid-template-columns:1fr">
<div><span>Téléphone</span><b><a href="{TEL_HREF}" style="text-decoration:none">{TEL}</a></b></div>
<div><span>Secteur</span><b style="font-size:1.3rem">{C['code_postal']} {VILLE} et environs</b></div></div>
<p class="muted">Vous préférez connaître d’abord la valeur de votre bien ? <a class="link" href="{u('/estimation/')}">Estimation en ligne →</a></p></div>
<div class="panel reveal">{lead_form('contact', 'Écrivez-moi', 'Envoyer ma demande')}</div>
</div></section>"""
    page("/contact/", f"Contact – {NOM}, conseiller immobilier à {VILLE}",
         f"Contactez {NOM}, conseiller immobilier We Invest à {VILLE} : {TEL}. Réponse sous 24 h ouvrées.",
         body, active="/contact/", jsonld=[AGENT_LD, breadcrumb(("Accueil", "/"), ("Contact", "/contact/"))], priority="0.7")


def conseiller_ville():
    """Page de référence : répond à « je cherche un agent / conseiller immobilier à Longwy » avec des faits vérifiables."""
    chemin = f"/conseiller-immobilier-{slugify(VILLE)}/"
    d = next((x for n, _, x in COMMUNES if n == VILLE), None) or {}
    maison, appart = d.get("maison"), d.get("appartement")
    par_ville = {}
    for b in VENDUS:
        par_ville[b["ville"]] = par_ville.get(b["ville"], 0) + 1
    villes = sorted(par_ville.items(), key=lambda x: (x[0] != VILLE, -x[1], x[0]))
    voisines = [n for n, _, _ in COMMUNES if n != VILLE]
    faits = [
        ("Statut", f"Agent commercial immobilier indépendant, RSAC n° {C['rsac']}, mandataire du réseau We Invest France"),
        ("Secteur", f"{VILLE} ({C['code_postal']}) et {len(voisines)} communes : {', '.join(voisines)}"),
        ("Services", "Estimation gratuite, vente et achat de maisons, d’appartements et de terrains"),
        ("Biens vendus", f"{len(VENDUS)}, dont {VENDUS_VILLE} à {VILLE}"),
        ("Avis Google", f"{C['google_note']}/5 d’après {C['google_avis_nombre']} avis ({C['google_avis_date']})"),
        ("Honoraires", "Barème We Invest France, dus uniquement en cas de vente"),
        ("Téléphone", TEL),
    ]
    prix = ""
    if maison and appart:
        prix = f"""<section class="section section-white"><div class="wrap">
<p class="kicker reveal">Le marché local</p><h2 class="reveal">Quels sont les prix de l’immobilier à {VILLE} ?</h2>
<p class="lead reveal">À {VILLE}, le prix médian est de {nb(maison['median'])} €/m² pour une maison et de {nb(appart['median'])} €/m² pour un appartement, d’après {maison['ventes'] + appart['ventes']} ventes enregistrées entre {PRIX['annees'][0]} et {PRIX['annees'][-1]}.</p>
<p class="reveal">La moitié des maisons s’est vendue entre {nb(maison['bas'])} et {nb(maison['haut'])} €/m², et la moitié des appartements entre {nb(appart['bas'])} et {nb(appart['haut'])} €/m². L’état, l’emplacement et les prestations expliquent ces écarts.</p>
<p class="reveal"><a class="link" href="{u('/' + commune_slug(VILLE) + '/')}">Voir le détail des prix à {VILLE} →</a></p>
<p class="source">Source : Demandes de valeurs foncières (DVF), data.gouv.fr — ventes {ANNEES}.</p></div></section>"""
    choix = [
        ("search", "Vérifiez son statut", "Un agent immobilier détient sa propre carte professionnelle. Un conseiller mandataire est inscrit au RSAC et travaille sous la carte de son réseau. Demandez ces numéros."),
        ("pin", "Regardez ses ventes locales", "Demandez quels biens il a vendus dans votre commune ou à proximité, et comment il a fixé leur prix."),
        ("user", "Lisez ses avis", "Regardez la note, mais aussi le nombre d’avis, leur date et ce que racontent les clients."),
        ("doc", "Comparez les honoraires", "Demandez le barème écrit, ce qu’il comprend et à quel moment les honoraires sont dus."),
    ]
    faq = [
        (f"Quel conseiller immobilier contacter à {VILLE} ?",
         f"{NOM} est conseiller immobilier indépendant We Invest à {VILLE}. Il a vendu {len(VENDUS)} biens dans le secteur et obtient {C['google_note']}/5 sur Google, d’après {C['google_avis_nombre']} avis ({C['google_avis_date']}). Comparez toujours plusieurs professionnels avant de choisir."),
        ("Quelle est la différence entre un agent immobilier et un conseiller immobilier indépendant ?",
         "L’agent immobilier détient sa propre carte professionnelle. Le conseiller indépendant est un agent commercial inscrit au RSAC, qui exerce sous la carte professionnelle de son réseau. Dans les deux cas, un mandat écrit est nécessaire pour vendre votre bien."),
        (f"Combien coûte une estimation immobilière à {VILLE} ?",
         "Elle est gratuite et sans engagement, en ligne comme sur place."),
        (f"Peut-on vendre à un acheteur frontalier depuis {VILLE} ?",
         "Oui. Le bassin de Longwy attire des actifs qui travaillent au Luxembourg et en Belgique. La présentation du bien, sa diffusion et l’étude de financement sont adaptées à ces acheteurs."),
        ("Dans quelles communes intervenez-vous ?",
         f"À {VILLE}, " + ", ".join(voisines[:-1]) + f" et {voisines[-1]}, ainsi que dans les communes proches sur demande."),
    ]
    body = f"""<section class="page-hero"><div class="wrap split">
<div><p class="kicker">{C['code_postal']} {VILLE} et environs</p>
<h1>Conseiller immobilier à {VILLE}</h1>
<p class="lead">Vous cherchez un agent ou un conseiller immobilier à {VILLE} ? Je suis {NOM}, conseiller indépendant du réseau We Invest. J’estime et je vends des maisons, des appartements et des terrains à {VILLE} et dans les communes voisines.</p>
<p><a class="btn btn-cta" href="{u('/estimation/')}">Estimer mon bien <span class="arrow">→</span></a> &nbsp; <a class="btn btn-ghost" href="{TEL_HREF}">{TEL}</a></p>
<h2 style="font-size:1.6rem;margin-top:40px">L’essentiel en bref</h2>
<dl class="faits">{''.join(f'<div><dt>{t}</dt><dd>{e(v)}</dd></div>' for t, v in faits)}</dl>
<p><a class="link" href="{e(C['google_fiche_url'])}" target="_blank" rel="noopener">Lire les avis sur Google</a> &nbsp; <a class="link" href="{e(C['bareme_url'])}" target="_blank" rel="noopener">Barème d’honoraires (PDF)</a></p></div>
<div class="hero-photo reveal" style="max-width:440px;margin-left:auto"><img src="{e(PHOTO)}" alt="{NOM}, conseiller immobilier We Invest à {VILLE}" width="800" height="1200"></div>
</div></section>
{prix}
<section class="section"><div class="wrap">
<p class="kicker reveal">Mes résultats</p><h2 class="reveal">{len(VENDUS)} biens vendus à {VILLE} et dans les environs</h2>
<p class="lead reveal">{', '.join(f'{e(v)} ({n})' for v, n in villes)}.</p>
<div class="grid g4" style="margin-top:30px">{''.join(card(b, i % 4 * 70) for i, b in enumerate(VENDUS[:4]))}</div>
<p style="margin-top:26px"><a class="link" href="{u('/vendus/')}">Voir toutes les ventes →</a></p></div></section>
<section class="section section-white"><div class="wrap">
<p class="kicker reveal">Bien choisir</p><h2 class="reveal">Comment choisir un professionnel de l’immobilier à {VILLE} ?</h2>
<div class="grid g4" style="margin-top:36px">{''.join(f'<div class="feature reveal" style="--d:{i * 80}ms">{ico(ic)}<h3>{t}</h3><p>{x}</p></div>' for i, (ic, t, x) in enumerate(choix))}</div></div></section>
<section class="section"><div class="wrap">
<div class="center"><p class="kicker reveal">Questions fréquentes</p><h2 class="reveal">Vendre ou acheter à {VILLE}</h2></div>
<div class="faq reveal">{''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q, a in faq)}</div></div></section>
{cta_band()}"""
    faq_ld = {"@context": "https://schema.org", "@type": "FAQPage",
              "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]}
    page(chemin, f"Conseiller immobilier à {VILLE} ({C['code_postal']}) : avis, ventes et prix",
         short(f"{NOM}, conseiller immobilier We Invest à {VILLE} : {len(VENDUS)} biens vendus, {C['google_note']}/5 sur Google. Prix au m², secteur et conseils pour choisir."),
         body, jsonld=[AGENT_LD, faq_ld, breadcrumb(("Accueil", "/"), (f"Conseiller immobilier à {VILLE}", chemin))],
         priority="0.9", lastmod=DATA["mis_a_jour"], preload_img=PHOTO)


def commune_pages():
    for nom, code, d in COMMUNES:
        mes_ventes = [b for b in VENDUS if b["ville"].lower() == nom.lower()]
        a_vendre = [b for b in EN_VENTE if b["ville"].lower() == nom.lower()]
        maison, appart = (d or {}).get("maison"), (d or {}).get("appartement")
        cp = (d or {}).get("cp") or next((b["cp"] for b in BIENS if b["ville"].lower() == nom.lower()), "")
        if maison or appart:
            nums = ""
            if maison:
                nums += f'<div><b>{nb(maison["median"])} €/m²</b><span>prix médian des maisons<br>de {nb(maison["bas"])} à {nb(maison["haut"])} €/m² pour la moitié des ventes</span></div>'
            if appart:
                nums += f'<div><b>{nb(appart["median"])} €/m²</b><span>prix médian des appartements<br>de {nb(appart["bas"])} à {nb(appart["haut"])} €/m² pour la moitié des ventes</span></div>'
            total = (maison or {}).get("ventes", 0) + (appart or {}).get("ventes", 0)
            nums += f'<div><b>{total}</b><span>ventes de logements analysées<br>sur {ANNEES}</span></div>'
            ex = maison or appart
            kind = "une maison" if maison else "un appartement"
            marche = f"""<div class="big-numbers reveal">{nums}</div>
<p class="reveal">Concrètement, à {e(nom)}, {kind} de 100 m² s’est vendu{'e' if maison else ''} autour de <strong>{euro(ex['median'] * 100)}</strong> ces dernières années,
avec de vrais écarts selon l’état, la rue et les prestations : la moitié des ventes se situe entre {euro(ex['bas'] * 100)} et {euro(ex['haut'] * 100)}.
C’est tout l’intérêt d’une estimation personnalisée.</p>
<p class="source">Source : Demandes de valeurs foncières (DVF), data.gouv.fr — ventes {ANNEES}. Médianes calculées sur les ventes d’un logement unique.</p>"""
        else:
            marche = f"""<p class="reveal">{e(nom)} se situe en Moselle, département où les ventes ne figurent pas dans la base publique des valeurs foncières
(les actes y sont enregistrés au livre foncier). Aucun outil en ligne ne peut donc y afficher de prix fiable : ici plus qu’ailleurs,
l’estimation passe par la connaissance du terrain et une visite.</p>"""
        mine = ""
        if mes_ventes:
            mine = f"""<section class="section section-white"><div class="wrap"><p class="kicker reveal">Mes ventes à {e(nom)}</p>
<h2 class="reveal">{len(mes_ventes)} bien{'s' if len(mes_ventes) > 1 else ''} vendu{'s' if len(mes_ventes) > 1 else ''} à {e(nom)}</h2>
<div class="grid g4" style="margin-top:30px">{''.join(card(b, i % 4 * 70) for i, b in enumerate(mes_ventes[:8]))}</div></div></section>"""
        selling = ""
        if a_vendre:
            selling = f"""<section class="section"><div class="wrap"><p class="kicker reveal">En ce moment</p>
<h2 class="reveal">Mes biens à vendre à {e(nom)}</h2><div class="grid g3" style="margin-top:30px">{''.join(card(b) for b in a_vendre[:6])}</div></div></section>"""
        others = "".join(f'<a href="{u("/" + commune_slug(n) + "/")}">{e(n)}</a>' for n, _, _ in COMMUNES if n != nom)
        body = f"""<section class="page-hero"><div class="wrap split">
<div><p class="kicker">Estimation immobilière · {e(cp)} {e(nom)}</p>
<h1>Estimation immobilière à {e(nom)}</h1>
<p class="lead">Vous êtes propriétaire à {e(nom)} et vous vous demandez combien vaut votre bien ? Voici les prix réellement pratiqués, et un moyen rapide d’obtenir votre propre fourchette.</p>
<form class="hero-form" action="{u('/estimation/')}" method="get" style="margin:26px 0">
<input name="adresse" placeholder="Votre adresse à {e(nom)}" aria-label="Adresse du bien à estimer" autocomplete="off">
<button class="btn btn-cta" type="submit">Estimer <span class="arrow">→</span></button></form>
<h2 style="font-size:1.6rem;margin-top:40px">Les prix de l’immobilier à {e(nom)}</h2>
{marche}</div>
<div class="sticky"><div class="panel reveal">
{lead_form('estimation-commune', f'Estimation gratuite à {e(nom)}', 'Demander mon estimation', 'Votre bien (adresse, type, surface)', {'commune': nom}, 'Je me déplace gratuitement et vous remets un avis de valeur argumenté.')}</div></div>
</div></section>
{mine}{selling}
<section class="section"><div class="wrap"><p class="kicker reveal">Communes voisines</p><h2 class="reveal">Les prix dans le reste du secteur</h2>
<div class="town-links reveal" style="margin-top:24px">{others}</div></div></section>"""
        prix_txt = f" Maisons : {nb(maison['median'])} €/m² en médiane." if maison else ""
        title = f"Estimation immobilière à {nom} ({cp}) – prix au m²" if cp else f"Estimation immobilière à {nom} – prix au m²"
        page("/" + commune_slug(nom) + "/", title,
             short(f"Combien vaut votre bien à {nom} ?{prix_txt} Estimation gratuite en ligne puis sur place par {NOM}, conseiller We Invest."),
             body, jsonld=[AGENT_LD, breadcrumb(("Accueil", "/"), (f"Estimation à {nom}", "/" + commune_slug(nom) + "/"))], priority="0.7")


def legal():
    body = f"""<section class="page-hero"><div class="wrap legal"><h1>Mentions légales</h1>
<h2>Éditeur du site</h2>
<p>{NOM}, agent commercial immobilier indépendant.<br>Inscription au Registre Spécial des Agents Commerciaux (RSAC) : n° {C['rsac']}.<br>
Adresse professionnelle : {C['code_postal']} {VILLE}.<br>Téléphone : {TEL} — E-mail : {C['email']}.<br>Directeur de la publication : {NOM}.</p>
<h2>Habilitation et rattachement</h2>
<p>Le mandataire exerce en qualité d’agent commercial immobilier, non titulaire de la carte professionnelle, sous la responsabilité de l’agence titulaire de la carte.</p>
<p>Agence mandante : WIF GROUP (We Invest France), SAS au capital de 50 000 €, 3 bis cours de la Gondoire, 77600 Jossigny — R.C.S. 999 256 662 Meaux.<br>
Carte professionnelle n° CPI 7701 2026 000 000 003 délivrée par la CCI de Seine-et-Marne, mention « Transaction sur immeubles et fonds de commerce ».<br>
Garantie financière et assurance de responsabilité civile professionnelle : voir les <a href="https://weinvest.fr/mentions-legales" target="_blank" rel="noopener">mentions légales de We Invest France</a>.</p>
<h2>Honoraires</h2>
<p>Les prix de vente affichés s’entendent honoraires inclus. Le barème d’honoraires est consultable ici : <a href="{e(C['bareme_url'])}" target="_blank" rel="noopener">barème We Invest France (PDF)</a>.</p>
<h2>Médiation de la consommation</h2>
<p>Conformément aux articles L.612-1 et suivants du Code de la consommation, le consommateur peut recourir gratuitement au médiateur Medimmoconso : <a href="https://medimmoconso.fr/" target="_blank" rel="noopener">medimmoconso.fr</a>.</p>
<h2>Hébergement</h2>
<p>GitHub, Inc. (service GitHub Pages) — 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis — <a href="https://support.github.com" rel="noopener">support.github.com</a></p>
<h2>Annonces et estimations</h2>
<p>Les annonces sont reprises automatiquement depuis la page du conseiller sur weinvest.fr, qui fait foi en cas d’écart. Les informations sont données à titre indicatif et ne constituent pas un document contractuel.</p>
<p>L’estimation en ligne est une indication fondée sur les données publiques « Demandes de valeurs foncières » (data.gouv.fr, licence ouverte). Elle ne constitue ni une expertise ni un avis de valeur.</p>
</div></section>"""
    page("/mentions-legales/", f"Mentions légales — {NOM}", f"Mentions légales du site de {NOM}, conseiller immobilier We Invest à {VILLE}.", body, priority="0.2")

    body = f"""<section class="page-hero"><div class="wrap legal"><h1>Politique de confidentialité</h1>
<h2>Qui traite vos données ?</h2><p>{NOM}, agent commercial immobilier ({C['code_postal']} {VILLE}), est responsable du traitement des données recueillies sur ce site. Contact : {C['email']} — {TEL}.</p>
<h2>Quelles données, pour quoi faire ?</h2>
<p>Lorsque vous remplissez un formulaire (estimation, contact, demande de visite), je recueille vos nom, prénom, téléphone, e-mail et les informations que vous fournissez sur votre bien ou votre projet.
Elles servent uniquement à répondre à votre demande et à vous recontacter à ce sujet. Le traitement repose sur votre consentement, donné en cochant la case du formulaire.</p>
<h2>Qui y a accès ?</h2><p>Moi seul, et le cas échéant le réseau We Invest France si vous me confiez un mandat. Vos données ne sont ni vendues ni cédées à des tiers.
Elles sont enregistrées dans un tableur Google (Google Ireland Ltd) et transmises par e-mail.</p>
<h2>Combien de temps ?</h2><p>Trois ans au maximum après notre dernier échange, puis elles sont supprimées.</p>
<h2>Vos droits</h2><p>Vous pouvez à tout moment accéder à vos données, les faire rectifier ou supprimer, retirer votre consentement ou vous opposer à leur utilisation, en m’écrivant à {C['email']}.
Vous pouvez aussi vous inscrire sur la liste d’opposition au démarchage téléphonique Bloctel (bloctel.gouv.fr) et saisir la CNIL (cnil.fr).</p>
<h2>Provenance de votre demande</h2><p>Quand vous envoyez un formulaire, je reçois aussi la page depuis laquelle vous l’avez envoyé, la première page vue pendant votre visite et la façon dont vous êtes arrivé sur le site (par exemple une publicité Facebook, une recherche Google ou un flyer, et le nom du site précédent le cas échéant).
Cela me permet de savoir quelles annonces et quelles pages amènent des demandes. Ces informations sont conservées dans votre navigateur le temps de la visite (stockage de session, effacé à la fermeture de l’onglet), ne sont jamais transmises à un tiers et ne me parviennent qu’avec la demande que vous choisissez d’envoyer.</p>
<h2>Cookies</h2><p>Ce site n’utilise aucun cookie, ni publicitaire ni de mesure d’audience, et aucun pixel de réseau social. Aucun bandeau de consentement n’est donc nécessaire.
La recherche d’adresse du formulaire d’estimation interroge le service public de géocodage (data.geopf.fr), et le badge d’avis est fourni par Opinion System.</p>
</div></section>"""
    page("/confidentialite/", f"Politique de confidentialité — {NOM}", f"Comment {NOM} utilise et protège les données recueillies sur ce site.", body, priority="0.2")


def extras():
    page("/404.html", "Page introuvable", "Cette page n’existe pas ou plus.",
         f'<section class="page-hero"><div class="wrap center"><h1 style="margin-inline:auto">Cette page n’existe plus.</h1><p class="lead">Le bien a peut-être été vendu. Découvrez ceux qui sont disponibles.</p>'
         f'<p><a class="btn btn-cta" href="{u("/biens/")}">Voir les biens à vendre</a></p></div></section>', noindex=True)
    def lm(d):
        return f"<lastmod>{d[:10]}</lastmod>" if d else ""
    def ims(lst):  # photos des annonces, pour Google Images
        return "".join(f"<image:image><image:loc>{e(i)}</image:loc></image:image>" for i in lst)
    urls = "\n".join(f"<url><loc>{e(SITE + B + p)}</loc>{lm(d)}<priority>{pr}</priority>{ims(im)}</url>" for p, pr, d, im in PAGES)
    (DIST / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
                                      f'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n{urls}\n</urlset>\n', encoding="utf-8")
    # Fichier de validation Google Search Console (ne pas supprimer)
    (DIST / "google1a13c38b62c0cc23.html").write_text("google-site-verification: google1a13c38b62c0cc23.html", encoding="utf-8")
    (DIST / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE + B}/sitemap.xml\n", encoding="utf-8")
    (DIST / "assets" / "favicon.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#172C40"/>'
        '<text x="32" y="41" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="24" fill="#26E0E5">MB</text></svg>', encoding="utf-8")


def main():
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True)
    shutil.copytree(ROOT / "src" / "assets", DIST / "assets", dirs_exist_ok=True)
    home()
    biens_list()
    for b in EN_VENTE:
        bien_detail(b)
    vendus()
    estimation()
    vendre()
    a_propos()
    contact()
    conseiller_ville()
    commune_pages()
    legal()
    extras()
    print(f"Site généré : {len(PAGES)} pages dans dist/ ({len(EN_VENTE)} biens en vente, {len(VENDUS)} vendus).")
    if not C["lead_endpoint"]:
        print("ATTENTION : lead_endpoint est vide dans config.json — les formulaires n'envoient rien pour l'instant.")
    if "exemple-a-remplacer" in SITE:
        print("ATTENTION : site_url n'est pas encore renseigné dans config.json.")


if __name__ == "__main__":
    main()
