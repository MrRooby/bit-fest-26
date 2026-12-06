"""Poglądowe ilustracje kategorii urządzeń (klawiatura, laptop, router, …) — gdy brak zdjęcia konkretnego modelu."""
from __future__ import annotations

import io

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from . import illustrate as I
from .illustrate import (H, SS, W, _background, _caption, _contact_shadow, _drop_shadow, _edge_light, _mask,
                         _outline, _paint, _s, _solid, _text_center)

BODY = [(0, (74, 78, 88)), (1, (38, 40, 46))]
BODY_L = [(0, (232, 235, 241)), (1, (186, 191, 202))]
KEY = [(0, (222, 226, 233)), (1, (172, 177, 188))]
KEY_D = [(0, (96, 100, 110)), (1, (58, 61, 70))]
SCREEN = [(0, (30, 38, 56)), (0.5, (14, 18, 30)), (1, (8, 10, 18))]
METAL = [(0, (232, 234, 238)), (0.5, (196, 200, 207)), (1, (150, 155, 164))]
RED = [(0, (232, 84, 84)), (1, (176, 44, 44))]
BLUE = [(0, (86, 140, 235)), (1, (44, 88, 178))]
GREEN = [(0, (96, 200, 130)), (1, (46, 142, 82))]
YELLOW = [(0, (246, 206, 84)), (1, (206, 158, 40))]


def rr(c, box, r, stops, axis="y", shadow=False, edge=True):
    m = _mask(lambda d: d.rounded_rectangle(_s(*box), radius=r * SS, fill=255))
    if shadow:
        _drop_shadow(c, m)
    _paint(c, m, box, stops, axis)
    if edge:
        _edge_light(c, m, dy=2, alpha=70)
    _outline(c, m, alpha=120)
    return m


def disc(c, cx, cy, r, stops, shadow=False, edge=True):
    m = _mask(lambda d: d.ellipse(_s(cx - r, cy - r, cx + r, cy + r), fill=255))
    if shadow:
        _drop_shadow(c, m, dx=3, dy=6, blur=8)
    _paint(c, m, (cx - r, cy - r, cx + r, cy + r), stops)
    if edge:
        _edge_light(c, m, dy=1.5, alpha=80)
    _outline(c, m, alpha=110)
    return m


def _knob(c, cx, cy, r):
    disc(c, cx, cy, r, KEY_D, shadow=True)
    ind = _mask(lambda d: d.line(_s(cx, cy - r * .2, cx, cy - r * .85), fill=255, width=3 * SS))
    _solid(c, ind, (240, 242, 246), 230)


def _jack(c, cx, cy, r=9):
    disc(c, cx, cy, r, METAL, edge=False)
    disc(c, cx, cy, r * .5, [(0, (20, 21, 24)), (1, (8, 8, 10))], edge=False)


def _cap(c, name):
    _caption(c, f"{name[:40]} · ilustracja poglądowa")


def keyboard(name):
    c = _background(); cx, cy = W / 2, H / 2 - 8
    _contact_shadow(c, cx, cy + 135, 520, 22, 45)
    rr(c, (cx - 250, cy - 112, cx + 250, cy + 112), 14, BODY, shadow=True)
    rows, gap, ks = 4, 6, 38
    for r in range(rows):
        n = 10 if r < 3 else 6
        w = n * (ks + gap) - gap + (60 if r == 3 else 0)
        x0 = cx - w / 2 + (r * 6 - 9)
        for k in range(n):
            wide = (r == 3 and k == 2)
            x = x0 + k * (ks + gap) + (30 if r == 3 and k > 2 else 0)
            kw = ks * 2.6 if wide else ks
            rr(c, (x, cy - 88 + r * (ks + gap), x + kw, cy - 88 + r * (ks + gap) + ks), 5, KEY if (r + k) % 7 else KEY_D, edge=True)
    _cap(c, name); return c


def trackball(name):
    c = _background(); cx, cy = W / 2, H / 2 - 12
    _contact_shadow(c, cx, cy + 150, 340, 24, 45)
    rr(c, (cx - 150, cy - 140, cx + 150, cy + 140), 36, BODY, shadow=True)
    for dx, col in ((-75, KEY_D), (75, KEY_D)):
        rr(c, (cx + dx - 52, cy + 62, cx + dx + 52, cy + 112), 12, col)
    ring = disc(c, cx, cy - 20, 108, [(0, (30, 32, 38)), (1, (14, 15, 18))], edge=False)
    ball = disc(c, cx, cy - 20, 92, [(0, (240, 100, 100)), (0.5, (196, 52, 52)), (1, (120, 24, 24))], shadow=True)
    hi = _mask(lambda d: d.ellipse(_s(cx - 52, cy - 82, cx - 6, cy - 50), fill=255)).filter(ImageFilter.GaussianBlur(6 * SS))
    _solid(c, ImageChops.multiply(hi, ball), (255, 255, 255), 90)
    _cap(c, name); return c


