"""Prosty skrypt CLI do lokalnej ewaluacji modeli VLM na zdjęciach PCB i urządzeń."""

import argparse
import asyncio
import json
import sys
import time
from pathlib import Path

_BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from app.modules.identification.ai.prompts import PROMPT_VERSION
from app.modules.identification.ai.vlm_provider import OpenAICompatibleVLMProvider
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
    args = parser.parse_args()

    images = _collect_images(args.path)
    if not images:
        print("Brak obsługiwanych zdjęć (.jpg, .jpeg, .png, .webp).", file=sys.stderr)
        return 1

    output = asyncio.run(
        _run_eval(
            images,
            scan_type=args.scan_type,
            model_override=args.model,
            base_url_override=args.base_url,
            api_key_override=args.api_key,
        )
    )
    rendered = json.dumps(output, ensure_ascii=False, indent=2)
    print(rendered)

    if args.out is not None:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(rendered + "\n", encoding="utf-8")

    return 0 if all(item["status"] == "ok" for item in output) else 2


if __name__ == "__main__":
    raise SystemExit(main())
