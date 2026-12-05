"""Generowanie db/ATTRIBUTION.md: uznanie autorstwa dla danych w bazie komponentów."""

from typing import TextIO

from importer.sources.base import SourceInfo


def write_attribution(out: TextIO, sources: list[SourceInfo], counts: dict[str, int]) -> None:
    out.write("# Data sources and licenses / Źródła danych i licencje\n\n")
    out.write(
        "The component database (`components` table) of Elektroświadomość is distributed under "
        "the [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/legalcode) "
        "license (CC-BY-SA 4.0), because it includes data from the KiCad libraries. You may copy, "
        "modify and redistribute it under the same license. No additional restrictions apply.\n\n"
        "Baza komponentów (tabela `components`) jest udostępniana na licencji CC-BY-SA 4.0, bo zawiera "
        "dane z bibliotek KiCad. Można ją kopiować, zmieniać i rozpowszechniać na tej samej licencji.\n\n"
        "Each record states its origin in the `source` column (and `source_url` for imported records).\n\n"
        "| `source` | Meaning |\n|---|---|\n"
        "| `user` | added by users of the app |\n"
        "| `manual` | curated by the Elektroświadomość team |\n"
    )
    for info in sources:
        out.write(f"| `{info.name}` | imported from {info.title} ({info.license}) |\n")
    out.write("\n## Imported sources\n")
    for info in sources:
        out.write(
            f"\n### {info.title}\n\n"
            f"- Author: {info.author}\n"
            f"- Source: {info.homepage}\n"
            f"- Version: {info.version}\n"
            f"- License: [{info.license}]({info.license_url})\n"
            f"- Records imported: {counts.get(info.name, 0)}\n"
            f"- Changes: {info.modifications}\n"
        )
        if info.name == "kicad":
            out.write(
                "- The data is provided by the KiCad Library Team without warranty of any kind, "
                "express or implied.\n"
            )
    out.write(
        "\n## Disclaimer\n\nThe component data is provided as is, without warranty of any kind. "
        "Datasheet links point to manufacturer websites; the documents themselves are not part of this database.\n"
    )
