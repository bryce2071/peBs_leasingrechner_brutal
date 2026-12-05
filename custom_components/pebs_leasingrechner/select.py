"""Prognose-Basis: Mit welchem Fahrtempo wird bis zum Vertragsende hochgerechnet?"""

from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import LeasingConfigEntry, rechner
from .entitaet import LeasingEntitaet
from .kern import LeasingKoordinator


async def async_setup_entry(
    hass: HomeAssistant, entry: LeasingConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities([PrognoseBasis(entry.runtime_data)])


class PrognoseBasis(LeasingEntitaet, SelectEntity):
    _attr_name = "Prognose-Basis"
    _attr_icon = "mdi:chart-timeline-variant-shimmer"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, koordinator: LeasingKoordinator) -> None:
        super().__init__(koordinator, "prognose_basis")
        self._attr_options = [rechner.BASIS_NAMEN[b] for b in rechner.BASEN]

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.coordinator.basis_entity_id = self.entity_id
        if self.coordinator.data is not None:
            self.coordinator.data.setdefault("entitaeten", {})["basis"] = self.entity_id

    @property
    def current_option(self) -> str | None:
        return rechner.BASIS_NAMEN.get(self.coordinator.basis)

    async def async_select_option(self, option: str) -> None:
        for basis, name in rechner.BASIS_NAMEN.items():
            if name == option or basis == option:
                await self.coordinator.async_basis_setzen(basis)
                return
        raise ValueError(f"Unbekannte Prognose-Basis: {option}")
