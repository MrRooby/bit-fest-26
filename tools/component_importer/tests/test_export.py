import io

from importer.attribution import write_attribution
from importer.dedup import deduplicate
from importer.export_sql import sql_literal, write_seed
from importer.record import ComponentRecord
from importer.sources.kicad import KicadSource
from importer.sources.wikidata import WikidataSource


def _record(part="NE555", manufacturer="Texas Instruments", source="kicad", **overrides):
    base = dict(
        part_number=part,
        name="Timer",
        manufacturer=manufacturer,
        category="układ scalony",
        description=None,
        manufacturer_doc_url=None,
        source=source,
        source_url=f"https://example.org/{source}/{part}",
    )
    base.update(overrides)
    return ComponentRecord(**base)


def test_sql_literal_escaping():
    assert sql_literal(None) == "NULL"
    assert sql_literal("O'Brien") == "'O''Brien'"
    assert sql_literal("a\\b") == "'a\\\\b'"
    assert sql_literal("x\x00y") == "'x\\0y'"
    assert sql_literal("±15kV µA") == "'±15kV µA'"
    assert sql_literal("'; DROP TABLE components; --") == "'''; DROP TABLE components; --'"


def test_dedup_case_insensitive_key():
    merged = deduplicate([_record("ne555"), _record("NE555", "texas instruments")])
    assert len(merged) == 1


def test_dedup_drops_null_manufacturer_when_named_exists():
    merged = deduplicate([_record(manufacturer=None), _record()])
    assert [(r.part_number, r.manufacturer) for r in merged] == [("NE555", "Texas Instruments")]


def test_dedup_keeps_null_manufacturer_when_alone():
    merged = deduplicate([_record("LM7805", None)])
    assert merged[0].manufacturer is None


def test_dedup_keeps_different_manufacturers():
    merged = deduplicate([_record(), _record(manufacturer="STMicroelectronics")])
    assert len(merged) == 2


def test_dedup_merge_prefers_doc_url_and_restrictive_source():
    wikidata = _record(source="wikidata", manufacturer_doc_url="https://www.ti.com/ne555", description="short")
    kicad = _record(source="kicad", description="a much longer description")
    merged = deduplicate([wikidata, kicad])
    assert len(merged) == 1
    record = merged[0]
    assert record.manufacturer_doc_url == "https://www.ti.com/ne555"
    assert record.source == "kicad"
    assert record.source_url == kicad.source_url


def test_write_seed_structure():
    out = io.StringIO()
    records = [_record(), _record("O'NE", None, description="it's")]
    count = write_seed(out, records, [KicadSource("10.0.8").info(None)])
    sql = out.getvalue()
    assert count == 2
    assert "START TRANSACTION;" in sql and sql.rstrip().endswith("COMMIT;")
    assert "SET @sys = (SELECT id FROM users WHERE username = 'system');" in sql
    assert "'O''NE'" in sql
    assert "trust_points" not in sql and "is_verified" not in sql
    assert "WHERE NOT EXISTS" in sql


def test_write_attribution_mentions_licenses():
    out = io.StringIO()
    infos = [WikidataSource("2026-12-05").info(None), KicadSource("10.0.8").info(None)]
    write_attribution(out, infos, {"kicad": 10, "wikidata": 2})
    text = out.getvalue()
    assert "CC-BY-SA 4.0" in text and "CC0 1.0" in text
    assert "KiCad Library Team" in text
    assert "tag 10.0.8" in text
    assert "Records imported: 10" in text
