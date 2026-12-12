"""Zeichnet die Status- und Prioritäts-Emojis nach assets/emojis/ (128x128, PNG)."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'emojis')
S = 4
N = 128 * S


def lerp(a, b, t):
    return tuple(int(x + (y - x) * t) for x, y in zip(a, b))


def vertical_fill(mask, top, bottom):
    bbox = mask.getbbox()
    arr = np.zeros((N, N, 4), 'uint8')
    for y in range(bbox[1], bbox[3] + 1):
        t = (y - bbox[1]) / max(1, bbox[3] - bbox[1])
        arr[y, :, :3] = lerp(top, bottom, t)
        arr[y, :, 3] = 255
    layer = Image.fromarray(arr, 'RGBA')
    out = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    out.paste(layer, (0, 0), mask)
    return out


def glow(mask, color, radius):
    g = Image.new('RGBA', (N, N), color + (0,))
    a = mask.filter(ImageFilter.GaussianBlur(radius * S)).point(lambda v: int(v * 0.8))
    g.putalpha(a)
    return g


def finish(layers, name):
    img = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    for layer in layers:
        img = Image.alpha_composite(img, layer)
    img.resize((128, 128), Image.LANCZOS).save(os.path.join(OUT, f'{name}.png'))
    print('ok', name)


def orb(name, light, dark, ring, glow_color, check=False):
    c, r = N // 2, int(N * 0.36)
    outer = Image.new('L', (N, N), 0)
    ImageDraw.Draw(outer).ellipse((c - r, c - r, c + r, c + r), fill=255)
    inner = Image.new('L', (N, N), 0)
    ri = int(r * 0.82)
    ImageDraw.Draw(inner).ellipse((c - ri, c - ri, c + ri, c + ri), fill=255)

    yy, xx = np.mgrid[0:N, 0:N]
    d = np.sqrt((xx - (c - r * 0.3)) ** 2 + (yy - (c - r * 0.35)) ** 2) / (r * 1.5)
    t = np.clip(d, 0, 1)[..., None]
    rgb = np.array(light) * (1 - t) + np.array(dark) * t
    body = Image.fromarray(np.dstack([rgb.astype('uint8'), np.full((N, N), 255, 'uint8')]), 'RGBA')
    body_l = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    body_l.paste(body, (0, 0), inner)

    ring_l = Image.new('RGBA', (N, N), ring + (255,))
    ring_l.putalpha(outer)

    shine = Image.new('L', (N, N), 0)
    ImageDraw.Draw(shine).ellipse((c - r * 0.62, c - r * 0.72, c - r * 0.05, c - r * 0.3), fill=150)
    shine = shine.filter(ImageFilter.GaussianBlur(2 * S))
    shine_l = Image.new('RGBA', (N, N), (255, 255, 255, 0))
    shine_l.putalpha(Image.composite(shine, Image.new('L', (N, N), 0), inner))

    layers = [glow(outer, glow_color, 7), ring_l, body_l, shine_l]
    if check:
        ck = Image.new('RGBA', (N, N), (0, 0, 0, 0))
        ImageDraw.Draw(ck).line(
            [(c - r * 0.42, c + r * 0.02), (c - r * 0.1, c + r * 0.34), (c + r * 0.46, c - r * 0.3)],
            fill=(255, 255, 255, 255), width=int(r * 0.2), joint='curve')
        layers.append(ck)
    finish(layers, name)


def chevrons(name, count, top, bottom, glow_color):
    mask = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(mask)
    w, h, th, gap = int(N * 0.5), int(N * 0.2), int(N * 0.1), int(N * 0.14)
    total = (count - 1) * gap + h + th
    y0 = (N - total) // 2
    for i in range(count):
        y = y0 + i * gap
        cx = N // 2
        d.polygon([(cx - w // 2, y + h), (cx, y), (cx + w // 2, y + h),
                   (cx + w // 2, y + h + th), (cx, y + th), (cx - w // 2, y + h + th)], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(S * 0.8)).point(lambda v: 255 if v > 110 else 0).filter(ImageFilter.GaussianBlur(S * 0.6))
    finish([glow(mask, glow_color, 6), vertical_fill(mask, top, bottom)], name)


os.makedirs(OUT, exist_ok=True)
orb('st_open', (150, 255, 160), (18, 140, 52), (8, 70, 28), (40, 230, 90))
orb('st_claimed', (140, 150, 255), (50, 55, 190), (24, 26, 100), (88, 101, 242), check=True)
chevrons('prio_high', 3, (140, 62, 225), (70, 10, 135), (130, 40, 230))
chevrons('prio_medium', 2, (255, 205, 70), (225, 110, 10), (255, 160, 30))
chevrons('prio_low', 1, (130, 255, 150), (22, 160, 64), (40, 230, 90))


def dilate(mask, px):
    k = px * 2 + 1
    return mask.filter(ImageFilter.MaxFilter(k if k % 2 else k + 1))


def lock(name):
    f = lambda v: int(N * v)
    shackle = Image.new('L', (N, N), 0)
    ImageDraw.Draw(shackle).ellipse((f(.33), f(.14), f(.67), f(.62)), outline=255, width=f(.09))
    body = Image.new('L', (N, N), 0)
    ImageDraw.Draw(body).rounded_rectangle((f(.22), f(.44), f(.78), f(.88)), radius=f(.07), fill=255)
    key = Image.new('L', (N, N), 0)
    kd = ImageDraw.Draw(key)
    kd.ellipse((f(.44), f(.56), f(.56), f(.68)), fill=255)
    kd.polygon([(f(.47), f(.65)), (f(.53), f(.65)), (f(.555), f(.78)), (f(.445), f(.78))], fill=255)
    dark = (14, 16, 22)
    dark_l = Image.new('RGBA', (N, N), dark + (255,))
    outline = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    outline.paste(dark_l, (0, 0), dilate(ImageChops_add(shackle, body), 2 * S))
    rim = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    rim.paste(Image.new('RGBA', (N, N), (205, 212, 228, 255)), (0, 0), body)
    inner = Image.new('L', (N, N), 0)
    ImageDraw.Draw(inner).rounded_rectangle((f(.245), f(.465), f(.755), f(.865)), radius=f(.055), fill=255)
    finish([
        glow(body, (130, 40, 230), 5), outline,
        vertical_fill(shackle, (245, 248, 255), (125, 133, 152)),
        rim, vertical_fill(inner, (92, 100, 120), (26, 29, 38)),
        glow(key, (130, 40, 230), 3), vertical_fill(key, (165, 90, 245), (100, 25, 190)),
    ], name)


def ImageChops_add(a, b):
    from PIL import ImageChops
    return ImageChops.lighter(a, b)


def shield(name):
    f = lambda v: int(N * v)
    pts = [(.5, .09), (.84, .22), (.81, .56), (.5, .91), (.19, .56), (.16, .22)]
    shape = Image.new('L', (N, N), 0)
    ImageDraw.Draw(shape).polygon([(f(x), f(y)) for x, y in pts], fill=255)
    ins = [(.5 + (x - .5) * .84, .5 + (y - .5) * .84) for x, y in pts]
    inner = Image.new('L', (N, N), 0)
    ImageDraw.Draw(inner).polygon([(f(x), f(y)) for x, y in ins], fill=255)
    ck = Image.new('L', (N, N), 0)
    ImageDraw.Draw(ck).line([(f(.34), f(.5)), (f(.46), f(.63)), (f(.68), f(.36))], fill=255, width=f(.09), joint='curve')
    outline = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    outline.paste(Image.new('RGBA', (N, N), (10, 24, 14, 255)), (0, 0), dilate(shape, 2 * S))
    rim = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    rim.paste(Image.new('RGBA', (N, N), (225, 255, 232, 255)), (0, 0), shape)
    finish([
        glow(shape, (60, 255, 120), 5), outline, rim,
        vertical_fill(inner, (48, 62, 70), (14, 20, 26)),
        glow(ck, (80, 255, 130), 3), vertical_fill(ck, (170, 255, 170), (50, 225, 90)),
    ], name)


lock('btn_close')
shield('btn_claim')


def clock(name):
    f = lambda v: int(N * v)
    c = N // 2
    r = f(.36)
    outer = Image.new('L', (N, N), 0)
    ImageDraw.Draw(outer).ellipse((c - r, c - r + f(.03), c + r, c + r + f(.03)), fill=255)
    bells = Image.new('L', (N, N), 0)
    bd = ImageDraw.Draw(bells)
    bd.ellipse((f(.14), f(.1), f(.36), f(.3)), fill=255)
    bd.ellipse((f(.64), f(.1), f(.86), f(.3)), fill=255)
    ri = int(r * 0.8)
    face = Image.new('L', (N, N), 0)
    ImageDraw.Draw(face).ellipse((c - ri, c - ri + f(.03), c + ri, c + ri + f(.03)), fill=255)
    hands = Image.new('L', (N, N), 0)
    hd = ImageDraw.Draw(hands)
    cy = c + f(.03)
    hd.line([(c, cy), (c, cy - f(.22))], fill=255, width=f(.055))
    hd.line([(c, cy), (c + f(.15), cy + f(.08))], fill=255, width=f(.055))
    hd.ellipse((c - f(.045), cy - f(.045), c + f(.045), cy + f(.045)), fill=255)
    dark = Image.new('RGBA', (N, N), (28, 8, 60, 255))
    outline = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    outline.paste(dark, (0, 0), dilate(ImageChops_add(outer, bells), 2 * S))
    finish([
        glow(outer, (130, 40, 230), 5), outline,
        vertical_fill(bells, (150, 80, 230), (80, 18, 155)),
        vertical_fill(outer, (135, 60, 220), (66, 10, 130)),
        vertical_fill(face, (255, 255, 255), (222, 226, 236)),
        vertical_fill(hands, (40, 44, 58), (14, 16, 24)),
    ], name)


clock('st_clock')
