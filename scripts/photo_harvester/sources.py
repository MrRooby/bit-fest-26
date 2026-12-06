"""Źródła: Wikimedia Commons (priorytet 1) i Openverse (fallback)."""
from __future__ import annotations

import html
import re

from .http import HttpClient
from .scorer import Candidate
from .store import Store

COMMONS_API = "https://commons.wikimedia.org/w/api.php"
OPENVERSE_API = "https://api.openverse.org/v1/images/"
WIKIPEDIA_API = "https://{lang}.wikipedia.org/w/api.php"

# Pierwsze zdanie artykułu musi mówić o elemencie elektronicznym, nie o urządzeniu/miejscu.
_ARTICLE_IS_PART = re.compile(
    r"\b(integrated circuit|IC|chip|microcontroller|microprocessor|system on (a )?chip|SoC|transistor|"
    r"MOSFET|diode|regulator|op(erational)?[- ]amp(lifier)?|comparator|timer|amplifier|optocoupler|"
    r"układ scalony|mikrokontroler|tranzystor|dioda|stabilizator|wzmacniacz|"
    r"integrierte[rn]? Schaltkreis|Mikrocontroller|Transistor|Spannungsregler)\b", re.I)
# ...ale nie o płytce/urządzeniu, które ten układ zawiera (np. „Arduino Uno is a microcontroller board”).
_ARTICLE_IS_DEVICE = re.compile(
    r"\b(board|single-board|computer|kit|platform|phone|smartphone|laptop|console|router|"
    r"płytk\w*|komputer\w*|Platine|Einplatinen\w*|Computer)\b", re.I)


def clean_html(s: str | None) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()


def _cached(store: Store, http: HttpClient, url: str, params: dict):
    key = url + "?" + "&".join(f"{k}={params[k]}" for k in sorted(params))
    hit = store.cache_get(key)
    if hit is not None:
        return hit
    data = http.get(url, params=params).json()
    store.cache_put(key, data)
    return data


def parse_commons(data: dict) -> list[Candidate]:
    out = []
    for pg in data.get("query", {}).get("pages", []):
        ii = (pg.get("imageinfo") or [None])[0]
        if not ii:
            continue
        em = ii.get("extmetadata", {})
        val = lambda k: (em.get(k) or {}).get("value")  # noqa: E731
        title = pg["title"]
        out.append(Candidate(
            title=title.removeprefix("File:"),
            image_url=ii.get("thumburl") or ii.get("url", ""),
            source_url=ii.get("descriptionurl") or "https://commons.wikimedia.org/wiki/" + title.replace(" ", "_"),
            license=clean_html(val("LicenseShortName")), author=clean_html(val("Artist")),
            mime=ii.get("mime", ""), width=ii.get("width", 0), height=ii.get("height", 0),
            description=clean_html(val("ImageDescription")) + " " + clean_html(val("ObjectName")),
            categories=[x.strip() for x in clean_html(val("Categories")).split("|") if x.strip()],
            source="commons"))
    return out


def search_commons(store: Store, http: HttpClient, query: str, limit: int = 10) -> list[Candidate]:
    params = dict(action="query", format="json", formatversion=2, generator="search",
                  gsrsearch=f"{query} filetype:bitmap", gsrnamespace=6, gsrlimit=limit,
                  prop="imageinfo", iiprop="url|mime|size|extmetadata", iiurlwidth=800)
    return parse_commons(_cached(store, http, COMMONS_API, params))


def _ov_license(lic: str, ver: str | None) -> str:
    lic = (lic or "").lower()
    if lic == "cc0":
        return "CC0"
    if lic in ("pdm", "pd"):
        return "Public Domain"
    return f"CC {lic.upper()} {ver}".strip() if lic else ""


def parse_openverse(data: dict) -> list[Candidate]:
    out = []
    for r in data.get("results", []):
        ft = (r.get("filetype") or "").lower()
        mime = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}.get(ft, f"image/{ft}")
        tags = " ".join(t.get("name", "") for t in r.get("tags") or [])
        out.append(Candidate(
            title=r.get("title") or "", image_url=r.get("url", ""),
            source_url=r.get("foreign_landing_url") or r.get("url", ""),
            license=_ov_license(r.get("license", ""), r.get("license_version")),
            author=r.get("creator") or "", mime=mime, width=r.get("width") or 0, height=r.get("height") or 0,
            description=tags, source="openverse"))
    return out


def search_openverse(store: Store, http: HttpClient, query: str, limit: int = 10) -> list[Candidate]:
    params = dict(q=query.replace('"', ""), license_type="commercial,modification", page_size=limit)
    return parse_openverse(_cached(store, http, OPENVERSE_API, params))


def _imageinfo_params(**extra) -> dict:
    return dict(action="query", format="json", formatversion=2, prop="imageinfo",
                iiprop="url|mime|size|extmetadata", iiurlwidth=800, **extra)


def search_commons_categories(store: Store, http: HttpClient, query: str, token: str,
                              max_cats: int = 3, per_cat: int = 15) -> list[Candidate]:
    """Kategorie Commons, których nazwa zawiera token (np. 'Category:ATmega328P'), i ich pliki."""
    from .partnum import contains_token
    data = _cached(store, http, COMMONS_API, dict(action="query", format="json", formatversion=2, list="search",
                                                  srsearch=query, srnamespace=14, srlimit=5))
    cats = [x["title"] for x in data.get("query", {}).get("search", [])
            if contains_token(x["title"].removeprefix("Category:"), token)][:max_cats]
    out = []
    for cat in cats:
        members = _cached(store, http, COMMONS_API, _imageinfo_params(
            generator="categorymembers", gcmtitle=cat, gcmtype="file", gcmlimit=per_cat))
        for c in parse_commons(members):
            c.source, c.context, c.context_bonus = "commons-category", cat.removeprefix("Category:"), 25
            out.append(c)
    return out


def search_wikipedia(store: Store, http: HttpClient, query: str, lang: str = "en",
                     limit: int = 3) -> list[Candidate]:
    """Główne zdjęcie (pageimage) artykułów Wikipedii o danym układzie.

    Licencję czytamy z imageinfo tej wiki: pliki lokalne typu fair use mają niewolną
    LicenseShortName i odpadają w filtrze licencji.
    """
    api = WIKIPEDIA_API.format(lang=lang)
    pages = _cached(store, http, api, dict(
        action="query", format="json", formatversion=2, generator="search", gsrsearch=query, gsrlimit=limit,
        prop="pageimages|extracts", piprop="name", exintro=1, explaintext=1, exsentences=3))
    arts = {}
    for pg in pages.get("query", {}).get("pages", []):
        intro = pg.get("extract") or ""
        first = intro.split(". ")[0] if intro else ""
        if pg.get("pageimage") and _ARTICLE_IS_PART.search(first) and not _ARTICLE_IS_DEVICE.search(first):
            arts["File:" + pg["pageimage"]] = (pg["title"], intro)
    if not arts:
        return []
    info = _cached(store, http, api, _imageinfo_params(titles="|".join(sorted(arts))))
    out = []
    for c in parse_commons(info):
        key = "File:" + c.title.replace(" ", "_")
        art = arts.get(key) or arts.get("File:" + c.title)
        if not art:
            continue
        c.source = f"wikipedia-{lang}"
        c.context = f"{art[0]}. {art[1]}"
        c.context_bonus = 30
        c.description = f"{c.description} (lead image of article: {art[0]})"
        out.append(c)
    return out
