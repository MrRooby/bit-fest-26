"""Wersjonowane prompty dla modeli VLM (tryby pcb oraz device)."""

from app.modules.identification.schemas import ScanType

PROMPT_VERSION = "v2"

# Przykładowe kategorie. Docelowa lista wartości `components.category` jest do ustalenia
# z zespołem (plan_implementacji_ai.md, sekcja 12).
CATEGORY_HINTS = (
    "układ scalony",
    "mikrokontroler",
    "regulator napięcia",
    "tranzystor",
    "dioda",
    "kondensator",
    "rezystor",
    "cewka",
    "transformator",
    "przekaźnik",
    "złącze",
    "czujnik",
    "wyświetlacz",
    "silnik",
    "moduł",
)

_JSON_SCHEMA_SPEC = (
    "Zwróć WYŁĄCZNIE poprawny obiekt JSON (bez tekstu przed ani po, bez markdown, bez linków URL) "
    "o dokładnie takiej strukturze:\n"
    """{
  "summary": "Krótki opis płytki lub urządzenia po polsku (1-2 zdania).",
  "device_manufacturer": "Producent urządzenia, jeśli widoczny lub pewny, inaczej null",
  "device_model": "Oznaczenie modelu urządzenia, jeśli widoczne lub pewne, inaczej null",
  "detections": [
    {
      "category": "jedna z kategorii: """
    + ", ".join(CATEGORY_HINTS)
    + """",
      "name": "Czytelna nazwa komponentu po polsku",
      "manufacturer": "Producent komponentu, jeśli znany lub widoczny, inaczej null",
      "part_number": "Dokładne oznaczenie katalogowe, jeśli czytelne na obudowie lub jednoznaczne, inaczej null",
      "package_type": "Typ obudowy, np. SOIC-8, QFP-48, TO-220, SMD, THT, lub null",
      "ocr_marking": "Dokładny tekst odczytany z obudowy elementu albo null",
      "function_description": "Krótki opis funkcji tego elementu w układzie po polsku.",
      "reusability_note": "Krótka wskazówka, czy warto go odzyskać z elektrośmiecia, albo null.",
      "confidence": 0.85,
      "bbox": {"x": 0.10, "y": 0.20, "w": 0.15, "h": 0.12}
    }
  ]
}"""
)

_COMMON_RULES = """Zasady bezwzględne:
1. Wszystkie opisy (summary, category, name, function_description, reusability_note) pisz po polsku.
2. NIE zmyślaj oznaczeń katalogowych (part_number). Jeśli napis na układzie jest nieczytelny, rozmazany lub niejednoznaczny, ustaw "part_number": null i obniż "confidence" (np. 0.3-0.55).
3. NIE generuj żadnych adresów URL ani linków do dokumentacji.
4. Wartości "confidence" muszą być liczbą z przedziału 0.0 do 1.0.
5. Jeśli potrafisz dokładnie zlokalizować element na zdjęciu, podaj "bbox" jako współrzędne znormalizowane do 0.0..1.0 względem wymiarów zdjęcia (x, y = lewy górny róg, w = szerokość, h = wysokość). Jeśli nie jesteś pewien położenia, ustaw "bbox": null.
6. Jeśli na zdjęciu nie widać żadnych komponentów lub zdjęcie jest nieczytelne, zwróć pustą listę "detections": [] i opisz powód w "summary".
7. "manufacturer" to nazwa firmy (np. Texas Instruments, STMicroelectronics), nigdy oznaczenie elementu. Jeśli nie znasz producenta, ustaw null."""

_PCB_SYSTEM_PROMPT = (
    "Jesteś doświadczonym inżynierem elektronikiem pomagającym rozpoznawać komponenty na płytkach PCB "
    "z elektrośmieci w aplikacji Elektroświadomość.\n\n"
    + _COMMON_RULES
    + "\n\n"
    + _JSON_SCHEMA_SPEC
)

_PCB_USER_PROMPT = (
    "Przeanalizuj zdjęcie płytki PCB. Zidentyfikuj najważniejsze i najbardziej wartościowe do odzysku "
    "komponenty (układy scalone, mikrokontrolery, regulatory napięcia, tranzystory mocy, dławiki/cewki, "
    "większe kondensatory, przekaźniki, złącza, czujniki). Odczytaj napisy z obudów (ocr_marking). "
    "Jeśli na płytce widać producenta lub model urządzenia, wpisz je w device_manufacturer i device_model. "
    "Podaj wynik wyłącznie jako JSON."
)

_DEVICE_SYSTEM_PROMPT = (
    "Jesteś specjalistą od napraw i odzysku elektroniki (e-waste) w aplikacji Elektroświadomość. "
    "Pomagasz zidentyfikować całe urządzenie ze zdjęcia oraz wskazać wartościowe moduły i komponenty, "
    "które zwykle znajdują się w jego wnętrzu.\n\n"
    + _COMMON_RULES
    + "\n\n"
    + _JSON_SCHEMA_SPEC
)

_DEVICE_USER_PROMPT = (
    "Przeanalizuj zdjęcie urządzenia elektronicznego. Rozpoznaj jego producenta (device_manufacturer) "
    "i model (device_model), jeśli są widoczne na obudowie lub tabliczce znamionowej; jeśli nie, ustaw null "
    "i opisz typ urządzenia w summary. W liście detections wypisz główne widoczne lub wysoce prawdopodobne "
    "podzespoły i komponenty warte odzysku z tego urządzenia; elementom niewidocznym na zdjęciu ustaw "
    "\"bbox\": null i niższe \"confidence\". Zwróć wyłącznie JSON."
)


def build_prompts(scan_type: ScanType) -> tuple[str, str]:
    """Zwraca parę (system_prompt, user_prompt) dopasowaną do trybu skanowania."""
    if scan_type == "pcb":
        return _PCB_SYSTEM_PROMPT, _PCB_USER_PROMPT
    if scan_type == "device":
        return _DEVICE_SYSTEM_PROMPT, _DEVICE_USER_PROMPT
    raise ValueError(f"Nieobsługiwany tryb skanowania: {scan_type}")
