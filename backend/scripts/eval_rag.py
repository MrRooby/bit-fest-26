"""Skrypt CLI i metryki do ewaluacji wyszukiwania RAG (`KnowledgeIndex` + `IndexedKnowledgeLookup`)."""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import statistics
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

_BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from app.core.knowledge_index import (
    KnowledgeIndex,
    KnowledgeIndexSettings,
    MariaDBKnowledgeSource,
    create_embedding_provider,
    get_knowledge_index_settings,
)
from app.modules.assistant.indexed_knowledge import IndexedKnowledgeLookup
from app.modules.assistant.mariadb_knowledge import MariaDBKnowledgeLookup


@dataclass(frozen=True)
class RagEvalCase:
    """Pojedynczy przypadek ewaluacji RAG."""

    question: str
    expected_type: str | None  # "component" | "device" | "instruction" | None (spoza bazy)
    expected_keywords: tuple[str, ...] = ()


DEFAULT_EVAL_CASES: tuple[RagEvalCase, ...] = (
    # Urządzenia i BOM (PL)
    RagEvalCase("Co odzyskam z PinePhone'a?", "device", ("pinephone",)),
    RagEvalCase("Jakie podzespoły ma lutownica Pinecil V1?", "device", ("pinecil",)),
    RagEvalCase("Co znajduje się w routerze TP-Link Archer C7?", "device", ("archer",)),
    RagEvalCase("Co wyjmę z płytki Arduino UNO R3?", "device", ("uno",)),
    RagEvalCase("Co można odzyskać z Raspberry Pi 4?", "device", ("raspberry", "4 model b")),
    RagEvalCase("Co jest w środku konsoli ODROID-GO?", "device", ("odroid",)),
    RagEvalCase("Jakie układy ma smartwatch PineTime?", "device", ("pinetime",)),
    RagEvalCase("Co wyjmę ze smartfona Fairphone 4?", "device", ("fairphone",)),
    RagEvalCase("Jakie części siedzą w routerze Turris Omnia?", "device", ("turris", "omnia")),
    RagEvalCase("Co odzyskam z Flipper Zero?", "device", ("flipper",)),
    # Komponenty (PL -> EN z KiCada / opisy PL)
    RagEvalCase("Do czego nada się mikrokontroler RP2040?", "component", ("rp2040",)),
    RagEvalCase("Czym zastąpić stabilizator LM7805?", "component", ("7805",)),
    RagEvalCase("Jakie parametry ma układ FUSB302B?", "component", ("fusb302",)),
    RagEvalCase("Szukam kondensatora elektrolitycznego 100 uF", "component", ("capacitor", "kondensator")),
    RagEvalCase("Jaki tranzystor MOSFET do przełączania obciążenia?", "component", ("mosfet", "tranzystor")),
    RagEvalCase("Czy mamy w bazie konwerter USB-UART CH340?", "component", ("ch340", "uart")),
    RagEvalCase("Jaki czujnik temperatury albo akcelerometr z odzysku?", "component", ("sensor", "czujnik", "bma")),
    # Instrukcje
    RagEvalCase("Co zbuduję z układu TDA2030A?", "instruction", ("tda2030", "wzmacniacz")),
    RagEvalCase("Jaki projekt z diodą LED i timerem NE555?", "instruction", ("555", "migacz", "led")),
    RagEvalCase("Co zrobić z mikrokontrolerem RP2040?", "instruction", ("rp2040", "makropad")),
    # Pytania spoza bazy (test progu RAG_MIN_SIMILARITY — nie mogą zwracać śmieci)
    RagEvalCase("Co wartościowego wyjmę z pralki automatycznej?", None),
    RagEvalCase("Jakie części odzyskam z lodówki Samsung?", None),
    RagEvalCase("Co znajduje się w ekspresie do kawy DeLonghi?", None),
    RagEvalCase("Co wyjmę ze starej drukarki atramentowej?", None),
    RagEvalCase("Jak naprawić spalinową kosiarkę do trawy?", None),
)


