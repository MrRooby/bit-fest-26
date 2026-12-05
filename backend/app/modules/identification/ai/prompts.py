"""Wersjonowane prompty dla modeli VLM (tryby pcb oraz device)."""

from app.modules.identification.schemas import ScanType

PROMPT_VERSION = "v5"

# Wspólny słownik kategorii z `DB.md` (używany przez seedy, importer, VLM i LLM).
CATEGORY_HINTS = (
    "mikrokontroler",
    "procesor",
    "pamięć",
    "wzmacniacz",
    "zasilanie",
    "interfejs",
    "audio",
    "moduł radiowy",
    "układ scalony",
    "tranzystor",
    "dioda",
    "kondensator",
    "rezystor",
    "cewka",
    "transformator",
    "przekaźnik",
    "czujnik",
    "wyświetlacz",
    "złącze",
    "silnik",
    "moduł",
)

_JSON_SCHEMA_SPEC = (
    "Zwróć WYŁĄCZNIE poprawny, zwarty obiekt JSON (bez tekstu przed ani po, bez markdown, bez linków URL) "
    "o dokładnie takiej strukturze:\n"
    """{"summary":"Krótki opis płytki lub urządzenia po polsku (1-2 zdania).","device_manufacturer":"Producent urządzenia, jeśli widoczny lub pewny, inaczej null","device_model":"Model urządzenia, jeśli widoczny lub pewny, inaczej null","detections":[{"category":"jedna z kategorii: """
    + ", ".join(CATEGORY_HINTS)
    + """","name":"Czytelna nazwa komponentu po polsku","manufacturer":"Producent konkretnego komponentu lub null","part_number":"Oznaczenie katalogowe odczytane z obudowy elementu lub null","package_type":"Typ obudowy (np. SOIC-8, QFP, TO-220, SMD, THT) lub null","ocr_marking":"Dokładny napis z obudowy elementu lub null","function_description":"Krótki opis funkcji elementu po polsku (max 1 zdanie).","reusability_note":"Krótka uwaga o wartości odzysku lub null.","confidence":0.85,"bbox":[100,200,250,320]}]}"""
)

_COMMON_RULES = """Zasady bezwzględne:
1. Wszystkie opisy (summary, category, name, function_description, reusability_note) pisz po polsku, krótko i rzeczowo.
2. NIE zmyślaj i NIE zgaduj oznaczeń katalogowych (part_number) z pamięci ani z przykładów. Jeśli napis na obudowie elementu jest nieczytelny, rozmazany lub element nie ma nadruku (np. małe kondensatory/rezystory SMD), ustaw "part_number": null i "ocr_marking": null.
3. Pole "ocr_marking" dotyczy WYŁĄCZNIE napisu fizycznie nadrukowanego na obudowie samego komponentu. NIE wpisuj tam oznaczeń montażowych z laminatu ani nazw portów czy napięć (np. R1, C1, D1, HDMI, USB, 110V, 220V).
4. NIE generuj żadnych adresów URL ani linków.
5. Wartości "confidence" muszą być liczbą z przedziału 0.0 do 1.0.
6. Podaj "bbox" jako tablicę 4 liczb całkowitych [x1, y1, x2, y2] w skali 0..1000 względem wymiarów zdjęcia (x1, y1 = lewy górny róg; x2, y2 = prawy dolny róg; x od 0 z lewej do 1000 z prawej, y od 0 u góry do 1000 u dołu; x2 > x1, y2 > y1). Ramka ma ciasno obejmować cały widoczny komponent. Jeśli element jest niewidoczny lub niepewny położenia, ustaw "bbox": null.
7. "manufacturer" to producent konkretnego KOMPONENTU (np. Texas Instruments, STMicroelectronics, Espressif, Broadcom), NIGDY nazwa producenta całego urządzenia (np. Sony, Fluke, RIGOL, Seagate, Arduino). Jeśli producent komponentu nie jest znany lub widoczny na samym komponencie, ustaw null."""

