"""Źródło: Wikidata (CC0), zapytanie SPARQL o modele układów scalonych i procesorów."""

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path
from typing import Iterable

from importer import categories, normalize
from importer.manufacturers import manufacturer_for_url, normalize_manufacturer
from importer.record import ComponentRecord
from importer.sources.base import USER_AGENT, SourceInfo

ENDPOINT = "https://query.wikidata.org/sparql"
ENTITY_PREFIX = "http://www.wikidata.org/entity/"
ITEM_URL = "https://www.wikidata.org/wiki/"


def build_query() -> str:
    roots = " ".join(f"wd:{qid}" for qid in categories.WIKIDATA_ROOT_CLASSES)
    return f"""
SELECT ?item ?label ?description ?manufacturerLabel
       (GROUP_CONCAT(DISTINCT STR(?website); SEPARATOR=" ") AS ?websites)
       (GROUP_CONCAT(DISTINCT STRAFTER(STR(?cls), "{ENTITY_PREFIX}"); SEPARATOR=" ") AS ?classes)
WHERE {{
  VALUES ?root {{ {roots} }}
  ?item wdt:P31 ?root .
  ?item rdfs:label ?label . FILTER(LANG(?label) = "en")
  OPTIONAL {{ ?item schema:description ?description . FILTER(LANG(?description) = "en") }}
  OPTIONAL {{ ?item wdt:P176 ?manufacturer .
             ?manufacturer rdfs:label ?manufacturerLabel . FILTER(LANG(?manufacturerLabel) = "en") }}
  OPTIONAL {{ ?item wdt:P856 ?website }}
  OPTIONAL {{ ?item wdt:P31|wdt:P279 ?cls }}
}}
GROUP BY ?item ?label ?description ?manufacturerLabel
"""


def _strip_manufacturer_prefix(label: str, manufacturer: str | None, raw_manufacturer: str | None) -> str:
    """'Intel Core i7-8700K' -> 'Core i7-8700K' (oznaczenie bez nazwy producenta)."""
    for prefix in filter(None, {manufacturer, raw_manufacturer}):
        if label.lower().startswith(prefix.lower() + " "):
            return label[len(prefix) + 1 :].strip()
    return label


def parse_results(data: dict) -> list[ComponentRecord]:
    records = []
    for row in data.get("results", {}).get("bindings", []):
        def value(key: str) -> str | None:
            cell = row.get(key)
            return cell["value"] if cell else None

        item = value("item") or ""
        qid = item.removeprefix(ENTITY_PREFIX)
        label = value("label")
        if not qid or not label:
            continue
        raw_manufacturer = value("manufacturerLabel")
        manufacturer = normalize_manufacturer(raw_manufacturer)
        part = _strip_manufacturer_prefix(label, manufacturer, raw_manufacturer)
        if " " in part or not normalize.is_valid_part_number(part):
            continue
        classes = set((value("classes") or "").split())
        category = categories.wikidata_category(classes)
        websites = (value("websites") or "").split()
        doc_url = next((u for u in websites if normalize.manufacturer_doc_url(u)), None)
        if manufacturer is None and doc_url:
            manufacturer = manufacturer_for_url(doc_url)
        description = value("description")
        records.append(
            ComponentRecord(
                part_number=part,
                name=description or part,
                manufacturer=manufacturer,
                category=category,
                description=description,
                manufacturer_doc_url=doc_url,
                source="wikidata",
                source_url=ITEM_URL + qid,
            )
        )
    return records


class WikidataSource:
    name = "wikidata"

    def __init__(self, snapshot: str | None = None) -> None:
        # Data zapytania; domyślnie dzisiejsza. Starszy snapshot z cache można podać jawnie.
        self.snapshot = snapshot or date.today().isoformat()

    def _cache_file(self, cache_dir: Path) -> Path:
        return cache_dir / f"wikidata-{self.snapshot}.json"

    def fetch(self, cache_dir: Path) -> None:
        target = self._cache_file(cache_dir)
        if target.exists():
            return
        cache_dir.mkdir(parents=True, exist_ok=True)
        body = urllib.parse.urlencode({"query": build_query()}).encode()
        request = urllib.request.Request(
            ENDPOINT,
            data=body,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "application/sparql-results+json",
                "Content-Type": "application/x-www-form-urlencoded",
            },
        )
        for attempt in range(3):
            try:
                with urllib.request.urlopen(request, timeout=120) as response:
                    payload = response.read()
                break
            except urllib.error.HTTPError as exc:
                if exc.code != 429 or attempt == 2:
                    raise
                retry_after = exc.headers.get("Retry-After", "")
                time.sleep(int(retry_after) if retry_after.isdigit() else 30)
        json.loads(payload)  # walidacja przed zapisem do cache
        target.write_bytes(payload)

    def records(self, cache_dir: Path) -> Iterable[ComponentRecord]:
        data = json.loads(self._cache_file(cache_dir).read_text(encoding="utf-8"))
        return parse_results(data)

    def info(self, cache_dir: Path) -> SourceInfo:
        return SourceInfo(
            name="wikidata",
            title="Wikidata",
            license="CC0 1.0",
            license_url="https://creativecommons.org/publicdomain/zero/1.0/",
            author="Wikidata contributors",
            homepage="https://www.wikidata.org/",
            version=f"SPARQL query of {self.snapshot}",
            modifications=(
                "Items of selected integrated circuit, processor and microcontroller classes; "
                "manufacturer names normalized, categories mapped, links kept only for manufacturer domains."
            ),
        )
