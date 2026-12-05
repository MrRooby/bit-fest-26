"""Jednorazowa budowa pliku Warstwy B (embeddingi) przed startem backendu.

Liczy wektory wszystkich aktywnych urządzeń, instrukcji i komponentów z MariaDB i zapisuje
je do `RAG_INDEX_PATH` (zapis atomowy pod blokadą). Backend po starcie wczytuje gotowy plik
i liczy już tylko zmiany. Konfiguracja z `.env` / zmiennych `DATABASE_URL`, `EMBEDDING_*`, `RAG_*`.

Przykłady:
    uv run python scripts/build_rag_index.py
    uv run python scripts/build_rag_index.py --out data/rag_index.npz --batch-size 64
    uv run python scripts/build_rag_index.py --incremental   # tylko zmiany od zapisu pliku
    uv run python scripts/build_rag_index.py --symbolic-only # sama Warstwa A (test połączenia)
"""

import argparse
import asyncio
import logging
import os
import sys
import time
from pathlib import Path

_BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from app.core.knowledge_index import (  # noqa: E402
    KnowledgeIndex,
    KnowledgeIndexSettings,
    MariaDBKnowledgeSource,
    OpenAICompatibleEmbeddingProvider,
)
from app.core.knowledge_index.vector_index import try_build_lock  # noqa: E402
from app.modules.assistant.mariadb_knowledge import MariaDBKnowledgeLookup  # noqa: E402


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--database-url", default=None, help="Domyślnie DATABASE_URL z .env.")
    parser.add_argument("--out", default=None, help="Ścieżka pliku (domyślnie RAG_INDEX_PATH).")
    parser.add_argument("--batch-size", type=int, default=None, help="EMBEDDING_BATCH_SIZE.")
    parser.add_argument(
        "--incremental",
        action="store_true",
        help="Wczytaj istniejący plik i dolicz tylko zmiany (gdy inny model: pełna budowa).",
    )
    parser.add_argument(
        "--symbolic-only", action="store_true", help="Tylko Warstwa A, bez embeddingów."
    )
    return parser.parse_args(argv)


async def _main(args: argparse.Namespace) -> int:
    overrides: dict[str, object] = {"rag_enabled": True, "rag_refresh_seconds": 0}
    if args.out:
        overrides["rag_index_path"] = args.out
    if args.batch_size:
        overrides["embedding_batch_size"] = args.batch_size
    settings = KnowledgeIndexSettings(**overrides)

    db_url = (args.database_url or os.environ.get("DATABASE_URL") or "").strip()
    if not db_url:
        from app.modules.assistant.config import get_assistant_settings

        db_url = (get_assistant_settings().database_url or "").strip()
    if not db_url:
        print("Brak DATABASE_URL (ustaw w .env albo podaj --database-url).", file=sys.stderr)
        return 2

    lookup = MariaDBKnowledgeLookup.from_url(db_url)
    embedder = None if args.symbolic_only else OpenAICompatibleEmbeddingProvider(settings)
    index = KnowledgeIndex(settings, MariaDBKnowledgeSource(lookup.get_pool), embedder)
    try:
        started = time.perf_counter()
        await index.load_symbolic()
        stats = index.symbolic.stats()
        print(
            f"Warstwa A: {stats.components} komponentów, {stats.devices} urządzeń, "
            f"{stats.instructions} instrukcji, {stats.bom_links} powiązań BOM "
            f"({time.perf_counter() - started:.2f} s)."
        )
        if embedder is None:
            return 0
        print(f"Model embeddingów: {embedder.model} @ {settings.embedding_base_url}")
        if args.incremental:
            await index.load_or_build_vectors()
            if index.vectors is None:
                print("Inny proces buduje indeks (blokada zajęta).", file=sys.stderr)
                return 1
        else:
            with try_build_lock(settings.rag_index_path) as acquired:
                if not acquired:
                    print("Inny proces buduje indeks (blokada zajęta).", file=sys.stderr)
                    return 1
                await index.build_vectors()
        status = index.status()
        print(
            f"Warstwa B: {status.vectors} wektorów w {settings.rag_index_path} "
            f"({time.perf_counter() - started:.1f} s łącznie)."
        )
        return 0
    finally:
        await index.aclose()
        await lookup.aclose()


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    return asyncio.run(_main(_parse_args(argv)))


if __name__ == "__main__":
    raise SystemExit(main())
