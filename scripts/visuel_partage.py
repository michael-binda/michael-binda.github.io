"""Image de partage par défaut (LinkedIn, Facebook…) : src/assets/partage-site.jpg, 1200 × 630.
Usage : python3 scripts/visuel_partage.py .   (nécessite Pillow)
"""
from PIL import Image, ImageDraw, ImageFont
import json, sys, os
ROOT = sys.argv[1]; A = os.path.join(ROOT, "src/assets")
C = json.load(open(os.path.join(ROOT, "config.json"), encoding="utf-8"))
INK = (23, 44, 64); TEAL = (38, 224, 229); CTA = (239, 157, 99); WHITE = (255, 255, 255); SOFT = (220, 230, 240)
F = lambda w, s: ImageFont.truetype(os.path.join(A, "fonts", f"SourceSansPro-{w}.ttf"), s)
W, H = 1200, 630
im = Image.new("RGB", (W, H), INK); d = ImageDraw.Draw(im)
# portrait à droite, sur un aplat turquoise décalé (comme le visuel d'estimation)
ph = Image.open(os.path.join(A, "michael.jpg")).convert("RGB")
pw = 430; sc = pw / ph.width; ph = ph.resize((pw, int(ph.height * sc)), Image.LANCZOS).crop((0, 0, pw, H - 60))
mask = Image.new("L", ph.size, 0); ImageDraw.Draw(mask).rounded_rectangle([0, 0, pw, ph.height + 60], radius=40, fill=255)
d.rounded_rectangle([W - pw - 48, 52, W - 32, H + 20], radius=46, fill=TEAL)
im.paste(ph, (W - pw - 40, 60), mask)
logo = Image.open(os.path.join(A, "logo-weinvest-blanc.png")).convert("RGBA"); lw = 210
logo = logo.resize((lw, int(logo.height * lw / logo.width)), Image.LANCZOS); im.paste(logo, (56, 50), logo)
y = 140
d.text((56, y), f"CONSEILLER IMMOBILIER À {C['ville'].upper()}", font=F("SemiBold", 30), fill=TEAL); y += 52
d.text((56, y), C["nom"], font=F("Bold", 84), fill=WHITE); y += 108
for l in ["Vendre, acheter, estimer", "dans le Pays-Haut et aux frontières."]:
    d.text((56, y), l, font=F("Regular", 36), fill=SOFT); y += 46
y += 30
bw = 360; d.rounded_rectangle([56, y, 56 + bw, y + 70], radius=35, fill=CTA)
t = C["telephone"]; f = F("Bold", 36); d.text((56 + (bw - d.textlength(t, font=f)) / 2, y + 13), t, font=f, fill=INK)
d.text((56, y + 92), C["site_url"].split("//")[-1], font=F("SemiBold", 28), fill=WHITE)
im.save(os.path.join(A, "partage-site.jpg"), quality=88, optimize=True)
print("ok")
