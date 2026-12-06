"""Testy metryk skryptu ewaluacji RAG (`scripts/eval_rag.py`)."""

from scripts.eval_rag import compute_rag_metrics


def test_compute_rag_metrics() -> None:
    evaluations = [
        {"expected_type": "device", "hit": True, "returned_any": True, "elapsed_ms": 12.0},
        {"expected_type": "component", "hit": False, "returned_any": True, "elapsed_ms": 20.0},
        {"expected_type": None, "hit": True, "returned_any": False, "elapsed_ms": 8.0},
        {"expected_type": None, "hit": False, "returned_any": True, "elapsed_ms": 16.0},
    ]

    metrics = compute_rag_metrics(evaluations)
    assert metrics["total"] == 4
    assert metrics["positive_total"] == 2
    assert metrics["positive_hits"] == 1
    assert metrics["recall_at_5"] == 0.5
    assert metrics["negative_total"] == 2
    assert metrics["negative_clean"] == 1
    assert metrics["negative_clean_rate"] == 0.5
    assert metrics["false_positive_rate"] == 0.5
    assert metrics["latency_p50_ms"] == 14.0
    assert metrics["latency_p95_ms"] == 20.0