_PCB_SYSTEM_PROMPT = (
    "Jesteś doświadczonym inżynierem elektronikiem pomagającym rozpoznawać komponenty na płytkach PCB "
    "z elektrośmieci w aplikacji Elektroświadomość.\n\n"
    + _COMMON_RULES
    + "\n8. Jeśli na zdjęciu nie widać żadnych komponentów (np. zdjęcie jest puste, rozmazane lub przedstawia wyłącznie spód laminatu bez elementów), zwróć pustą listę \"detections\": [] i opisz powód w \"summary\"."
    + "\n\n"
    + _JSON_SCHEMA_SPEC
)

_PCB_USER_PROMPT = (
    "Przeanalizuj zdjęcie płytki PCB. Wypisz od 3 do 6 najważniejszych, wyraźnie widocznych i różnych "
    "komponentów wartych odzysku (układy scalone, mikrokontrolery, regulatory napięcia, tranzystory mocy, "
    "transformatory, cewki, duże kondensatory elektrolityczne, przekaźniki, złącza). "
    "Nigdy nie powielaj identycznych elementów ani serii oznaczeń montażowych (jak C1, C2, C3). "
    "Wpisuj part_number i ocr_marking wyłącznie wtedy, gdy napis na obudowie elementu jest faktycznie czytelny na zdjęciu. "
    "Jeśli na płytce widać producenta lub model urządzenia, wpisz je w device_manufacturer i device_model. "
    "Zwróć wyłącznie poprawny, kompletny JSON."
)

_DEVICE_SYSTEM_PROMPT = (
    "Jesteś specjalistą od napraw i odzysku elektroniki (e-waste) w aplikacji Elektroświadomość. "
    "Pomagasz zidentyfikować całe urządzenie ze zdjęcia oraz wskazać wartościowe moduły i komponenty, "
    "które znajdują się w jego wnętrzu.\n\n"
    + _COMMON_RULES
    + "\n8. Dla każdego rozpoznanego urządzenia elektronicznego (nawet gdy obudowa jest zamknięta, np. router, "
    "multimetr, zasilacz, wzmacniacz, oscyloskop) ZAWSZE wypisz w \"detections\" od 3 do 6 typowych, najważniejszych "
    "podzespołów i komponentów wartych odzysku z jego wnętrza (z \"bbox\": null, \"part_number\": null, "
    "\"ocr_marking\": null, \"manufacturer\": null oraz \"confidence\" w zakresie 0.45–0.70). "
    "Pustą listę \"detections\": [] zwróć tylko wtedy, gdy zdjęcie nie przedstawia urządzenia elektronicznego."
    + "\n\n"
    + _JSON_SCHEMA_SPEC
)

_DEVICE_USER_PROMPT = (
    "Przeanalizuj zdjęcie urządzenia elektronicznego. Rozpoznaj producenta (device_manufacturer) "
    "i model (device_model) z obudowy lub tabliczki znamionowej; jeśli są nieczytelne, ustaw null "
    "i opisz typ urządzenia w summary. W liście detections wypisz 3–6 głównych widocznych lub typowych dla tego "
    "urządzenia podzespołów wartych odzysku (np. układ sterujący, moduł zasilania, transformator, duże kondensatory, "
    "tranzystory mocy, złącza, wyświetlacz, silnik). Elementom niewidocznym na zdjęciu ustaw "
    "\"bbox\": null, \"part_number\": null, \"ocr_marking\": null, \"manufacturer\": null i \"confidence\" 0.45–0.70. "
    "Zwróć wyłącznie poprawny, kompletny JSON."
)


def build_prompts(scan_type: ScanType) -> tuple[str, str]:
    """Zwraca parę (system_prompt, user_prompt) dopasowaną do trybu skanowania."""
    if scan_type == "pcb":
        return _PCB_SYSTEM_PROMPT, _PCB_USER_PROMPT
    if scan_type == "device":
        return _DEVICE_SYSTEM_PROMPT, _DEVICE_USER_PROMPT
    raise ValueError(f"Nieobsługiwany tryb skanowania: {scan_type}")
