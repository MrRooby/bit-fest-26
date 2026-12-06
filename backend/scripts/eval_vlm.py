"""Prosty skrypt CLI do lokalnej ewaluacji modeli VLM na zdjęciach PCB i urządzeń."""

import argparse
import asyncio
import json
import math
import statistics
import sys
import time
from pathlib import Path

_BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from app.modules.identification.ai.prompts import PROMPT_VERSION
from app.modules.identification.ai.vlm_provider import OpenAICompatibleVLMProvider
from app.modules.identification.catalog import (
    normalize_device_text,
    strip_package_suffix,
)
from app.modules.identification.config import get_identification_settings
from app.modules.identification.image_utils import prepare_image_bytes
from app.modules.identification.schemas import ScanType

_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def _collect_images(target: Path) -> list[Path]:
    if target.is_file():
        return [target]
    if target.is_dir():
        return sorted(
            p for p in target.iterdir() if p.is_file() and p.suffix.lower() in _IMAGE_EXTENSIONS
        )
    raise FileNotFoundError(f"Nie znaleziono ścieżki: {target}")


async def _run_eval(
    images: list[Path],
    *,
    scan_type: ScanType,
    model_override: str | None,
    base_url_override: str | None,
    api_key_override: str | None,
) -> list[dict]:
    settings = get_identification_settings()
    updates: dict[str, object] = {}
    if model_override:
        updates["vlm_model"] = model_override
    if base_url_override:
        updates["vlm_base_url"] = base_url_override
    if api_key_override:
        updates["vlm_api_key"] = api_key_override
    if updates:
        settings = settings.model_copy(update=updates)

    provider = OpenAICompatibleVLMProvider(settings)
    results: list[dict] = []

    try:
        for image_path in images:
            base = {
                "file": str(image_path),
                "scan_type": scan_type,
                "model": settings.vlm_model,
                "prompt_version": PROMPT_VERSION,
            }
            start = time.perf_counter()
            try:
                prepared = prepare_image_bytes(
                    image_path.read_bytes(),
                    max_size_mb=settings.identification_max_image_mb,
                    max_dimension_px=settings.identification_max_image_px,
                )
                scan_result = await provider.analyze_image(prepared, scan_type)
                results.append(
                    {
                        **base,
                        "elapsed_ms": round((time.perf_counter() - start) * 1000, 1),
                        "status": "ok",
                        "result": scan_result.model_dump(mode="json"),
                    }
                )
            except Exception as exc:
                results.append(
                    {
                        **base,
                        "elapsed_ms": round((time.perf_counter() - start) * 1000, 1),
                        "status": "error",
                        "error": f"{type(exc).__name__}: {exc}",
                    }
                )
    finally:
        await provider.aclose()

    return results


