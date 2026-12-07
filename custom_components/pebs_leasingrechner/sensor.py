"""Sensoren des peBs Leasingrechners: Laufzeit, Kilometer (Soll/Ist/Prognose), Kosten, Status und Angebote."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE, UnitOfLength, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import LeasingConfigEntry
from .const import STATUS_WERTE
from .entitaet import LeasingEntitaet
from .kern import LeasingKoordinator

KM = UnitOfLength.KILOMETERS
EUR = "€"
MESSUNG = SensorStateClass.MEASUREMENT
STRECKE = SensorDeviceClass.DISTANCE


@dataclass(frozen=True, kw_only=True)
class LeasingSensorBeschreibung(SensorEntityDescription):
    wert: str
    attribute: tuple[str, ...] = ()


SENSOREN: tuple[LeasingSensorBeschreibung, ...] = (
    LeasingSensorBeschreibung(
        key="restlaufzeit", name="Restlaufzeit", wert="restlaufzeit_tage", native_unit_of_measurement=UnitOfTime.DAYS,
        device_class=SensorDeviceClass.DURATION, icon="mdi:calendar-clock", suggested_display_precision=0,
        attribute=("restlaufzeit_text", "monat_nr", "laufzeit_monate", "beginn", "ende", "ende_urspruenglich"),
    ),
    LeasingSensorBeschreibung(
        key="vertragsende", name="Vertragsende", wert="ende", device_class=SensorDeviceClass.DATE,
        icon="mdi:calendar-end", attribute=("ende_urspruenglich", "beginn"),
    ),
    LeasingSensorBeschreibung(
        key="fortschritt", name="Laufzeit-Fortschritt", wert="fortschritt", native_unit_of_measurement=PERCENTAGE,
        state_class=MESSUNG, icon="mdi:progress-clock", suggested_display_precision=1,
    ),
    LeasingSensorBeschreibung(
        key="km_stand", name="Kilometerstand", wert="km_stand", native_unit_of_measurement=KM, device_class=STRECKE,
        state_class=MESSUNG, icon="mdi:counter", suggested_display_precision=0,
        attribute=("km_quelle", "km_sensor", "km_zeit", "start_km"),
    ),
    LeasingSensorBeschreibung(
        key="gefahren", name="Gefahrene Kilometer", wert="gefahren", native_unit_of_measurement=KM, device_class=STRECKE,
        state_class=MESSUNG, icon="mdi:road-variant", suggested_display_precision=0, attribute=("start_km",),
    ),
    LeasingSensorBeschreibung(
        key="soll_heute", name="Erlaubte Kilometer bis heute", wert="soll_heute", native_unit_of_measurement=KM,
        device_class=STRECKE, state_class=MESSUNG, icon="mdi:map-marker-check-outline", suggested_display_precision=0,
        attribute=("vertrags_km_jahr",),
    ),
    LeasingSensorBeschreibung(
        key="soll_km_stand_heute", name="Erlaubter Kilometerstand heute", wert="soll_km_stand_heute",
        native_unit_of_measurement=KM, device_class=STRECKE, state_class=MESSUNG, icon="mdi:counter",
        suggested_display_precision=0,
    ),
    LeasingSensorBeschreibung(
        key="abweichung", name="Abweichung zum Soll", wert="abweichung", native_unit_of_measurement=KM,
        device_class=STRECKE, state_class=MESSUNG, icon="mdi:plus-minus-variant", suggested_display_precision=0,
        attribute=("abweichung_prozent", "status"),
    ),
    LeasingSensorBeschreibung(
        key="soll_gesamt", name="Erlaubte Kilometer gesamt", wert="soll_gesamt", native_unit_of_measurement=KM,
        device_class=STRECKE, state_class=MESSUNG, icon="mdi:map-marker-distance", suggested_display_precision=0,
        attribute=("soll_gesamt_berechnet", "soll_gesamt_bestaetigt", "freikm", "freikm_art"),
    ),
    LeasingSensorBeschreibung(
        key="soll_km_stand_ende", name="Erlaubter Kilometerstand bei Vertragsende", wert="soll_km_stand_ende",
        native_unit_of_measurement=KM, device_class=STRECKE, state_class=MESSUNG, icon="mdi:flag-checkered",
        suggested_display_precision=0, attribute=("freikm", "freikm_art"),
    ),
    LeasingSensorBeschreibung(
        key="rest_km", name="Verbleibende Kilometer", wert="rest_km", native_unit_of_measurement=KM,
        device_class=STRECKE, state_class=MESSUNG, icon="mdi:road-variant", suggested_display_precision=0,
    ),
    LeasingSensorBeschreibung(
        key="erlaubt_pro_monat", name="Ab jetzt erlaubt pro Monat", wert="erlaubt_pro_monat",
        native_unit_of_measurement="km/Monat", state_class=MESSUNG, icon="mdi:speedometer-slow",
        suggested_display_precision=0, attribute=("erlaubt_pro_tag", "erlaubt_pro_jahr", "erlaubt_pro_monat_mit_freikm"),
    ),
    LeasingSensorBeschreibung(
        key="tempo", name="Fahrleistung pro Jahr", wert="tempo_jahr", native_unit_of_measurement="km/Jahr",
        state_class=MESSUNG, icon="mdi:speedometer", suggested_display_precision=0,
        attribute=("basis_name", "tempo_monat", "tempo_tag", "tempo", "vertrags_km_jahr"),
    ),
    LeasingSensorBeschreibung(
        key="prognose_km_stand_ende", name="Prognose Kilometerstand bei Vertragsende", wert="prognose_km_stand_ende",
        native_unit_of_measurement=KM, device_class=STRECKE, state_class=MESSUNG, icon="mdi:crystal-ball",
        suggested_display_precision=0, attribute=("basis_name", "prognose_gefahren_ende"),
    ),
    LeasingSensorBeschreibung(
        key="prognose_differenz", name="Prognose Mehr- oder Minderkilometer", wert="prognose_differenz",
        native_unit_of_measurement=KM, device_class=STRECKE, state_class=MESSUNG, icon="mdi:chart-bell-curve-cumulative",
        suggested_display_precision=0, attribute=("basis_name", "freikm", "freikm_art"),
    ),
    LeasingSensorBeschreibung(
        key="prognose_abrechnung", name="Prognose Kilometer-Abrechnung", wert="prognose_abrechnung",
        native_unit_of_measurement=EUR, state_class=MESSUNG, icon="mdi:cash-clock", suggested_display_precision=2,
        attribute=("prognose_abrechnung_km", "prognose_abrechnung_art", "mehrkm_satz", "minderkm_satz", "minderkm_max", "basis_name"),
    ),
    LeasingSensorBeschreibung(
        key="abrechnung_vertragstempo", name="Abrechnung bei Vertragstempo ab heute", wert="abrechnung_vertragstempo",
        native_unit_of_measurement=EUR, state_class=MESSUNG, icon="mdi:cash-check", suggested_display_precision=2,
        attribute=("abrechnung_vertragstempo_km", "vertrags_km_jahr"),
    ),
    LeasingSensorBeschreibung(
        key="rate_aktuell", name="Aktuelle Monatsrate", wert="rate_aktuell", native_unit_of_measurement=EUR,
        state_class=MESSUNG, icon="mdi:cash-sync", suggested_display_precision=2,
    ),
    LeasingSensorBeschreibung(
        key="bezahlt", name="Bisher bezahlt", wert="bezahlt", native_unit_of_measurement=EUR, state_class=MESSUNG,
        icon="mdi:cash-check", suggested_display_precision=2, attribute=("sonderzahlung", "nebenkosten", "kosten_pro_km_bisher"),
    ),
    LeasingSensorBeschreibung(
        key="konto_bezahlt", name="Bezahlt laut Konto", wert="konto_bezahlt", native_unit_of_measurement=EUR,
        state_class=MESSUNG, icon="mdi:bank-check", suggested_display_precision=2,
        attribute=("konto_differenz", "konto_auffaellig", "konto_stand"),
    ),
    LeasingSensorBeschreibung(
        key="offen", name="Noch zu zahlen", wert="offen", native_unit_of_measurement=EUR, state_class=MESSUNG,
        icon="mdi:cash-minus", suggested_display_precision=2, attribute=("raten_gesamt",),
    ),
    LeasingSensorBeschreibung(
        key="gesamtkosten", name="Gesamtkosten Prognose", wert="gesamtkosten", native_unit_of_measurement=EUR,
        state_class=MESSUNG, icon="mdi:cash-multiple", suggested_display_precision=2,
        attribute=("raten_gesamt", "sonderzahlung", "nebenkosten", "einmal_gesamt", "prognose_abrechnung", "kosten_pro_monat"),
    ),
    LeasingSensorBeschreibung(
        key="kosten_pro_km", name="Kosten pro Kilometer Prognose", wert="kosten_pro_km", native_unit_of_measurement="€/km",
        state_class=MESSUNG, icon="mdi:cash-marker", suggested_display_precision=3, attribute=("kosten_pro_km_bisher",),
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: LeasingConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    koordinator = entry.runtime_data
    entitaeten: list[SensorEntity] = [LeasingSensor(koordinator, b) for b in SENSOREN]
    entitaeten.append(LeasingStatus(koordinator))
    angebote = (koordinator.data or {}).get("angebote") or []
    entitaeten.extend(AngebotSensor(koordinator, a["id"], a["titel"]) for a in angebote)
    _alte_angebote_entfernen(hass, entry, {f"{entry.entry_id}_angebot_{a['id']}" for a in angebote})
    async_add_entities(entitaeten)


def _alte_angebote_entfernen(hass: HomeAssistant, entry: LeasingConfigEntry, behalten: set[str]) -> None:
    registry = er.async_get(hass)
    for eintrag in er.async_entries_for_config_entry(registry, entry.entry_id):
        if eintrag.domain == "sensor" and eintrag.unique_id.startswith(f"{entry.entry_id}_angebot_") and eintrag.unique_id not in behalten:
            registry.async_remove(eintrag.entity_id)


class LeasingSensor(LeasingEntitaet, SensorEntity):
    entity_description: LeasingSensorBeschreibung

    def __init__(self, koordinator: LeasingKoordinator, beschreibung: LeasingSensorBeschreibung) -> None:
        super().__init__(koordinator, beschreibung.key)
        self.entity_description = beschreibung

    @property
    def native_value(self) -> Any:
        wert = (self.coordinator.data or {}).get(self.entity_description.wert)
        if wert is None:
            return None
        if self.entity_description.device_class == SensorDeviceClass.DATE:
            return date.fromisoformat(wert)
        return wert

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        daten = self.coordinator.data or {}
        if not self.entity_description.attribute:
            return None
        return {k: daten.get(k) for k in self.entity_description.attribute}


class LeasingStatus(LeasingEntitaet, SensorEntity):
    """Status mit Empfehlung; die Karte liest ihre Daten aus dem (nicht aufgezeichneten) Attribut ``daten``."""

    _attr_translation_key = "status"
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = STATUS_WERTE
    _attr_icon = "mdi:car-clock"
    _unrecorded_attributes = frozenset({"daten", "empfehlung"})

    def __init__(self, koordinator: LeasingKoordinator) -> None:
        super().__init__(koordinator, "status")

    @property
    def native_value(self) -> str | None:
        return (self.coordinator.data or {}).get("status")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        daten = self.coordinator.data or {}
        return {
            "empfehlung": daten.get("empfehlung"),
            "fahrzeug": daten.get("fahrzeug"),
            "kennzeichen": daten.get("kennzeichen"),
            "abweichung": daten.get("abweichung"),
            "prognose_abrechnung": daten.get("prognose_abrechnung"),
            "daten": daten,
        }


class AngebotSensor(LeasingEntitaet, SensorEntity):
    """Ein eingetragenes Angebot: Ersparnis pro Monat (positiv = Angebot günstiger), Vergleich als Attribute."""

    _attr_native_unit_of_measurement = "€/Monat"
    _attr_icon = "mdi:scale-balance"
    _attr_suggested_display_precision = 2
    _unrecorded_attributes = frozenset({"ohne", "mit", "aenderung", "fazit"})

    def __init__(self, koordinator: LeasingKoordinator, angebot_id: str, titel: str) -> None:
        super().__init__(koordinator, f"angebot_{angebot_id}")
        self._angebot_id = angebot_id
        self._attr_name = f"Angebot {titel}"

    @property
    def _angebot(self) -> dict[str, Any] | None:
        for angebot in (self.coordinator.data or {}).get("angebote") or []:
            if angebot.get("id") == self._angebot_id:
                return angebot
        return None

    @property
    def available(self) -> bool:
        return super().available and self._angebot is not None

    @property
    def native_value(self) -> float | None:
        angebot = self._angebot
        return angebot.get("ersparnis_pro_monat") if angebot else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        angebot = self._angebot
        if not angebot:
            return None
        return {k: angebot.get(k) for k in ("datum", "fazit", "ersparnis_gesamt", "gleiche_laufzeit", "ohne", "mit", "aenderung")}
