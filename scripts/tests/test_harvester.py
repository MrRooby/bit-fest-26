import io
import sys
from pathlib import Path

import httpx
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from photo_harvester.http import HttpClient, HttpError, parse_retry_after  # noqa: E402
from photo_harvester.imaging import ImageError, to_jpeg  # noqa: E402
from photo_harvester.partnum import build_queries, contains_token, family, normalize  # noqa: E402
from photo_harvester.scorer import Candidate, license_ok, score  # noqa: E402
from photo_harvester.sources import parse_commons  # noqa: E402
from photo_harvester.sqlgen import build_sql  # noqa: E402


def cand(**kw):
    d = dict(title="NE555 DIP-8 chip.jpg", image_url="u", source_url="s", license="CC BY-SA 4.0",
             author="Jan", mime="image/jpeg", width=1200, height=900, description="")
    d.update(kw)
    return Candidate(**d)


def test_normalize_and_family():
    assert normalize("GD32VF-103") == "gd32vf103"
    assert family("GD32VF103TBU6") == "GD32VF103"
    assert family("STM32F103C8T6") == "STM32F103"
    assert family("ATmega328P") == "ATmega328"
    assert family("NE555") is None
    assert family("AMS1117-3.3") == "AMS1117"


def test_queries_order():
    q = build_queries("STM32F103C8T6", manufacturer="ST")
    assert q == ['"STM32F103C8T6"', '"STM32F103"', "ST STM32F103"]


def test_token_boundaries():
    assert contains_token("Photo of NE555 timer", "NE555")
    assert not contains_token("NE555N in DIP", "NE555")  # ścisła granica słowa
    assert not contains_token("LM3170 chip", "LM317")
    assert not contains_token("XNE555", "NE555")


@pytest.mark.parametrize("lic,ok", [
    ("CC BY-SA 4.0", True), ("CC BY 2.0", True), ("CC0", True), ("Public domain", True),
    ("CC BY-NC 4.0", False), ("CC BY-ND 3.0", False), ("Fair use", False), ("", False), (None, False)])
def test_license_filter(lic, ok):
    assert license_ok(lic) is ok


@pytest.mark.parametrize("title", ["NE555 logo.png", "NE555 pinout.jpg", "NE555 schematic.png", "NE555 datasheet.jpg"])
def test_rejects_non_photos(title):
    c = cand(title=title)
    assert score(c, "NE555") == 0 and c.reasons[0].startswith("reject:")


def test_rejects_svg_small_aspect_noauthor():
    assert score(cand(mime="image/svg+xml"), "NE555") == 0
    assert score(cand(width=100, height=100), "NE555") == 0
    assert score(cand(width=3000, height=500), "NE555") == 0
    assert score(cand(author=""), "NE555") == 0


def test_scoring_exact_beats_family_beats_none():
    exact = score(cand(), "NE555")
    fam = score(cand(title="STM32F103 microcontroller board.jpg"), "STM32F103C8T6")
    none = score(cand(title="Random capacitor.jpg"), "NE555")
    assert exact >= 65 and fam >= 65 and none <= 30
    assert exact > none


def test_parse_commons_cleans_html():
    data = {"query": {"pages": [{"title": "File:A.jpg", "imageinfo": [{
        "thumburl": "t", "descriptionurl": "https://commons.wikimedia.org/wiki/File:A.jpg", "mime": "image/jpeg",
        "width": 900, "height": 700, "extmetadata": {
            "Artist": {"value": '<a href="x">Jan &amp; Ola</a>'}, "LicenseShortName": {"value": "CC BY 4.0"}}}]}]}}
    c = parse_commons(data)[0]
    assert c.author == "Jan & Ola" and c.license == "CC BY 4.0" and c.title == "A.jpg"


def jpeg_bytes(size=(1600, 1200)):
    buf = io.BytesIO()
    Image.effect_noise(size, 40).convert("RGB").save(buf, "JPEG", quality=95)
    return buf.getvalue()


def test_to_jpeg_resizes_and_valid():
    out = to_jpeg(jpeg_bytes())
    im = Image.open(io.BytesIO(out))
    assert max(im.size) <= 640 and out.startswith(b"\xff\xd8\xff") and len(out) < 100 * 1024
    assert not im.getexif()


def test_to_jpeg_no_upscale_and_garbage():
    out = to_jpeg(jpeg_bytes((300, 200)))
    assert Image.open(io.BytesIO(out)).size == (300, 200)
    with pytest.raises(ImageError):
        to_jpeg(b"not an image")


