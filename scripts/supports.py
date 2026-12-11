# Génère les QR codes et les flyers A5 dans supports/ (nécessite : pip install "qrcode[pil]")
# Usage : python3 scripts/supports.py <dossier du site>
import qrcode
from qrcode.constants import ERROR_CORRECT_M
from PIL import Image, ImageDraw, ImageFont
import sys, os
ROOT = sys.argv[1]
A = os.path.join(ROOT, "src/assets"); OUT = os.path.join(ROOT, "supports")
INK=(23,44,64); BLUE=(55,90,119); TEAL=(38,224,229); CTA=(239,157,99); PAPER=(244,248,252); MUTED=(102,106,115); WHITE=(255,255,255)
F = lambda w,s: ImageFont.truetype(os.path.join(A,"fonts",f"SourceSansPro-{w}.ttf"), s)
BASE="https://michaelbinda-immobilier.fr/estimation/?src="

def qr(src, px, fg=INK):
    q = qrcode.QRCode(error_correction=ERROR_CORRECT_M, border=2, box_size=10)
    q.add_data(BASE+src); q.make(fit=True)
    return q.make_image(fill_color=fg, back_color="white").convert("RGB").resize((px,px), Image.NEAREST)

# QR codes seuls (cartes de visite, panneaux, vitrine…)
for src in ["carte","panneau","vitrine"]:
    qr(src, 1200).save(os.path.join(OUT, f"qr-estimation-{src}.png"), dpi=(300,300))

W,H = 1748, 2480   # A5 à 300 dpi
MM = W/148
def text_c(d, y, s, font, fill):
    w = d.textlength(s, font=font); d.text(((W-w)/2, y), s, font=font, fill=fill)
def wrap(d, s, font, maxw):
    out, line = [], ""
    for word in s.split():
        t = (line+" "+word).strip()
        if d.textlength(t, font=font) <= maxw: line = t
        else: out.append(line); line = word
    out.append(line); return out

def flyer(name, src, kicker, title_lines, intro):
    im = Image.new("RGB", (W,H), WHITE); d = ImageDraw.Draw(im)
    # bandeau haut bleu foncé + photo
    top = int(H*0.47)
    d.rectangle([0,0,W,top], fill=INK)
    photo = Image.open(os.path.join(A,"michael.jpg")).convert("RGB")
    cw, ch = int(W*0.34), int(top*0.74)
    sc = max(cw/photo.width, ch/photo.height)
    photo = photo.resize((int(photo.width*sc), int(photo.height*sc)), Image.LANCZOS)
    photo = photo.crop(((photo.width-cw)//2, 0, (photo.width-cw)//2+cw, ch))
    mask = Image.new("L", (cw,ch), 0); ImageDraw.Draw(mask).rounded_rectangle([0,0,cw,ch], radius=50, fill=255)
    px, py = W-cw-int(10*MM), top-ch-int(10*MM)
    d.rounded_rectangle([px-12,py-12,px+cw+12,py+ch+12], radius=60, fill=TEAL)
    im.paste(photo, (px,py), mask)
    logo = Image.open(os.path.join(A,"logo-weinvest-blanc.png")).convert("RGBA")
    lw = int(W*0.36); logo = logo.resize((lw, int(logo.height*lw/logo.width)), Image.LANCZOS)
    im.paste(logo, (int(10*MM), int(10*MM)), logo)
    x = int(10*MM); y = int(10*MM)+logo.height+110
    d.text((x,y), kicker.upper(), font=F("SemiBold",50), fill=TEAL); y += 90
    for l in title_lines:
        d.text((x,y), l, font=F("Bold",118), fill=WHITE); y += 128
    y += 30
    for l in wrap(d, intro, F("Regular",54), W*0.50):
        d.text((x,y), l, font=F("Regular",54), fill=(220,230,240)); y += 68
    # bloc estimation
    y = top + 50
    text_c(d, y, "Estimation gratuite en 2 minutes", F("Bold",86), INK); y += 120
    text_c(d, y, "Scannez avec l’appareil photo de votre téléphone", F("Regular",52), MUTED); y += 115
    qs = 450; code = qr(src, qs)
    qx = (W-qs)//2
    d.rounded_rectangle([qx-30,y-30,qx+qs+30,y+qs+30], radius=40, outline=CTA, width=10)
    im.paste(code, (qx,y)); y += qs + 55
    text_c(d, y, "ou rendez-vous sur michaelbinda-immobilier.fr", F("SemiBold",52), BLUE); y += 85
    import math
    lab = "5,0 sur Google · 44 avis clients"; fnt = F("SemiBold",54)
    r = 26; sw = 5*2*r + 4*10 + 30; tw = d.textlength(lab, font=fnt)
    x0 = (W - sw - tw)/2; cy = y + 36
    for k in range(5):
        cx = x0 + r + k*(2*r+10)
        pts = [(cx + (r if j%2==0 else r*0.45)*math.sin(math.pi*j/5), cy - (r if j%2==0 else r*0.45)*math.cos(math.pi*j/5)) for j in range(10)]
        d.polygon(pts, fill=CTA)
    d.text((x0+sw, y), lab, font=fnt, fill=CTA)
    # pied
    fy = H - 330
    d.rectangle([0,fy,W,H], fill=PAPER)
    text_c(d, fy+45, "Michael Binda · Conseiller immobilier à Longwy", F("Bold",62), INK)
    text_c(d, fy+130, "07 68 63 23 51  ·  michael.binda@weinvest.fr", F("SemiBold",56), BLUE)
    legal = ("Agent commercial immobilier indépendant, RSAC 948 281 795 Briey, mandataire du réseau We Invest France "
             "(WIF GROUP SAS, carte pro. CPI 7701 2026 000 000 003, CCI Seine-et-Marne). Ne pas jeter sur la voie publique.")
    ly = fy+215
    for l in wrap(d, legal, F("Regular",30), W-160):
        text_c(d, ly, l, F("Regular",30), MUTED); ly += 38
    png = os.path.join(OUT, name+".png"); im.save(png, dpi=(300,300))
    im.save(os.path.join(OUT, name+".pdf"), "PDF", resolution=300)

flyer("flyer-estimation-A5", "flyer",
      "Vous pensez vendre ?", ["Combien vaut", "votre bien ?"],
      "Longwy, Mont-Saint-Martin, Réhon, Herserange, Villerupt et alentours : je connais les prix réels de votre quartier.")
flyer("flyer-vendu-pres-de-chez-vous-A5", "boitage",
      "Vendu près de chez vous", ["J’ai vendu", "dans votre rue."],
      "Des acheteurs cherchent encore dans votre quartier. Et votre bien, combien vaut-il aujourd’hui ?")
print("ok")
