"""Lokalny podgląd HTML (siatka miniaturek) do ręcznej weryfikacji przed wgraniem SQL."""
from __future__ import annotations

import base64
import html


def build_preview(report: list[dict], images: dict[tuple[str, int], bytes]) -> str:
    """report: rekordy z pipeline; images: (item_type, item_id) -> JPEG (wgrywane do SQL).

    Bez zapisanego JPEG (dry-run) używa zdalnej miniatury kandydata.
    """
    cards = []
    for r in report:
        best = r.get("best")
        if not best:
            continue
        jpeg = images.get((r["item_type"], r["item_id"]))
        src = ("data:image/jpeg;base64," + base64.b64encode(jpeg).decode()) if jpeg else best.get("image_url", "")
        e = html.escape
        cards.append(
            f'<figure><img loading="lazy" src="{e(src)}" alt="{e(r["label"])}">'
            f'<figcaption><b>{e(r["label"])}</b> <span class="s">{best["score"]}</span><br>'
            f'<a href="{e(best["source_url"])}" target="_blank" rel="noopener">{e(best["title"])}</a><br>'
            f'{e(best["license"])} · {e(best["author"] or "—")} · {e(r["status"])}</figcaption></figure>')
    return (
        '<!doctype html><meta charset="utf-8"><title>Podgląd zdjęć podzespołów</title>'
        "<style>body{font:14px sans-serif;margin:16px;background:#f4f4f4}"
        ".g{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}"
        "figure{margin:0;background:#fff;border-radius:8px;padding:8px;box-shadow:0 1px 3px #0003}"
        "img{width:100%;height:170px;object-fit:contain;background:#eee}"
        "figcaption{font-size:12px;margin-top:6px;word-break:break-word}.s{float:right;background:#222;color:#fff;"
        "border-radius:4px;padding:0 6px}</style>"
        f"<h1>Podgląd ({len(cards)})</h1><div class=g>{''.join(cards)}</div>")