def synth(name):
    c = _background(); cx, cy = W / 2, H / 2 - 8
    _contact_shadow(c, cx, cy + 205, 220, 22, 45)
    m = rr(c, (cx - 80, cy - 190, cx + 80, cy + 190), 6, METAL, axis="x", shadow=True)
    for i in range(24):
        ln = _mask(lambda d: d.line(_s(cx - 80, cy - 186 + i * 16, cx + 80, cy - 186 + i * 16), fill=255, width=SS))
        _solid(c, ImageChops.multiply(ln, m), (255, 255, 255), 22)
    for y in (cy - 130, cy - 60):
        _knob(c, cx, y, 30)
    for y in (cy + 10, cy + 55):
        _knob(c, cx - 36, y, 18); _knob(c, cx + 36, y, 18)
    for k, y in enumerate((cy + 110, cy + 145, cy + 178)):
        _jack(c, cx - 36, y); _jack(c, cx + 36, y)
    disc(c, cx, cy - 172, 5, RED, edge=False)
    _cap(c, name); return c


def laptop(name):
    c = _background(); cx, cy = W / 2, H / 2 - 20
    _contact_shadow(c, cx, cy + 150, 520, 22, 45)
    rr(c, (cx - 200, cy - 135, cx + 200, cy + 85), 12, BODY, shadow=True)
    scr = rr(c, (cx - 184, cy - 120, cx + 184, cy + 70), 5, SCREEN, edge=False)
    glow = _mask(lambda d: d.polygon([tuple(_s(*p)) for p in ((cx - 184, cy - 120), (cx - 40, cy - 120), (cx - 130, cy + 70), (cx - 184, cy + 70))], fill=255))
    _solid(c, ImageChops.multiply(glow, scr).filter(ImageFilter.GaussianBlur(8 * SS)), (255, 255, 255), 18)
    rr(c, (cx - 238, cy + 85, cx + 238, cy + 108), 9, METAL, shadow=True)
    rr(c, (cx - 32, cy + 85, cx + 32, cy + 94), 4, KEY_D, edge=False)
    _cap(c, name); return c


def headphones(name):
    c = _background(); cx, cy = W / 2, H / 2 - 6
    _contact_shadow(c, cx, cy + 150, 360, 22, 45)
    band = _mask(lambda d: d.arc(_s(cx - 150, cy - 170, cx + 150, cy + 130), 180, 360, fill=255, width=26 * SS))
    _drop_shadow(c, band); _paint(c, band, (cx - 150, cy - 170, cx + 150, cy - 20), BODY)
    _edge_light(c, band, dy=2, alpha=70)
    for sx in (-1, 1):
        rr(c, (cx + sx * 150 - 52, cy - 40, cx + sx * 150 + 52, cy + 120), 36, BODY, shadow=True)
        disc(c, cx + sx * 150 - sx * 18, cy + 40, 30, [(0, (112, 118, 130)), (1, (56, 60, 70))])
    _cap(c, name); return c


def amp(name):
    c = _background(); cx, cy = W / 2, H / 2 - 10
    _contact_shadow(c, cx, cy + 110, 460, 22, 45)
    rr(c, (cx - 200, cy - 82, cx + 200, cy + 82), 10, BODY_L, shadow=True)
    rr(c, (cx - 200, cy - 82, cx + 200, cy - 56), 10, BODY)
    _knob(c, cx - 110, cy + 8, 40)
    _knob(c, cx - 8, cy + 8, 24)
    for k in range(2):
        _jack(c, cx + 92 + k * 52, cy + 8, 13)
    disc(c, cx + 170, cy - 34, 6, GREEN, edge=False)
    _cap(c, name); return c


def console(name):
    c = _background(); cx, cy = W / 2, H / 2 - 10
    _contact_shadow(c, cx, cy + 135, 520, 22, 45)
    rr(c, (cx - 235, cy - 110, cx + 235, cy + 110), 38, BODY, shadow=True)
    scr = rr(c, (cx - 110, cy - 72, cx + 110, cy + 52), 5, SCREEN, edge=False)
    _solid(c, ImageChops.multiply(_mask(lambda d: d.rectangle(_s(cx - 110, cy - 72, cx - 20, cy + 52), fill=255)).filter(ImageFilter.GaussianBlur(10 * SS)), scr), (255, 255, 255), 14)
    rr(c, (cx - 190, cy - 18, cx - 134, cy - 2), 3, KEY_D); rr(c, (cx - 170, cy - 38, cx - 154, cy + 18), 3, KEY_D)
    disc(c, cx + 150, cy - 24, 14, RED); disc(c, cx + 188, cy - 4, 14, BLUE)
    rr(c, (cx - 40, cy + 70, cx - 8, cy + 82), 5, KEY_D); rr(c, (cx + 8, cy + 70, cx + 40, cy + 82), 5, KEY_D)
    _cap(c, name); return c


