"""Dodatkowe rysunki: obudowy rzadsze (DFN, SIP, SOT-89, puszki TO) i ilustracje kategorii bez znanej obudowy."""
from __future__ import annotations

import io

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from . import illustrate as I
from .illustrate import (EPOXY_FLAT, H, SS, W, _background, _caption, _contact_shadow, _drop_shadow, _edge_light,
                         _mask, _outline, _paint, _s, _solid, _sub)
from .packages import _body, _lead, _mark, _pin1, draw_dual, draw_quad, draw_sot, draw_sot223, draw_smd_diode

PCB = [(0, (30, 120, 72)), (0.5, (22, 98, 58)), (1, (14, 72, 42))]
SCREEN = [(0, (28, 34, 48)), (0.5, (14, 18, 28)), (1, (8, 10, 16))]
RELAY_BLUE = [(0, (52, 98, 170)), (0.5, (36, 70, 132)), (1, (22, 46, 92))]
COPPER = [(0, (216, 140, 70)), (0.5, (184, 104, 48)), (1, (132, 70, 30))]
CORE = [(0, (214, 217, 223)), (0.5, (176, 180, 188)), (1, (128, 133, 142))]


def draw_dfn(pn: str, label: str, pins: int) -> Image.Image:
    c = _background()
    cx, cy = W / 2, H / 2 - 6
    n = max(pins // 2, 2)
    bw, bh = min(120 + n * 24, 330), min(110 + n * 6, 190)
    x0, y0, x1, y1 = cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2
    _contact_shadow(c, cx, y1 + 32, bw + 60, h=20, alpha=45)
    _body(c, (x0, y0, x1, y1), radius=5)
    pitch = (bw - 50) / n
    pw = max(5.0, min(16.0, pitch * .55))
    d = ImageDraw.Draw(c)
    for i in range(n):
        x = x0 + 25 + pitch * (i + .5)
        for box in ((x - pw / 2, y0 + 1, x + pw / 2, y0 + 11), (x - pw / 2, y1 - 11, x + pw / 2, y1 - 1)):
            d.rectangle(_s(*box), fill=(205, 208, 214), outline=(120, 125, 134))
    _pin1(c, x0 + 24, y0 + 26, 6)
    _mark(c, pn, (x0 + 28, y0 + 24, x1 - 24, y1 - 24), 30, 10)
    _caption(c, label)
    return c


def draw_sip(pn: str, label: str, pins: int) -> Image.Image:
    c = _background()
    n = max(2, min(pins, 24))
    pitch = min(44.0, 520 / n)
    bw, bh = n * pitch + 30, 120
    cx, y0 = W / 2, 120
    x0, x1, y1 = cx - bw / 2, cx + bw / 2, y0 + bh
    _contact_shadow(c, cx, 438, bw + 60, h=20, alpha=45)
    for i in range(n):
        x = x0 + 15 + pitch * (i + .5)
        _lead(c, x - 6, y1 - 4, x + 6, 432, True, True)
    _body(c, (x0, y0, x1, y1), radius=6)
    _pin1(c, x0 + 20, y1 - 20, 5)
    _mark(c, pn, (x0 + 34, y0 + 18, x1 - 20, y1 - 18), 32, 12)
    _caption(c, label)
    return c


def draw_sot89(pn: str, label: str = "SOT-89") -> Image.Image:
    c = _background()
    cx, cy = W / 2, H / 2 + 8
    bw, bh = 170, 150
    x0, y0, x1, y1 = cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2
    _contact_shadow(c, cx, y1 + 56, bw + 90, h=22, alpha=45)
    _lead(c, cx - 62 - 12, y1 - 6, cx - 62 + 12, y1 + 42, True, True)
    _lead(c, cx + 62 - 12, y1 - 6, cx + 62 + 12, y1 + 42, True, True)
    _lead(c, cx - 22, y1 - 6, cx + 22, y1 + 28, True, True)
    _lead(c, cx - 40, y0 - 40, cx + 40, y0 + 6, True, False)
    _body(c, (x0, y0, x1, y1), radius=5)
    _pin1(c, x0 + 22, y1 - 22, 6)
    _mark(c, pn, (x0 + 26, y0 + 18, x1 - 18, y1 - 18), 30, 9)
    _caption(c, label)
    return c


def draw_can(pn: str, label: str) -> Image.Image:
    c = _background()
    cx = W / 2
    cap = _mask(lambda d: (d.pieslice(_s(cx - 74, 50, cx + 74, 198), 180, 360, fill=255),
                           d.rectangle(_s(cx - 74, 124, cx + 74, 214), fill=255)))
    flange = _mask(lambda d: d.rounded_rectangle(_s(cx - 92, 208, cx + 92, 226), radius=4 * SS, fill=255))
    _contact_shadow(c, cx, 440, 240, h=22, alpha=45)
    for dx in (-34, 0, 34):
        _lead(c, cx + dx - 6, 224, cx + dx + 6, 434, True, True)
    union = ImageChops.lighter(cap, flange)
    _drop_shadow(c, union)
    _paint(c, flange, (cx - 92, 208, cx + 92, 226), I.METAL_TAB)
    _paint(c, cap, (cx - 74, 50, cx + 74, 214), I.TIN_ACROSS, axis="x")
    _edge_light(c, cap, dy=2.5, alpha=110)
    _outline(c, cap, color=(96, 101, 110), alpha=170)
    _outline(c, flange, color=(96, 101, 110), alpha=170)
    I._text_center(c, I._split_marking(pn, 7), (cx - 52, 112, cx + 52, 196), color=(48, 52, 60), max_px=30)
    _caption(c, label)
    return c


# --- ilustracje kategorii --------------------------------------------------------------

def draw_relay(pn: str, label: str = "przekaźnik") -> Image.Image:
    c = _background()
    cx, cy = W / 2, 200
    bw, bh = 280, 210
    x0, y0, x1, y1 = cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2
    _contact_shadow(c, cx, y1 + 50, bw + 40, h=22, alpha=45)
    for dx in (-100, -50, 50, 100):
        _lead(c, cx + dx - 7, y1 - 4, cx + dx + 7, y1 + 40, True, True)
    m = _mask(lambda d: d.rounded_rectangle(_s(x0, y0, x1, y1), radius=8 * SS, fill=255))
    _drop_shadow(c, m)
    _paint(c, m, (x0, y0, x1, y1), RELAY_BLUE)
    for i in range(1, 4):  # żebra obudowy
        rib = _mask(lambda d: d.rectangle(_s(x0 + 14, y0 + 20 + i * 8, x1 - 14, y0 + 21 + i * 8), fill=255))
        _solid(c, ImageChops.multiply(rib, m), (255, 255, 255), 28)
    _edge_light(c, m, dy=3, alpha=90)
    _outline(c, m)
    I._text_center(c, I._split_marking(pn, 10), (x0 + 30, y0 + 70, x1 - 30, y1 - 30), color=(235, 240, 250), max_px=40)
    _caption(c, label)
    return c


def draw_transformer(pn: str, label: str = "transformator") -> Image.Image:
    c = _background()
    cx, cy = W / 2, 200
    ow, oh = 310, 230
    x0, y0, x1, y1 = cx - ow / 2, cy - oh / 2, cx + ow / 2, cy + oh / 2
    _contact_shadow(c, cx, y1 + 50, ow + 40, h=22, alpha=45)
    for dx in (-110, -55, 55, 110):
        _lead(c, cx + dx - 7, y1 - 4, cx + dx + 7, y1 + 40, True, True)
    core = _mask(lambda d: d.rounded_rectangle(_s(x0, y0, x1, y1), radius=4 * SS, fill=255))
    _drop_shadow(c, core)
    _paint(c, core, (x0, y0, x1, y1), CORE)
    for y in range(int(y0) + 6, int(y1), 7):  # blachy rdzenia
        ln = _mask(lambda d: d.line(_s(x0, y, x1, y), fill=255, width=SS))
        _solid(c, ImageChops.multiply(ln, core), (60, 66, 78), 55)
    _outline(c, core, color=(90, 95, 104), alpha=170)
    wx0, wy0, wx1, wy1 = x0 + 62, y0 + 34, x1 - 62, y1 - 34
    win = _mask(lambda d: d.rounded_rectangle(_s(wx0, wy0, wx1, wy1), radius=6 * SS, fill=255))
    _paint(c, win, (wx0, wy0, wx1, wy1), COPPER)
    for y in range(int(wy0) + 5, int(wy1), 6):  # zwoje
        ln = _mask(lambda d: d.line(_s(wx0, y, wx1, y), fill=255, width=SS))
        _solid(c, ImageChops.multiply(ln, win), (70, 36, 14), 90)
    _outline(c, win, alpha=140)
    _caption(c, f"{label} · {pn}"[:46])
    return c


def draw_display(pn: str, label: str = "wyświetlacz") -> Image.Image:
    c = _background()
    cx, cy = W / 2, H / 2 - 6
    pw, ph = 400, 250
    x0, y0, x1, y1 = cx - pw / 2, cy - ph / 2, cx + pw / 2, cy + ph / 2
    _contact_shadow(c, cx, y1 + 30, pw, h=22, alpha=45)
    pcb = _mask(lambda d: d.rounded_rectangle(_s(x0, y0, x1, y1), radius=8 * SS, fill=255))
    _drop_shadow(c, pcb)
    _paint(c, pcb, (x0, y0, x1, y1), PCB)
    _outline(c, pcb)
    sx0, sy0, sx1, sy1 = x0 + 24, y0 + 22, x1 - 24, y1 - 56
    scr = _mask(lambda d: d.rounded_rectangle(_s(sx0, sy0, sx1, sy1), radius=4 * SS, fill=255))
    _paint(c, scr, (sx0, sy0, sx1, sy1), SCREEN)
    glow = _mask(lambda d: d.polygon([tuple(_s(*p)) for p in ((sx0, sy0), (sx0 + 150, sy0), (sx0 + 60, sy1), (sx0, sy1))], fill=255))
    _solid(c, ImageChops.multiply(glow, scr).filter(ImageFilter.GaussianBlur(10 * SS)), (255, 255, 255), 16)
    _outline(c, scr, color=(5, 6, 9), alpha=220, width=2)
    d = ImageDraw.Draw(c)
    for i in range(8):  # piny złącza
        px = x0 + 56 + i * 36
        d.rectangle(_s(px, y1 - 36, px + 12, y1 - 18), fill=(210, 213, 219), outline=(110, 115, 124))
    I._text_center(c, [pn], (sx0 + 20, sy0 + 20, sx1 - 20, sy1 - 20), color=(120, 200, 255), max_px=30)
    _caption(c, label)
    return c


def draw_module(pn: str, label: str = "moduł") -> Image.Image:
    c = _background()
    cx, cy = W / 2, H / 2 - 20
    pw, ph = 360, 230
    x0, y0, x1, y1 = cx - pw / 2, cy - ph / 2, cx + pw / 2, cy + ph / 2
    _contact_shadow(c, cx, y1 + 32, pw, h=22, alpha=45)
    pcb = _mask(lambda d: d.rounded_rectangle(_s(x0, y0, x1, y1), radius=8 * SS, fill=255))
    _drop_shadow(c, pcb)
    _paint(c, pcb, (x0, y0, x1, y1), PCB)
    _outline(c, pcb)
    d = ImageDraw.Draw(c)
    for i in range(10):  # nóżki
        px = x0 + 26 + i * 31
        d.rectangle(_s(px, y1 - 28, px + 14, y1 - 12), fill=(224, 190, 90), outline=(130, 100, 30))
    chip = (x0 + 40, y0 + 36, x0 + 170, y0 + 130)
    _body(c, chip, radius=4)
    _mark(c, pn, (chip[0] + 8, chip[1] + 12, chip[2] - 8, chip[3] - 12), 22, 9)
    for k, (cx0, cy0) in enumerate(((x0 + 200, y0 + 40), (x0 + 250, y0 + 40), (x0 + 200, y0 + 90), (x0 + 250, y0 + 90))):
        d.rectangle(_s(cx0, cy0, cx0 + 34, cy0 + 22), fill=(40, 40, 44), outline=(10, 10, 12))
    _caption(c, label)
    return c


def draw_pack(label: str = "pakiet komponentów") -> Image.Image:
    c = _background()
    cx, cy = W / 2, H / 2 - 14
    tw, th = 440, 280
    x0, y0, x1, y1 = cx - tw / 2, cy - th / 2, cx + tw / 2, cy + th / 2
    _contact_shadow(c, cx, y1 + 30, tw, h=24, alpha=45)
    tray = _mask(lambda d: d.rounded_rectangle(_s(x0, y0, x1, y1), radius=14 * SS, fill=255))
    _drop_shadow(c, tray)
    _paint(c, tray, (x0, y0, x1, y1), [(0, (196, 214, 238)), (1, (150, 176, 214))])
    _outline(c, tray, color=(90, 110, 150), alpha=160)
    for r in range(2):
        for k in range(3):
            bx = x0 + 34 + k * 132
            by = y0 + 34 + r * 120
            bx1, by1 = bx + 100, by + 86
            for q in range(4):
                _lead(c, bx + 12 + q * 24, by - 14, bx + 24 + q * 24, by + 6, True, False)
                _lead(c, bx + 12 + q * 24, by1 - 6, bx + 24 + q * 24, by1 + 14, True, True)
            _body(c, (bx, by, bx1, by1), radius=4)
    _caption(c, label)
    return c


CATEGORY_DRAWERS = {
    "przekaźnik": lambda pn: draw_relay(pn),
    "transformator": lambda pn: draw_transformer(pn),
    "wyświetlacz": lambda pn: draw_display(pn),
    "moduł": lambda pn: draw_module(pn),
    "moduł radiowy": lambda pn: draw_module(pn, "moduł radiowy"),
    "dioda": lambda pn: I.draw_axial_diode(pn, "dioda"),
    "tranzystor": lambda pn: I.draw_to92(pn, "tranzystor"),
}
IC_LABEL = {"układ scalony": "układ scalony", "mikrokontroler": "mikrokontroler", "procesor": "procesor",
            "pamięć": "pamięć", "interfejs": "układ interfejsu", "wzmacniacz": "wzmacniacz", "audio": "układ audio",
            "czujnik": "czujnik", "zasilanie": "układ zasilania"}


def render_category(pn: str, category: str) -> tuple[str, bytes] | None:
    """Ilustracja kategorii (obudowa nieznana) — podpis to nazwa kategorii, nie obudowy."""
    cat = (category or "").strip().lower()
    if cat in CATEGORY_DRAWERS:
        img = CATEGORY_DRAWERS[cat](pn)
    elif cat in IC_LABEL:
        img = draw_quad(pn, IC_LABEL[cat], 48, "qfp")
    else:
        img = draw_quad(pn, "układ elektroniczny", 48, "qfp")
    img = img.resize((W, H), Image.LANCZOS)
    buf = io.BytesIO(); img.save(buf, "PNG")
    return f"category/{cat or 'unknown'}", buf.getvalue()
