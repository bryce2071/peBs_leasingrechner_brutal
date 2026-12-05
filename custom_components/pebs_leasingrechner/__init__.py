"""peBs Leasingrechner – Restlaufzeit, erlaubter Kilometerstand, Prognose und Kosten eines Leasingvertrags.

Aufbau
- Je Leasingvertrag ein Eintrag (wiederverwendbar fürs nächste Leasing: einfach einen weiteren Eintrag anlegen).
- Vertragsänderungen (neue Rate, neue km/Jahr ab Datum oder rückwirkend, neues Vertragsende, km-Pakete, neue
  Mehr-/Minderkilometer-Sätze, Einmalzahlungen, bestätigte Gesamtlaufleistung) und Angebote zum Gegenrechnen
  über „Konfigurieren“.
- Tachostand aus einem Sensor (z. B. ``sensor.mg_zs_ev_mileage``) oder von Hand; Verlauf aus der Langzeitstatistik.
- Sensoren je Vertrag, ``binary_sensor`` „Nachzahlung droht“, ``select`` Prognose-Basis, ``number`` Kilometerstand.
- Dienste ``pebs_leasingrechner.km_stand_setzen``, ``angebot_pruefen`` und ``neu_berechnen``.
- Karte ``custom:pebs-leasingrechner-karte`` (wird automatisch geladen).
"""

from __future__ import annotations

import hashlib
import uuid
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.const import Platform
from homeassistant.core import (
    HomeAssistant,
    ServiceCall,
    ServiceResponse,
    SupportsResponse,
)
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import rechner
from .const import (
    A_DATUM,
    A_EINMAL,
    A_ENDE,
    A_KM_GESAMT,
    A_KM_JAHR,
    A_KM_RUECKWIRKEND,
    A_KM_ZUSATZ,
    A_MEHRKM,
    A_MINDERKM,
    A_RATE,
    A_TITEL,
    DIENST_ANGEBOT,
    DIENST_KM,
    DIENST_NEU,
    DOMAIN,
    FELD_EINTRAG,
    KARTEN_DATEIEN,
    NAME,
    STATIC_URL,
)
from .kern import LeasingKoordinator

PLATFORMS = [Platform.SENSOR, Platform.BINARY_SENSOR, Platform.SELECT, Platform.NUMBER]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type LeasingConfigEntry = ConfigEntry[LeasingKoordinator]

_ZAHL = vol.Coerce(float)
SCHEMA_KM = vol.Schema(
    {
        vol.Optional(FELD_EINTRAG): cv.string,
        vol.Required("km"): vol.All(_ZAHL, vol.Range(min=0, max=5_000_000)),
    }
)
SCHEMA_NEU = vol.Schema({vol.Optional(FELD_EINTRAG): cv.string})
SCHEMA_ANGEBOT = vol.Schema(
    {
        vol.Optional(FELD_EINTRAG): cv.string,
        vol.Optional(A_TITEL, default="Angebot"): cv.string,
        vol.Required(A_DATUM): cv.date,
        vol.Optional(A_RATE): _ZAHL,
        vol.Optional(A_KM_JAHR): _ZAHL,
        vol.Optional(A_KM_RUECKWIRKEND, default=False): cv.boolean,
        vol.Optional(A_ENDE): cv.date,
        vol.Optional(A_KM_GESAMT): _ZAHL,
        vol.Optional(A_KM_ZUSATZ): _ZAHL,
        vol.Optional(A_MEHRKM): _ZAHL,
        vol.Optional(A_MINDERKM): _ZAHL,
        vol.Optional(A_EINMAL): _ZAHL,
    }
)


