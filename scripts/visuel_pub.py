from PIL import Image, ImageDraw, ImageFont
import sys, os, math
ROOT=sys.argv[1]; A=os.path.join(ROOT,"src/assets")
INK=(23,44,64); TEAL=(38,224,229); CTA=(239,157,99); WHITE=(255,255,255)
F=lambda w,s: ImageFont.truetype(os.path.join(A,"fonts",f"SourceSansPro-{w}.ttf"), s)
W,H=1200,630
im=Image.new("RGB",(W,H),INK); d=ImageDraw.Draw(im)
# photo à droite, fondu
ph=Image.open(os.path.join(A,"michael.jpg")).convert("RGB")
pw=430; sc=pw/ph.width; ph=ph.resize((pw,int(ph.height*sc)),Image.LANCZOS).crop((0,0,pw,H-60))
mask=Image.new("L",ph.size,0); ImageDraw.Draw(mask).rounded_rectangle([0,0,pw,ph.height+60],radius=40,fill=255)
d.rounded_rectangle([W-pw-48,52,W-32,H+20],radius=46,fill=TEAL)
im.paste(ph,(W-pw-40,60),mask)
logo=Image.open(os.path.join(A,"logo-weinvest-blanc.png")).convert("RGBA"); lw=210
logo=logo.resize((lw,int(logo.height*lw/logo.width)),Image.LANCZOS); im.paste(logo,(56,50),logo)
y=135
d.text((56,y),"VOUS PENSEZ VENDRE À LONGWY ?",font=F("SemiBold",30),fill=TEAL); y+=52
for l in ["Combien vaut","votre bien ?"]:
    d.text((56,y),l,font=F("Bold",84),fill=WHITE); y+=84
y+=14
d.text((56,y),"Estimation gratuite en 2 minutes,",font=F("Regular",36),fill=(220,230,240)); y+=44
d.text((56,y),"basée sur les ventes réelles du secteur.",font=F("Regular",36),fill=(220,230,240)); y+=56
# bouton
bw=400; d.rounded_rectangle([56,y,56+bw,y+70],radius=35,fill=CTA)
t="Estimer mon bien  →"; f=F("Bold",36); d.text((56+(bw-d.textlength(t,font=f))/2,y+13),t,font=f,fill=INK)
# étoiles
sy=y+88; r=14
for k in range(5):
    cx=56+r+k*(2*r+6); cy=sy+16
    d.polygon([(cx+(r if j%2==0 else r*.45)*math.sin(math.pi*j/5), cy-(r if j%2==0 else r*.45)*math.cos(math.pi*j/5)) for j in range(10)],fill=CTA)
d.text((56+5*(2*r+6)+12,sy),"5,0 sur Google · 44 avis",font=F("SemiBold",30),fill=WHITE)
im.save(os.path.join(A,"partage-estimation.jpg"),quality=90)
print("ok")
