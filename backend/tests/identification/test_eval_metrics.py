"""Testy obliczania metryk ewaluacji VLM i złotego zbioru."""

import json
from pathlib import Path

from scripts.eval_vlm import compute_eval_metrics

GOLDEN_PATH = Path(__file__).parent / "fixtures" / "golden_sample.json"


def test_compute_eval_metrics_with_golden_sample() -> None:
    golden = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
    results = [
        {
            "file": "results/datasets_eval/arduino_uno.jpg",
            "elapsed_ms": 1000.0,
            "status": "ok",
            "result": {
                "device_manufacturer": "Arduino",
                "device_model": "Uno",
                "detections": [
                    {"part_number": "ATMEGA328P-PU"},  # TP (sufiks -PU znormalizowany)
                    {"part_number": "TPS7A4700"},      # FP (halucynacja)
                ],
            },
        },
        {
            "file": "results/datasets_eval/esp32_board.jpg",
            "elapsed_ms": 3000.0,
            "status": "ok",
            "result": {
                "device_manufacturer": None,
                "device_model": None,
                "detections": [],
            },
        },
        {
            "file": "results/datasets_eval/amplifier_pcb.jpg",
            "elapsed_ms": 2000.0,
            "status": "error",
            "error": "Timeout",
        },
    ]

    metrics = compute_eval_metrics(results, golden_by_file=golden)

    assert metrics["total"] == 3
    assert metrics["ok"] == 2
    assert metrics["errors"] == 1
    assert metrics["valid_json_rate"] == round(2 / 3, 4)
    assert metrics["empty_count"] == 1
    assert metrics["empty_rate"] == 0.5
    assert metrics["latency_p50_ms"] == 2000.0
    assert metrics["latency_p95_ms"] == 3000.0

    # arduino_uno: exp={atmega328p, atmega16u2}; esp32_board: exp={esp32dw0dq6} -> 3 oczekiwane.
    # pred={atmega328p, tps7a4700} -> TP=1, FP=1, FN=2.
    assert metrics["golden_matched_files"] == 2
    assert metrics["tp"] == 1
    assert metrics["fp"] == 1
    assert metrics["fn"] == 2
    assert metrics["part_number_precision"] == 0.5
    assert metrics["part_number_recall"] == round(1 / 3, 4)
    assert metrics["hallucination_rate"] == 0.5
    assert metrics["device_matched"] == 1
    assert metrics["device_total"] == 1
    assert metrics["device_match_rate"] == 1.0