def test_sql_idempotent_form_and_validation():
    e = dict(item_type="component", match={"part_number": "NE555"}, jpeg=b"\xff\xd8\xff\xe0abc",
             source_url="https://commons.wikimedia.org/wiki/File:A.jpg", author="O'Neil", license="CC BY 4.0")
    sql = build_sql([e])
    assert "WHERE c.part_number = 'NE555'" in sql and "NOT EXISTS" in sql and "deleted_at IS NULL" in sql
    assert "X'ffd8ffe0616263'" in sql and "O''Neil" in sql
    assert sql.startswith("-- ") and "START TRANSACTION" in sql and sql.rstrip().endswith("COMMIT;")
    assert build_sql([e]) == sql
    with pytest.raises(ValueError):
        build_sql([{**e, "author": ""}])
    with pytest.raises(ValueError):
        build_sql([{**e, "jpeg": b"GIF89a"}])


def test_retry_after_parse():
    assert parse_retry_after("7") == 7.0
    assert parse_retry_after(None) is None
    assert parse_retry_after("garbage") is None


def make_client(responses, sleeps):
    it = iter(responses)
    transport = httpx.MockTransport(lambda req: next(it))
    return HttpClient(rate=1000, max_retries=3, base_backoff=0.01,
                      client=httpx.Client(transport=transport), sleep=sleeps.append)


def test_429_respects_retry_after():
    sleeps = []
    c = make_client([httpx.Response(429, headers={"Retry-After": "5"}), httpx.Response(200, json={"ok": 1})], sleeps)
    assert c.get("https://x.test/a").json() == {"ok": 1}
    assert 5.0 in sleeps


def test_503_backoff_then_gives_up():
    sleeps = []
    c = make_client([httpx.Response(503)] * 4, sleeps)
    with pytest.raises(HttpError):
        c.get("https://x.test/a")
    assert len(sleeps) >= 3


# --- regresje fałszywych trafień z dry-runu ---

def test_word_boundary_no_substring():
    assert not contains_token("Małgorzata Lis3 2011.jpg", "LIS3MDL")
    assert family("LIS3MDL") is None
    assert not contains_token("ATmega328P board", "ATmega328")
    assert contains_token("Atmel ATMEGA32U4-AU.jpg", "ATmega32U4")


def test_bad_category_rejected():
    c = cand(title="A64 - geograph.org.uk - 534814.jpg", categories=["Geograph images in Hampshire", "Roads"])
    assert score(c, "A64") == 0 and c.reasons[0].startswith("reject:category")


def test_unrelated_title_without_electronics_context_below_threshold():
    c = cand(title="Audeux (Doubs 25) Village hdsr VLux5 eg25.jpg", categories=[])
    assert score(c, "EG25-G") < 65
    c = cand(title="A64 road sign.jpg", width=2000, height=1500)
    assert score(c, "A64") < 65


def test_electronics_category_boost():
    plain = score(cand(title="NE555 photo.jpg"), "NE555")
    boosted = score(cand(title="NE555 photo.jpg", categories=["Integrated circuits"]), "NE555")
    assert boosted > plain and boosted >= 65


def test_parse_commons_categories():
    data = {"query": {"pages": [{"title": "File:A.jpg", "imageinfo": [{
        "url": "u", "mime": "image/jpeg", "width": 900, "height": 700, "extmetadata": {
            "Artist": {"value": "X"}, "LicenseShortName": {"value": "CC0"},
            "Categories": {"value": "Integrated circuits|Atmel AVR"}}}]}]}}
    assert parse_commons(data)[0].categories == ["Integrated circuits", "Atmel AVR"]


# --- nowe źródła: kategorie Commons i Wikipedia (mock HTTP, bez sieci) ---

from photo_harvester.sources import search_commons_categories, search_wikipedia  # noqa: E402
from photo_harvester.store import Store  # noqa: E402


class FakeHttp:
    """Zwraca odpowiedzi wg funkcji routującej po parametrach."""

    def __init__(self, route):
        self.route, self.calls = route, []

    def get(self, url, params=None, headers=None):
        self.calls.append((url, params))
        return httpx.Response(200, json=self.route(url, params or {}))


def ii_page(title, lic="CC BY-SA 4.0", artist="Autor", w=1200, h=900, cats=""):
    return {"title": title, "imageinfo": [{
        "thumburl": "https://upload/" + title, "descriptionurl": "https://commons.wikimedia.org/wiki/" + title,
        "mime": "image/jpeg", "width": w, "height": h, "extmetadata": {
            "Artist": {"value": artist}, "LicenseShortName": {"value": lic}, "Categories": {"value": cats}}}]}


def test_wikipedia_lead_image_scored_via_article_context():
    def route(url, p):
        if p.get("generator") == "search":
            return {"query": {"pages": [
                {"title": "555 timer IC", "pageimage": "Signetics_NE555N.JPG",
                 "extract": "The 555 timer IC is an integrated circuit used in timer applications. Signetics NE555 ..."},
                {"title": "Hampshire", "pageimage": "Road.jpg", "extract": "Hampshire is a county. NE555 ..."}]}}
        assert "Road.jpg" not in p["titles"]  # artykuł nie o układzie => pominięty
        return {"query": {"pages": [ii_page("File:Signetics NE555N.JPG")]}}

    cands = search_wikipedia(Store(":memory:"), FakeHttp(route), '"NE555"', lang="en")
    assert len(cands) == 1 and cands[0].source == "wikipedia-en"
    c = cands[0]
    assert score(c, "NE555") >= 65 and "context:wikipedia-en" in c.reasons


