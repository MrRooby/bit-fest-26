"""Przetwarza próbkę zdjęć z datasetów przez pipeline VLM v6 + Warstwa A i generuje raport HTML z anotacjami."""

from __future__ import annotations

import asyncio
import html
import io
import json
import os
import statistics
import sys
import time
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

_BACKEND_ROOT = Path(__file__).resolve().parents[1]
_REPO_ROOT = _BACKEND_ROOT.parent
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from app.core.knowledge_index import (
    KnowledgeIndex,
    KnowledgeIndexSettings,
    MariaDBKnowledgeSource,
)
from app.modules.identification.ai.prompts import PROMPT_VERSION
from app.modules.identification.ai.vlm_provider import OpenAICompatibleVLMProvider
from app.modules.identification.catalog import NullCatalogLookup
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.image_utils import prepare_image_bytes
from app.modules.identification.indexed_catalog import IndexedCatalogLookup
from app.modules.identification.mariadb_catalog import MariaDBCatalogLookup
from app.modules.identification.schemas import IdentificationResponse, ScanType
from app.modules.identification.service import IdentificationService

_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
_STATUS_COLORS: dict[str, tuple[int, int, int]] = {
    "confirmed": (34, 197, 94),     # zielony
    "candidate": (245, 158, 11),    # pomarańczowy
    "visual_only": (59, 130, 246),  # niebieski
    "generic": (156, 163, 175),     # szary
}


def _sample_images(directory: Path, limit: int = 20) -> list[Path]:
    files = sorted(
        p for p in directory.rglob("*") if p.is_file() and p.suffix.lower() in _IMAGE_EXTS
    )
    if len(files) <= limit:
        return files
    step = len(files) / limit
    return [files[int(i * step)] for i in range(limit)]


