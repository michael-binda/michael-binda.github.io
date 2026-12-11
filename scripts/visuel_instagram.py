# Visuel Instagram 1080x1350 (format portrait 4:5) annonçant le site et l'estimation
# Usage : python3 scripts/visuel_instagram.py <dossier du site>  -> supports/instagram-nouveau-site.jpg
from PIL import Image, ImageDraw, ImageFont
import sys, os, math
ROOT = sys.argv[1]; A = os.path.join(ROOT, "src/assets"); OUT = os.path.join(ROOT, "supports")
os.makedirs(OUT, exist_ok=True)
INK=(23,44,64); TEAL=(38,224,229); CTA=(239,157,99); WHITE=(255,255,255); SOFT=(220,230,240)
F = lambda w,s: ImageFont.truetype(os.path.join(A,"fonts",f"SourceSansPro-{w}.ttf"), s)
W,H = 1080,1350
im = Image.new("RGB",(W,H),INK); d = ImageDraw.Draw(im)
def center(y, s, f, fill):
    d.text(((W-d.textlength(s,font=f))/2, y), s, font=f, fill=fill)

logo = Image.open(os.path.join(A,"logo-weinvest-blanc.png")).convert("RGBA"); lw=230
logo = logo.resize((lw,int(logo.height*lw/logo.width)),Image.LANCZOS); im.paste(logo,((W-lw)//2,60),logo)

y = 60+logo.height+50
center(y, "MON NOUVEAU SITE EST EN LIGNE", F("SemiBold",40), TEAL); y += 70
center(y, "Combien vaut", F("Bold",104), WHITE); y += 108
center(y, "votre bien ?", F("Bold",104), WHITE); y += 140

# photo dans un cadre turquoise
ph = Image.open(os.path.join(A,"michael.jpg")).convert("RGB")
pw, phh = 440, 470
sc = pw/ph.width; ph = ph.resize((pw,int(ph.height*sc)),Image.LANCZOS).crop((0,0,pw,phh))
x0 = (W-pw)//2
d.rounded_rectangle([x0-10,y-10,x0+pw+10,y+phh+10],radius=44,fill=TEAL)
mask = Image.new("L",(pw,phh),0); ImageDraw.Draw(mask).rounded_rectangle([0,0,pw,phh],radius=36,fill=255)
im.paste(ph,(x0,y),mask); y += phh+50

center(y, "Estimation gratuite en 2 minutes", F("SemiBold",46), SOFT); y += 76
bw, bh = 520, 84; bx = (W-bw)//2
d.rounded_rectangle([bx,y,bx+bw,y+bh],radius=42,fill=CTA)
t = "Lien dans la bio  ↑"; f = F("Bold",44); d.text((bx+(bw-d.textlength(t,font=f))/2,y+14),t,font=f,fill=INK)
y += bh+38

r = 16; label = "5,0 sur Google · 44 avis"; fl = F("SemiBold",34)
total = 5*(2*r+8) + 14 + d.textlength(label,font=fl); sx = (W-total)/2
for k in range(5):
    cx = sx+r+k*(2*r+8); cy = y+20
    d.polygon([(cx+(r if j%2==0 else r*.45)*math.sin(math.pi*j/5), cy-(r if j%2==0 else r*.45)*math.cos(math.pi*j/5)) for j in range(10)],fill=CTA)
d.text((sx+5*(2*r+8)+14,y),label,font=fl,fill=WHITE)

im.save(os.path.join(OUT,"instagram-nouveau-site.jpg"),quality=92)
print("ok", y+50)
