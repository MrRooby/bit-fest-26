"""Testy jednostkowe dla FallbackVLMProvider."""

import logging

import pytest

from app.modules.identification.ai.base import (
    VLMBusyError,
    VLMProviderError,
    VLMResponseParseError,
    VLMTimeoutError,
)
from app.modules.identification.ai.fallback_provider import FallbackVLMProvider
from app.modules.identification.schemas import ScanType, VLMDetectionItem, VLMScanResult

IMAGE_BYTES = b"\xff\xd8\xff\xe0dummy-jpeg-bytes"


class _StubProvider:
    """Prosty stub implementujący protokół IdentificationProvider do testów."""

    def __init__(
        self,
        *,
        result: VLMScanResult | None = None,
        error: Exception | None = None,
        close_error: Exception | None = None,
    ) -> None:
        self._result = result
        self._error = error
        self._close_error = close_error
        self.calls: list[tuple[bytes, ScanType]] = []
        self.closed = False

    async def analyze_image(
        self,
        image_bytes: bytes,
        scan_type: ScanType,
    ) -> VLMScanResult:
        self.calls.append((image_bytes, scan_type))
        if self._error is not None:
            raise self._error
        assert self._result is not None
        return self._result

    async def aclose(self) -> None:
        self.closed = True
        if self._close_error is not None:
            raise self._close_error


async def test_analyze_image_uses_primary_on_success() -> None:
    primary_result = VLMScanResult(summary="Wynik z primary")
    fallback_result = VLMScanResult(summary="Wynik z fallback")
    primary = _StubProvider(result=primary_result)
    fallback = _StubProvider(result=fallback_result)

    provider = FallbackVLMProvider(
        primary,
        fallback,
        primary_model="qwen3-vl:4b-instruct",
        fallback_model="google/gemma-4-31b-it:free",
    )

    result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert result.summary == "Wynik z primary"
    assert result.model_used == "qwen3-vl:4b-instruct"
    assert primary.calls == [(IMAGE_BYTES, "pcb")]
    assert fallback.calls == []


@pytest.mark.parametrize(
    "exc_cls",
    [
        VLMProviderError,
        VLMTimeoutError,
        VLMBusyError,
        VLMResponseParseError,
    ],
)
async def test_analyze_image_falls_back_on_vlm_errors(
    exc_cls: type[VLMProviderError],
    caplog: pytest.LogCaptureFixture,
) -> None:
    fallback_result = VLMScanResult(summary="Wynik z fallback")
    primary = _StubProvider(error=exc_cls("awaria primary"))
    fallback = _StubProvider(result=fallback_result)

    provider = FallbackVLMProvider(
        primary,
        fallback,
        primary_model="qwen3-vl:4b-instruct",
        fallback_model="cloud-vlm",
    )

    with caplog.at_level(logging.WARNING):
        result = await provider.analyze_image(IMAGE_BYTES, "device")

    assert result.summary == "Wynik z fallback"
    assert result.model_used == "cloud-vlm"
    assert primary.calls == [(IMAGE_BYTES, "device")]
    assert fallback.calls == [(IMAGE_BYTES, "device")]
    assert any(
        record.levelno == logging.WARNING and exc_cls.__name__ in record.message
        for record in caplog.records
    )


async def test_analyze_image_preserves_explicit_model_used() -> None:
    primary_result = VLMScanResult(summary="Wynik", model_used="custom-primary")
    provider = FallbackVLMProvider(
        _StubProvider(result=primary_result),
        _StubProvider(result=VLMScanResult(summary="fallback")),
        primary_model="ignored-primary",
        fallback_model="ignored-fallback",
    )

    result = await provider.analyze_image(IMAGE_BYTES, "pcb")
    assert result.model_used == "custom-primary"


async def test_analyze_image_propagates_error_when_both_providers_fail() -> None:
    primary = _StubProvider(error=VLMTimeoutError("timeout primary"))
    fallback = _StubProvider(error=VLMProviderError("padł też fallback"))

    provider = FallbackVLMProvider(primary, fallback)

    with pytest.raises(VLMProviderError, match="padł też fallback"):
        await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert len(primary.calls) == 1
    assert len(fallback.calls) == 1


