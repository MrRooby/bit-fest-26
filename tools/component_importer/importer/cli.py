"""Uruchomienie importera: pobranie źródeł, normalizacja, deduplikacja, eksport."""

import argparse
import sys
from collections import Counter
from pathlib import Path

from importer.attribution import write_attribution
from importer.dedup import deduplicate
from importer.export_sql import write_seed
from importer.normalize import finalize
from importer.sources.kicad import DEFAULT_TAG, KicadSource
from importer.sources.wikidata import WikidataSource

TOOL_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = TOOL_DIR.parent.parent


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Import komponentów z otwartych źródeł do seeda SQL.")
    parser.add_argument("--sources", default="wikidata,kicad", help="lista źródeł: wikidata,kicad")
    parser.add_argument("--kicad-tag", default=DEFAULT_TAG, help="tag release'u kicad-symbols")
    parser.add_argument("--wikidata-snapshot", default=None, help="data snapshotu Wikidata z cache (RRRR-MM-DD)")
    parser.add_argument("--cache", type=Path, default=TOOL_DIR / "cache")
    parser.add_argument("--out", type=Path, default=REPO_ROOT / "db" / "seed_components_import.sql")
    parser.add_argument("--attribution", type=Path, default=REPO_ROOT / "db" / "ATTRIBUTION.md")
    parser.add_argument("--offline", action="store_true", help="nie pobieraj, użyj tylko cache")
    args = parser.parse_args(argv)

    available = {
        "kicad": KicadSource(args.kicad_tag),
        "wikidata": WikidataSource(args.wikidata_snapshot),
    }
    names = [n.strip() for n in args.sources.split(",") if n.strip()]
    unknown = [n for n in names if n not in available]
    if unknown:
        parser.error(f"nieznane źródła: {', '.join(unknown)}")
    sources = [available[n] for n in names]

    raw = []
    for source in sources:
        if not args.offline:
            print(f"[{source.name}] pobieranie do {args.cache}", file=sys.stderr)
            source.fetch(args.cache)
        records = list(source.records(args.cache))
        valid = [r for r in (finalize(r) for r in records) if r is not None]
        print(f"[{source.name}] rekordów: {len(records)}, po walidacji: {len(valid)}", file=sys.stderr)
        raw.extend(valid)

    merged = deduplicate(raw)
    counts = Counter(r.source for r in merged)
    infos = [s.info(args.cache) for s in sources]
    print(f"po deduplikacji: {len(merged)} {dict(counts)}", file=sys.stderr)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", encoding="utf-8") as out:
        write_seed(out, merged, infos)
    with args.attribution.open("w", encoding="utf-8") as out:
        write_attribution(out, infos, counts)
    print(f"zapisano {args.out} i {args.attribution}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
