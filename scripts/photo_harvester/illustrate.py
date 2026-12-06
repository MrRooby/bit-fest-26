"""Płaskie ilustracje 2D prostych elementów (diody, tranzystory, …) rysowane programowo.

Obudowę bierzemy z przypisania footprintu w symbolach KiCada (np. BC547 -> TO-92_Inline);
ilustracja nie jest zdjęciem — w bazie oznaczamy ją jako własną grafikę (licencja CC0).
"""
from __future__ import annotations

import io
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

W, H = 640, 480
SS = 2  # supersampling dla gładkich krawędzi

BG_TOP, BG_BOTTOM = (246, 247, 250), (229, 233, 240)
EPOXY_TOP, EPOXY_BOTTOM = (58, 60, 66), (28, 29, 33)
METAL_TOP, METAL_BOTTOM = (226, 229, 234), (160, 165, 173)
MARK = (205, 208, 214)
CAPTION = (120, 128, 140)

_FONT_DIRS = ("/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/truetype/liberation",
              "/usr/share/fonts/dejavu", "/Library/Fonts", "C:/Windows/Fonts")
_FONT_FILES = ("DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf", "Arial Bold.ttf", "arialbd.ttf")


def _font(px: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for d in _FONT_DIRS:
        for f in _FONT_FILES:
            p = Path(d) / f
            if p.exists():
                return ImageFont.truetype(str(p), px)
    return ImageFont.load_default(px)


# --- prymitywy rysunkowe -------------------------------------------------------------

def _s(*v: float) -> list[int]:
    return [round(x * SS) for x in v]


def _grad(w: int, h: int, stops: list[tuple[float, tuple]], axis: str = "y") -> Image.Image:
    """Gradient wielopunktowy (stops: [(t, rgb), ...], t w 0..1) wzdłuż osi x lub y."""
    n = max(h if axis == "y" else w, 2)
    strip = Image.new("RGB", (1, n))
    for i in range(n):
        t = i / (n - 1)
        for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
            if t0 <= t <= t1:
                k = (t - t0) / max(t1 - t0, 1e-9)
                strip.putpixel((0, i), tuple(round(a + (b - a) * k) for a, b in zip(c0, c1)))
                break
    if axis == "y":
        return strip.resize((max(w, 1), max(h, 1)))
    return strip.transpose(Image.TRANSPOSE).resize((max(w, 1), max(h, 1)))


def _mask(draw_fn) -> Image.Image:
    m = Image.new("L", (W * SS, H * SS), 0)
    draw_fn(ImageDraw.Draw(m))
    return m


def _paint(canvas: Image.Image, mask: Image.Image, box, stops, axis: str = "y") -> None:
    """Wypełnia maskę gradientem rozpiętym na prostokącie box (współrzędne projektu)."""
    x0, y0, x1, y1 = _s(*box)
    fill = Image.new("RGB", canvas.size, stops[0][1])
    fill.paste(_grad(x1 - x0, y1 - y0, stops, axis), (x0, y0))
    canvas.paste(fill, (0, 0), mask)


def _solid(canvas, mask, color, alpha: int = 255) -> None:
    canvas.paste(color, (0, 0), mask if alpha == 255 else mask.point(lambda v: v * alpha // 255))


def _sub(a: Image.Image, b: Image.Image) -> Image.Image:
    return ImageChops.subtract(a, b)


def _shift(m: Image.Image, dx: float, dy: float) -> Image.Image:
    out = Image.new("L", m.size, 0)
    out.paste(m, (round(dx * SS), round(dy * SS)))
    return out


def _edge_light(canvas, mask, dy=2.0, color=(255, 255, 255), alpha=70) -> None:
    """Połysk górnej krawędzi (maska minus maska przesunięta w dół)."""
    _solid(canvas, _sub(mask, _shift(mask, 0, dy)).filter(ImageFilter.GaussianBlur(0.6 * SS)), color, alpha)


def _outline(canvas, mask, color=(18, 19, 22), alpha=150, width=1.2) -> None:
    k = max(3, int(width * SS) | 1)
    _solid(canvas, _sub(mask, mask.filter(ImageFilter.MinFilter(k))), color, alpha)


def _drop_shadow(canvas, mask, dx=5, dy=9, blur=12, alpha=60) -> None:
    sh = _shift(mask, dx, dy).filter(ImageFilter.GaussianBlur(blur * SS))
    _solid(canvas, sh, (40, 48, 62), alpha)


def _contact_shadow(canvas, cx, y, w, h=16, alpha=55) -> None:
    m = _mask(lambda d: d.ellipse(_s(cx - w / 2, y - h / 2, cx + w / 2, y + h / 2), fill=255))
    _solid(canvas, m.filter(ImageFilter.GaussianBlur(10 * SS)), (40, 48, 62), alpha)


def _brushed(canvas, mask, box, alpha=18, step=3) -> None:
    """Delikatne poziome rysy szlifowanego metalu."""
    import random
    rnd = random.Random(7)
    x0, y0, x1, y1 = box
    lines = _mask(lambda d: [d.line(_s(x0, y, x1, y), fill=rnd.randint(60, 255), width=SS)
                             for y in [y0 + i * step + rnd.random() for i in range(int((y1 - y0) / step))]])
    lines = ImageChops.multiply(lines, mask)
    _solid(canvas, lines, (255, 255, 255), alpha)


def _dimple(canvas, cx, cy, r) -> None:
    """Ślad wypychacza formy: płytkie, ledwo widoczne zagłębienie."""
    m = _mask(lambda d: d.ellipse(_s(cx - r, cy - r, cx + r, cy + r), fill=255))
    _solid(canvas, m, (0, 0, 0), 35)
    _edge_light(canvas, _shift(m, 0, 0), dy=-1.5, color=(255, 255, 255), alpha=25)


def _text_center(canvas: Image.Image, lines: list[str], box: tuple[float, float, float, float],
                 color=MARK, max_px: int = 40) -> None:
    """Nadruk laserowy: dopasowany rozmiar, lekko rozmyty, z minimalną głębią."""
    x0, y0, x1, y1 = box
    layer = Image.new("L", canvas.size, 0)
    d = ImageDraw.Draw(layer)
    bw, bh = (x1 - x0) * SS, (y1 - y0) * SS
    px = max_px * SS
    while True:
        f = _font(px)
        sizes = [d.textbbox((0, 0), ln, font=f) for ln in lines]
        tw = max(b[2] - b[0] for b in sizes)
        th = sum(b[3] - b[1] for b in sizes) + (len(lines) - 1) * px * 0.3
        if (tw <= bw and th <= bh) or px <= 8 * SS:
            break
        px -= SS
    y = y0 * SS + (bh - th) / 2
    for ln, b in zip(lines, sizes):
        lw, lh = b[2] - b[0], b[3] - b[1]
        d.text((x0 * SS + (bw - lw) / 2 - b[0], y - b[1]), ln, font=f, fill=255)
        y += lh + px * 0.3
    layer = layer.filter(ImageFilter.GaussianBlur(0.5 * SS))
    _solid(canvas, _shift(layer, 0, 1), (0, 0, 0), 90)
    _solid(canvas, layer, color, 225)


def _split_marking(pn: str, width_chars: int = 6) -> list[str]:
    """Dzieli oznaczenie jak nadruk na obudowie: BC547 -> [BC, 547] gdy mało miejsca."""
    pn = pn.strip()
    if len(pn) <= width_chars:
        return [pn]
    m = re.match(r"^([A-Za-z]+)(\d.*)$", pn)
    if m and len(m.group(2)) <= width_chars + 2:
        return [m.group(1), m.group(2)]
    return [pn[:len(pn) // 2], pn[len(pn) // 2:]]


def _background() -> Image.Image:
    bg = _grad(W * SS, H * SS, [(0, BG_TOP), (1, BG_BOTTOM)])
    vign = _mask(lambda d: d.ellipse(_s(-120, -80, W + 120, H + 160), fill=255))
    vign = vign.filter(ImageFilter.GaussianBlur(60 * SS))
    bg.paste((255, 255, 255), (0, 0), vign.point(lambda v: v * 60 // 255))
    return bg


# Gradienty materiałów
TIN_ACROSS = [(0, (122, 127, 136)), (0.22, (238, 240, 244)), (0.45, (206, 210, 216)),
              (0.8, (150, 155, 164)), (1, (110, 115, 124))]
EPOXY_FLAT = [(0, (62, 64, 71)), (0.5, (40, 41, 46)), (1, (27, 28, 32))]
EPOXY_CYL = [(0, (20, 21, 24)), (0.18, (74, 77, 85)), (0.32, (52, 54, 60)), (0.75, (30, 31, 35)), (1, (16, 17, 19))]
METAL_TAB = [(0, (236, 238, 242)), (0.35, (206, 210, 216)), (0.55, (226, 229, 234)), (1, (168, 173, 181))]
BAND_CYL = [(0, (120, 124, 132)), (0.2, (226, 228, 232)), (0.4, (198, 201, 207)), (1, (128, 132, 140))]


def _lead_v(canvas, x0, y0, x1, y1) -> Image.Image:
    m = _mask(lambda d: d.rounded_rectangle(_s(x0, y0, x1, y1), radius=1.5 * SS, fill=255))
    _paint(canvas, m, (x0, y0, x1, y1), TIN_ACROSS, axis="x")
    # ambient occlusion przy korpusie
    ao = _mask(lambda d: d.rectangle(_s(x0, y0, x1, y0 + 18), fill=255))
    _paint_alpha(canvas, ImageChops.multiply(ao, m), (x0, y0, x1, y0 + 18), [(0, 150), (1, 0)])
    return m


def _lead_h(canvas, x0, y0, x1, y1) -> Image.Image:
    m = _mask(lambda d: d.rounded_rectangle(_s(x0, y0, x1, y1), radius=1.5 * SS, fill=255))
    _paint(canvas, m, (x0, y0, x1, y1), TIN_ACROSS, axis="y")
    return m


def _paint_alpha(canvas, mask, box, alpha_stops, color=(0, 0, 0)) -> None:
    """Przyciemnienie o zmiennej przezroczystości (alpha_stops: [(t, alpha)]) w osi y."""
    x0, y0, x1, y1 = _s(*box)
    g = _grad(x1 - x0, y1 - y0, [(t, (a, a, a)) for t, a in alpha_stops]).convert("L")
    a = Image.new("L", canvas.size, 0)
    a.paste(g, (x0, y0))
    canvas.paste(color, (0, 0), ImageChops.multiply(a, mask))


def _caption(canvas, text: str) -> None:
    d = ImageDraw.Draw(canvas)
    d.text((22 * SS, (H - 34) * SS), text, font=_font(15 * SS), fill=CAPTION)


# --- obudowy -------------------------------------------------------------------------

def draw_to92(pn: str, label: str = "TO-92") -> Image.Image:
    c = _background()
    cx, top, bw, bh = W / 2, 62, 160, 172
    box = (cx - bw / 2, top, cx + bw / 2, top + bh)
    m = _mask(lambda d: (d.pieslice(_s(cx - bw / 2, top, cx + bw / 2, top + bw), 180, 360, fill=255),
                         d.rectangle(_s(cx - bw / 2, top + bw / 2 - 1, cx + bw / 2, top + bh), fill=255)))
    _contact_shadow(c, cx, 440, 230)
    leads = [_lead_v(c, cx + dx - 7.5, top + bh - 6, cx + dx + 7.5, 436) for dx in (-50, 0, 50)]
    _drop_shadow(c, m)
    _paint(c, m, box, EPOXY_FLAT)
    # boczne fazowanie: płaski front, zaokrąglone boki
    side = _mask(lambda d: d.rectangle(_s(cx - bw / 2, top, cx - bw / 2 + 14, top + bh), fill=255))
    _solid(c, ImageChops.multiply(side, m).filter(ImageFilter.GaussianBlur(3 * SS)), (255, 255, 255), 22)
    side_r = _mask(lambda d: d.rectangle(_s(cx + bw / 2 - 16, top, cx + bw / 2, top + bh), fill=255))
    _solid(c, ImageChops.multiply(side_r, m).filter(ImageFilter.GaussianBlur(3 * SS)), (0, 0, 0), 60)
    _edge_light(c, m, dy=2.5, alpha=80)
    _outline(c, m)
    _dimple(c, cx, top + 38, 11)
    _text_center(c, _split_marking(pn, 6), (cx - bw / 2 + 16, top + 62, cx + bw / 2 - 16, top + bh - 14))
    _caption(c, label)
    return c


def draw_to220(pn: str, label: str = "TO-220", tw: float = 196) -> Image.Image:
    c = _background()
    cx, tt, th, bh = W / 2, 26, 96, 150
    by0 = tt + th
    tab = _mask(lambda d: (
        d.rounded_rectangle(_s(cx - tw / 2, tt, cx + tw / 2, by0 + 8), radius=5 * SS, fill=255),
        d.rectangle(_s(cx - tw / 2 - 1, by0 - 22, cx - tw / 2 + 7, by0 - 10), fill=0),   # wcięcia boczne
        d.rectangle(_s(cx + tw / 2 - 7, by0 - 22, cx + tw / 2 + 1, by0 - 10), fill=0),
        d.ellipse(_s(cx - 27, tt + 19, cx + 27, tt + 73), fill=0)))                       # otwór montażowy
    body = _mask(lambda d: d.rounded_rectangle(_s(cx - tw / 2, by0, cx + tw / 2, by0 + bh), radius=4 * SS, fill=255))
    _contact_shadow(c, cx, 452, 260)
    for dx in (-tw * .327, 0, tw * .327):
        _lead_v(c, cx + dx - 7, by0 + bh + 18, cx + dx + 7, 450)
        sh = _mask(lambda d: d.polygon([tuple(_s(x, y)) for x, y in (
            (cx + dx - 14, by0 + bh - 4), (cx + dx + 14, by0 + bh - 4),
            (cx + dx + 14, by0 + bh + 14), (cx + dx + 7, by0 + bh + 24),
            (cx + dx - 7, by0 + bh + 24), (cx + dx - 14, by0 + bh + 14))], fill=255))
        _paint(c, sh, (cx + dx - 14, 0, cx + dx + 14, 1), TIN_ACROSS, axis="x")
        _outline(c, sh, alpha=60)
    union = ImageChops.lighter(tab, body)
    _drop_shadow(c, union)
    # płytka metalowa
    _paint(c, tab, (cx - tw / 2, tt, cx + tw / 2, by0 + 8), METAL_TAB)
    _brushed(c, tab, (cx - tw / 2, tt, cx + tw / 2, by0 + 8))
    _edge_light(c, tab, dy=2, alpha=120)
    _outline(c, tab, color=(110, 115, 124), alpha=170)
    hole = _mask(lambda d: d.ellipse(_s(cx - 27, tt + 19, cx + 27, tt + 73), fill=255))
    inner = _sub(hole, _shift(hole, 0, 5)).filter(ImageFilter.GaussianBlur(1.2 * SS))
    _solid(c, inner, (60, 66, 78), 120)                     # cień w otworze
    ring = _sub(hole.filter(ImageFilter.MaxFilter(5 * SS | 1)), hole)
    _solid(c, ring, (150, 155, 164), 160)                   # fazowana krawędź otworu
    # korpus z tworzywa
    _paint(c, body, (cx - tw / 2, by0, cx + tw / 2, by0 + bh), EPOXY_FLAT)
    _edge_light(c, body, dy=3, alpha=60)
    _outline(c, body)
    for dx in (-tw * .306, tw * .306):
        _dimple(c, cx + dx, by0 + bh - 26, 9)
    _text_center(c, _split_marking(pn, 8), (cx - tw / 2 + 20, by0 + 20, cx + tw / 2 - 20, by0 + bh - 44), max_px=44)
    _caption(c, label)
    return c


def draw_axial_diode(pn: str, package: str = "DO-41") -> Image.Image:
    c = _background()
    cy, bx0, bx1, bh = H / 2 - 6, 186, 454, 112
    box = (bx0, cy - bh / 2, bx1, cy + bh / 2)
    _contact_shadow(c, W / 2, cy + bh / 2 + 34, 420, h=22, alpha=45)
    _lead_h(c, 26, cy - 7, bx0 + 12, cy + 7)
    _lead_h(c, bx1 - 12, cy - 7, W - 26, cy + 7)
    body = _mask(lambda d: d.rounded_rectangle(_s(*box), radius=40 * SS, fill=255))
    _drop_shadow(c, body, dx=4, dy=12)
    _paint(c, body, box, EPOXY_CYL)
    band = ImageChops.multiply(_mask(lambda d: d.rectangle(_s(bx1 - 66, box[1], bx1 - 40, box[3]), fill=255)), body)
    _paint(c, band, box, BAND_CYL)
    # odbicie światła wzdłuż walca
    spec = ImageChops.multiply(_mask(lambda d: d.rounded_rectangle(
        _s(bx0 + 34, cy - bh / 2 + 16, bx1 - 34, cy - bh / 2 + 24), radius=4 * SS, fill=255)), body)
    _solid(c, spec.filter(ImageFilter.GaussianBlur(2.5 * SS)), (255, 255, 255), 55)
    _outline(c, body)
    _text_center(c, [pn], (bx0 + 30, cy - bh / 2 + 30, bx1 - 78, cy + bh / 2 - 22), max_px=38)
    _caption(c, package)
    return c


# --- dobór rysunku po footprincie KiCada ---------------------------------------------

PACKAGES: list[tuple[re.Pattern[str], str, object]] = [
    (re.compile(r"TO-92", re.I), "TO-92", draw_to92),
    (re.compile(r"TO-220", re.I), "TO-220", draw_to220),
    (re.compile(r"D_DO-41|DO-41", re.I), "DO-41", lambda pn: draw_axial_diode(pn, "DO-41")),
]


def package_for(footprint: str) -> tuple[str, object] | None:
    for rx, name, fn in PACKAGES:
        if rx.search(footprint or ""):
            return name, fn
    return None


def render(pn: str, footprint: str) -> bytes | None:
    """PNG ilustracji (640×480) albo None, gdy obudowa nie jest obsługiwana."""
    hit = package_for(footprint)
    if not hit:
        return None
    img = hit[1](pn).resize((W, H), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()
