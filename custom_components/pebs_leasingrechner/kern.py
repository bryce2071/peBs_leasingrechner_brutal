"""Koordinator: liest den Tachostand, holt den Verlauf aus der Langzeitstatistik und rechnet alles neu."""

from __future__ import annotations

import logging
from datetime import date, datetime, time, timedelta
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EVENT_SERVICE_REGISTERED, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import (
    CALLBACK_TYPE,
    Event,
    EventStateChangedData,
    HomeAssistant,
    State,
    callback,
)
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_change,
)
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util

from . import rechner
from .const import (
    ABLESUNGEN_MAX_TAGE,
    AKTUALISIERUNG_MINUTEN,
    CONF_KM_SENSOR,
    DOMAIN,
    KONTO_ALTER_MINUTEN,
    KONTO_DIENST,
    KONTO_DOMAIN,
    KONTO_EREIGNIS,
    SPEICHER_VERSION,
    STATISTIK_ALTER_MINUTEN,
)

_LOGGER = logging.getLogger(__name__)

_MEILE_KM = 1.609344


class LeasingKoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Ein Leasingvertrag: Tachostand, Verlauf, Prognose-Basis und das Rechenergebnis."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=f"{DOMAIN}_{entry.entry_id}",
            update_interval=timedelta(minutes=AKTUALISIERUNG_MINUTEN),
        )
        self.entry = entry
        self._store: Store[dict[str, Any]] = Store(hass, SPEICHER_VERSION, f"{DOMAIN}.{entry.entry_id}")
        self._ablesungen: dict[date, float] = {}
        self._statistik: dict[date, float] = {}
        self._statistik_zeit: datetime | None = None
        self.km: float | None = None
        self.km_zeit: datetime | None = None
        self.km_quelle: str | None = None
        self.basis: str = rechner.STANDARD_BASIS
        self.basis_entity_id: str | None = None
        self.km_entity_id: str | None = None
        self._abmelden: list[CALLBACK_TYPE] = []
        # Abbuchungen des Leasinggebers aus „peBs Kontoauszüge“ (None = Integration nicht vorhanden)
        self._konto: dict[str, Any] | None = None
        self._konto_zeit: datetime | None = None
        self._konto_wiederholen: CALLBACK_TYPE | None = None

    # ------------------------------------------------------------------------------------------------- Einstellungen

    @property
    def einstellungen(self) -> dict[str, Any]:
        """Daten der Einrichtung, überschrieben von den Optionen (leere Optionsfelder = entfernt)."""
        werte = dict(self.entry.data)
        werte.update(self.entry.options)
        return werte

    def vertrag(self) -> rechner.Vertrag:
        return rechner.vertrag_aus_einstellungen(self.einstellungen)

    @property
    def km_sensor(self) -> str | None:
        return self.einstellungen.get(CONF_KM_SENSOR) or None

    # ------------------------------------------------------------------------------------------------ Start / Stopp

    async def async_laden(self) -> None:
        daten = await self._store.async_load() or {}
        try:
            self.km = float(daten["km"]) if daten.get("km") is not None else None
        except (TypeError, ValueError):
            self.km = None
        self.km_zeit = dt_util.parse_datetime(daten["km_zeit"]) if daten.get("km_zeit") else None
        self.km_quelle = daten.get("km_quelle")
        if daten.get("basis") in rechner.BASEN:
            self.basis = daten["basis"]
        for tag, wert in (daten.get("ablesungen") or {}).items():
            try:
                self._ablesungen[date.fromisoformat(tag)] = float(wert)
            except (TypeError, ValueError):
                continue

    async def async_start(self) -> None:
        if sensor := self.km_sensor:
            self._abmelden.append(async_track_state_change_event(self.hass, [sensor], self._km_ereignis))
            self._km_uebernehmen(self.hass.states.get(sensor))
        self._abmelden.append(async_track_time_change(self.hass, self._tageswechsel, hour=0, minute=0, second=15))
        self._abmelden.append(self.hass.bus.async_listen(KONTO_EREIGNIS, self._konto_import))
        self._abmelden.append(
            self.hass.bus.async_listen(EVENT_SERVICE_REGISTERED, self._konto_import, event_filter=self._konto_dienst_neu)
        )

    async def async_stop(self) -> None:
        while self._abmelden:
            self._abmelden.pop()()
        if self._konto_wiederholen:
            self._konto_wiederholen()
            self._konto_wiederholen = None
        await self._store.async_save(self._speicherdaten())

    # ------------------------------------------------------------------------------------------------- Speicher

    def _speicherdaten(self) -> dict[str, Any]:
        grenze = dt_util.now().date() - timedelta(days=ABLESUNGEN_MAX_TAGE)
        return {
            "km": self.km,
            "km_zeit": self.km_zeit.isoformat() if self.km_zeit else None,
            "km_quelle": self.km_quelle,
            "basis": self.basis,
            "ablesungen": {t.isoformat(): w for t, w in sorted(self._ablesungen.items()) if t >= grenze},
        }

    @callback
    def _speichern(self) -> None:
        self._store.async_delay_save(self._speicherdaten, 15)

    # ------------------------------------------------------------------------------------------------- Tachostand

    @callback
    def _km_ereignis(self, event: Event[EventStateChangedData]) -> None:
        if self._km_uebernehmen(event.data.get("new_state")):
            self._neu_rechnen()

    @callback
    def _km_uebernehmen(self, state: State | None) -> bool:
        """Neuen Tachostand übernehmen, wenn er plausibel ist (läuft nicht rückwärts, keine unmöglichen Sprünge)."""
        if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN, "", None):
            return False
        try:
            wert = float(state.state)
        except (TypeError, ValueError):
            return False
        einheit = str(state.attributes.get("unit_of_measurement") or "").lower()
        if einheit in ("mi", "mile", "miles"):
            wert *= _MEILE_KM
        elif einheit == "m":
            wert /= 1000
        if wert <= 0:
            return False
        jetzt = dt_util.now()
        if self.km is not None:
            if wert < self.km - 0.5:
                _LOGGER.debug("Tachostand %s kleiner als bekannt (%s) – ignoriert", wert, self.km)
                return False
            tage = max((jetzt - (self.km_zeit or jetzt)).total_seconds() / 86400, 0.0) + 1
            if wert - self.km > rechner.MAX_KM_PRO_TAG * tage:
                _LOGGER.warning("Tachostand %s springt unplausibel weit (bisher %s) – ignoriert", wert, self.km)
                return False
            if abs(wert - self.km) < 0.05:
                return False
        self._stand_setzen(wert, jetzt, "sensor")
        return True

    @callback
    def _stand_setzen(self, wert: float, zeit: datetime, quelle: str) -> None:
        self.km = wert
        self.km_zeit = zeit
        self.km_quelle = quelle
        tag = dt_util.as_local(zeit).date()
        if quelle == "manuell" or wert > self._ablesungen.get(tag, 0.0):
            self._ablesungen[tag] = wert
        self._speichern()

    async def async_km_setzen(self, wert: float) -> None:
        """Tachostand von Hand setzen (Zahl-Entität oder Dienst) – überschreibt auch einen zu hohen Wert."""
        self._stand_setzen(float(wert), dt_util.now(), "manuell")
        self._neu_rechnen()

    async def async_basis_setzen(self, basis: str) -> None:
        if basis not in rechner.BASEN:
            raise ValueError(f"Unbekannte Prognose-Basis: {basis}")
        self.basis = basis
        self._speichern()
        self._neu_rechnen()

    # ------------------------------------------------------------------------------------------------- Verlauf

    def _statistik_veraltet(self) -> bool:
        if self._statistik_zeit is None:
            return True
        return dt_util.now() - self._statistik_zeit > timedelta(minutes=STATISTIK_ALTER_MINUTEN)

    async def async_statistik_laden(self) -> None:
        """Tachostand je Tag aus der Langzeitstatistik des Sensors (seit Vertragsbeginn)."""
        self._statistik_zeit = dt_util.now()
        sensor = self.km_sensor
        if not sensor or "recorder" not in self.hass.config.components:
            self._statistik = {}
            return
        try:
            from homeassistant.components.recorder import get_instance
            from homeassistant.components.recorder.statistics import (
                statistics_during_period,
            )
        except ImportError:
            return
        try:
            beginn = self.vertrag().beginn - timedelta(days=2)
        except ValueError:
            return
        start = dt_util.as_utc(datetime.combine(beginn, time.min, tzinfo=dt_util.get_default_time_zone()))
        try:
            rohdaten = await get_instance(self.hass).async_add_executor_job(
                statistics_during_period, self.hass, start, None, {sensor}, "day", None, {"state"}
            )
        except Exception as err:  # noqa: BLE001 – Statistik ist nur eine Ergänzung
            _LOGGER.debug("Langzeitstatistik für %s nicht lesbar: %s", sensor, err)
            return
        werte: dict[date, float] = {}
        for zeile in rohdaten.get(sensor, []):
            stand = zeile.get("state")
            beginn_zeile = zeile.get("start")
            if stand is None or beginn_zeile is None:
                continue
            if isinstance(beginn_zeile, datetime):
                tag = dt_util.as_local(beginn_zeile).date()
            else:
                tag = dt_util.as_local(dt_util.utc_from_timestamp(float(beginn_zeile))).date()
            werte[tag] = float(stand)
        self._statistik = werte

    def verlauf(self) -> dict[date, float]:
        roh = dict(self._statistik)
        for tag, wert in self._ablesungen.items():
            roh[tag] = max(wert, roh.get(tag, 0.0))
        if self.km is not None and self.km_zeit is not None:
            heute = dt_util.as_local(self.km_zeit).date()
            roh[heute] = max(self.km, roh.get(heute, 0.0))
        return rechner.verlauf_bereinigen(roh)

    # ------------------------------------------------------------------------------------------------- Konto

    @callback
    def _konto_import(self, _event: Event) -> None:
        """Neuer Kontoauszug importiert: Abbuchungen gleich neu holen."""
        self._konto_zeit = None
        self.hass.async_create_task(self.async_request_refresh())

    @callback
    def _konto_nochmal(self, _jetzt: datetime) -> None:
        self._konto_wiederholen = None
        self.hass.async_create_task(self.async_request_refresh())

    @callback
    def _konto_dienst_neu(self, event_data: dict[str, Any]) -> bool:
        return event_data.get("domain") == KONTO_DOMAIN and event_data.get("service") == KONTO_DIENST

    def _konto_veraltet(self) -> bool:
        if self._konto_zeit is None:
            return True
        return dt_util.now() - self._konto_zeit > timedelta(minutes=KONTO_ALTER_MINUTEN)

    async def async_konto_laden(self) -> None:
        """Abbuchungen und Gutschriften des Leasinggebers über den Dienst von „peBs Kontoauszüge“ holen."""
        if not self.hass.services.has_service(KONTO_DOMAIN, KONTO_DIENST):
            self._konto = None
            self._konto_zeit = None  # beim nächsten Durchlauf wieder versuchen (Kontoauszüge startet evtl. später)
            return
        self._konto_zeit = dt_util.now()
        try:
            v = self.vertrag()
        except ValueError:
            return
        wort = rechner.konto_suchwort(v.leasinggeber)
        if not wort:
            self._konto = {"fehler": "Für den Abgleich mit dem Konto fehlt der Name des Leasinggebers in den Vertragsdaten."}
            return
        von = (v.beginn - timedelta(days=45)).isoformat()
        buchungen: list[dict[str, Any]] = []
        try:
            kennzahlen = await self.hass.services.async_call(
                KONTO_DOMAIN, "daten", {"teile": ["kennzahlen"]}, blocking=True, return_response=True
            )
            for seite in range(1, 6):
                antwort = await self.hass.services.async_call(
                    KONTO_DOMAIN,
                    KONTO_DIENST,
                    {"suche": wort, "von": von, "pro_seite": 1000, "seite": seite, "umbuchungen": False},
                    blocking=True,
                    return_response=True,
                )
                antwort = antwort or {}
                buchungen += [b for b in antwort.get("buchungen") or [] if rechner.konto_passt(b.get("gegenpartei"), wort)]
                if seite >= (antwort.get("seiten") or 1):
                    break
        except (HomeAssistantError, ValueError, TypeError) as err:
            # z. B. direkt nach dem Start, solange „peBs Kontoauszüge“ seine Daten noch lädt: in 2 Minuten nochmal
            _LOGGER.debug("Kontoauszüge nicht lesbar: %s", err)
            self._konto = {"fehler": f"Die Kontoauszüge ließen sich gerade nicht lesen ({err})."}
            self._konto_zeit = None
            if self._konto_wiederholen is None:
                self._konto_wiederholen = async_call_later(self.hass, 120, self._konto_nochmal)
            return
        k = (kennzahlen or {}).get("kennzahlen") or {}
        self._konto = {"buchungen": buchungen, "von": k.get("von"), "bis": k.get("stand") or k.get("bis"), "suchwort": wort}

    def _konto_auswerten(self, heute: date) -> dict[str, Any] | None:
        if self._konto is None:
            return None
        if self._konto.get("fehler"):
            return {"verfuegbar": False, "grund": self._konto["fehler"]}
        try:
            return rechner.konto_abgleich(
                self.vertrag(),
                self._konto["buchungen"],
                heute,
                rechner.datum(self._konto.get("von")),
                rechner.datum(self._konto.get("bis")),
                self._konto.get("suchwort"),
            )
        except (ValueError, TypeError, KeyError) as err:
            _LOGGER.warning("Abgleich mit dem Konto fehlgeschlagen: %s", err)
            return {"verfuegbar": False, "grund": "Der Abgleich mit dem Konto ist fehlgeschlagen (siehe Protokoll)."}

    # ------------------------------------------------------------------------------------------------- Rechnen

    def berechnen(self) -> dict[str, Any]:
        jetzt = dt_util.now().replace(tzinfo=None)
        erg = rechner.berechnen(self.vertrag(), jetzt, self.km, self.verlauf(), self.basis)
        erg["km_quelle"] = self.km_quelle
        erg["km_sensor"] = self.km_sensor
        erg["km_zeit"] = self.km_zeit.isoformat() if self.km_zeit else None
        erg["entitaeten"] = {"basis": self.basis_entity_id, "km_manuell": self.km_entity_id}
        erg["eintrag"] = self.entry.entry_id
        konto = self._konto_auswerten(jetzt.date())
        erg["konto"] = konto
        verfuegbar = bool(konto and konto.get("verfuegbar"))
        erg["konto_bezahlt"] = konto.get("summe_ist") if verfuegbar else None
        erg["konto_differenz"] = konto.get("differenz") if verfuegbar else None
        erg["konto_auffaellig"] = len(konto.get("auffaellig") or []) if verfuegbar else None
        erg["konto_stand"] = konto.get("stand") if verfuegbar else None
        return erg

    def angebot_pruefen(self, angebot: rechner.Aenderung) -> dict[str, Any]:
        erg = self.data or self.berechnen()
        tempo_jahr = erg.get("tempo_jahr")
        tempo_tag = tempo_jahr / rechner.TAGE_JAHR if tempo_jahr is not None else None
        jetzt = dt_util.now().replace(tzinfo=None)
        return rechner.angebot_vergleichen(self.vertrag(), angebot, jetzt, self.km, tempo_tag)

    @callback
    def _neu_rechnen(self) -> None:
        try:
            self.async_set_updated_data(self.berechnen())
        except Exception:
            _LOGGER.exception("Neuberechnung fehlgeschlagen")

    @callback
    def _tageswechsel(self, _jetzt: datetime) -> None:
        self._neu_rechnen()

    async def _async_update_data(self) -> dict[str, Any]:
        if self._statistik_veraltet():
            await self.async_statistik_laden()
        if self._konto_veraltet():
            await self.async_konto_laden()
        try:
            return self.berechnen()
        except Exception as err:
            raise UpdateFailed(f"Leasingrechnung fehlgeschlagen: {err}") from err
