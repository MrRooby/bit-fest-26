"""Prosty skrypt CLI do ręcznego testowania asystenta Q&A na NVIDIA NIM (lub innym API).

Pytanie przechodzi przez pełną ścieżkę serwisu: pre-lookup w danych, prompt, LLM,
źródła i ostrzeżenia bezpieczeństwa. Zamiast MariaDB używa danych z pliku JSON.

Przykłady:
    uv run python scripts/eval_llm.py "Co mogę odzyskać ze starego zasilacza ATX?"
    uv run python scripts/eval_llm.py "Do czego NE555?" --demo-data scripts/assistant_demo_data.json
    uv run python scripts/eval_llm.py "Co z niego odzyskam?" --device-id 10 \\
        --demo-data scripts/assistant_demo_data.json
    uv run python scripts/eval_llm.py --file pytania.txt --out wyniki.json
"""

import argparse
import asyncio
import json
import sys
import time
from pathlib import Path
from typing import Any

_BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from app.modules.assistant.ai.llm_provider import OpenAICompatibleLLMProvider
from app.modules.assistant.ai.prompts import PROMPT_VERSION
from app.modules.assistant.config import get_assistant_settings
from app.modules.assistant.knowledge import (
    ComponentInfo,
    DeviceInfo,
    InMemoryKnowledgeLookup,
    InstructionInfo,
)
from app.modules.assistant.schemas import AskRequest, LLMResult
from app.modules.assistant.service import AssistantService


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


def _load_demo_data(path: Path | None) -> InMemoryKnowledgeLookup | None:
    """Wczytuje JSON {"components": [...], "devices": [...], "instructions": [...]}."""
    if path is None:
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    return InMemoryKnowledgeLookup(
        components=[ComponentInfo.model_validate(c) for c in data.get("components", [])],
        devices=[DeviceInfo.model_validate(d) for d in data.get("devices", [])],
        instructions=[InstructionInfo.model_validate(i) for i in data.get("instructions", [])],
    )


class _UsageCapturingProvider:
    def __init__(self, inner: OpenAICompatibleLLMProvider) -> None:
        self._inner = inner
        self.last_result: LLMResult | None = None

    async def complete(self, messages: list[dict[str, Any]]) -> LLMResult:
        result = await self._inner.complete(messages)
        self.last_result = result
        return result

    async def aclose(self) -> None:
        await self._inner.aclose()


async def _run_eval(
    questions: list[str],
    *,
    knowledge: InMemoryKnowledgeLookup | None,
    component_id: int | None,
    device_id: int | None,
    overrides: dict[str, object],
) -> list[dict]:
    # Skrypt sam włącza moduł: służy właśnie do testów przed ustawieniem ASSISTANT_ENABLED.
    settings = get_assistant_settings().model_copy(
        update={"assistant_enabled": True, **overrides}
    )
    if settings.provider_type == "cloud" and not settings.llm_api_key.strip():
        raise SystemExit("Brak LLM_API_KEY w .env (albo podaj --api-key) dla zdalnego providera.")

    provider = _UsageCapturingProvider(OpenAICompatibleLLMProvider(settings))
    service = AssistantService(settings, provider, knowledge=knowledge)
    results: list[dict] = []
    try:
        for question in questions:
            base = {
                "question": question,
                "model": settings.llm_model,
                "prompt_version": PROMPT_VERSION,
            }
            provider.last_result = None
            start = time.perf_counter()
            try:
                request = AskRequest(
                    question=question, component_id=component_id, device_id=device_id
                )
                response = await service.ask(request)
                extra: dict[str, Any] = {}
                if provider.last_result is not None:
                    usage = provider.last_result.usage.model_dump(mode="json", exclude_none=True)
                    if usage:
                        extra["usage"] = usage
                    if provider.last_result.finish_reason is not None:
                        extra["finish_reason"] = provider.last_result.finish_reason
                results.append(
                    {
                        **base,
                        "elapsed_ms": round((time.perf_counter() - start) * 1000, 1),
                        "status": "ok",
                        **response.model_dump(mode="json"),
                        **extra,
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
        await service.aclose()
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
        "--demo-data",
        type=Path,
        default=None,
        help="JSON z komponentami, urządzeniami i instrukcjami zamiast MariaDB.",
    )
    parser.add_argument("--component-id", type=int, default=None, help="Kontekst: id komponentu.")
    parser.add_argument("--device-id", type=int, default=None, help="Kontekst: id urządzenia.")
    parser.add_argument("--model", default=None, help="Nadpisz LLM_MODEL z konfiguracji.")
    parser.add_argument("--base-url", default=None, help="Nadpisz LLM_BASE_URL z konfiguracji.")
    parser.add_argument("--api-key", default=None, help="Nadpisz LLM_API_KEY z konfiguracji.")
    parser.add_argument(
        "--thinking",
        choices=("on", "off", "none"),
        default=None,
        help="Wyślij chat_template_kwargs.enable_thinking (on/off) albo pomiń parametr (none).",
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
    if args.thinking == "none":
        overrides["llm_enable_thinking"] = None
    elif args.thinking is not None:
        overrides["llm_enable_thinking"] = args.thinking == "on"

    output = asyncio.run(
        _run_eval(
            questions,
            knowledge=_load_demo_data(args.demo_data),
            component_id=args.component_id,
            device_id=args.device_id,
            overrides=overrides,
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
