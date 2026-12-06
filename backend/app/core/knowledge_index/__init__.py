"""Wspólny indeks wiedzy dla asystenta LLM i modułu VLM.

- Warstwa A (`symbolic`): symbole części, urządzenia, BOM i odwrotny BOM w RAM, bez AI.
- Warstwa B (`vector_index`, `embeddings`, `documents`): wektory `float16` dla pytań
  zwykłym językiem (PL <-> EN), włączana przez `RAG_ENABLED=true`.
- `indexer.KnowledgeIndex`: ładowanie i przyrostowe odświeżanie obu warstw z MariaDB.
"""

from app.core.knowledge_index.config import KnowledgeIndexSettings, get_knowledge_index_settings
from app.core.knowledge_index.embeddings import (
    EmbeddingError,
    EmbeddingProvider,
    OpenAICompatibleEmbeddingProvider,
    create_embedding_provider,
)
from app.core.knowledge_index.indexer import KnowledgeIndex, KnowledgeIndexStatus
from app.core.knowledge_index.source import KnowledgeSource, MariaDBKnowledgeSource
from app.core.knowledge_index.symbolic import (
    BomEntry,
    ComponentMatch,
    DeviceMatch,
    DeviceOverlap,
    SymbolicCatalogIndex,
    base_part_number,
    normalize_symbol,
)
from app.core.knowledge_index.vector_index import VectorHit, VectorIndex

__all__ = [
    "BomEntry",
    "ComponentMatch",
    "DeviceMatch",
    "DeviceOverlap",
    "EmbeddingError",
    "EmbeddingProvider",
    "KnowledgeIndex",
    "KnowledgeIndexSettings",
    "KnowledgeIndexStatus",
    "KnowledgeSource",
    "MariaDBKnowledgeSource",
    "OpenAICompatibleEmbeddingProvider",
    "SymbolicCatalogIndex",
    "VectorHit",
    "VectorIndex",
    "base_part_number",
    "create_embedding_provider",
    "get_knowledge_index_settings",
    "normalize_symbol",
]
