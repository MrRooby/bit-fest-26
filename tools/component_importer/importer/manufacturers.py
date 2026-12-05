"""Producenci: pisownia zgodna z seedami, aliasy i biała lista domen dokumentacji."""

import re
from urllib.parse import urlsplit

# Domena producenta -> nazwa producenta w pisowni z seedów. To jednocześnie biała
# lista: `manufacturer_doc_url` przyjmujemy tylko z tych domen (i ich subdomen).
# Sklepy, dystrybutorzy i agregatory (Mouser, DigiKey, Farnell, TME, LCSC, Reichelt,
# AllDatasheet, datasheetcatalog…) celowo nie są na liście.
MANUFACTURER_DOMAINS: dict[str, str] = {
    "st.com": "STMicroelectronics",
    "ti.com": "Texas Instruments",
    "ti.com.cn": "Texas Instruments",
    "microchip.com": "Microchip",
    "atmel.com": "Microchip",
    "microsemi.com": "Microchip",
    "micrel.com": "Microchip",
    "analog.com": "Analog Devices",
    "maximintegrated.com": "Analog Devices",
    "linear.com": "Analog Devices",
    "onsemi.com": "onsemi",
    "fairchildsemi.com": "onsemi",
    "nxp.com": "NXP",
    "freescale.com": "NXP",
    "vishay.com": "Vishay",
    "infineon.com": "Infineon",
    "irf.com": "Infineon",
    "cypress.com": "Infineon",
    "nexperia.com": "Nexperia",
    "diodes.com": "Diodes Incorporated",
    "allegromicro.com": "Allegro MicroSystems",
    "littelfuse.com": "Littelfuse",
    "ixys.com": "Littelfuse",
    "silabs.com": "Silicon Labs",
    "power.com": "Power Integrations",
    "powerint.com": "Power Integrations",
    "tracopower.com": "TRACO Power",
    "xppower.com": "XP Power",
    "minicircuits.com": "Mini-Circuits",
    "recom-power.com": "RECOM",
    "murata.com": "Murata",
    "wolfspeed.com": "Wolfspeed",
    "cree.com": "Wolfspeed",
    "skyworksinc.com": "Skyworks",
    "toshiba.semicon-storage.com": "Toshiba",
    "broadcom.com": "Broadcom",
    "avagotech.com": "Broadcom",
    "kemet.com": "KEMET",
    "diotec.com": "Diotec",
    "renesas.com": "Renesas",
    "intersil.com": "Renesas",
    "idt.com": "Renesas",
    "meanwell.com": "MEAN WELL",
    "te.com": "TE Connectivity",
    "akm.com": "AKM",
    "lem.com": "LEM",
    "hlktech.com": "Hi-Link",
    "kingbright.com": "Kingbright",
    "kingbrightusa.com": "Kingbright",
    "rohm.com": "ROHM",
    "lcd-module.com": "Electronic Assembly",
    "bourns.com": "Bourns",
    "wch-ic.com": "WCH",
    "wch.cn": "WCH",
    "issi.com": "ISSI",
    "osram-os.com": "ams OSRAM",
    "ams-osram.com": "ams OSRAM",
    "ams.com": "ams OSRAM",
    "liteon.com": "Lite-On",
    "latticesemi.com": "Lattice",
    "ftdichip.com": "FTDI",
    "espressif.com": "Espressif",
    "epson.biz": "Epson",
    "xilinx.com": "AMD",
    "amd.com": "AMD",
    "sitime.com": "SiTime",
    "omron.com": "Omron",
    "pulseeng.com": "Pulse Electronics",
    "nordicsemi.com": "Nordic Semiconductor",
    "raspberrypi.com": "Raspberry Pi",
    "raspberrypi.org": "Raspberry Pi",
    "semtech.com": "Semtech",
    "melexis.com": "Melexis",
    "bosch-sensortec.com": "Bosch",
    "invensense.com": "TDK InvenSense",
    "sensirion.com": "Sensirion",
    "monolithicpower.com": "Monolithic Power Systems",
    "richtek.com": "Richtek",
    "torexsemi.com": "Torex",
    "ablic.com": "ABLIC",
    "holtek.com": "Holtek",
    "gigadevice.com": "GigaDevice",
    "winbond.com": "Winbond",
    "macronix.com": "Macronix",
    "everlight.com": "Everlight",
    "aosmd.com": "Alpha & Omega",
    "nuvoton.com": "Nuvoton",
    "wiznet.io": "WIZnet",
    "u-blox.com": "u-blox",
    "quectel.com": "Quectel",
    "hoperf.com": "HopeRF",
    "we-online.com": "Würth Elektronik",
    "coilcraft.com": "Coilcraft",
    "intel.com": "Intel",
    "qualcomm.com": "Qualcomm",
    "nvidia.com": "NVIDIA",
    "mediatek.com": "MediaTek",
    "realtek.com": "Realtek",
    "samsung.com": "Samsung",
    "semiconductor.samsung.com": "Samsung",
    "parallax.com": "Parallax",
    "sifive.com": "SiFive",
    "puyasemi.com": "Puya",
    "dialog-semiconductor.com": "Renesas",
}