def test_wikipedia_fair_use_rejected():
    def route(url, p):
        if p.get("generator") == "search":
            return {"query": {"pages": [{"title": "Foo chip", "pageimage": "Foo.jpg",
                                         "extract": "Foo is a microcontroller. FOO1234."}]}}
        return {"query": {"pages": [ii_page("File:Foo.jpg", lic="Fair use")]}}
    c = search_wikipedia(Store(":memory:"), FakeHttp(route), '"FOO1234"')[0]
    assert score(c, "FOO1234") == 0


def test_commons_category_only_matching_names():
    def route(url, p):
        if p.get("list") == "search":
            return {"query": {"search": [{"title": "Category:ATmega328P"}, {"title": "Category:Arduino Uno"}]}}
        assert p["gcmtitle"] == "Category:ATmega328P"
        return {"query": {"pages": [ii_page("File:Chip on board.jpg")]}}

    cands = search_commons_categories(Store(":memory:"), FakeHttp(route), "ATmega328P", token="ATmega328P")
    assert len(cands) == 1 and cands[0].source == "commons-category"
    # sam tytuł pliku nie zawiera numeru, ale kategoria tak => dopasowanie + premia
    assert score(cands[0], "ATmega328P") >= 65


def test_api_cache_avoids_repeat_requests():
    store = Store(":memory:")
    http = FakeHttp(lambda u, p: {"query": {"search": []}})
    search_commons_categories(store, http, "XYZ123", token="XYZ123")
    search_commons_categories(store, http, "XYZ123", token="XYZ123")
    assert len(http.calls) == 1


def test_user_agent_contact():
    from photo_harvester.http import user_agent
    assert "contact" not in user_agent(None) and "https://x.example" in user_agent("https://x.example")


def test_wikipedia_skips_board_articles():
    def route(url, p):
        if p.get("generator") == "search":
            return {"query": {"pages": [{"title": "Arduino Uno", "pageimage": "Uno.jpg",
                                         "extract": "The Arduino Uno is a microcontroller board based on the ATmega328P. It has..."}]}}
        raise AssertionError("nie powinno pytać o imageinfo")
    assert search_wikipedia(Store(":memory:"), FakeHttp(route), '"ATmega328P"') == []


# --- ilustracje obudów ---

from photo_harvester.packages import parse_package, render_package  # noqa: E402
from photo_harvester.sqlgen import ILLUSTRATION_AUTHOR, retire_illustration_stmt  # noqa: E402


@pytest.mark.parametrize("desc,expected", [
    ("MCU, PDIP-8", ("PDIP", 8)), ("op amp SOIC-8_3.9x4.9", ("SOIC", 8)), ("STM32 TSSOP20_N. Keywords", ("TSSOP", 20)),
    ("LDO SOT-23-5", ("SOT23", 5)), ("MOSFET TO-220", ("TO220", None)), ("BGA-1023", ("BGA", 1023)),
    ("LQFP-48 chip", ("LQFP", 48)), ("diode SMA", ("SMA", None))])
def test_parse_package(desc, expected):
    assert parse_package(desc) == expected


def test_parse_package_none_and_no_substring():
    assert parse_package("MCU RISC-V 108 MHz, użyty w Pinecil V1.") is None
    assert parse_package("SOLDER paste") is None


def test_render_package_returns_valid_png_and_skips_unknown():
    label, png = render_package("NE555P", "timer, PDIP-8")
    assert label == "DIP-8" and png.startswith(b"\x89PNG")
    assert render_package("XYZ", "no package here") is None
    assert render_package("XYZ", "DIP") is None  # brak liczby pinów => nie zgadujemy


def test_retire_illustration_statement():
    sql = retire_illustration_stmt("component", {"part_number": "NE555"})
    assert "deleted_at = NOW()" in sql and ILLUSTRATION_AUTHOR in sql and "c.part_number = 'NE555'" in sql
    e = dict(item_type="component", match={"part_number": "NE555"}, jpeg=b"\xff\xd8\xff\xe0a",
             source_url="https://x", author="A", license="CC BY 4.0")
    out = build_sql([e])
    assert out.index("UPDATE images") < out.index("INSERT INTO images")


def test_has_image_ignores_generated_illustrations():
    from photo_harvester.inputs import Item, has_image
    items = {"v": []}
    http = FakeHttp(lambda u, p: {"items": items["v"]})
    it = Item("component", 1, "NE555")
    assert has_image(http, "http://x", it) is False
    items["v"] = [{"author": "Bimity (ilustracja)"}]
    assert has_image(http, "http://x", it) is False          # sama ilustracja => nadal szukamy zdjęcia
    items["v"] = [{"author": "Bimity (ilustracja)"}, {"author": "Jan Kowalski"}]
    assert has_image(http, "http://x", it) is True
