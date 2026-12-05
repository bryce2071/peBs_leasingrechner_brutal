"""Einrichtung (Vertrag, Kilometerquelle, Abrechnung) und Optionen (Änderungen, Angebote) des peBs Leasingrechners."""

from __future__ import annotations

import uuid
from typing import Any

import voluptuous as vol
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.core import callback
from homeassistant.helpers.selector import (
    BooleanSelector,
    DateSelector,
    EntitySelector,
    EntitySelectorConfig,
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
    SelectOptionDict,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TextSelector,
    TextSelectorConfig,
)
from homeassistant.util import dt as dt_util

from . import rechner
from .const import (
    A_DATUM,
    A_EINMAL,
    A_ENDE,
    A_FREIKM,
    A_ID,
    A_KM_GESAMT,
    A_KM_JAHR,
    A_KM_RUECKWIRKEND,
    A_KM_ZUSATZ,
    A_MEHRKM,
    A_MINDERKM,
    A_NOTIZ,
    A_RATE,
    A_STATUS,
    A_TITEL,
    A_WIRKUNG,
    ABRECHNUNG_OPTIONAL,
    CONF_AENDERUNGEN,
    CONF_BEGINN,
    CONF_ENDE,
    CONF_FAHRZEUG,
    CONF_FREIKM,
    CONF_FREIKM_ART,
    CONF_KENNZEICHEN,
    CONF_KM_GESAMT,
    CONF_KM_JAHR,
    CONF_KM_SENSOR,
    CONF_LAUFZEIT,
    CONF_LEASINGGEBER,
    CONF_MEHRKM,
    CONF_MINDERKM,
    CONF_MINDERKM_MAX,
    CONF_NEBENKOSTEN,
    CONF_RATE,
    CONF_SONDERZAHLUNG,
    CONF_START_KM,
    CONF_VERTRAGSNUMMER,
    DOMAIN,
    VERTRAG_OPTIONAL,
)

TEXT = TextSelector()
DATUM = DateSelector()


def _zahl(minimum: float, maximum: float, schritt: float | str, einheit: str | None = None) -> NumberSelector:
    return NumberSelector(
        NumberSelectorConfig(
            min=minimum, max=maximum, step=schritt, mode=NumberSelectorMode.BOX, unit_of_measurement=einheit
        )
    )


def _auswahl(optionen: list[str], schluessel: str) -> SelectSelector:
    return SelectSelector(SelectSelectorConfig(options=optionen, translation_key=schluessel, mode=SelectSelectorMode.LIST))


def _leer(wert: Any) -> bool:
    return wert is None or (isinstance(wert, str) and not wert.strip())


def _feld(key: str, werte: dict[str, Any], pflicht: bool = False, standard: Any = None) -> vol.Marker:
    """Pflichtfeld mit Vorgabe – oder optionales Feld mit vorgeschlagenem Wert (leer lassen = entfernen)."""
    wert = werte.get(key)
    if pflicht:
        if not _leer(wert):
            return vol.Required(key, default=wert)
        if standard is not None:
            return vol.Required(key, default=standard)
        return vol.Required(key)
    return vol.Optional(key, description={"suggested_value": None if _leer(wert) else wert})


def _bereinigen(eingabe: dict[str, Any], optional: tuple[str, ...]) -> dict[str, Any]:
    """Leere optionale Felder als ``None`` speichern (damit sie beim Bearbeiten wirklich entfernt werden)."""
    daten = {k: (w.strip() if isinstance(w, str) else w) for k, w in eingabe.items()}
    for key in optional:
        if _leer(daten.get(key)):
            daten[key] = None
    if daten.get(CONF_LAUFZEIT) is not None:
        daten[CONF_LAUFZEIT] = int(daten[CONF_LAUFZEIT])
    return daten


# ---------------------------------------------------------------------------------------------------------- Vertrag


def _vertrag_schema(w: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            _feld(CONF_FAHRZEUG, w, True): TEXT,
            _feld(CONF_KENNZEICHEN, w): TEXT,
            _feld(CONF_LEASINGGEBER, w): TEXT,
            _feld(CONF_VERTRAGSNUMMER, w): TEXT,
            _feld(CONF_BEGINN, w, True): DATUM,
            _feld(CONF_LAUFZEIT, w, True, 48): _zahl(1, 120, 1, "Monate"),
            _feld(CONF_ENDE, w): DATUM,
            _feld(CONF_KM_JAHR, w, True, 10000): _zahl(0, 500000, 1, "km"),
            _feld(CONF_KM_GESAMT, w): _zahl(0, 5000000, 1, "km"),
            _feld(CONF_RATE, w, True): _zahl(0, 100000, 0.01, "€"),
            _feld(CONF_SONDERZAHLUNG, w, True, 0): _zahl(0, 1000000, 0.01, "€"),
            _feld(CONF_NEBENKOSTEN, w, True, 0): _zahl(0, 1000000, 0.01, "€"),
        }
    )


