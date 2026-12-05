"""„Nachzahlung droht“: an, wenn die Prognose zum Vertragsende eine Kilometer-Nachzahlung ergibt."""

from __future__ import annotations

from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import LeasingConfigEntry
from .entitaet import LeasingEntitaet
from .kern import LeasingKoordinator


async def async_setup_entry(
    hass: HomeAssistant, entry: LeasingConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities([NachzahlungDroht(entry.runtime_data)])


class NachzahlungDroht(LeasingEntitaet, BinarySensorEntity):
    _attr_name = "Nachzahlung droht"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM
    _attr_icon = "mdi:cash-alert"

    def __init__(self, koordinator: LeasingKoordinator) -> None:
        super().__init__(koordinator, "nachzahlung_droht")

    @property
    def is_on(self) -> bool | None:
        betrag = (self.coordinator.data or {}).get("prognose_abrechnung")
        return None if betrag is None else betrag > 0

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        daten = self.coordinator.data or {}
        return {
            "betrag": daten.get("prognose_abrechnung"),
            "kilometer": daten.get("prognose_abrechnung_km"),
            "basis": daten.get("basis_name"),
            "erlaubt_pro_monat_mit_freikm": daten.get("erlaubt_pro_monat_mit_freikm"),
        }
