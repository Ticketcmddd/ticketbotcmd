from PIL import Image, ImageDraw
import math
S=512
def grad(mask):
    # dark-purple vertical gradient, clipped by mask
    g=Image.new('RGBA',(S,S))
    px=g.load()
    for y in range(S):
        t=y/S
        c=(int(72+56*(1-t)),int(12+28*(1-t)),int(138+77*(1-t)),255)
        for x in range(S): px[x,y]=c
    out=Image.new('RGBA',(S,S),(0,0,0,0)); out.paste(g,(0,0),mask); return out
def save(mask,name):
    grad(mask).resize((128,128),Image.LANCZOS).save(f'assets/emojis/{name}.png')
DARK=0
def new(): 
    m=Image.new('L',(S,S),0); return m,ImageDraw.Draw(m)

# support: diagonal ticket with notches
m,d=new()
t=Image.new('L',(S,S),0); td=ImageDraw.Draw(t)
td.rounded_rectangle((60,160,452,352),radius=30,fill=255)
td.ellipse((-10+0,216,90,296),fill=0); td.ellipse((422,216,522,296),fill=0)
td.rectangle((236,160,276,352),fill=0)           # tear gap
for y in range(176,352,36): td.rectangle((250,y,262,y+18),fill=255)
t=t.rotate(35,resample=Image.BICUBIC,center=(256,256)); save(t,'ticket_support')

# report: document with fold and lines
m,d=new()
d.polygon([(110,50),(340,50),(420,130),(420,462),(110,462)],fill=255)
d.rounded_rectangle((110,50,420,462),radius=24,fill=255)
d.polygon([(340,50),(420,130),(340,130)],fill=0)
d.rectangle((170,230,360,262),fill=0); d.rectangle((170,300,360,332),fill=0); d.rectangle((170,370,300,402),fill=0)
save(m,'ticket_report')

# application: three people
m,d=new()
d.ellipse((196,80,316,200),fill=255); d.pieslice((140,230,372,470),180,360,fill=255); d.rectangle((140,350,372,440),fill=255)
for cx in (80,432):
    d.ellipse((cx-40,170,cx+40,250),fill=255); d.rounded_rectangle((cx-48,275,cx+48,400),radius=30,fill=255)
save(m,'ticket_application')