def _vertrag_pruefen(e: dict[str, Any]) -> dict[str, str]:
    fehler: dict[str, str] = {}
    try:
        beginn = rechner.datum(e.get(CONF_BEGINN))
        ende = rechner.datum(e.get(CONF_ENDE))
    except ValueError:
        return {"base": "datum_ungueltig"}
    if beginn and ende and ende <= beginn:
        fehler[CONF_ENDE] = "ende_vor_beginn"
    return fehler


def _abrechnung_schema(w: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            _feld(CONF_KM_SENSOR, w): EntitySelector(EntitySelectorConfig(domain=["sensor", "number", "input_number"])),
            _feld(CONF_START_KM, w, True, 0): _zahl(0, 5000000, 1, "km"),
            _feld(CONF_MEHRKM, w, True, 0): _zahl(0, 10, "any", "€/km"),
            _feld(CONF_MINDERKM, w, True, 0): _zahl(0, 10, "any", "€/km"),
            _feld(CONF_FREIKM, w, True, 0): _zahl(0, 100000, 1, "km"),
            _feld(CONF_FREIKM_ART, w, True, rechner.FREIBETRAG): _auswahl(
                [rechner.FREIBETRAG, rechner.FREIGRENZE], "freikm_art"
            ),
            _feld(CONF_MINDERKM_MAX, w, True, 0): _zahl(0, 1000000, 1, "km"),
        }
    )


# --------------------------------------------------------------------------------------------------------- Änderungen


def _aenderung_schema(w: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            _feld(A_TITEL, w, True, "Vertragsänderung"): TEXT,
            _feld(A_STATUS, w, True, rechner.STATUS_AKTIV): _auswahl(
                [rechner.STATUS_AKTIV, rechner.STATUS_ANGEBOT], "status"
            ),
            _feld(A_DATUM, w, True, dt_util.now().date().isoformat()): DATUM,
            _feld(A_RATE, w): _zahl(0, 100000, 0.01, "€"),
            _feld(A_KM_JAHR, w): _zahl(0, 500000, 1, "km"),
            vol.Optional(A_KM_RUECKWIRKEND, default=bool(w.get(A_KM_RUECKWIRKEND))): BooleanSelector(),
            _feld(A_ENDE, w): DATUM,
            _feld(A_KM_GESAMT, w): _zahl(0, 5000000, 1, "km"),
            _feld(A_KM_ZUSATZ, w): _zahl(-1000000, 1000000, 1, "km"),
            _feld(A_MEHRKM, w): _zahl(0, 10, "any", "€/km"),
            _feld(A_MINDERKM, w): _zahl(0, 10, "any", "€/km"),
            _feld(A_FREIKM, w): _zahl(0, 100000, 1, "km"),
            _feld(A_EINMAL, w): _zahl(-1000000, 1000000, 0.01, "€"),
            _feld(A_NOTIZ, w): TextSelector(TextSelectorConfig(multiline=True)),
        }
    )


def _aenderung_pruefen(e: dict[str, Any], vertrag: dict[str, Any]) -> dict[str, str]:
    if all(_leer(e.get(k)) for k in A_WIRKUNG):
        return {"base": "keine_aenderung"}
    try:
        beginn = rechner.datum(vertrag.get(CONF_BEGINN))
        ab = rechner.datum(e.get(A_DATUM))
        ende = rechner.datum(e.get(A_ENDE))
    except ValueError:
        return {"base": "datum_ungueltig"}
    fehler: dict[str, str] = {}
    if beginn and ab and ab < beginn:
        fehler[A_DATUM] = "datum_vor_beginn"
    if beginn and ende and ende <= beginn:
        fehler[A_ENDE] = "ende_vor_beginn"
    return fehler


def _aenderung_bereinigen(e: dict[str, Any]) -> dict[str, Any]:
    daten: dict[str, Any] = {}
    for key, wert in e.items():
        if isinstance(wert, str):
            wert = wert.strip()
        if _leer(wert):
            continue
        daten[key] = wert
    daten[A_KM_RUECKWIRKEND] = bool(e.get(A_KM_RUECKWIRKEND))
    daten.setdefault(A_STATUS, rechner.STATUS_AKTIV)
    return daten


