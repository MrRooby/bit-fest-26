"""Parametryczne ilustracje obudów SMD/THT: DIP, SOIC/TSSOP, QFP/QFN, SOT-23/223/89, DPAK, diody SMD, BGA."""
from __future__ import annotations

import io
import re

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from . import illustrate as I
from .illustrate import (EPOXY_FLAT, H, SS, W, _background, _caption, _contact_shadow, _dimple, _drop_shadow,
                         _edge_light, _mask, _outline, _paint, _s, _solid, _split_marking, _sub, _text_center)

TIN = [(122, 127, 136), (238, 240, 244), (206, 210, 216), (150, 155, 164), (110, 115, 124)]


def _lead(c: Image.Image, x0, y0, x1, y1, vertical: bool, ao_at_start: bool = True) -> None:
    """Cynowane wyprowadzenie rysowane bezpośrednio (szybkie): paski kolorów w poprzek + cień przy korpusie."""
    d = ImageDraw.Draw(c)
    X0, Y0, X1, Y1 = _s(x0, y0, x1, y1)
    n = (X1 - X0) if vertical else (Y1 - Y0)
    stops = [0, .22, .45, .8, 1]
    for i in range(max(n, 1)):
        t = i / max(n - 1, 1)
        for (t0, c0), (t1, c1) in zip(zip(stops, TIN), zip(stops[1:], TIN[1:])):
            if t0 <= t <= t1:
                k = (t - t0) / (t1 - t0)
                col = tuple(round(a + (b - a) * k) for a, b in zip(c0, c1))
                break
        if vertical:
            d.line([(X0 + i, Y0), (X0 + i, Y1)], fill=col)
        else:
            d.line([(X0, Y0 + i), (X1, Y0 + i)], fill=col)
    d.rectangle([X0, Y0, X1, Y1], outline=(88, 93, 102))
    # cień przy korpusie (ao_at_start: korpus jest po stronie początku wyprowadzenia)
    L = 16 * SS
    ramp = Image.linear_gradient("L").point(lambda v: 150 - v * 150 // 255)  # 256x256: mocny -> zanik (góra->dół)
    a = Image.new("L", c.size, 0)
    if vertical:
        w, h = X1 - X0 + 1, min(L, Y1 - Y0 + 1)
        strip = ramp.resize((w, h))
        a.paste(strip if ao_at_start else strip.transpose(Image.FLIP_TOP_BOTTOM), (X0, Y0 if ao_at_start else Y1 - h + 1))
    else:
        w, h = min(L, X1 - X0 + 1), Y1 - Y0 + 1
        strip = ramp.rotate(90, expand=True).resize((w, h))      # mocny po lewej -> zanik w prawo
        a.paste(strip.transpose(Image.FLIP_LEFT_RIGHT) if ao_at_start is False else strip,
                (X0 if ao_at_start is not False else X1 - w + 1, Y0))
    m = Image.new("L", c.size, 0)
    ImageDraw.Draw(m).rectangle([X0, Y0, X1, Y1], fill=255)
    c.paste((0, 0, 0), (0, 0), ImageChops.multiply(a, m))


def _body(c, box, radius=4, stops=EPOXY_FLAT, dimples=True) -> Image.Image:
    m = _mask(lambda d: d.rounded_rectangle(_s(*box), radius=radius * SS, fill=255))
    _drop_shadow(c, m, dx=4, dy=8, blur=10)
    _paint(c, m, box, stops)
    _edge_light(c, m, dy=2.5, alpha=70)
    _outline(c, m)
    return m


def _pin1(c, x, y, r=6) -> None:
    m = _mask(lambda d: d.ellipse(_s(x - r, y - r, x + r, y + r), fill=255))
    _solid(c, m, (0, 0, 0), 90)
    _edge_light(c, m, dy=-1.2, alpha=40)


def _mark(c, pn, box, max_px=34, width_chars=9) -> None:
    _text_center(c, _split_marking(pn, width_chars), box, max_px=max_px)


# --- IC dwurzędowe ------------------------------------------------------------------

def draw_dual(pn: str, label: str, pins: int, dip: bool) -> Image.Image:
    c = _background()
    n = max(pins // 2, 2)
    pitch = min(44 if dip else 36, 500 / n)
    bw, bh = n * pitch + 40, (150 if dip else 118) * (0.8 if n > 10 else 1)
    cx, cy = W / 2, H / 2 - 8
    x0, y0, x1, y1 = cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2
    _contact_shadow(c, cx, y1 + (50 if dip else 52), bw + 60, h=22, alpha=45)
    lw = min(15 if dip else 11, pitch * .42)
    ln = 34 if dip else 38
    for i in range(n):
        x = x0 + 20 + pitch * (i + .5)
        _lead(c, x - lw / 2, y0 - ln, x + lw / 2, y0 + 6, True, ao_at_start=False)
        _lead(c, x - lw / 2, y1 - 6, x + lw / 2, y1 + ln, True, ao_at_start=True)
    m = _body(c, (x0, y0, x1, y1), radius=5 if dip else 4)
    if dip:  # wcięcie pin 1
        notch = _mask(lambda d: d.ellipse(_s(x0 - 16, cy - 16, x0 + 16, cy + 16), fill=255))
        _solid(c, ImageChops.multiply(notch, m), (14, 15, 18), 255)
        _solid(c, _sub(notch.filter(ImageFilter.MaxFilter(5)), notch).filter(ImageFilter.GaussianBlur(1.5)), (0, 0, 0), 100)
    _pin1(c, x0 + 28, y1 - 26 if dip else y1 - 22, 6 if dip else 5)
    _mark(c, pn, (x0 + 40, y0 + 18, x1 - 24, y1 - 18), 34 if dip else 28, 12)
    _caption(c, label)
    return c


# --- IC czterostronne ----------------------------------------------------------------

def draw_quad(pn: str, label: str, pins: int, kind: str) -> Image.Image:
    """kind: qfp (wyprowadzenia gull-wing), qfn (pady w krawędzi), grid (BGA/LGA/WLCSP — bez widocznych pinów)."""
    c = _background()
    n = max(pins // 4, 2)
    bs = {"qfp": 250, "qfn": 270, "grid": 280}[kind]
    cx, cy = W / 2, H / 2 - 6
    x0, y0, x1, y1 = cx - bs / 2, cy - bs / 2, cx + bs / 2, cy + bs / 2
    _contact_shadow(c, cx, y1 + (52 if kind == "qfp" else 30), bs + 80, h=22, alpha=45)
    pitch = min(24, (bs - 44) / n)
    if kind == "qfp":
        fl, fw = 36, max(3.0, min(11.0, pitch * .46))
        for i in range(n):
            t = x0 + 22 + pitch * (i + .5) + ((bs - 44) - pitch * n) / 2
            _lead(c, t - fw / 2, y0 - fl, t + fw / 2, y0 + 6, True, False)
            _lead(c, t - fw / 2, y1 - 6, t + fw / 2, y1 + fl, True, True)
            u = y0 + 22 + pitch * (i + .5) + ((bs - 44) - pitch * n) / 2
            _lead(c, x0 - fl, u - fw / 2, x0 + 6, u + fw / 2, False, False)
            _lead(c, x1 - 6, u - fw / 2, x1 + fl, u + fw / 2, False, True)
    m = _body(c, (x0, y0, x1, y1), radius=5)
    if kind == "qfn":
        pw = max(3.0, min(10.0, pitch * .5))
        d = ImageDraw.Draw(c)
        for i in range(n):
            t = x0 + 22 + pitch * (i + .5) + ((bs - 44) - pitch * n) / 2
            u = y0 + 22 + pitch * (i + .5) + ((bs - 44) - pitch * n) / 2
            for box in ((t - pw / 2, y0 + 1, t + pw / 2, y0 + 9), (t - pw / 2, y1 - 9, t + pw / 2, y1 - 1),
                        (x0 + 1, u - pw / 2, x0 + 9, u + pw / 2), (x1 - 9, u - pw / 2, x1 - 1, u + pw / 2)):
                d.rectangle(_s(*box), fill=(205, 208, 214), outline=(120, 125, 134))
    if kind == "grid":  # delikatna siatka kulek jako odcisk (sugestia BGA)
        pass
    _pin1(c, x0 + 26, y0 + 26, 7)
    _mark(c, pn, (x0 + 40, y0 + 40, x1 - 40, y1 - 40), 34, 11)
    _caption(c, label)
    return c


# --- małe SMD ------------------------------------------------------------------------

def draw_sot(pn: str, label: str, pins: int, small: bool = False) -> Image.Image:
    c = _background()
    cx, cy = W / 2, H / 2 - 10
    bw, bh = (170, 112) if small else (210, 126)
    pins = pins if pins in (3, 5, 6, 8) else 3
    bot = {3: 2, 5: 3, 6: 3, 8: 4}[pins]
    top = pins - bot
    pitch = min(60, (bw - 30) / max(bot - 1, 1)) if bot > 1 else 0
    x0, y0, x1, y1 = cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2
    _contact_shadow(c, cx, y1 + 56, bw + 80, h=22, alpha=45)
    fw, fl = (20 if small else 24), 40

    def row(count, top_row, total):
        xs = [cx + (i - (total - 1) / 2) * pitch for i in range(total)]
        if top_row and count == 1:
            xs = [cx]
        elif top_row:
            xs = [cx + (i - (count - 1) / 2) * (pitch * (total - 1) / max(count - 1, 1)) for i in range(count)]
        return xs
    for x in (row(bot, False, bot) if bot > 1 else [cx]):
        _lead(c, x - fw / 2, y1 - 6, x + fw / 2, y1 + fl, True, True)
    for x in row(top, True, bot):
        _lead(c, x - fw / 2, y0 - fl, x + fw / 2, y0 + 6, True, False)
    _body(c, (x0, y0, x1, y1), radius=5)
    _pin1(c, x0 + 22, y1 - 20, 6)
    _mark(c, pn, (x0 + 30, y0 + 16, x1 - 18, y1 - 16), 30, 10)
    _caption(c, label)
    return c


def draw_sot223(pn: str, label: str = "SOT-223") -> Image.Image:
    c = _background()
    cx, cy = W / 2, H / 2 + 6
    bw, bh = 220, 150
    x0, y0, x1, y1 = cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2
    _contact_shadow(c, cx, y1 + 56, bw + 100, h=22, alpha=45)
    for dx in (-62, 0, 62):
        _lead(c, cx + dx - 14, y1 - 6, cx + dx + 14, y1 + 44, True, True)
    _lead(c, cx - 62, y0 - 44, cx + 62, y0 + 6, True, False)       # szeroki tab
    _body(c, (x0, y0, x1, y1), radius=5)
    _pin1(c, x0 + 24, y1 - 22, 6)
    _mark(c, pn, (x0 + 30, y0 + 18, x1 - 18, y1 - 18), 32, 10)
    _caption(c, label)
    return c


def draw_dpak(pn: str, label: str, leads: int) -> Image.Image:
    c = _background()
    cx = W / 2
    tw, ty0, ty1 = 200 if leads == 2 else 230, 28, 150
    by1 = ty1 + 140
    tab = _mask(lambda d: (d.rounded_rectangle(_s(cx - tw / 2, ty0, cx + tw / 2, ty1 + 8), radius=4 * SS, fill=255),
                           d.rectangle(_s(cx - 36, ty0 - 2, cx + 36, ty0 + 20), fill=0)))
    _contact_shadow(c, cx, by1 + 70, tw + 80, h=24, alpha=45)
    xs = (-48, 48) if leads == 2 else (-70, 0, 70)
    for dx in xs:
        _lead(c, cx + dx - 20, by1 - 6, cx + dx + 20, by1 + 46, True, True)
    _drop_shadow(c, ImageChops.lighter(tab, _mask(lambda d: d.rectangle(_s(cx - tw / 2, ty1, cx + tw / 2, by1), fill=255))))
    _paint(c, tab, (cx - tw / 2, ty0, cx + tw / 2, ty1 + 8), I.METAL_TAB)
    _edge_light(c, tab, dy=2, alpha=110)
    _outline(c, tab, color=(110, 115, 124), alpha=170)
    body = _mask(lambda d: d.rectangle(_s(cx - tw / 2, ty1, cx + tw / 2, by1), fill=255))
    _paint(c, body, (cx - tw / 2, ty1, cx + tw / 2, by1), EPOXY_FLAT)
    _edge_light(c, body, dy=2.5, alpha=60)
    _outline(c, body)
    _pin1(c, cx - tw / 2 + 24, by1 - 22, 6)
    _mark(c, pn, (cx - tw / 2 + 28, ty1 + 22, cx + tw / 2 - 20, by1 - 22), 32, 10)
    _caption(c, label)
    return c


def draw_smd_diode(pn: str, label: str, kind: str) -> Image.Image:
    c = _background()
    cx, cy = W / 2, H / 2 - 6
    if kind == "melf":
        bw, bh, cap = 250, 120, 40
        x0, y0, x1, y1 = cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2
        _contact_shadow(c, cx, y1 + 34, bw + 80, h=22, alpha=45)
        body = _mask(lambda d: d.rounded_rectangle(_s(x0, y0, x1, y1), radius=22 * SS, fill=255))
        _drop_shadow(c, body, dx=4, dy=10)
        _paint(c, body, (x0, y0, x1, y1), I.EPOXY_CYL)
        capm = _mask(lambda d: (d.rectangle(_s(x0, y0, x0 + cap, y1), fill=255), d.rectangle(_s(x1 - cap, y0, x1, y1), fill=255)))
        _paint(c, ImageChops.multiply(capm, body), (x0, y0, x1, y1), I.BAND_CYL)
        band = ImageChops.multiply(_mask(lambda d: d.rectangle(_s(x1 - cap - 30, y0, x1 - cap - 10, y1), fill=255)), body)
        _paint(c, band, (x0, y0, x1, y1), I.BAND_CYL)
        _outline(c, body)
        _mark(c, pn, (x0 + cap + 10, y0 + 24, x1 - cap - 44, y1 - 24), 28, 9)
    else:
        bw, bh = (240, 138) if kind == "sma" else (220, 120)
        x0, y0, x1, y1 = cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2
        _contact_shadow(c, cx, y1 + 38, bw + 80, h=22, alpha=45)
        for sx, a, b in ((x0 - 30, x0 - 30, x0 + 20), (x1 - 20, x1 - 20, x1 + 30)):
            tm = _mask(lambda d: d.rounded_rectangle(_s(a, y0 + 18, b, y1 - 18), radius=3 * SS, fill=255))
            _paint(c, tm, (a, y0, b, y1), I.TIN_ACROSS, axis="x")
            _outline(c, tm, color=(88, 93, 102), alpha=160)
        body = _body(c, (x0, y0, x1, y1), radius=7)
        band = ImageChops.multiply(_mask(lambda d: d.rectangle(_s(x1 - 56, y0, x1 - 32, y1), fill=255)), body)
        _paint(c, band, (x0, y0, x1, y1), I.BAND_CYL)
        _mark(c, pn, (x0 + 20, y0 + 22, x1 - 68, y1 - 22), 30, 10)
    _caption(c, label)
    return c


# --- dobór po opisie -----------------------------------------------------------------

_TOKEN = re.compile(
    r"\b(?P<pkg>PDIP|CERDIP|DIP|HTSSOP|HSSOP|HSOP|QSOP|SOIC|SSOP|TSSOP|MSOP|VSSOP|TSOP|SOP|SO|LQFP|TQFP|QFP|VQFN|WQFN|UQFN|UFQFPN|HVQFN|QFN|TDFN|UDFN|WDFN|VDFN|DFN|WSON|VSON|USON|XSON|TDSON|SON|WLCSP|UFBGA|TFBGA|LFBGA|VFBGA|FBGA|BGA|LGA|PLCC|SIP|SIL|"
    r"SOT-?223|SOT-?89|SOT-?23|SOT-?143|SOT-?323|SOT-?343|SOT-?353|SOT-?363|SOT-?563|SOT-?753|SC-?70|TO-?252|TO-?263|TO-?247|TO-?220|TO-?92|"
    r"TO-?39|TO-?5|TO-?18|TO-?46|TO-?72|DO-?41|DO-?35|DO-?15|DO-?201(?:AD)?|SMA|SMB|SMC|SOD-?(?:123|323|523|80)|MINIMELF|MELF)"
    r"(?:[-_ ]?(?P<n>\d{1,4}))?(?![A-Za-z0-9])", re.I)


def parse_package(description: str):
    """Zwraca (rodzina, etykieta, liczba_pinów|None) z opisu (np. 'SOIC-8', 'TQFP-48') albo None."""
    for m in _TOKEN.finditer(description or ""):
        pkg = re.sub(r"[-]", "", m.group("pkg").upper())
        n = int(m.group("n")) if m.group("n") else None
        return pkg, n
    return None


def render_package(pn: str, description: str) -> tuple[str, bytes] | None:
    """(etykieta_obudowy, PNG) albo None, gdy obudowy nie rozpoznano/nie obsługujemy."""
    hit = parse_package(description)
    if not hit:
        return None
    pkg, n = hit
    lbl = lambda base: f"{base}-{n}" if n else base  # noqa: E731
    img = None
    if pkg in ("PDIP", "CERDIP", "DIP") and n and 4 <= n <= 40:
        img, label = draw_dual(pn, lbl("DIP"), n + n % 2, True), lbl("DIP")
    elif pkg in ("SOIC", "SSOP", "TSSOP", "MSOP", "VSSOP", "SOP", "SO") and n and 8 <= n <= 28:
        img, label = draw_dual(pn, lbl(pkg), n + n % 2, False), lbl(pkg)
    elif pkg in ("LQFP", "TQFP", "QFP") and n and 32 <= n <= 208:
        img, label = draw_quad(pn, lbl(pkg), n - n % 4, "qfp"), lbl(pkg)
    elif pkg in ("QFN", "VQFN", "WQFN", "UQFN") and n and 16 <= n <= 100:
        img, label = draw_quad(pn, lbl(pkg), n - n % 4, "qfn"), lbl(pkg)
    elif pkg in ("BGA", "LGA", "WLCSP") and n:
        img, label = draw_quad(pn, lbl(pkg), 16, "grid"), lbl(pkg)
    elif pkg == "SOT23":
        img, label = draw_sot(pn, lbl("SOT-23") if n in (3, 5, 6, 8) else "SOT-23", n if n in (3, 5, 6, 8) else 3), "SOT-23"
    elif pkg in ("SOT363", "SOT563", "SC70"):
        pins = {"SOT363": 6, "SOT563": 6}.get(pkg, n if n in (3, 5, 6) else 3)
        img, label = draw_sot(pn, lbl(pkg) if pkg == "SC70" else pkg, pins, small=True), pkg
    elif pkg == "SOT223":
        img, label = draw_sot223(pn), "SOT-223"
    elif pkg == "TO252":
        img, label = draw_dpak(pn, "TO-252 (DPAK)", 2), "TO-252"
    elif pkg == "TO263":
        img, label = draw_dpak(pn, "TO-263 (D²PAK)", 3), "TO-263"
    elif pkg == "TO247":
        img, label = I.draw_to220(pn, "TO-247", 232), "TO-247"
    elif pkg == "TO220":
        img, label = I.draw_to220(pn), "TO-220"
    elif pkg == "TO92":
        img, label = I.draw_to92(pn), "TO-92"
    elif pkg in ("SMA", "SMB", "SMC"):
        img, label = draw_smd_diode(pn, pkg, "sma"), pkg
    elif pkg == "SOD123":
        img, label = draw_smd_diode(pn, "SOD-123", "sod"), "SOD-123"
    elif pkg in ("MELF", "MINIMELF"):
        img, label = draw_smd_diode(pn, "MiniMELF", "melf"), "MiniMELF"
    if img is None:
        from . import categories as K  # import leniwy (categories importuje packages)
        if pkg in ("HTSSOP", "HSSOP", "HSOP", "QSOP", "TSOP") and n and 8 <= n <= 56:
            img, label = draw_dual(pn, lbl(pkg), n + n % 2, False), lbl(pkg)
        elif pkg in ("DFN", "TDFN", "UDFN", "WDFN", "VDFN", "WSON", "VSON", "USON", "XSON", "TDSON", "SON") and n and 4 <= n <= 24:
            img, label = K.draw_dfn(pn, lbl(pkg), n + n % 2), lbl(pkg)
        elif pkg in ("UFQFPN", "HVQFN") and n and 16 <= n <= 100:
            img, label = draw_quad(pn, lbl(pkg), n - n % 4, "qfn"), lbl(pkg)
        elif pkg in ("UFBGA", "TFBGA", "LFBGA", "VFBGA", "FBGA", "PLCC") and n:
            img, label = draw_quad(pn, lbl(pkg), 16, "grid"), lbl(pkg)
        elif pkg in ("SIP", "SIL") and n and 2 <= n <= 24:
            img, label = K.draw_sip(pn, lbl(pkg), n), lbl(pkg)
        elif pkg == "SOT89":
            img, label = K.draw_sot89(pn), "SOT-89"
        elif pkg in ("SOT143", "SOT343"):
            img, label = draw_sot(pn, pkg.replace("SOT", "SOT-"), 4, small=True), pkg
        elif pkg in ("SOT323", "SOT353", "SOT753"):
            img, label = draw_sot(pn, pkg.replace("SOT", "SOT-"), {"SOT323": 3, "SOT353": 5, "SOT753": 5}[pkg], small=True), pkg
        elif pkg in ("TO39", "TO5", "TO18", "TO46", "TO72"):
            img, label = K.draw_can(pn, pkg.replace("TO", "TO-")), pkg
        elif pkg in ("DO41", "DO35", "DO15", "DO201", "DO201AD"):
            img, label = I.draw_axial_diode(pn, pkg.replace("DO", "DO-")), pkg
        elif pkg in ("SOD323", "SOD523", "SOD80"):
            img, label = draw_smd_diode(pn, pkg.replace("SOD", "SOD-"), "sod"), pkg
    if img is None:
        return None
    img = img.resize((W, H), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return label, buf.getvalue()