def _annotate_image(
    prepared_bytes: bytes,
    response: IdentificationResponse,
    out_path: Path,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(io.BytesIO(prepared_bytes)) as im:
        img = im.convert("RGB")

    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()
    width, height = img.size

    for idx, det in enumerate(response.detections, start=1):
        if det.bbox is None:
            continue
        x1 = max(0, int(det.bbox.x * width))
        y1 = max(0, int(det.bbox.y * height))
        x2 = min(width - 1, int((det.bbox.x + det.bbox.w) * width))
        y2 = min(height - 1, int((det.bbox.y + det.bbox.h) * height))
        color = _STATUS_COLORS.get(det.verification, (59, 130, 246))

        for offset in range(3):
            draw.rectangle(
                [max(0, x1 - offset), max(0, y1 - offset), min(width - 1, x2 + offset), min(height - 1, y2 + offset)],
                outline=color,
            )

        tag = det.part_number or det.ocr_marking or det.name[:24]
        label = f"#{idx} {tag} [{det.verification}]"
        tb = draw.textbbox((0, 0), label, font=font)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        ly1 = max(0, y1 - th - 6)
        ly2 = ly1 + th + 6
        lx2 = min(width - 1, x1 + tw + 8)
        draw.rectangle([x1, ly1, lx2, ly2], fill=color)
        draw.text((x1 + 4, ly1 + 3), label, fill=(255, 255, 255), font=font)

    img.save(out_path, format="JPEG", quality=90)


def _summarize_dataset(records: list[dict[str, Any]]) -> dict[str, Any]:
    total = len(records)
    ok_items = [r for r in records if r["status"] == "ok"]
    ok = len(ok_items)
    non_empty = sum(1 for r in ok_items if r["response"]["detections"])
    dets = [d for r in ok_items for d in r["response"]["detections"]]
    ver_counts = {k: 0 for k in ("confirmed", "candidate", "visual_only", "generic")}
    for d in dets:
        ver_counts[d["verification"]] = ver_counts.get(d["verification"], 0) + 1

    times = sorted(r["elapsed_ms"] for r in records)
    p50 = round(statistics.median(times), 1) if times else 0.0
    p95 = round(times[min(len(times) - 1, int(0.95 * len(times)))], 1) if times else 0.0

    return {
        "total": total,
        "ok": ok,
        "errors": total - ok,
        "non_empty": non_empty,
        "empty_rate": round((ok - non_empty) / ok, 4) if ok else 0.0,
        "detections_total": len(dets),
        "with_bbox": sum(1 for d in dets if d["bbox"] is not None),
        "with_part_number": sum(1 for d in dets if d["part_number"]),
        "with_ocr_marking": sum(1 for d in dets if d["ocr_marking"]),
        "device_matched": sum(
            1 for r in ok_items if r["response"]["device"]["matched_device_id"] is not None
        ),
        "verification_counts": ver_counts,
        "time_p50_ms": p50,
        "time_p95_ms": p95,
    }


def _render_html(
    summary: dict[str, Any],
    all_records: dict[str, list[dict[str, Any]]],
    out_html: Path,
) -> None:
    sections: list[str] = []
    for ds_name, records in all_records.items():
        cards: list[str] = []
        for idx, rec in enumerate(records, start=1):
            rel_img = html.escape(rec["annotated_rel_path"])
            fname = html.escape(rec["filename"])
            if rec["status"] != "ok":
                cards.append(
                    f'<div class="card err"><h3>{idx}. {fname}</h3>'
                    f'<p class="error">Błąd ({rec["elapsed_ms"]} ms): {html.escape(rec["error"])}</p></div>'
                )
                continue

            resp = rec["response"]
            dev = resp["device"]
            dev_label = (
                f'{dev.get("manufacturer") or "—"} / {dev.get("model") or "—"}'
                + (f' (DB #{dev["matched_device_id"]})' if dev.get("matched_device_id") else "")
            )
            rows = []
            for di, det in enumerate(resp["detections"], start=1):
                ver = det["verification"]
                pn = html.escape(det["part_number"] or "—")
                ocr = html.escape(det["ocr_marking"] or "—")
                cat = html.escape(det["category"])
                name = html.escape(det["name"])
                rows.append(
                    f'<tr><td>#{di}</td><td><span class="badge {ver}">{ver}</span></td>'
                    f'<td>{name}<br><small>{cat} · {html.escape(det["package_type"] or "—")}</small></td>'
                    f'<td><code>{pn}</code><br><small>OCR: {ocr}</small></td>'
                    f'<td>{"tak" if det["bbox"] else "brak"} · {det["confidence"]:.2f}</td></tr>'
                )
            table_html = (
                "<table><tr><th>#</th><th>Status</th><th>Element</th><th>Part / OCR</th><th>BBox / Conf</th></tr>"
                + "".join(rows)
                + "</table>"
                if rows
                else '<p class="muted">Brak detekcji (<code>detections: []</code>)</p>'
            )
            cards.append(
                f'<div class="card">'
                f'<h3>{idx}. {fname} <span class="meta">({rec["elapsed_ms"]} ms · Urządzenie: {html.escape(dev_label)})</span></h3>'
                f'<p>{html.escape(resp["summary"])}</p>'
                f'<div class="grid"><a href="{rel_img}" target="_blank"><img src="{rel_img}" loading="lazy"></a>'
                f'<div class="dets">{table_html}</div></div></div>'
            )
        sections.append(f"<h2>Dataset: {html.escape(ds_name)}</h2>" + "".join(cards))

    summary_rows = []
    for ds_name, st in summary["datasets"].items():
        vc = st["verification_counts"]
        summary_rows.append(
            f"<tr><td>{html.escape(ds_name)}</td><td>{st['ok']}/{st['total']}</td>"
            f"<td>{st['non_empty']}/{st['ok']}</td><td>{st['detections_total']}</td>"
            f"<td>{st['with_part_number']} / {st['with_ocr_marking']}</td>"
            f"<td>{vc['confirmed']} / {vc['candidate']} / {vc['visual_only']} / {vc['generic']}</td>"
            f"<td>{st['time_p50_ms']} / {st['time_p95_ms']} ms</td></tr>"
        )

    doc = f"""<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><title>VLM {PROMPT_VERSION} — anotacje datasetów</title>
<style>
body{{font-family:system-ui,sans-serif;max-width:1400px;margin:24px auto;padding:0 16px;background:#0f172a;color:#e2e8f0}}
h1,h2{{color:#f8fafc}} table{{border-collapse:collapse;width:100%;font-size:13px}}
th,td{{border:1px solid #334155;padding:6px 8px;text-align:left;vertical-align:top}}
th{{background:#1e293b}} .card{{background:#1e293b;border-radius:10px;padding:16px;margin:18px 0}}
.grid{{display:grid;grid-template-columns:480px 1fr;gap:16px;align-items:start}}
img{{max-width:100%;border-radius:6px;border:1px solid #475569}}
.badge{{padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;color:#fff}}
.confirmed{{background:#16a34a}} .candidate{{background:#d97706}} .visual_only{{background:#2563eb}} .generic{{background:#64748b}}
.meta,.muted{{color:#94a3b8;font-size:13px}} .error{{color:#f87171}}
</style></head><body>
<h1>Ewaluacja VLM {html.escape(PROMPT_VERSION)} ({html.escape(summary['model'])}) — 20 + 20 zdjęć z datasetów</h1>
<table><tr><th>Dataset</th><th>OK JSON</th><th>Niepuste</th><th>Detekcje</th><th>Part / OCR</th><th>confirmed / candidate / visual_only / generic</th><th>p50 / p95</th></tr>
{"".join(summary_rows)}</table>
{"".join(sections)}
</body></html>"""
    out_html.write_text(doc, encoding="utf-8")


async def _run() -> None:
    out_dir = _REPO_ROOT / "results" / "v6_datasets_eval"
    out_dir.mkdir(parents=True, exist_ok=True)

    dsn = os.environ.get("DATABASE_URL", "").strip()
    settings = IdentificationSettings(
        _env_file=None,
        identification_enabled=True,
        vlm_base_url="http://localhost:11434/v1",
        vlm_api_key="ollama",
        vlm_model="qwen3-vl:4b-instruct",
        vlm_disable_thinking=True,
        vlm_timeout_seconds=90.0,
        vlm_total_timeout_seconds=110.0,
        database_url=dsn or None,
    )
    provider = OpenAICompatibleVLMProvider(settings)

    base_catalog: MariaDBCatalogLookup | None = None
    index: KnowledgeIndex | None = None
    catalog: Any = NullCatalogLookup()

    if dsn:
        base_catalog = MariaDBCatalogLookup.from_url(dsn)
        idx_settings = KnowledgeIndexSettings(_env_file=None, rag_enabled=False)
        index = KnowledgeIndex(
            idx_settings, MariaDBKnowledgeSource(base_catalog.get_pool), embedder=None
        )
        await index.load_symbolic()
        catalog = IndexedCatalogLookup(base_catalog, index)
        st = index.status()
        print(
            f"Warstwa A gotowa: {st.components} komponentów, {st.devices} urządzeń.",
            file=sys.stderr,
        )

    service = IdentificationService(settings, provider, catalog)

    datasets: list[tuple[str, Path, ScanType]] = [
        ("parsa_pcb", _BACKEND_ROOT / "tmp" / "datasets" / "parsa_pcb", "pcb"),
        ("xbat_rgb_test", _BACKEND_ROOT / "tmp" / "datasets" / "xbat_rgb_test", "device"),
    ]

    all_records: dict[str, list[dict[str, Any]]] = {}
    try:
        for ds_name, ds_dir, scan_type in datasets:
            images = _sample_images(ds_dir, limit=20)
            ds_records: list[dict[str, Any]] = []
            for idx, img_path in enumerate(images, start=1):
                raw_bytes = img_path.read_bytes()
                prepared = prepare_image_bytes(
                    raw_bytes,
                    max_size_mb=settings.identification_max_image_mb,
                    max_dimension_px=settings.identification_max_image_px,
                )
                rel_img = f"{ds_name}/{img_path.stem}.jpg"
                t0 = time.perf_counter()
                try:
                    resp = await service.identify(raw_bytes, scan_type)
                    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
                    _annotate_image(prepared, resp, out_dir / rel_img)
                    ds_records.append(
                        {
                            "filename": img_path.name,
                            "scan_type": scan_type,
                            "elapsed_ms": elapsed_ms,
                            "status": "ok",
                            "annotated_rel_path": rel_img,
                            "response": resp.model_dump(mode="json"),
                        }
                    )
                    print(
                        f"[{ds_name} {idx}/20] {img_path.name}: {len(resp.detections)} dets ({elapsed_ms} ms)",
                        file=sys.stderr,
                    )
                except Exception as exc:
                    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
                    out_err = out_dir / rel_img
                    out_err.parent.mkdir(parents=True, exist_ok=True)
                    out_err.write_bytes(prepared)
                    ds_records.append(
                        {
                            "filename": img_path.name,
                            "scan_type": scan_type,
                            "elapsed_ms": elapsed_ms,
                            "status": "error",
                            "annotated_rel_path": rel_img,
                            "error": f"{type(exc).__name__}: {exc}",
                        }
                    )
                    print(
                        f"[{ds_name} {idx}/20] {img_path.name}: ERROR {exc}",
                        file=sys.stderr,
                    )
            all_records[ds_name] = ds_records
    finally:
        await provider.aclose()
        if index is not None:
            await index.aclose()
        if base_catalog is not None:
            await base_catalog.aclose()

    summary = {
        "prompt_version": PROMPT_VERSION,
        "model": settings.vlm_model,
        "datasets": {k: _summarize_dataset(v) for k, v in all_records.items()},
    }
    (out_dir / "summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (out_dir / "results.json").write_text(
        json.dumps(all_records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    _render_html(summary, all_records, out_dir / "index.html")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(_run())