def _kurztext(a: dict[str, Any]) -> str:
    try:
        tag = rechner.datum_text(rechner.datum(a.get(A_DATUM)))  # type: ignore[arg-type]
    except (TypeError, ValueError, AttributeError):
        tag = str(a.get(A_DATUM) or "?")
    art = "Angebot" if a.get(A_STATUS) == rechner.STATUS_ANGEBOT else "angenommen"
    return f"{tag} – {a.get(A_TITEL) or 'Vertragsänderung'} ({art})"


def _details(a: dict[str, Any]) -> str:
    teile = []
    if a.get(A_RATE) is not None:
        teile.append(f"Rate {rechner.eur_text(float(a[A_RATE]))}")
    if a.get(A_KM_JAHR) is not None:
        teile.append(f"{rechner.km_text(float(a[A_KM_JAHR]))}/Jahr" + (" rückwirkend" if a.get(A_KM_RUECKWIRKEND) else ""))
    if a.get(A_ENDE):
        teile.append(f"Ende {rechner.datum_text(rechner.datum(a[A_ENDE]))}")  # type: ignore[arg-type]
    if a.get(A_KM_GESAMT) is not None:
        teile.append(f"gesamt {rechner.km_text(float(a[A_KM_GESAMT]))}")
    if a.get(A_KM_ZUSATZ) is not None:
        teile.append(f"km-Paket {rechner.km_text(float(a[A_KM_ZUSATZ]))}")
    if a.get(A_MEHRKM) is not None:
        teile.append(f"Mehr-km {float(a[A_MEHRKM]):.4f} €".replace(".", ","))
    if a.get(A_MINDERKM) is not None:
        teile.append(f"Minder-km {float(a[A_MINDERKM]):.4f} €".replace(".", ","))
    if a.get(A_FREIKM) is not None:
        teile.append(f"Freikilometer {rechner.km_text(float(a[A_FREIKM]))}")
    if a.get(A_EINMAL) is not None:
        teile.append(f"Einmalzahlung {rechner.eur_text(float(a[A_EINMAL]))}")
    return ", ".join(teile)


def _liste_text(liste: list[dict[str, Any]]) -> str:
    if not liste:
        return "Noch keine Vertragsänderungen oder Angebote eingetragen."
    zeilen = [f"• {_kurztext(a)}: {_details(a)}" for a in sorted(liste, key=lambda a: str(a.get(A_DATUM)))]
    return "\n".join(zeilen)


# ---------------------------------------------------------------------------------------------------------- Abläufe