def _koordinator(hass: HomeAssistant, eintrag_id: str | None) -> LeasingKoordinator:
    geladen = [e for e in hass.config_entries.async_entries(DOMAIN) if e.state is ConfigEntryState.LOADED]
    if eintrag_id:
        for eintrag in geladen:
            if eintrag.entry_id == eintrag_id:
                return eintrag.runtime_data
        raise ServiceValidationError(f"{NAME}: Leasingvertrag {eintrag_id} ist nicht eingerichtet oder nicht geladen.")
    if len(geladen) == 1:
        return geladen[0].runtime_data
    if not geladen:
        raise ServiceValidationError(f"{NAME} ist nicht eingerichtet oder noch nicht geladen.")
    raise ServiceValidationError(f"{NAME}: Es gibt mehrere Leasingverträge – bitte den Vertrag (eintrag) angeben.")


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Dienste einmalig anmelden (sie greifen auf den gewählten oder einzigen geladenen Vertrag zu)."""

    async def _km_setzen(call: ServiceCall) -> None:
        await _koordinator(hass, call.data.get(FELD_EINTRAG)).async_km_setzen(call.data["km"])

    async def _neu_berechnen(call: ServiceCall) -> ServiceResponse:
        koordinator = _koordinator(hass, call.data.get(FELD_EINTRAG))
        await koordinator.async_statistik_laden()
        await koordinator.async_refresh()
        daten = koordinator.data or {}
        return {"status": daten.get("status"), "empfehlung": daten.get("empfehlung")}

    async def _angebot_pruefen(call: ServiceCall) -> ServiceResponse:
        koordinator = _koordinator(hass, call.data.get(FELD_EINTRAG))
        werte = {k: w for k, w in call.data.items() if k != FELD_EINTRAG}
        if not any(werte.get(k) not in (None, "") for k in (A_RATE, A_KM_JAHR, A_ENDE, A_KM_GESAMT, A_KM_ZUSATZ, A_MEHRKM, A_MINDERKM, A_EINMAL)):
            raise ServiceValidationError("Das Angebot ändert nichts – bitte mindestens Rate, km/Jahr, Vertragsende oder Ähnliches angeben.")
        werte["id"] = f"pruefung_{uuid.uuid4().hex[:6]}"
        werte["status"] = rechner.STATUS_ANGEBOT
        angebot = rechner.aenderung_aus_dict(werte)
        return koordinator.angebot_pruefen(angebot)

    hass.services.async_register(DOMAIN, DIENST_KM, _km_setzen, schema=SCHEMA_KM)
    hass.services.async_register(
        DOMAIN, DIENST_NEU, _neu_berechnen, schema=SCHEMA_NEU, supports_response=SupportsResponse.OPTIONAL
    )
    hass.services.async_register(
        DOMAIN, DIENST_ANGEBOT, _angebot_pruefen, schema=SCHEMA_ANGEBOT, supports_response=SupportsResponse.ONLY
    )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: LeasingConfigEntry) -> bool:
    koordinator = LeasingKoordinator(hass, entry)
    entry.runtime_data = koordinator
    await koordinator.async_laden()
    entry.async_on_unload(koordinator.async_stop)
    await koordinator.async_start()
    await koordinator.async_config_entry_first_refresh()
    await _karte_anmelden(hass)
    entry.async_on_unload(lambda: _karte_abmelden(hass))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_optionen_geaendert))
    return True


async def async_unload_entry(hass: HomeAssistant, entry: LeasingConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def _optionen_geaendert(hass: HomeAssistant, entry: LeasingConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


def _pruefsumme(datei: Path) -> str:
    return hashlib.sha1(datei.read_bytes()).hexdigest()[:10]


async def _karte_anmelden(hass: HomeAssistant) -> None:
    """Karten ausliefern und auf allen Dashboards laden (Adressen mit Prüfsumme gegen alte Caches)."""
    merker: dict[str, Any] = hass.data.setdefault(DOMAIN, {})
    ordner = Path(__file__).parent / "frontend"
    if not merker.get("statisch"):
        await hass.http.async_register_static_paths([StaticPathConfig(STATIC_URL, str(ordner), True)])
        merker["statisch"] = True
    if not merker.get("karten"):
        urls = []
        for datei in KARTEN_DATEIEN:
            stempel = await hass.async_add_executor_job(_pruefsumme, ordner / datei)
            url = f"{STATIC_URL}/{datei}?v={stempel}"
            frontend.add_extra_js_url(hass, url)
            urls.append(url)
        merker["karten"] = urls
    merker["nutzer"] = merker.get("nutzer", 0) + 1


def _karte_abmelden(hass: HomeAssistant) -> None:
    merker: dict[str, Any] = hass.data.setdefault(DOMAIN, {})
    merker["nutzer"] = max(merker.get("nutzer", 1) - 1, 0)
    if merker["nutzer"] == 0:
        for url in merker.pop("karten", []):
            frontend.remove_extra_js_url(hass, url)
