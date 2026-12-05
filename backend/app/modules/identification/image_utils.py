"""Walidacja, usuwanie EXIF, skalowanie i tymczasowe pliki obrazów."""

from collections.abc import Iterator
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}


class ImageValidationError(ValueError):
    """Bazowy błąd walidacji przesłanego obrazu."""


class ImageTooLargeError(ImageValidationError):
    """Plik przekracza maksymalny dozwolony rozmiar."""


class UnsupportedImageFormatError(ImageValidationError):
    """Nieobsługiwany lub uszkodzony format pliku obrazu."""


def _to_rgb(image: Image.Image) -> Image.Image:
    """Konwertuje obraz dowolnego trybu (np. RGBA/P/L) do czystego RGB."""
    if image.mode == "RGB":
        return image
    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.getchannel("A"))
        return background
    return image.convert("RGB")


def prepare_image_bytes(
    raw_bytes: bytes,
    *,
    max_size_mb: int,
    max_dimension_px: int,
    jpeg_quality: int = 85,
) -> bytes:
    """Waliduje obraz, koryguje orientację, usuwa EXIF, skaluje i zapisuje jako JPEG."""
    if not raw_bytes:
        raise ImageValidationError("Przesłany plik obrazu jest pusty.")

    max_bytes = max_size_mb * 1024 * 1024
    if len(raw_bytes) > max_bytes:
        raise ImageTooLargeError(
            f"Obraz przekracza limit {max_size_mb} MB ({len(raw_bytes)} B)."
        )

    try:
        with Image.open(BytesIO(raw_bytes)) as probe:
            img_format = probe.format
            if img_format not in ALLOWED_FORMATS:
                raise UnsupportedImageFormatError(
                    f"Nieobsługiwany format obrazu: {img_format or 'nieznany'}."
                )
            probe.verify()
    except UnsupportedImageFormatError:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise UnsupportedImageFormatError("Plik nie jest poprawnym obrazem.") from exc

    try:
        with Image.open(BytesIO(raw_bytes)) as img:
            transposed = ImageOps.exif_transpose(img)
            rgb_img = _to_rgb(transposed)

            width, height = rgb_img.size
            longest_side = max(width, height)
            if longest_side > max_dimension_px:
                scale = max_dimension_px / float(longest_side)
                new_size = (
                    max(1, int(round(width * scale))),
                    max(1, int(round(height * scale))),
                )
                rgb_img = rgb_img.resize(new_size, Image.Resampling.LANCZOS)

            output = BytesIO()
            # Brak parametru exif= gwarantuje zapis czystego JPEG bez metadanych EXIF/GPS.
            rgb_img.save(output, format="JPEG", quality=jpeg_quality, optimize=True)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise UnsupportedImageFormatError("Nie udało się przetworzyć obrazu.") from exc


@contextmanager
def temporary_prepared_image(
    raw_bytes: bytes,
    *,
    tmp_dir: Path,
    max_size_mb: int,
    max_dimension_px: int,
    jpeg_quality: int = 85,
) -> Iterator[Path]:
    """Przygotowuje obraz w pliku tymczasowym i zawsze usuwa go po wyjściu z kontekstu."""
    prepared = prepare_image_bytes(
        raw_bytes,
        max_size_mb=max_size_mb,
        max_dimension_px=max_dimension_px,
        jpeg_quality=jpeg_quality,
    )
    tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_path = tmp_dir / f"{uuid4().hex}.jpg"
    tmp_path.write_bytes(prepared)
    try:
        yield tmp_path
    finally:
        tmp_path.unlink(missing_ok=True)


def cleanup_tmp_dir(tmp_dir: Path) -> int:
    """Usuwa osierocone tymczasowe pliki .jpg z katalogu roboczego."""
    if not tmp_dir.exists() or not tmp_dir.is_dir():
        return 0
    removed = 0
    for path in tmp_dir.glob("*.jpg"):
        if path.is_file():
            path.unlink(missing_ok=True)
            removed += 1
    return removed
