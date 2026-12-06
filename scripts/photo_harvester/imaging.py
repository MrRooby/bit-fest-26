"""Przetwarzanie obrazów: RGB JPEG, max 640 px, <100 KB, bez EXIF."""
from __future__ import annotations

import hashlib
import io

from PIL import Image, ImageOps

MAX_SIDE = 640
MAX_BYTES = 100 * 1024


class ImageError(ValueError):
    pass


def to_jpeg(raw: bytes, max_side: int = MAX_SIDE, max_bytes: int = MAX_BYTES) -> bytes:
    try:
        im = Image.open(io.BytesIO(raw))
        im = ImageOps.exif_transpose(im)
        im.load()
    except Exception as e:  # noqa: BLE001
        raise ImageError(f"nie można otworzyć obrazu: {e}") from e
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.getchannel("A"))
        im = bg
    else:
        im = im.convert("RGB")
    if max(im.size) > max_side:
        im.thumbnail((max_side, max_side), Image.LANCZOS)
    for quality in (82, 74, 66, 58, 50):
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=quality, optimize=True)  # bez exif= => brak EXIF
        data = buf.getvalue()
        if len(data) < max_bytes:
            validate_jpeg(data)
            return data
    raise ImageError(f"wynik > {max_bytes} B nawet przy niskiej jakości")


def validate_jpeg(data: bytes) -> None:
    if not data.startswith(b"\xff\xd8\xff"):
        raise ImageError("brak nagłówka ffd8ff")
    try:
        Image.open(io.BytesIO(data)).verify()
    except Exception as e:  # noqa: BLE001
        raise ImageError(f"niepoprawny JPEG: {e}") from e


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def dhash(data: bytes, size: int = 8) -> int:
    im = Image.open(io.BytesIO(data)).convert("L").resize((size + 1, size), Image.LANCZOS)
    px = list(im.getdata())
    bits = 0
    for row in range(size):
        for col in range(size):
            bits = (bits << 1) | (px[row * (size + 1) + col] > px[row * (size + 1) + col + 1])
    return bits


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")
