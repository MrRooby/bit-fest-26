"""Prosty skrypt CLI do ręcznego testowania asystenta Q&A na NVIDIA NIM (lub innym API).

Przykłady:
    uv run python scripts/eval_llm.py "Co mogę odzyskać ze starego zasilacza ATX?"
    uv run python scripts/eval_llm.py --file pytania.txt --out wyniki.json
    uv run python scripts/eval_llm.py "Do czego służy NE555?" --context-file kontekst.txt
"""

import argparse
import asyncio
import json
import sys
import time
from pathlib import Path

_BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from app.modules.assistant.ai.llm_provider import OpenAICompatibleLLMProvider
from app.modules.assistant.ai.prompts import PROMPT_VERSION, build_messages
from app.modules.assistant.config import get_assistant_settings


def _load_questions(question: str | None, file: Path | None) -> list[str]:
    questions: list[str] = []
    if question:
        questions.append(question)
    if file is not None:
        lines = file.read_text(encoding="utf-8").splitlines()
        questions.extend(
            line.strip() for line in lines if line.strip() and not line.startswith("#")
        )
    return questions


def _parse_thinking(value: str | None) -> bool | None:
    if value is None:
        return None
    return value == "on"


async def _run_eval(
    questions: list[str],
    *,
    reference_context: str | None,
    overrides: dict[str, object],
) -> list[dict]:
    # Skrypt pomija ASSISTANT_ENABLED: służy właśnie do testów przed włączeniem modułu.
    settings = get_assistant_settings()
    if overrides:
        settings = settings.model_copy(update=overrides)
    if not settings.llm_api_key.strip():
        raise SystemExit("Brak LLM_API_KEY w .env (albo podaj --api-key).")

    provider = OpenAICompatibleLLMProvider(settings)
    results: list[dict] = []
    try:
        for question in questions:
            base = {
                "question": question,
                "model": settings.llm_model,
                "prompt_version": PROMPT_VERSION,
            }
            messages = build_messages(question, reference_context=reference_context)
            start = time.perf_counter()
            try:
                result = await provider.complete(messages)
                results.append(
                    {
                        **base,
                        "elapsed_ms": round((time.perf_counter() - start) * 1000, 1),
                        "status": "ok",
                        "answer": result.answer,
                        "finish_reason": result.finish_reason,
                        "usage": result.usage.model_dump(),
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
        description="Testuj asystenta Q&A na zdalnym (NVIDIA NIM) lub lokalnym modelu LLM."
    )
    parser.add_argument("question", nargs="?", default=None, help="Pytanie po polsku.")
    parser.add_argument(
        "--file", type=Path, default=None, help="Plik z pytaniami (jedno w linii, # = komentarz)."
    )
    parser.add_argument(
        "--context-file",
        type=Path,
        default=None,
        help="Plik z danymi referencyjnymi (symulacja pre-lookupu z bazy).",
    )
    parser.add_argument("--model", default=None, help="Nadpisz LLM_MODEL z konfiguracji.")
    parser.add_argument("--base-url", default=None, help="Nadpisz LLM_BASE_URL z konfiguracji.")
    parser.add_argument("--api-key", default=None, help="Nadpisz LLM_API_KEY z konfiguracji.")
    parser.add_argument(
        "--thinking",
        choices=("on", "off"),
        default=None,
        help="Wyślij chat_template_kwargs.enable_thinking (nadpisuje LLM_ENABLE_THINKING).",
    )
    parser.add_argument("--out", type=Path, default=None, help="Opcjonalny plik wyjściowy JSON.")
    args = parser.parse_args()

    questions = _load_questions(args.question, args.file)
    if not questions:
        parser.error("Podaj pytanie albo --file z pytaniami.")

    overrides: dict[str, object] = {}
    if args.model:
        overrides["llm_model"] = args.model
    if args.base_url:
        overrides["llm_base_url"] = args.base_url
    if args.api_key:
        overrides["llm_api_key"] = args.api_key
    if args.thinking is not None:
        overrides["llm_enable_thinking"] = _parse_thinking(args.thinking)

    reference_context = (
        args.context_file.read_text(encoding="utf-8") if args.context_file else None
    )
    output = asyncio.run(
        _run_eval(questions, reference_context=reference_context, overrides=overrides)
    )
    rendered = json.dumps(output, ensure_ascii=False, indent=2)
    print(rendered)

    if args.out is not None:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(rendered + "\n", encoding="utf-8")

    return 0 if all(item["status"] == "ok" for item in output) else 2


if __name__ == "__main__":
    raise SystemExit(main())