# Biblioteka KiCad (prefiks) -> producent. Pierwsze pasujące wygrywa.
KICAD_LIBRARY_MANUFACTURERS: tuple[tuple[str, str], ...] = (
    ("MCU_AnalogDevices", "Analog Devices"),
    ("DSP_AnalogDevices", "Analog Devices"),
    ("MCU_Cypress", "Infineon"),
    ("MCU_Dialog", "Renesas"),
    ("MCU_Espressif", "Espressif"),
    ("MCU_Intel", "Intel"),
    ("MCU_Microchip_", "Microchip"),
    ("DSP_Microchip_", "Microchip"),
    ("CPLD_Microchip", "Microchip"),
    ("FPGA_Microsemi", "Microchip"),
    ("MCU_Nordic", "Nordic Semiconductor"),
    ("MCU_NXP_", "NXP"),
    ("CPU_NXP_", "NXP"),
    ("DSP_Freescale", "NXP"),
    ("DSP_Motorola", "NXP"),
    ("MCU_Parallax", "Parallax"),
    ("MCU_Puya", "Puya"),
    ("MCU_RaspberryPi", "Raspberry Pi"),
    ("MCU_Renesas_", "Renesas"),
    ("CPLD_Renesas", "Renesas"),
    ("MCU_SiFive", "SiFive"),
    ("MCU_SiliconLabs", "Silicon Labs"),
    ("MCU_STC", "STC"),
    ("MCU_ST_", "STMicroelectronics"),
    ("MCU_Texas", "Texas Instruments"),
    ("DSP_Texas", "Texas Instruments"),
    ("MCU_WCH_", "WCH"),
    ("CPLD_Altera", "Intel"),
    ("FPGA_Altera", "Intel"),
    ("CPLD_Xilinx", "AMD"),
    ("FPGA_Xilinx", "AMD"),
    ("FPGA_Lattice", "Lattice"),
    ("FPGA_Efinix", "Efinix"),
    ("FPGA_CologneChip", "Cologne Chip"),
)

# Aliasy nazw (np. z Wikidata albo nazwy przejętych firm) -> pisownia z seedów.
_ALIASES: dict[str, str] = {
    "atmel": "Microchip",
    "microchip technology": "Microchip",
    "national semiconductor": "Texas Instruments",
    "linear technology": "Analog Devices",
    "maxim integrated": "Analog Devices",
    "maxim integrated products": "Analog Devices",
    "fairchild semiconductor": "onsemi",
    "on semiconductor": "onsemi",
    "international rectifier": "Infineon",
    "infineon technologies": "Infineon",
    "cypress semiconductor": "Infineon",
    "freescale semiconductor": "NXP",
    "nxp semiconductors": "NXP",
    "motorola": "NXP",
    "intersil": "Renesas",
    "renesas electronics": "Renesas",
    "stmicroelectronics": "STMicroelectronics",
    "st": "STMicroelectronics",
    "ti": "Texas Instruments",
    "texas instruments": "Texas Instruments",
    "analog devices": "Analog Devices",
    "advanced micro devices": "AMD",
    "nvidia": "NVIDIA",
    "samsung electronics": "Samsung",
    "apple": "Apple",
    "intel": "Intel",
    "qualcomm": "Qualcomm",
    "broadcom": "Broadcom",
    "silicon laboratories": "Silicon Labs",
    "nordic semiconductor": "Nordic Semiconductor",
    "espressif systems": "Espressif",
    "raspberry pi ltd": "Raspberry Pi",
    "raspberry pi foundation": "Raspberry Pi",
    "toshiba": "Toshiba",
    "zilog": "Zilog",
    # Usunięcie formy prawnej skraca "Diodes Incorporated" do "Diodes"; seedy używają pełnej nazwy.
    "diodes": "Diodes Incorporated",
}

_LEGAL_SUFFIX_RE = re.compile(
    r"[,\s]+(inc\.?|incorporated|corporation|corp\.?|ltd\.?|limited|co\.?|llc|ag|gmbh|n\.v\.|s\.a\.|plc)$",
    re.IGNORECASE,
)


def normalize_manufacturer(name: str | None) -> str | None:
    if not name:
        return None
    cleaned = " ".join(name.split())
    previous = None
    while previous != cleaned:
        previous = cleaned
        cleaned = _LEGAL_SUFFIX_RE.sub("", cleaned).strip()
    if not cleaned:
        return None
    return _ALIASES.get(cleaned.lower(), cleaned)


def _host(url: str) -> str | None:
    try:
        parts = urlsplit(url)
    except ValueError:
        return None
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return None
    return parts.hostname.lower()


def manufacturer_for_url(url: str | None) -> str | None:
    """Producent, do którego należy domena linku, albo None (domena spoza białej listy)."""
    if not url:
        return None
    host = _host(url)
    if host is None:
        return None
    best: str | None = None
    best_len = -1
    for domain, manufacturer in MANUFACTURER_DOMAINS.items():
        if (host == domain or host.endswith("." + domain)) and len(domain) > best_len:
            best, best_len = manufacturer, len(domain)
    return best


def kicad_library_manufacturer(library: str) -> str | None:
    for prefix, manufacturer in KICAD_LIBRARY_MANUFACTURERS:
        if library.startswith(prefix):
            return manufacturer
    return None
