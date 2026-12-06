#!/usr/bin/env python3
"""Wznawialny harvester zdjęć podzespołów (Commons + Openverse) -> idempotentny SQL.

Przykład:
  python scripts/fetch_component_photos.py --api-url http://100.118.238.112:8000 \\
      --limit 50 --out-sql db/seed_component_photos.sql --out-report report.json
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from photo_harvester.http import HttpClient  # noqa: E402
from photo_harvester.inputs import has_image, load_items  # noqa: E402
from photo_harvester.pipeline import Harvester  # noqa: E402
from photo_harvester.preview import build_preview  # noqa: E402
from photo_harvester.sqlgen import build_sql  # noqa: E402
from photo_harvester.store import Store  # noqa: E402


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--api-url", default="http://100.118.238.112:8000")
    p.add_argument("--item-type", choices=["component", "device"], default="component")
    p.add_argument("--priority", action=argparse.BooleanOptionalAction, default=True,
                   help="najpierw elementy użyte w urządzeniach/instrukcjach/ogłoszeniach/zapasie")
    p.add_argument("--user", action="append", default=None, metavar="NICK",
                   help="uwzględnij zapas (/inventory) użytkownika przez nagłówek X-User; powtarzalne, 'all' = wszyscy")
    p.add_argument("--limit", type=int, default=None)
    p.add_argument("--offset", type=int, default=0)
    p.add_argument("--min-score", type=int, default=65)
    p.add_argument("--rate", type=float, default=2.0, help="max żądań/s na host")
    p.add_argument("--cache", default=".cache/photo_harvester.sqlite")
    p.add_argument("--retry-errors", action="store_true")
    p.add_argument("--retry-not-found", action="store_true")
    p.add_argument("--no-openverse", action="store_true")
    p.add_argument("--sources", default="commons,category,wikipedia,openverse",
                   help="kolejność źródeł: commons (wyszukiwarka plików), category (kategorie Commons), "
                        "wikipedia (zdjęcie główne artykułu), openverse")
    p.add_argument("--wiki-langs", default="en,pl,de", help="wersje językowe Wikipedii")
    p.add_argument("--contact", default=os.environ.get("HARVESTER_CONTACT"),
                   help="kontakt (URL/e-mail) do User-Agent — zalecane przez Wikimedia, zmniejsza ryzyko 429")
    p.add_argument("--out-sql", default=None)
    p.add_argument("--out-report", default=None)
    p.add_argument("--html-preview", default=None, metavar="PREVIEW.HTML",
                   help="siatka miniaturek (part_number, zdjęcie, score, licencja) do ręcznej weryfikacji")
    p.add_argument("--dry-run", action="store_true", help="bez pobierania obrazów i zapisu SQL")
    return p.parse_args(argv)


def main(argv=None) -> int:
    a = parse_args(argv)
    store, http = Store(a.cache), HttpClient(rate=a.rate, contact=a.contact)
    want = None if a.limit is None else a.offset + a.limit
    items = load_items(http, a.api_url, a.item_type, a.priority, a.user, want)[a.offset:]
    report, processed = [], 0
    h = Harvester(store, http, a.min_score, a.dry_run, not a.no_openverse,
                  tuple(x.strip() for x in a.sources.split(",") if x.strip()),
                  tuple(x.strip() for x in a.wiki_langs.split(",") if x.strip()))
    try:
        for it in items:
            if a.limit is not None and processed >= a.limit:
                break
            st = store.item_status(it.item_type, it.item_id)
            skip = st == "found" or (st == "not_found" and not a.retry_not_found) or (st == "error" and not a.retry_errors)
            if skip and not a.dry_run:
                report.append({"item_type": it.item_type, "item_id": it.item_id, "label": it.label,
                               "status": f"cached:{st}"}); continue
            if has_image(http, a.api_url, it):
                report.append({"item_type": it.item_type, "item_id": it.item_id, "label": it.label,
                               "status": "skipped:has_image"}); continue
            processed += 1
            r = h.process(it)
            report.append(r)
            best = r.get("best") or {}
            print(f"[{processed}] {it.label}: {r['status']} {best.get('score', '')} {best.get('title', '')}", flush=True)
    except KeyboardInterrupt:
        print("\nPrzerwano — stan zapisany, uruchom ponownie by kontynuować.", file=sys.stderr)

    if a.out_sql and not a.dry_run:
        rows = store.found()
        entries = [dict(item_type=r[0], match=json.loads(r[9]), jpeg=r[10], source_url=r[6], author=r[7] or "Unknown",
                        license=r[8]) for r in rows]
        Path(a.out_sql).write_text(build_sql(entries), encoding="utf-8")
        print(f"SQL: {a.out_sql} ({len(entries)} zdjęć, {Path(a.out_sql).stat().st_size} B)")
    if a.out_report:
        Path(a.out_report).write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    if a.html_preview:
        # przy kolejnych uruchomieniach uwzględnij też wcześniej znalezione (z cache)
        imgs = {(r[0], r[1]): r[10] for r in store.found()}
        have = {(x["item_type"], x["item_id"]) for x in report if x.get("best")}
        for r in store.found():
            if (r[0], r[1]) not in have:
                report.append({"item_type": r[0], "item_id": r[1], "label": r[2], "status": "found(cache)",
                               "best": {"score": r[3], "title": r[5], "source_url": r[6], "author": r[7], "license": r[8]}})
        Path(a.html_preview).write_text(build_preview(report, imgs), encoding="utf-8")
        print(f"Podgląd: {a.html_preview}")
    counts: dict[str, int] = {}
    for r in report:
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    print("Podsumowanie:", counts)
    return 0


if __name__ == "__main__":
    sys.exit(main())
