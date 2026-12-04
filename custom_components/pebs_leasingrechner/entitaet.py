"""Gemeinsame Basis der Entitäten eines Leasingvertrags."""

from __future__ import annotations

from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, REPO, VERSION
from .kern import LeasingKoordinator


class LeasingEntitaet(CoordinatorEntity[LeasingKoordinator]):
    _attr_has_entity_name = True

    def __init__(self, koordinator: LeasingKoordinator, schluessel: str) -> None:
        super().__init__(koordinator)
        eintrag = koordinator.entry
        werte = koordinator.einstellungen
        fahrzeug = werte.get("fahrzeug") or "Leasingfahrzeug"
        self._attr_unique_id = f"{eintrag.entry_id}_{schluessel}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, eintrag.entry_id)},
            name=f"Leasing {fahrzeug}",
            manufacturer=werte.get("leasinggeber") or "Leasing",
            model=" · ".join(t for t in (fahrzeug, werte.get("kennzeichen")) if t),
            serial_number=werte.get("vertragsnummer") or None,
            sw_version=VERSION,
            entry_type=DeviceEntryType.SERVICE,
            configuration_url=REPO,
        )
