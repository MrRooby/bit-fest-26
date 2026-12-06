#!/usr/bin/env python3
"""Generuje płaskie ilustracje obudów dla komponentów i zapisuje je jako idempotentny SQL (w częściach).

Ilustracja powstaje tylko, gdy w opisie komponentu jest rozpoznana obudowa (SOIC-8, TQFP-48, TO-220 …).
Wstawiana jest tylko gdy element nie ma żadnego aktywnego zdjęcia; seed prawdziwych zdjęć wycofuje ją (soft delete).

  python scripts/make_illustrations.py --api-url http://100.118.238.112:8000 --out-dir db/component_illustrations
"""
from __future__ import annotations

import argparse
import sys
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from photo_harvester.http import HttpClient  # noqa: E402
from photo_harvester.imaging import to_jpeg  # noqa: E402
from photo_harvester.inputs import load_items  # noqa: E402
from photo_harvester.categories import render_category  # noqa: E402
from photo_harvester.packages import render_package  # noqa: E402
from photo_harvester.sqlgen import HEADER, ILLUSTRATION_AUTHOR, ILLUSTRATION_LICENSE, insert_stmt  # noqa: E402


def work(args):
    item_id, pn, desc, cat, max_side, with_category = args
    r = render_package(pn, desc)
    if not r and with_category:
        r = render_category(pn, cat)
    if not r:
        return item_id, pn, None, None
    label, png = r
    return item_id, pn, label, to_jpeg(png, max_side=max_side)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--api-url", default="http://100.118.238.112:8000")
    p.add_argument("--out-dir", default="db/component_illustrations")
    p.add_argument("--chunk", type=int, default=1500, help="ilustracji na plik SQL")
    p.add_argument("--max-side", type=int, default=480)
    p.add_argument("--limit", type=int, default=None)
    p.add_argument("--workers", type=int, default=8)
    p.add_argument("--missing-json", default=None,
                   help="plik JSON [[id, part_number, category, description], ...]; zamiast API (np. tylko komponenty bez obrazu)")
    p.add_argument("--with-category", action="store_true",
                   help="gdy brak rozpoznanej obudowy, narysuj ilustrację kategorii (podpis = kategoria, nie obudowa)")
    a = p.parse_args(argv)

    if a.missing_json:
        import json
        rows = json.load(open(a.missing_json, encoding="utf-8"))
        if a.limit:
            rows = rows[:a.limit]
        jobs = [(r[0], r[1], r[3] or "", r[2] or "", a.max_side, a.with_category) for r in rows]
    else:
        http = HttpClient(rate=4.0)
        items = load_items(http, a.api_url, "component", priority=True)  # priorytetowe najpierw
        if a.limit:
            items = items[:a.limit]
        descs, cats, off = {}, {}, 0
        while True:
            d = http.get(f"{a.api_url.rstrip('/')}/api/components", params={"limit": 100, "offset": off}).json()
            for c in d["items"]:
                descs[c["id"]], cats[c["id"]] = c.get("description") or "", c.get("category") or ""
            off += 100
            if off >= d["total"]:
                break
        jobs = [(it.item_id, it.part_number, descs.get(it.item_id, ""), cats.get(it.item_id, ""), a.max_side,
                 a.with_category) for it in items]
    out = Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("part_*.sql"):
        old.unlink()
    n_done = n_skip = part = 0
    f = None
    by_label: dict[str, int] = {}
    with Pool(a.workers) as pool:
        for item_id, pn, label, jpeg in pool.imap(work, jobs, chunksize=16):
            if jpeg is None:
                n_skip += 1
                continue
            if f is None or n_done % a.chunk == 0:
                if f:
                    f.write("COMMIT;\n"); f.close()
                part += 1
                f = open(out / f"part_{part:02d}.sql", "w", encoding="utf-8")
                f.write(HEADER.replace("Zdjęcia podzespołów z Wikimedia Commons / Openverse (wolne licencje), z atrybucją.",
                                       "Ilustracje obudów podzespołów (generowane programowo, bez zdjęć)."))
            stmt = insert_stmt("component", {"part_number": pn}, jpeg, f"generated://bimity-illustration/{label}",
                               ILLUSTRATION_AUTHOR, ILLUSTRATION_LICENSE)
            f.write(stmt + "\n")
            n_done += 1
            by_label[label] = by_label.get(label, 0) + 1
            if n_done % 200 == 0:
                print(f"{n_done} ilustracji…", flush=True)
    if f:
        f.write("COMMIT;\n"); f.close()
    print(f"Gotowe: {n_done} ilustracji w {part} plikach, pominięto {n_skip} (brak rozpoznanej obudowy).")
    print("Najczęstsze obudowy:", sorted(by_label.items(), key=lambda kv: -kv[1])[:12])
    return 0


if __name__ == "__main__":
    sys.exit(main())
