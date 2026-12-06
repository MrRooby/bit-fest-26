"""Testy przetwarzania obrazów i usuwania EXIF."""

from io import BytesIO

import pytest
from PIL import Image

from app.modules.identification.image_utils import (
    MAX_IMAGE_PIXELS,
    ImageTooLargeError,
    ImageValidationError,
    UnsupportedImageFormatError,
    crop_image_region,
    prepare_image_bytes,
)


def _make_image_bytes(
    size: tuple[int, int],
    *,
    fmt: str = "JPEG",
    mode: str = "RGB",
    exif_orientation: int | None = None,
    gps_tag_text: str | None = None,
) -> bytes:
    img = Image.new(mode, size, color=(30, 120, 200) if mode == "RGB" else (30, 120, 200, 180))
    kwargs: dict[str, object] = {}
    if fmt == "JPEG":
        exif = img.getexif()
        if exif_orientation is not None:
            exif[274] = exif_orientation  # Orientation tag
        if gps_tag_text is not None:
            exif[270] = gps_tag_text  # ImageDescription
        if len(exif):
            kwargs["exif"] = exif.tobytes()

    buf = BytesIO()
    img.save(buf, format=fmt, **kwargs)
    return buf.getvalue()


def test_prepare_image_resizes_and_strips_exif() -> None:
    raw = _make_image_bytes(
        (4000, 3000),
        fmt="JPEG",
        exif_orientation=6,  # 90 deg rotation -> after transpose becomes 3000x4000
        gps_tag_text="SECRET_USER_LOCATION",
    )

    prepared = prepare_image_bytes(raw, max_size_mb=10, max_dimension_px=1280)

    with Image.open(BytesIO(prepared)) as out:
        assert out.format == "JPEG"
        # Po transpozycji Orientation=6 obraz 4000x3000 staje się pionowy (3:4), skalowany do 960x1280.
        assert out.size == (960, 1280)
        assert len(out.getexif()) == 0
    assert b"SECRET_USER_LOCATION" not in prepared


@pytest.mark.parametrize("fmt,mode", [("PNG", "RGBA"), ("WEBP", "RGB")])
def test_prepare_image_accepts_png_and_webp(fmt: str, mode: str) -> None:
    raw = _make_image_bytes((800, 600), fmt=fmt, mode=mode)
    prepared = prepare_image_bytes(raw, max_size_mb=10, max_dimension_px=1280)

    with Image.open(BytesIO(prepared)) as out:
        assert out.format == "JPEG"
        assert out.mode == "RGB"
        assert out.size == (800, 600)


def test_prepare_image_rejects_empty_oversized_and_invalid_bytes() -> None:
    with pytest.raises(ImageValidationError):
        prepare_image_bytes(b"", max_size_mb=10, max_dimension_px=1280)

    oversized = b"x" * (2 * 1024 * 1024)
    with pytest.raises(ImageTooLargeError):
        prepare_image_bytes(oversized, max_size_mb=1, max_dimension_px=1280)

    with pytest.raises(UnsupportedImageFormatError):
        prepare_image_bytes(b"not an image at all", max_size_mb=10, max_dimension_px=1280)

    bmp_buf = BytesIO()
    Image.new("RGB", (100, 100)).save(bmp_buf, format="BMP")
    with pytest.raises(UnsupportedImageFormatError):
        prepare_image_bytes(bmp_buf.getvalue(), max_size_mb=10, max_dimension_px=1280)


def test_prepare_image_rejects_excessive_pixels_and_decompression_bomb(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert MAX_IMAGE_PIXELS == 25_000_000
    raw = _make_image_bytes((200, 200), fmt="PNG", mode="RGB")

    with pytest.raises(ImageTooLargeError, match="pikseli"):
        prepare_image_bytes(
            raw,
            max_size_mb=10,
            max_dimension_px=1280,
            max_pixels=10_000,
        )

    # Symulacja Pillow DecompressionBombError w warstwie dekodowania.
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 1_000)
    with pytest.raises(ImageTooLargeError, match="pikseli"):
        prepare_image_bytes(raw, max_size_mb=10, max_dimension_px=1280)


def test_crop_image_region_strips_exif_and_bounds_dimension() -> None:
    img = Image.new("RGB", (2000, 1000), color=(20, 40, 60))
    exif = img.getexif()
    exif[270] = "SECRET_TAG"
    buf = BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes())

    cropped_bytes = crop_image_region(
        buf.getvalue(), x=0.25, y=0.2, w=0.5, h=0.6, max_dimension_px=512
    )
    assert b"SECRET_TAG" not in cropped_bytes
    with Image.open(BytesIO(cropped_bytes)) as out:
        assert out.format == "JPEG"
        assert max(out.size) <= 512
        assert len(out.getexif()) == 0
