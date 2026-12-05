# Data sources and licenses / Źródła danych i licencje

The component database (`components` table) of Elektroświadomość is distributed under the [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/legalcode) license (CC-BY-SA 4.0), because it includes data from the KiCad libraries. You may copy, modify and redistribute it under the same license. No additional restrictions apply.

Baza komponentów (tabela `components`) jest udostępniana na licencji CC-BY-SA 4.0, bo zawiera dane z bibliotek KiCad. Można ją kopiować, zmieniać i rozpowszechniać na tej samej licencji.

Each record states its origin in the `source` column (and `source_url` for imported records).

| `source` | Meaning |
|---|---|
| `user` | added by users of the app |
| `manual` | curated by the Elektroświadomość team |
| `wikidata` | imported from Wikidata (CC0 1.0) |
| `kicad` | imported from KiCad Symbol Libraries (CC-BY-SA 4.0) |

## Imported sources

### Wikidata

- Author: Wikidata contributors
- Source: https://www.wikidata.org/
- Version: SPARQL query of 2026-12-05
- License: [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- Records imported: 385
- Changes: Items of selected integrated circuit, processor and microcontroller classes; manufacturer names normalized, categories mapped, links kept only for manufacturer domains.

### KiCad Symbol Libraries

- Author: KiCad Library Team
- Source: https://gitlab.com/kicad/libraries/kicad-symbols
- Version: tag 10.0.8
- License: [CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode)
- Records imported: 18368
- Changes: Selected fields (symbol value, description, keywords, datasheet link) were extracted from part symbols; generic symbols, connectors and graphics were skipped; package suffixes were removed from part numbers and multi-variant symbols split into separate parts; manufacturers and categories were assigned from library names and datasheet domains; datasheet links outside manufacturer domains were dropped; long fields were truncated.
- The data is provided by the KiCad Library Team without warranty of any kind, express or implied.

## Disclaimer

The component data is provided as is, without warranty of any kind. Datasheet links point to manufacturer websites; the documents themselves are not part of this database.