def gamepad(name):
    c = _background(); cx, cy = W / 2, H / 2 - 10
    _contact_shadow(c, cx, cy + 140, 520, 22, 45)
    rr(c, (cx - 235, cy - 115, cx + 235, cy + 115), 18, BODY, shadow=True)
    for dx, dy in ((-150, 0), (-110, -34), (-70, -34), (-30, -20)):
        disc(c, cx + dx, cy + dy, 19, KEY_D)
    cols = (RED, YELLOW, GREEN, BLUE)
    for r in range(2):
        for k in range(4):
            disc(c, cx + 20 + k * 46, cy - 30 + r * 48, 19, cols[(k + r) % 4])
    _cap(c, name); return c


def iron(name):
    c = _background(); cx, cy = W / 2, H / 2 - 10
    _contact_shadow(c, cx, cy + 60, 520, 20, 45)
    rr(c, (cx - 250, cy - 34, cx + 110, cy + 34), 22, BODY, shadow=True)
    rr(c, (cx - 120, cy - 22, cx - 26, cy + 22), 4, SCREEN, edge=False)
    rr(c, (cx + 110, cy - 20, cx + 160, cy + 20), 6, METAL, axis="y")
    tip = _mask(lambda d: d.polygon([tuple(_s(*p)) for p in ((cx + 160, cy - 10), (cx + 250, cy - 2), (cx + 252, cy + 2), (cx + 160, cy + 10))], fill=255))
    _drop_shadow(c, tip, dx=2, dy=5, blur=6); _paint(c, tip, (cx + 160, cy - 10, cx + 252, cy + 10), METAL); _outline(c, tip, alpha=120)
    _cap(c, name); return c


def mouse(name):
    c = _background(); cx, cy = W / 2, H / 2 - 12
    _contact_shadow(c, cx, cy + 150, 240, 22, 45)
    m = rr(c, (cx - 95, cy - 150, cx + 95, cy + 150), 80, BODY, shadow=True)
    sep = _mask(lambda d: d.line(_s(cx, cy - 150, cx, cy - 30), fill=255, width=3 * SS))
    _solid(c, ImageChops.multiply(sep, m), (0, 0, 0), 150)
    sep2 = _mask(lambda d: d.line(_s(cx - 95, cy - 30, cx + 95, cy - 30), fill=255, width=2 * SS))
    _solid(c, ImageChops.multiply(sep2, m), (0, 0, 0), 110)
    rr(c, (cx - 9, cy - 112, cx + 9, cy - 62), 8, KEY)
    _cap(c, name); return c


def router(name):
    c = _background(); cx, cy = W / 2, H / 2 + 22
    _contact_shadow(c, cx, cy + 70, 440, 22, 45)
    for dx, tilt in ((-150, -14), (0, 0), (150, 14)):
        a = _mask(lambda d: d.line(_s(cx + dx, cy - 30, cx + dx + tilt * 2.4, cy - 190), fill=255, width=14 * SS))
        _paint(c, a, (cx + dx - 30, cy - 190, cx + dx + 30, cy - 30), KEY_D, axis="x"); _outline(c, a, alpha=100)
    rr(c, (cx - 200, cy - 48, cx + 200, cy + 58), 14, BODY, shadow=True)
    for k in range(6):
        disc(c, cx - 140 + k * 36, cy + 4, 6, GREEN if k < 4 else YELLOW, edge=False)
    for k in range(4):
        rr(c, (cx + 40 + k * 38, cy - 16, cx + 40 + k * 38 + 28, cy + 24), 3, [(0, (20, 21, 24)), (1, (10, 10, 12))], edge=False)
    _cap(c, name); return c


def smartwatch(name):
    c = _background(); cx, cy = W / 2, H / 2 - 12
    _contact_shadow(c, cx, cy + 170, 240, 22, 45)
    rr(c, (cx - 48, cy - 190, cx + 48, cy - 80), 10, KEY_D); rr(c, (cx - 48, cy + 80, cx + 48, cy + 190), 10, KEY_D)
    rr(c, (cx - 100, cy - 120, cx + 100, cy + 120), 34, METAL, shadow=True)
    scr = rr(c, (cx - 84, cy - 104, cx + 84, cy + 104), 22, SCREEN, edge=False)
    _text_center(c, ["12:30"], (cx - 60, cy - 36, cx + 60, cy + 36), color=(240, 244, 250), max_px=44)
    _cap(c, name); return c


DRAWERS = {"klawiatura": keyboard, "trackball": trackball, "syntezator": synth, "laptop": laptop,
           "słuchawki": headphones, "wzmacniacz": amp, "wzmacniacz słuchawkowy": amp, "konsola": console,
           "kontroler do gier": gamepad, "lutownica": iron, "mysz": mouse, "router": router, "smartwatch": smartwatch}


def render_device(manufacturer: str, model: str, category: str) -> tuple[str, bytes] | None:
    cat = (category or "").strip().lower()
    fn = DRAWERS.get(cat)
    if not fn:
        return None
    img = fn(f"{manufacturer} {model}".strip()).resize((W, H), Image.LANCZOS)
    buf = io.BytesIO(); img.save(buf, "PNG")
    return f"device-category/{cat}", buf.getvalue()
