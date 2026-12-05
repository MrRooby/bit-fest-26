"""Testy deterministycznego generatora linków do dokumentacji."""

from app.modules.identification.ai.datasheet import (
    build_alldatasheet_url,
    build_smd_lookup_url,
    enrich_scan_result_links,
)
from app.modules.identification.schemas import VLMDetectionItem, VLMScanResult


def test_build_alldatasheet_url_encodes_valid_part_number() -> None:
    assert (
        build_alldatasheet_url("AMS1117-3.3")
        == "https://www.alldatasheet.com/view.jsp?Searchword=AMS1117-3.3"
    )
    assert (
        build_alldatasheet_url("  LM358 P  ")
        == "https://www.alldatasheet.com/view.jsp?Searchword=LM358+P"
    )


def test_build_alldatasheet_url_rejects_empty_short_or_url_like_values() -> None:
    assert build_alldatasheet_url(None) is None
    assert build_alldatasheet_url("   ") is None
    assert build_alldatasheet_url("A1") is None
    assert build_alldatasheet_url("https://evil.example/payload") is None


def test_build_smd_lookup_url_works_only_for_short_codes_without_full_part_number() -> None:
    assert build_smd_lookup_url("J3Y") == "https://www.smdcode.net/en/smd-code/J3Y"
    assert build_smd_lookup_url("M7", part_number="M7") == "https://www.smdcode.net/en/smd-code/M7"
    assert build_smd_lookup_url("J3Y", part_number="S8050") is None
    assert build_smd_lookup_url("STM32F103C8T6") is None
    assert build_smd_lookup_url("X") is None
    for noise in ("USB", "HDMI", "102", "221", "R101", "C10", "RX0"):
        assert build_smd_lookup_url(noise) is None


def test_enrich_scan_result_links_overwrites_untrusted_links() -> None:
    raw = VLMScanResult(
        summary="Testowa płytka",
        detections=[
            VLMDetectionItem(
                category="zasilanie",
                name="AMS1117-3.3",
                part_number="AMS1117-3.3",
                ocr_marking="AMS1117 3.3",
                function_description="Stabilizator 3.3V",
                confidence=0.9,
                alldatasheet_search_url="https://phishing.example/bad.pdf",
            ),
            VLMDetectionItem(
                category="tranzystor",
                name="Tranzystor SMD",
                part_number=None,
                ocr_marking="J3Y",
                function_description="Tranzystor NPN",
                confidence=0.7,
            ),
        ],
    )

    enriched = enrich_scan_result_links(raw)
    assert (
        enriched.detections[0].alldatasheet_search_url
        == "https://www.alldatasheet.com/view.jsp?Searchword=AMS1117-3.3"
    )
    assert enriched.detections[0].smd_lookup_url is None
    assert enriched.detections[1].alldatasheet_search_url is None
    assert enriched.detections[1].smd_lookup_url == "https://www.smdcode.net/en/smd-code/J3Y"