def _percentile(sorted_values: list[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    idx = min(len(sorted_values) - 1, max(0, math.ceil(pct * len(sorted_values)) - 1))
    return round(sorted_values[idx], 1)


def _device_matches(result: dict, expected_device: dict) -> bool:
    exp_mfg = normalize_device_text(expected_device.get("manufacturer"))
    exp_mod = normalize_device_text(expected_device.get("model"))
    if not exp_mod:
        return False

    got_mfg = normalize_device_text(result.get("device_manufacturer"))
    got_mod = normalize_device_text(result.get("device_model"))
    if not got_mod:
        return False

    if got_mfg and got_mod.startswith(f"{got_mfg} "):
        got_mod = got_mod[len(got_mfg) + 1 :].strip()

    if exp_mfg and got_mfg and not (exp_mfg in got_mfg or got_mfg in exp_mfg):
        return False

    return (
        got_mod == exp_mod
        or exp_mod.startswith(f"{got_mod} ")
        or got_mod.startswith(f"{exp_mod} ")
    )


def compute_eval_metrics(
    results: list[dict],
    golden_by_file: dict[str, dict] | None = None,
) -> dict[str, object]:
    """Oblicza metryki jakości oraz opcjonalne precision/recall/halucynacje wobec złotego zbioru."""
    total = len(results)
    ok_items = [item for item in results if item.get("status") == "ok"]
    ok = len(ok_items)
    errors = total - ok

    empty_count = sum(
        1
        for item in ok_items
        if not (item.get("result") or {}).get("detections")
    )
    latencies = sorted(
        float(item["elapsed_ms"])
        for item in results
        if isinstance(item.get("elapsed_ms"), (int, float))
    )

    metrics: dict[str, object] = {
        "total": total,
        "ok": ok,
        "errors": errors,
        "valid_json_rate": round(ok / total, 4) if total else 0.0,
        "empty_count": empty_count,
        "empty_rate": round(empty_count / ok, 4) if ok else 0.0,
        "latency_p50_ms": round(statistics.median(latencies), 1) if latencies else 0.0,
        "latency_p95_ms": _percentile(latencies, 0.95),
    }

    if golden_by_file is None:
        return metrics

    tp = 0
    fp = 0
    fn = 0
    dev_total = 0
    dev_matched = 0
    matched_files = 0

    for item in ok_items:
        filename = Path(str(item.get("file", ""))).name
        golden = golden_by_file.get(filename)
        if golden is None:
            continue
        matched_files += 1
        res = item.get("result") or {}

        predicted_parts = {
            strip_package_suffix(str(det["part_number"]))
            for det in res.get("detections", [])
            if det.get("part_number")
        }
        predicted_parts.discard("")

        expected_parts = {
            strip_package_suffix(str(pn))
            for pn in golden.get("expected_part_numbers", [])
            if pn
        }
        expected_parts.discard("")

        tp += len(predicted_parts & expected_parts)
        fp += len(predicted_parts - expected_parts)
        fn += len(expected_parts - predicted_parts)

        expected_device = golden.get("expected_device")
        if isinstance(expected_device, dict):
            dev_total += 1
            if _device_matches(res, expected_device):
                dev_matched += 1

    total_pred = tp + fp
    total_exp = tp + fn
    precision = round(tp / total_pred, 4) if total_pred else 0.0
    recall = round(tp / total_exp, 4) if total_exp else 0.0
    f1 = (
        round(2 * precision * recall / (precision + recall), 4)
        if (precision + recall) > 0
        else 0.0
    )
    hallucination_rate = round(fp / total_pred, 4) if total_pred else 0.0
    device_match_rate = round(dev_matched / dev_total, 4) if dev_total else 0.0

    metrics.update(
        {
            "golden_matched_files": matched_files,
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "part_number_precision": precision,
            "part_number_recall": recall,
            "part_number_f1": f1,
            "hallucination_rate": hallucination_rate,
            "device_matched": dev_matched,
            "device_total": dev_total,
            "device_match_rate": device_match_rate,
        }
    )
    return metrics


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Testuj identyfikację PCB/urządzeń na lokalnym lub zdalnym modelu VLM."
    )
    parser.add_argument("path", type=Path, help="Ścieżka do zdjęcia lub katalogu ze zdjęciami.")
    parser.add_argument(
        "--scan-type",
        choices=("pcb", "device"),
        default="pcb",
        help="Tryb analizy (domyślnie: pcb).",
    )
    parser.add_argument("--model", default=None, help="Nadpisz VLM_MODEL z konfiguracji.")
    parser.add_argument("--base-url", default=None, help="Nadpisz VLM_BASE_URL z konfiguracji.")
    parser.add_argument("--api-key", default=None, help="Nadpisz VLM_API_KEY z konfiguracji.")
    parser.add_argument("--out", type=Path, default=None, help="Opcjonalny plik wyjściowy JSON.")
    parser.add_argument(
        "--golden",
        type=Path,
        default=None,
        help="Opcjonalny plik JSON złotego zbioru (nazwa_pliku -> oczekiwane pola).",
    )
    args = parser.parse_args()

    images = _collect_images(args.path)
    if not images:
        print("Brak obsługiwanych zdjęć (.jpg, .jpeg, .png, .webp).", file=sys.stderr)
        return 1

    golden_by_file: dict[str, dict] | None = None
    if args.golden is not None:
        golden_by_file = json.loads(args.golden.read_text(encoding="utf-8"))

    output = asyncio.run(
        _run_eval(
            images,
            scan_type=args.scan_type,
            model_override=args.model,
            base_url_override=args.base_url,
            api_key_override=args.api_key,
        )
    )
    metrics = compute_eval_metrics(output, golden_by_file=golden_by_file)
    print("Metryki ewaluacji VLM:", json.dumps(metrics, ensure_ascii=False), file=sys.stderr)

    rendered = json.dumps(output, ensure_ascii=False, indent=2)
    print(rendered)

    if args.out is not None:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(rendered + "\n", encoding="utf-8")

    return 0 if all(item["status"] == "ok" for item in output) else 2


if __name__ == "__main__":
    raise SystemExit(main())
