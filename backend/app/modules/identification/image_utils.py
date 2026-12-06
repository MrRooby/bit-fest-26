"""Walidacja, usuwanie EXIF i skalowanie obrazów (wyłącznie w pamięci, bez plików na dysku)."""

from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_IMAGE_PIXELS = 25_000_000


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
    max_pixels: int = MAX_IMAGE_PIXELS,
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
            w, h = probe.size
            if w * h > max_pixels:
                raise ImageTooLargeError(
                    "Obraz przekracza dopuszczalną liczbę pikseli."
                )
            probe.verify()
    except Image.DecompressionBombError as exc:
        raise ImageTooLargeError(
            "Obraz przekracza dopuszczalną liczbę pikseli."
        ) from exc
    except (ImageTooLargeError, UnsupportedImageFormatError):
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
    except Image.DecompressionBombError as exc:
        raise ImageTooLargeError(
            "Obraz przekracza dopuszczalną liczbę pikseli."
        ) from exc
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise UnsupportedImageFormatError("Nie udało się przetworzyć obrazu.") from exc


def crop_image_region(
    raw_bytes: bytes,
    *,
    x: float,
    y: float,
    w: float,
    h: float,
    margin: float = 0.12,
    max_dimension_px: int = 512,
    jpeg_quality: int = 90,
) -> bytes:
    """Wycina region `bbox` z oryginalnego zdjęcia w pamięci (bez EXIF) dla 2. przebiegu OCR."""
    with Image.open(BytesIO(raw_bytes)) as img:
        transposed = ImageOps.exif_transpose(img)
        rgb_img = _to_rgb(transposed)
        width, height = rgb_img.size

        pad_x = w * margin
        pad_y = h * margin
        left = max(0, int(round((x - pad_x) * width)))
        top = max(0, int(round((y - pad_y) * height)))
        right = min(width, max(left + 1, int(round((x + w + pad_x) * width))))
        bottom = min(height, max(top + 1, int(round((y + h + pad_y) * height))))

        cropped = rgb_img.crop((left, top, right, bottom))
        cw, ch = cropped.size
        longest = max(cw, ch)
        if longest > max_dimension_px:
            scale = max_dimension_px / float(longest)
            cropped = cropped.resize(
                (max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))),
                Image.Resampling.LANCZOS,
            )

        output = BytesIO()
        cropped.save(output, format="JPEG", quality=jpeg_quality, optimize=True)
        return output.getvalue()