def _percentile(sorted_values: list[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    idx = min(len(sorted_values) - 1, max(0, math.ceil(pct * len(sorted_values)) - 1))
    return round(sorted_values[idx], 1)


def compute_rag_metrics(evaluations: list[dict[str, Any]]) -> dict[str, object]:
    """Oblicza recall@5, czystość pytań negatywnych (spoza bazy) i czasy p50/p95."""
    positives = [e for e in evaluations if e.get("expected_type") is not None]
    negatives = [e for e in evaluations if e.get("expected_type") is None]

    pos_hits = sum(1 for e in positives if e.get("hit"))
    neg_clean = sum(1 for e in negatives if not e.get("returned_any"))
    neg_fp = len(negatives) - neg_clean

    latencies = sorted(
        float(e["elapsed_ms"])
        for e in evaluations
        if isinstance(e.get("elapsed_ms"), (int, float))
    )

    return {
        "total": len(evaluations),
        "positive_total": len(positives),
        "positive_hits": pos_hits,
        "recall_at_5": round(pos_hits / len(positives), 4) if positives else 0.0,
        "negative_total": len(negatives),
        "negative_clean": neg_clean,
        "negative_clean_rate": round(neg_clean / len(negatives), 4) if negatives else 0.0,
        "false_positive_rate": round(neg_fp / len(negatives), 4) if negatives else 0.0,
        "latency_p50_ms": round(statistics.median(latencies), 1) if latencies else 0.0,
        "latency_p95_ms": _percentile(latencies, 0.95),
    }


def _evaluate_hit(case: RagEvalCase, result: Any) -> tuple[bool, bool]:
    if result is None:
        return False, False
    returned_any = bool(result.components or result.devices or result.instructions)
    if case.expected_type is None:
        return (not returned_any), returned_any

    pool: list[str] = []
    if case.expected_type == "component":
        pool = [f"{c.part_number} {c.name} {c.description or ''}".casefold() for c in result.components]
    elif case.expected_type == "device":
        pool = [f"{d.manufacturer} {d.model} {' '.join(d.trade_names)}".casefold() for d in result.devices]
    elif case.expected_type == "instruction":
        pool = [f"{i.title} {i.content}".casefold() for i in result.instructions]

    hit = any(
        any(kw in item for kw in case.expected_keywords)
        for item in pool[:5]
    )
    return hit, returned_any


async def _run_eval(min_similarity: float | None) -> dict[str, Any]:
    dsn = os.environ.get("DATABASE_URL", "").strip()
    if not dsn:
        raise RuntimeError("Wymagana zmienna środowiskowa DATABASE_URL.")

    settings = get_knowledge_index_settings()
    if min_similarity is not None:
        settings = settings.model_copy(update={"rag_min_similarity": min_similarity})

    base = MariaDBKnowledgeLookup.from_url(dsn)
    embedder = create_embedding_provider(settings)
    index = KnowledgeIndex(settings, MariaDBKnowledgeSource(base.get_pool), embedder)
    evaluations: list[dict[str, Any]] = []

    try:
        await index.load_symbolic()
        if embedder is not None:
            await index.load_or_build_vectors()
        lookup = IndexedKnowledgeLookup(base, index)

        for case in DEFAULT_EVAL_CASES:
            t0 = time.perf_counter()
            result = await lookup.hybrid_search(
                case.question,
                max_components=5,
                max_devices=3,
                max_instructions=3,
            )
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
            hit, returned_any = _evaluate_hit(case, result)
            evaluations.append(
                {
                    "question": case.question,
                    "expected_type": case.expected_type,
                    "hit": hit,
                    "returned_any": returned_any,
                    "elapsed_ms": elapsed_ms,
                }
            )
    finally:
        await index.aclose()
        await base.aclose()

    return {
        "rag_enabled": settings.rag_enabled,
        "min_similarity": settings.rag_min_similarity,
        "embedding_model": settings.embedding_model,
        "metrics": compute_rag_metrics(evaluations),
        "cases": evaluations,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Ewaluacja wyszukiwania hybrydowego RAG.")
    parser.add_argument(
        "--min-similarity",
        type=float,
        default=None,
        help="Nadpisz próg podobieństwa RAG_MIN_SIMILARITY.",
    )
    parser.add_argument("--out", type=Path, default=None, help="Opcjonalny plik wyjściowy JSON.")
    args = parser.parse_args()

    report = asyncio.run(_run_eval(args.min_similarity))
    rendered = json.dumps(report, ensure_ascii=False, indent=2)
    print(rendered)
    if args.out is not None:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(rendered + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
