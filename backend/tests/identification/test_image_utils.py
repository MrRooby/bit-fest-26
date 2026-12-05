"""Testy przetwarzania obrazów, usuwania EXIF i plików tymczasowych."""

from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image

from app.modules.identification.image_utils import (
    ImageTooLargeError,
    ImageValidationError,
    UnsupportedImageFormatError,
    cleanup_tmp_dir,
    prepare_image_bytes,
    temporary_prepared_image,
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


def test_temporary_prepared_image_always_deletes_file(tmp_path: Path) -> None:
    raw = _make_image_bytes((640, 480))

    with temporary_prepared_image(
        raw, tmp_dir=tmp_path, max_size_mb=10, max_dimension_px=1280
    ) as path:
        assert path.exists()
        assert path.parent == tmp_path
    assert not path.exists()

    created_paths: list[Path] = []
    with pytest.raises(RuntimeError):
        with temporary_prepared_image(
            raw, tmp_dir=tmp_path, max_size_mb=10, max_dimension_px=1280
        ) as path:
            created_paths.append(path)
            assert path.exists()
            raise RuntimeError("boom")
    assert len(created_paths) == 1
    assert not created_paths[0].exists()


def test_cleanup_tmp_dir_removes_only_orphaned_jpgs(tmp_path: Path) -> None:
    (tmp_path / "orphan1.jpg").write_bytes(b"123")
    (tmp_path / "orphan2.jpg").write_bytes(b"456")
    (tmp_path / "keep.txt").write_text("keep", encoding="utf-8")

    removed = cleanup_tmp_dir(tmp_path)
    assert removed == 2
    assert not (tmp_path / "orphan1.jpg").exists()
    assert (tmp_path / "keep.txt").exists()
