"""Baut Panel- und Ticket-Banner: Text links, WYN-HQ Server-Icon (assets/wynhq-logo.png) rechts.

Aufruf: python assets/make_banners.py [Pfad zur Schriftdatei]
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = sys.argv[1] if len(sys.argv) > 1 else r'C:\Windows\Fonts\SHOWG.TTF'
OUT = os.path.join(HERE, 'tickets')
os.makedirs(OUT, exist_ok=True)

BIG = {
    'support': 'ALLGEMEIN',
    'report': 'NUTZERMELDUNG',
    'application': 'BEWERBUNG',
}

W, H = 1116, 356
SS = 2  # Supersampling
LOGO_SIZE = 332
LOGO_X = W - LOGO_SIZE - 48
TEXT_X = 76
TEXT_W = LOGO_X - TEXT_X - 50
PURPLE_TOP, PURPLE_BOTTOM = (178, 86, 255), (88, 8, 190)

logo = Image.open(os.path.join(HERE, 'wynhq-logo.png')).convert('RGBA')
logo = logo.crop(logo.getbbox()).resize((LOGO_SIZE * SS,) * 2, Image.LANCZOS)


def background():
    bg = Image.new('RGBA', (W * SS, H * SS), (11, 9, 14, 255))
    bg.alpha_composite(logo, (LOGO_X * SS, (H - LOGO_SIZE) // 2 * SS))
    return bg


def draw_text(img, text, size_max, x, y_center, top, bottom, max_w):
    """Text mit senkrechtem Farbverlauf und Schatten, senkrecht um y_center zentriert."""
    # Buchstaben einzeln setzen, damit sie mit etwas Abstand nicht zusammenkleben
    gap = 0.035
    size = size_max
    while True:
        font = ImageFont.truetype(FONT, size * SS)
        space = size * SS * gap
        width = sum(font.getlength(c) for c in text) + space * (len(text) - 1)
        if width <= max_w * SS or size <= 20:
            break
        size -= 1
    box = font.getbbox(text)
    px = x * SS - box[0]
    py = y_center * SS - (box[1] + box[3]) // 2
    mask = Image.new('L', img.size, 0)
    draw = ImageDraw.Draw(mask)
    for c in text:
        draw.text((px, py), c, font=font, fill=255)
        px += font.getlength(c) + space
    x0, y0, x1, y1 = mask.getbbox()

    column = Image.new('RGBA', (1, y1 - y0))
    for yy in range(y1 - y0):
        t = yy / max(1, y1 - y0 - 1)
        column.putpixel((0, yy), tuple(int(a + (b - a) * t) for a, b in zip(top, bottom)) + (255,))
    grad = Image.new('RGBA', img.size, (0, 0, 0, 0))
    grad.paste(column.resize((x1 - x0, y1 - y0)), (x0, y0))

    shadow = Image.new('RGBA', img.size, (0, 0, 0, 0))
    shadow.paste((0, 0, 0, 160), (0, 8 * SS), mask)
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(5 * SS)))
    img.paste(grad, (0, 0), mask)


def save(img, path):
    img.resize((W, H), Image.LANCZOS).convert('RGB').save(path)
    print('ok', os.path.relpath(path, HERE))


panel = background()
draw_text(panel, 'UNSER', 104, TEXT_X, 118, (92, 84, 108), (46, 40, 58), TEXT_W * 0.7)
draw_text(panel, 'SUPPORT', 150, TEXT_X + 70, 230, PURPLE_TOP, PURPLE_BOTTOM, TEXT_W - 70)
save(panel, os.path.join(HERE, 'banner.png'))

welcome = background()
draw_text(welcome, 'WELCOME TO', 80, TEXT_X, 120, (255, 255, 255), (190, 178, 214), TEXT_W)
draw_text(welcome, 'WYN-HQ', 150, TEXT_X, 232, PURPLE_TOP, PURPLE_BOTTOM, TEXT_W)
save(welcome, os.path.join(HERE, 'welcome.png'))

def rules_banner():
    """Ruhiges, zentriertes Banner unter den Regeln: Logo, feine Linie, gesperrte Schrift."""
    rh = 280
    img = Image.new('RGBA', (W * SS, rh * SS), (11, 9, 14, 255))
    draw = ImageDraw.Draw(img)

    def font(size, weight):
        f = ImageFont.truetype(r'C:\Windows\Fonts\bahnschrift.ttf', size * SS)
        f.set_variation_by_name(weight)
        return f

    def width(text, f, space):
        return sum(f.getlength(c) for c in text) + space * SS * (len(text) - 1)

    def spaced(text, f, space, x, y, color):
        for c in text:
            draw.text((x, y * SS), c, font=f, fill=color, anchor='lm')
            x += f.getlength(c) + space * SS

    title, sub = font(66, 'SemiBold'), font(26, 'Light')
    text_w = max(width('REGELN', title, 18), width('WYN-HQ', sub, 12))
    size, pad = 190, 56
    x = (W * SS - (size + 2 * pad) * SS - 2 * SS - text_w) // 2
    img.alpha_composite(logo.resize((size * SS,) * 2, Image.LANCZOS), (int(x), (rh - size) // 2 * SS))
    x += (size + pad) * SS
    draw.rectangle((x, 82 * SS, x + 2 * SS, (rh - 82) * SS), fill=(122, 20, 235, 255))
    x += pad * SS
    spaced('REGELN', title, 18, x, 124, (244, 241, 250))
    spaced('WYN-HQ', sub, 12, x, 183, (167, 120, 240))

    img.resize((W, rh), Image.LANCZOS).convert('RGB').save(os.path.join(HERE, 'rules.png'))
    print('ok rules.png')


rules_banner()

for key, big in BIG.items():
    img = background()
    draw_text(img, big, 150, TEXT_X, H // 2, PURPLE_TOP, PURPLE_BOTTOM, TEXT_W)
    save(img, os.path.join(OUT, f'{key}.png'))