async def test_aclose_closes_both_providers_when_no_errors() -> None:
    primary = _StubProvider(result=VLMScanResult(summary="ok"))
    fallback = _StubProvider(result=VLMScanResult(summary="ok"))
    provider = FallbackVLMProvider(primary, fallback)

    await provider.aclose()

    assert primary.closed is True
    assert fallback.closed is True


async def test_aclose_closes_fallback_even_if_primary_raises() -> None:
    primary = _StubProvider(close_error=RuntimeError("błąd zamykania primary"))
    fallback = _StubProvider()
    provider = FallbackVLMProvider(primary, fallback)

    with pytest.raises(RuntimeError, match="błąd zamykania primary"):
        await provider.aclose()

    assert primary.closed is True
    assert fallback.closed is True


async def test_aclose_closes_both_and_propagates_when_fallback_or_both_raise() -> None:
    primary_ok = _StubProvider()
    fallback_err = _StubProvider(close_error=RuntimeError("błąd zamykania fallback"))
    provider1 = FallbackVLMProvider(primary_ok, fallback_err)

    with pytest.raises(RuntimeError, match="błąd zamykania fallback"):
        await provider1.aclose()

    assert primary_ok.closed is True
    assert fallback_err.closed is True

    primary_err = _StubProvider(close_error=RuntimeError("błąd primary"))
    fallback_err_2 = _StubProvider(close_error=OSError("błąd fallback"))
    provider2 = FallbackVLMProvider(primary_err, fallback_err_2)

    with pytest.raises(RuntimeError, match="błąd primary"):
        await provider2.aclose()

    assert primary_err.closed is True
    assert fallback_err_2.closed is True


async def test_retry_on_empty_pcb_uses_fallback_when_non_empty() -> None:
    empty_primary = _StubProvider(
        result=VLMScanResult(summary="Płytka z układem scalonym i złączami.", detections=[])
    )
    rich_fallback = _StubProvider(
        result=VLMScanResult(
            summary="Płytka Arduino.",
            detections=[
                VLMDetectionItem(
                    category="mikrokontroler",
                    name="ATmega328P",
                    part_number="ATmega328P",
                    function_description="MCU.",
                    confidence=0.9,
                )
            ],
        )
    )
    provider = FallbackVLMProvider(
        empty_primary,
        rich_fallback,
        primary_model="local-vlm",
        fallback_model="cloud-vlm",
        retry_on_empty_pcb=True,
    )

    result = await provider.analyze_image(IMAGE_BYTES, "pcb")
    assert len(empty_primary.calls) == 1
    assert len(rich_fallback.calls) == 1
    assert result.model_used == "cloud-vlm"
    assert len(result.detections) == 1


async def test_retry_on_empty_pcb_skips_fallback_when_explicitly_empty_laminate() -> None:
    explicit_empty = _StubProvider(
        result=VLMScanResult(summary="Goły laminat bez elementów do odzysku.", detections=[])
    )
    fallback = _StubProvider(result=VLMScanResult(summary="Nie powinien działać"))
    provider = FallbackVLMProvider(
        explicit_empty,
        fallback,
        primary_model="local-vlm",
        fallback_model="cloud-vlm",
        retry_on_empty_pcb=True,
    )

    result = await provider.analyze_image(IMAGE_BYTES, "pcb")
    assert len(fallback.calls) == 0
    assert result.model_used == "local-vlm"
    assert result.detections == []


async def test_retry_on_empty_pcb_returns_primary_when_fallback_errors() -> None:
    empty_primary = _StubProvider(
        result=VLMScanResult(summary="Płytka PCB.", detections=[])
    )
    failing_fallback = _StubProvider(error=VLMProviderError("cloud down"))
    provider = FallbackVLMProvider(
        empty_primary,
        failing_fallback,
        primary_model="local-vlm",
        fallback_model="cloud-vlm",
        retry_on_empty_pcb=True,
    )

    result = await provider.analyze_image(IMAGE_BYTES, "pcb")
    assert len(failing_fallback.calls) == 1
    assert result.model_used == "local-vlm"
    assert result.detections == []
