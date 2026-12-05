"""Testy adaptera `IndexedCatalogLookup` oraz spięcia wspólnego `KnowledgeIndex` z VLM i `main.py`."""

from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.core.knowledge_index import KnowledgeIndex, KnowledgeIndexSettings
from app.main import create_app
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.indexed_knowledge import IndexedKnowledgeLookup
from app.modules.identification.catalog import (
    ComponentMatch,
    DeviceMatch,
    KnownDeviceComponent,
)
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.indexed_catalog import IndexedCatalogLookup
from app.modules.identification.schemas import ScanType, VLMScanResult


class _EmptySource:
    async def fetch_rows(
        self, table: str, since: datetime | None = None
    ) -> list[dict[str, Any]]:
        return []


class _FakeByIdBackend:
    def __init__(
        self,
        *,
        components: dict[int, ComponentMatch],
        devices: dict[int, DeviceMatch],
    ) -> None:
        self.components = components
        self.devices = devices
        self.fallback_component_calls: list[tuple[str, str | None]] = []
        self.fallback_device_calls: list[tuple[str | None, str | None]] = []
        self.by_id_component_calls: list[int] = []
        self.by_id_device_calls: list[int] = []
        self.closed = False

    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None:
        self.fallback_component_calls.append((part_number, manufacturer))
        return None

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        self.fallback_device_calls.append((manufacturer, model))
        return None

    async def get_component_by_id(self, component_id: int) -> ComponentMatch | None:
        self.by_id_component_calls.append(component_id)
        return self.components.get(component_id)

    async def get_device_by_id(self, device_id: int) -> DeviceMatch | None:
        self.by_id_device_calls.append(device_id)
        return self.devices.get(device_id)

    async def aclose(self) -> None:
        self.closed = True


class _StubVLMProvider:
    async def analyze_image(self, image_bytes: bytes, scan_type: ScanType) -> VLMScanResult:
        return VLMScanResult(summary="ok")

    async def aclose(self) -> None:
        return None


def _make_index(tmp_path: Path) -> KnowledgeIndex:
    settings = KnowledgeIndexSettings(
        _env_file=None,
        rag_enabled=False,
        rag_index_path=str(tmp_path / "index.npz"),
    )
    return KnowledgeIndex(settings, _EmptySource(), embedder=None)


async def test_indexed_catalog_degrades_before_ready_and_uses_layer_a_when_ready(
    tmp_path: Path,
) -> None:
    index = _make_index(tmp_path)
    comp_avr = ComponentMatch(id=1, part_number="ATmega328P", name="MCU AVR")
    comp_reg = ComponentMatch(id=2, part_number="LM7812", name="Stabilizator 12V")
    comp_usb = ComponentMatch(id=3, part_number="ATmega16U2", name="USB-UART")
    dev_uno = DeviceMatch(
        id=10,
        manufacturer="Arduino",
        model="UNO R3",
        known_components=[
            KnownDeviceComponent(component_id=1, part_number="ATmega328P", name="MCU AVR"),
            KnownDeviceComponent(component_id=3, part_number="ATmega16U2", name="USB-UART"),
        ],
    )
    backend = _FakeByIdBackend(
        components={1: comp_avr, 2: comp_reg, 3: comp_usb},
        devices={10: dev_uno},
    )
    adapter = IndexedCatalogLookup(backend, index)

    # Przed załadowaniem Warstwy A deleguje do bazowego katalogu.
    assert await adapter.find_component("ATMEGA328P-PU") is None
    assert await adapter.find_device("Arduino", "UNO R3") is None
    assert await adapter.find_devices_by_components([1, 3]) == []
    assert backend.fallback_component_calls == [("ATMEGA328P-PU", None)]
    assert backend.fallback_device_calls == [("Arduino", "UNO R3")]

    # Po załadowaniu Warstwy A dopasowuje po sufiksie, urządzeniu i Reverse BOM.
    index.symbolic.upsert_component(1, "ATmega328P", manufacturer="Microchip")
    index.symbolic.upsert_component(2, "LM7812", manufacturer="ST")
    index.symbolic.upsert_component(3, "ATmega16U2", manufacturer="Microchip")
    index.symbolic.upsert_device(10, "Arduino", "UNO R3")
    index.symbolic.set_device_bom(10, {1: 1, 3: 1})
    index._symbolic_ready = True

    matched_comp = await adapter.find_component("ATMEGA328P-PU")
    assert matched_comp is not None
    assert matched_comp.id == 1
    assert backend.by_id_component_calls == [1]

    # Brak mylenia rdzenia LM7805 vs LM7812.
    assert await adapter.find_component("LM7805") is None

    matched_dev = await adapter.find_device("Arduino", "UNO R3")
    assert matched_dev is not None
    assert matched_dev.id == 10

    rev_devs = await adapter.find_devices_by_components([1, 3])
    assert [d.id for d in rev_devs] == [10]

    # Kandydaci OCR (O<->0, Damerau<=1) i statystyka kategorii urządzeń.
    index.symbolic.upsert_component(4, "2068BD", manufacturer="JRC")
    backend.components[4] = ComponentMatch(id=4, part_number="2068BD", name="OpAmp")
    cands = await adapter.find_component_candidates("20688D")
    assert [c.part_number for c in cands] == ["2068BD"]

    index.symbolic.upsert_device(10, "Arduino", "UNO R3", category="płytka rozwojowa")
    cat_comps = await adapter.find_category_components("płytka rozwojowa")
    assert {kc.part_number for kc in cat_comps} == {"ATmega328P", "ATmega16U2"}

    # Zamknięcie adaptera zamyka tylko bazę, nie współdzielony indeks.
    index_closed = False

    async def _track_close() -> None:
        nonlocal index_closed
        index_closed = True

    index.aclose = _track_close  # type: ignore[method-assign]
    await adapter.aclose()
    assert backend.closed is True
    assert index_closed is False


def test_create_app_shares_injected_knowledge_index_across_assistant_and_vlm(
    tmp_path: Path,
) -> None:
    shared_index = _make_index(tmp_path)
    close_calls = 0

    async def _track_close() -> None:
        nonlocal close_calls
        close_calls += 1

    shared_index.aclose = _track_close  # type: ignore[method-assign]

    app = create_app(
        settings=IdentificationSettings(
            _env_file=None,
            identification_enabled=True,
            database_url="mysql://user:pass@localhost/elektro",
        ),
        provider=_StubVLMProvider(),
        assistant_settings=AssistantSettings(
            _env_file=None,
            assistant_enabled=True,
            database_url="mysql://user:pass@localhost/elektro",
        ),
        knowledge_index=shared_index,
    )

    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
        assert isinstance(app.state.identification_catalog, IndexedCatalogLookup)
        assert isinstance(app.state.assistant_knowledge, IndexedKnowledgeLookup)
        assert app.state.identification_catalog._index is shared_index
        assert app.state.identification_owns_knowledge_index is False
        assert app.state.assistant_owns_knowledge_index is False

    # Wstrzyknięty z zewnątrz indeks nie jest zamykany przez żaden moduł.
    assert close_calls == 0
