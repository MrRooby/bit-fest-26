"""Wspólny interfejs źródeł danych i ich metadane licencyjne."""

from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Protocol

from importer.record import ComponentRecord

USER_AGENT = "elektroswiadomosc-component-importer/0.1 (https://github.com/MrRooby/bit-fest-26)"


@dataclass(frozen=True)
class SourceInfo:
    name: str  # wartość kolumny components.source
    title: str
    license: str
    license_url: str
    author: str
    homepage: str
    version: str  # tag, commit albo data pobrania; trafia do ATTRIBUTION.md
    modifications: str


class Source(Protocol):
    def fetch(self, cache_dir: Path) -> None:
        """Pobiera surowe dane do cache (bez ponownego pobierania, gdy już są)."""

    def records(self, cache_dir: Path) -> Iterable[ComponentRecord]:
        """Parsuje dane z cache na rekordy (bez sieci)."""

    def info(self, cache_dir: Path) -> SourceInfo: ...