class LeasingConfigFlow(ConfigFlow, domain=DOMAIN):
    """Neuen Leasingvertrag anlegen (auch fürs nächste Leasing: einfach einen weiteren Eintrag)."""

    VERSION = 1

    def __init__(self) -> None:
        self._daten: dict[str, Any] = {}

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return LeasingOptionsFlow()

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        fehler: dict[str, str] = {}
        if user_input is not None:
            fehler = _vertrag_pruefen(user_input)
            if not fehler:
                self._daten = _bereinigen(user_input, VERTRAG_OPTIONAL)
                kennung = self._daten.get(CONF_VERTRAGSNUMMER) or f"{self._daten[CONF_FAHRZEUG]}_{self._daten[CONF_BEGINN]}"
                await self.async_set_unique_id(str(kennung).strip().lower())
                self._abort_if_unique_id_configured()
                return await self.async_step_abrechnung()
        return self.async_show_form(step_id="user", data_schema=_vertrag_schema(user_input or {}), errors=fehler)

    async def async_step_abrechnung(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            daten = {**self._daten, **_bereinigen(user_input, ABRECHNUNG_OPTIONAL)}
            return self.async_create_entry(
                title=f"peBs Leasing {daten[CONF_FAHRZEUG]}", data=daten, options={CONF_AENDERUNGEN: []}
            )
        return self.async_show_form(step_id="abrechnung", data_schema=_abrechnung_schema({}))


class LeasingOptionsFlow(OptionsFlow):
    """Vertragsdaten ändern, Vertragsänderungen und Angebote eintragen, bearbeiten, annehmen oder löschen."""

    def __init__(self) -> None:
        self._auswahl: str | None = None

    @property
    def _werte(self) -> dict[str, Any]:
        werte = dict(self.config_entry.data)
        werte.update(self.config_entry.options)
        return werte

    def _aenderungen(self) -> list[dict[str, Any]]:
        liste = []
        for nr, a in enumerate(self._werte.get(CONF_AENDERUNGEN) or []):
            eintrag = dict(a)
            eintrag.setdefault(A_ID, f"nr{nr}")
            liste.append(eintrag)
        return liste

    def _speichern(self, neu: dict[str, Any]) -> ConfigFlowResult:
        daten = dict(self.config_entry.options)
        daten.update(neu)
        return self.async_create_entry(data=daten)

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        menue = ["vertrag", "abrechnung", "aenderung_neu"]
        if self._aenderungen():
            menue.append("aenderung_waehlen")
        return self.async_show_menu(
            step_id="init",
            menu_options=menue,
            description_placeholders={"aenderungen": _liste_text(self._aenderungen())},
        )

    async def async_step_vertrag(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        fehler: dict[str, str] = {}
        if user_input is not None:
            fehler = _vertrag_pruefen(user_input)
            if not fehler:
                return self._speichern(_bereinigen(user_input, VERTRAG_OPTIONAL))
        return self.async_show_form(step_id="vertrag", data_schema=_vertrag_schema(user_input or self._werte), errors=fehler)

    async def async_step_abrechnung(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            return self._speichern(_bereinigen(user_input, ABRECHNUNG_OPTIONAL))
        return self.async_show_form(step_id="abrechnung", data_schema=_abrechnung_schema(self._werte))

    async def async_step_aenderung_neu(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        fehler: dict[str, str] = {}
        if user_input is not None:
            fehler = _aenderung_pruefen(user_input, self._werte)
            if not fehler:
                neu = _aenderung_bereinigen(user_input)
                neu[A_ID] = uuid.uuid4().hex[:8]
                return self._speichern({CONF_AENDERUNGEN: [*self._aenderungen(), neu]})
        return self.async_show_form(
            step_id="aenderung_neu", data_schema=_aenderung_schema(user_input or {}), errors=fehler
        )

    async def async_step_aenderung_waehlen(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        liste = self._aenderungen()
        if not liste:
            return self.async_abort(reason="keine_aenderungen")
        if user_input is not None:
            self._auswahl = user_input["aenderung"]
            aktion = user_input["aktion"]
            if aktion == "loeschen":
                return await self.async_step_aenderung_loeschen()
            if aktion == "annehmen":
                return self._speichern(
                    {
                        CONF_AENDERUNGEN: [
                            {**a, A_STATUS: rechner.STATUS_AKTIV} if a[A_ID] == self._auswahl else a for a in liste
                        ]
                    }
                )
            return await self.async_step_aenderung_bearbeiten()
        optionen = [
            SelectOptionDict(value=a[A_ID], label=_kurztext(a))
            for a in sorted(liste, key=lambda a: str(a.get(A_DATUM)))
        ]
        schema = vol.Schema(
            {
                vol.Required("aenderung", default=optionen[-1]["value"]): SelectSelector(
                    SelectSelectorConfig(options=optionen, mode=SelectSelectorMode.LIST)
                ),
                vol.Required("aktion", default="bearbeiten"): _auswahl(["bearbeiten", "annehmen", "loeschen"], "aktion"),
            }
        )
        return self.async_show_form(step_id="aenderung_waehlen", data_schema=schema)

    async def async_step_aenderung_bearbeiten(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        liste = self._aenderungen()
        alt = next((a for a in liste if a[A_ID] == self._auswahl), None)
        if alt is None:
            return self.async_abort(reason="nicht_gefunden")
        fehler: dict[str, str] = {}
        if user_input is not None:
            fehler = _aenderung_pruefen(user_input, self._werte)
            if not fehler:
                neu = _aenderung_bereinigen(user_input)
                neu[A_ID] = alt[A_ID]
                return self._speichern({CONF_AENDERUNGEN: [neu if a[A_ID] == alt[A_ID] else a for a in liste]})
        return self.async_show_form(
            step_id="aenderung_bearbeiten",
            data_schema=_aenderung_schema(user_input or alt),
            errors=fehler,
            description_placeholders={"titel": _kurztext(alt)},
        )

    async def async_step_aenderung_loeschen(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        liste = self._aenderungen()
        alt = next((a for a in liste if a[A_ID] == self._auswahl), None)
        if alt is None:
            return self.async_abort(reason="nicht_gefunden")
        if user_input is not None:
            if user_input.get("bestaetigen"):
                return self._speichern({CONF_AENDERUNGEN: [a for a in liste if a[A_ID] != self._auswahl]})
            return self.async_abort(reason="nicht_geloescht")
        return self.async_show_form(
            step_id="aenderung_loeschen",
            data_schema=vol.Schema({vol.Required("bestaetigen", default=False): BooleanSelector()}),
            description_placeholders={"titel": _kurztext(alt)},
        )
