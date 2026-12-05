"""Źródło: biblioteki symboli KiCad (CC-BY-SA 4.0), wersja przypięta tagiem."""

import subprocess
from pathlib import Path
from typing import Iterable, Iterator

from importer import categories, manufacturers, normalize
from importer.record import ComponentRecord
from importer.sexpr import SExprError, children, parse
from importer.sources.base import SourceInfo

REPO_URL = "https://gitlab.com/kicad/libraries/kicad-symbols.git"
WEB_URL = "https://gitlab.com/kicad/libraries/kicad-symbols"
DEFAULT_TAG = "10.0.8"


def _properties(symbol: list) -> dict[str, str]:
    props: dict[str, str] = {}
    for prop in children(symbol, "property"):
        if len(prop) >= 3 and isinstance(prop[1], str) and isinstance(prop[2], str):
            props[prop[1]] = prop[2]
    return props


def _extends(symbol: list) -> str | None:
    for item in children(symbol, "extends"):
        if len(item) >= 2 and isinstance(item[1], str):
            return item[1]
    return None


def read_library(path: Path) -> dict[str, dict]:
    """Czyta bibliotekę: katalog .kicad_symdir (KiCad 10) albo plik .kicad_sym (starsze)."""
    files = sorted(path.glob("*.kicad_sym")) if path.is_dir() else [path]
    symbols: dict[str, dict] = {}
    for file in files:
        try:
            root = parse(file.read_text(encoding="utf-8"))
        except (SExprError, UnicodeDecodeError):
            continue
        for symbol in children(root, "symbol"):
            if len(symbol) < 2 or not isinstance(symbol[1], str):
                continue
            symbols[symbol[1]] = {
                "props": _properties(symbol),
                "extends": _extends(symbol),
                "file": file.name if path.is_dir() else None,
            }
    return symbols


def _resolved(symbols: dict[str, dict], name: str, key: str) -> str | None:
    """Wartość właściwości; gdy pusta w symbolu pochodnym, bierze ją z rodzica."""
    seen: set[str] = set()
    current: str | None = name
    while current and current in symbols and current not in seen:
        seen.add(current)
        value = symbols[current]["props"].get(key, "").strip()
        if value and value != "~":
            return value
        current = symbols[current]["extends"]
    return None


def library_records(library: str, symbols: dict[str, dict], tag: str, lib_path: str) -> Iterator[ComponentRecord]:
    if categories.kicad_library_excluded(library):
        return
    category = categories.kicad_category(library)
    library_manufacturer = manufacturers.kicad_library_manufacturer(library)
    for name, symbol in symbols.items():
        value = symbol["props"].get("Value", name)
        parts = normalize.kicad_part_numbers(value)
        if library.startswith(normalize.AVR_LIBRARY_PREFIXES):
            parts = list(dict.fromkeys(normalize.strip_avr_package_suffix(p) for p in parts))
        if not parts:
            continue
        description = _resolved(symbols, name, "Description")
        keywords = _resolved(symbols, name, "ki_keywords")
        datasheet = _resolved(symbols, name, "Datasheet")
        doc_url = normalize.manufacturer_doc_url(datasheet)
        manufacturer = library_manufacturer or manufacturers.manufacturer_for_url(doc_url)
        full_description = description
        if keywords:
            full_description = f"{description}. Keywords: {keywords}" if description else f"Keywords: {keywords}"
        file_part = f"{lib_path}/{symbol['file']}" if symbol["file"] else lib_path
        for part in parts:
            yield ComponentRecord(
                part_number=part,
                name=normalize.name_from_description(description, keywords) or part,
                manufacturer=manufacturer,
                category=category,
                description=full_description,
                manufacturer_doc_url=doc_url,
                source="kicad",
                source_url=f"{WEB_URL}/-/blob/{tag}/{file_part}",
            )


class KicadSource:
    name = "kicad"

    def __init__(self, tag: str = DEFAULT_TAG) -> None:
        self.tag = tag

    def _repo_dir(self, cache_dir: Path) -> Path:
        return cache_dir / f"kicad-symbols-{self.tag}"

    def fetch(self, cache_dir: Path) -> None:
        target = self._repo_dir(cache_dir)
        if target.exists():
            return
        cache_dir.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            ["git", "clone", "--quiet", "--depth", "1", "--branch", self.tag, REPO_URL, str(target)],
            check=True,
            env={"GIT_TERMINAL_PROMPT": "0", "PATH": "/usr/bin:/bin:/usr/local/bin"},
        )

    def records(self, cache_dir: Path) -> Iterable[ComponentRecord]:
        repo = self._repo_dir(cache_dir)
        libraries = sorted(list(repo.glob("*.kicad_symdir")) + list(repo.glob("*.kicad_sym")))
        for lib_path in libraries:
            library = lib_path.name.split(".kicad_sym")[0]
            yield from library_records(library, read_library(lib_path), self.tag, lib_path.name)

    def info(self, cache_dir: Path) -> SourceInfo:
        return SourceInfo(
            name="kicad",
            title="KiCad Symbol Libraries",
            license="CC-BY-SA 4.0",
            license_url="https://creativecommons.org/licenses/by-sa/4.0/legalcode",
            author="KiCad Library Team",
            homepage=WEB_URL,
            version=f"tag {self.tag}",
            modifications=(
                "Selected fields (symbol value, description, keywords, datasheet link) were extracted "
                "from part symbols; generic symbols, connectors and graphics were skipped; package "
                "suffixes were removed from part numbers and multi-variant symbols split into separate "
                "parts; manufacturers and categories were assigned from library names and datasheet "
                "domains; datasheet links outside manufacturer domains were dropped; long fields were truncated."
            ),
        )
