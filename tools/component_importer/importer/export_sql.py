"""Generowanie seeda SQL dla MariaDB.

Seed wgrywa rekordy do tymczasowej tabeli, a potem przenosi do `components` tylko te,
których jeszcze nie ma: ponowne wgranie nie tworzy duplikatów i nie dubluje ręcznych seedów.
Kolumny zaufania (`trust_points` / `is_verified`) nie są podawane, więc obowiązują domyślne.
"""

from typing import Iterable, TextIO

from importer.record import ComponentRecord
from importer.sources.base import SourceInfo

BATCH_SIZE = 500

_COLUMNS = (
    "part_number",
    "name",
    "manufacturer",
    "category",
    "description",
    "manufacturer_doc_url",
    "source",
    "source_url",
)


def sql_literal(value: str | None) -> str:
    """Literał napisu dla MariaDB w domyślnym trybie (backslash jest znakiem ucieczki)."""
    if value is None:
        return "NULL"
    escaped = (
        value.replace("\\", "\\\\")
        .replace("'", "''")
        .replace("\x00", "\\0")
        .replace("\n", "\\n")
        .replace("\r", "\\r")
        .replace("\x1a", "\\Z")
    )
    return f"'{escaped}'"


def _row(record: ComponentRecord) -> str:
    return "(" + ", ".join(sql_literal(getattr(record, column)) for column in _COLUMNS) + ")"


def write_seed(out: TextIO, records: Iterable[ComponentRecord], sources: list[SourceInfo]) -> int:
    records = list(records)
    out.write("-- Dane startowe: komponenty zaimportowane z otwartych źródeł.\n")
    out.write("-- Wygenerowane przez tools/component_importer, nie edytować ręcznie.\n")
    out.write("-- Uruchamiane ręcznie po db/seed2.sql (patrz DB.md). Licencje: db/ATTRIBUTION.md.\n")
    for info in sources:
        out.write(f"-- Źródło: {info.title} ({info.license}), {info.version}\n")
    out.write(f"-- Rekordów: {len(records)}\n\n")
    out.write("SET NAMES utf8mb4;\nSTART TRANSACTION;\n\n")
    out.write("SET @sys = (SELECT id FROM users WHERE username = 'system');\n\n")
    out.write(
        "CREATE TEMPORARY TABLE import_components (\n"
        "    part_number          VARCHAR(100)  NOT NULL,\n"
        "    name                 VARCHAR(255)  NOT NULL,\n"
        "    manufacturer         VARCHAR(255)  NULL,\n"
        "    category             VARCHAR(100)  NULL,\n"
        "    description          TEXT          NULL,\n"
        "    manufacturer_doc_url VARCHAR(2048) NULL,\n"
        "    source               VARCHAR(50)   NOT NULL,\n"
        "    source_url           VARCHAR(2048) NULL\n"
        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n"
    )
    columns = ", ".join(_COLUMNS)
    for start in range(0, len(records), BATCH_SIZE):
        batch = records[start : start + BATCH_SIZE]
        out.write(f"INSERT INTO import_components ({columns}) VALUES\n")
        out.write(",\n".join(_row(r) for r in batch))
        out.write(";\n\n")
    out.write(
        "-- Pomijamy części, które już są w bazie: ten sam producent albo rekord bez producenta.\n"
        "-- Część bez producenta wstawiamy tylko, gdy nie ma jej w bazie w ogóle.\n"
        f"INSERT INTO components ({columns}, created_by)\n"
        f"SELECT {', '.join('i.' + c for c in _COLUMNS)}, @sys\n"
        "FROM import_components i\n"
        "WHERE NOT EXISTS (\n"
        "    SELECT 1 FROM components c\n"
        "    WHERE c.part_number = i.part_number\n"
        "      AND (i.manufacturer IS NULL OR c.manufacturer IS NULL OR c.manufacturer = i.manufacturer)\n"
        ");\n\n"
        "DROP TEMPORARY TABLE import_components;\n\n"
        "COMMIT;\n"
    )
    return len(records)
