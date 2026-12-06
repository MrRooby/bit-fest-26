"""Ustawienia wspólnego indeksu wiedzy (Warstwa A zawsze, Warstwa B gdy `RAG_ENABLED=true`)."""

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class KnowledgeIndexSettings(BaseSettings):
    """Zmienne `RAG_*` i `EMBEDDING_*` z `.env`."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Warstwa B (embeddingi). Wyłączona: działa sama Warstwa A (symbole + BOM).
    rag_enabled: bool = False

    # Endpoint zgodny z OpenAI `/v1/embeddings`. Domyślnie lokalna Ollama z bge-m3.
    embedding_base_url: str = "http://localhost:11434/v1"
    embedding_api_key: str = ""
    embedding_model: str = "bge-m3"
    embedding_batch_size: int = Field(default=32, ge=1, le=2048)
    embedding_timeout_seconds: float = Field(default=30.0, gt=0.0)
    embedding_max_concurrency: int = Field(default=2, ge=1)
    # Opcjonalne prefiksy wymagane przez niektóre modele (np. e5: "query: " / "passage: ").
    embedding_query_prefix: str = ""
    embedding_document_prefix: str = ""

    # Plik Warstwy B (.npz, float16) + blokada `<plik>.lock`.
    rag_index_path: str = "data/rag_index.npz"
    # Co ile sekund indexer pobiera zmiany z bazy (0 = bez odświeżania w tle).
    rag_refresh_seconds: float = Field(default=300.0, ge=0.0)
    rag_top_k: int = Field(default=20, ge=1, le=200)
    # Próg podobieństwa kosinusowego (bez premii za BOM). Do dobrania w ewaluacji (etap 5).
    rag_min_similarity: float = Field(default=0.45, ge=-1.0, le=1.0)
    # Premia rankingowa dla rekordów powiązanych z `device_components` / `instruction_components`.
    rag_linked_bonus: float = Field(default=0.05, ge=0.0, le=1.0)

    @field_validator("embedding_base_url", "embedding_model", "rag_index_path")
    @classmethod
    def _strip(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Wartość nie może być pusta.")
        return cleaned


def get_knowledge_index_settings() -> KnowledgeIndexSettings:
    return KnowledgeIndexSettings()
