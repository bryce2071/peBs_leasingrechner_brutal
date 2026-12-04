"""Kilometerstand von Hand setzen – für Fahrzeuge ohne Sensor oder zum Korrigieren eines falschen Werts."""

from __future__ import annotations

from homeassistant.components.number import NumberDeviceClass, NumberEntity, NumberMode
from homeassistant.const import EntityCategory, UnitOfLength
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import LeasingConfigEntry
from .entitaet import LeasingEntitaet
from .kern import LeasingKoordinator


async def async_setup_entry(
    hass: HomeAssistant, entry: LeasingConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities([KilometerstandManuell(entry.runtime_data)])


class KilometerstandManuell(LeasingEntitaet, NumberEntity):
    _attr_name = "Kilometerstand eintragen"
    _attr_icon = "mdi:counter"
    _attr_entity_category = EntityCategory.CONFIG
    _attr_mode = NumberMode.BOX
    _attr_device_class = NumberDeviceClass.DISTANCE
    _attr_native_unit_of_measurement = UnitOfLength.KILOMETERS
    _attr_native_min_value = 0
    _attr_native_max_value = 5_000_000
    _attr_native_step = 1

    def __init__(self, koordinator: LeasingKoordinator) -> None:
        super().__init__(koordinator, "km_manuell")

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.coordinator.km_entity_id = self.entity_id
        if self.coordinator.data is not None:
            self.coordinator.data.setdefault("entitaeten", {})["km_manuell"] = self.entity_id

    @property
    def native_value(self) -> float | None:
        return round(self.coordinator.km) if self.coordinator.km is not None else None

    async def async_set_native_value(self, value: float) -> None:
        await self.coordinator.async_km_setzen(value)
