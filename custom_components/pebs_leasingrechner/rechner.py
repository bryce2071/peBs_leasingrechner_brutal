"""Rechenkern des peBs Leasingrechners – ohne Home-Assistant-Abhängigkeiten, damit er sich einzeln testen lässt.

Grundlagen
- Erlaubte Kilometer laufen tagesgenau auf: km pro Jahr / 365,25 je Tag (4 Jahre = 1.461 Tage = genau 4 × km/Jahr).
- Eine Vertragsänderung gilt ab ihrem Datum („ab April 2026 gelten 25.000 km/Jahr, davor 15.000“) oder – wenn so
  vereinbart – rückwirkend ab Vertragsbeginn. Zusätzliche Kilometerpakete werden vom Datum bis zum Vertragsende verteilt.
- Hat der Leasinggeber eine Gesamtlaufleistung bestätigt, wird die Soll-Kurve so gestreckt, dass sie am Vertragsende
  genau dort ankommt (die Abweichung zur eigenen Rechnung steht im Ergebnis).
- Raten werden wie beim Leasinggeber nach Kalendermonaten abgerechnet: erster und letzter Monat anteilig nach Tagen,
  fällig am Monatsersten (der erste Teilmonat bei Beginn).
- Mehr-/Minderkilometer: Freikilometer bleiben außer Betracht (Freibetrag) oder gelten als Freigrenze; erstattete
  Minderkilometer lassen sich deckeln (z. B. höchstens 8.000 km).
"""

from __future__ import annotations

import bisect
import calendar
import re
from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta
from itertools import pairwise
from typing import Any

TYP = "pebs_leasingrechner"
TAGE_JAHR = 365.25
TAGE_MONAT = TAGE_JAHR / 12

STATUS_AKTIV = "aktiv"
STATUS_ANGEBOT = "angebot"

FREIBETRAG = "freibetrag"
FREIGRENZE = "freigrenze"

BASIS_30 = "30_tage"
BASIS_90 = "90_tage"
BASIS_365 = "365_tage"
BASIS_BEGINN = "seit_beginn"
BASIS_AENDERUNG = "seit_aenderung"
BASEN = (BASIS_30, BASIS_90, BASIS_365, BASIS_BEGINN, BASIS_AENDERUNG)
BASIS_TAGE = {BASIS_30: 30, BASIS_90: 90, BASIS_365: 365}
BASIS_NAMEN = {
    BASIS_30: "Letzte 30 Tage",
    BASIS_90: "Letzte 90 Tage",
    BASIS_365: "Letzte 365 Tage",
    BASIS_BEGINN: "Seit Vertragsbeginn",
    BASIS_AENDERUNG: "Seit letzter Vertragsänderung",
}
BASIS_SATZ = {
    BASIS_30: "der letzten 30 Tage",
    BASIS_90: "der letzten 90 Tage",
    BASIS_365: "der letzten 365 Tage",
    BASIS_BEGINN: "seit Vertragsbeginn",
    BASIS_AENDERUNG: "seit der letzten Vertragsänderung",
}
STANDARD_BASIS = BASIS_365

# Grenzen für unplausible Tachosprünge
MAX_KM_PRO_TAG = 2500.0


# ---------------------------------------------------------------------------------------------------------------------
# Datumshilfen und Textformate
# ---------------------------------------------------------------------------------------------------------------------


def monate_addieren(d: date, monate: int) -> date:
    """``d`` plus ``monate`` Kalendermonate (Tag wird auf das Monatsende begrenzt)."""
    jahr, monat = divmod(d.month - 1 + monate, 12)
    jahr += d.year
    monat += 1
    return date(jahr, monat, min(d.day, calendar.monthrange(jahr, monat)[1]))


def ende_aus_laufzeit(beginn: date, monate: int) -> date:
    """Letzter Vertragstag: Beginn 15.03.2025 + 36 Monate → 14.03.2028."""
    return monate_addieren(beginn, monate) - timedelta(days=1)


def zeitspanne(von: date, bis: date) -> tuple[int, int, int]:
    """Jahre, Monate und Tage von ``von`` bis ``bis``."""
    if bis <= von:
        return 0, 0, 0
    monate = (bis.year - von.year) * 12 + bis.month - von.month
    if monate_addieren(von, monate) > bis:
        monate -= 1
    tage = (bis - monate_addieren(von, monate)).days
    return monate // 12, monate % 12, tage


def zeitspanne_text(von: date, bis: date) -> str:
    jahre, monate, tage = zeitspanne(von, bis)
    teile = []
    if jahre:
        teile.append(f"{jahre} {'Jahr' if jahre == 1 else 'Jahre'}")
    if monate:
        teile.append(f"{monate} {'Monat' if monate == 1 else 'Monate'}")
    if tage or not teile:
        teile.append(f"{tage} {'Tag' if tage == 1 else 'Tage'}")
    return ", ".join(teile)


def _tsd(wert: float, stellen: int = 0) -> str:
    if abs(wert) < 0.5 * 10**-stellen:
        wert = 0.0  # kein „-0,00“
    text = f"{wert:,.{stellen}f}"
    return text.replace(",", "§").replace(".", ",").replace("§", ".")


def km_text(wert: float, runden: int = 1) -> str:
    return f"{_tsd(round(wert / runden) * runden)} km"


def eur_text(wert: float) -> str:
    return f"{_tsd(wert, 2)} €"


def datum_text(d: date) -> str:
    return d.strftime("%d.%m.%Y")


def datum(wert: Any) -> date | None:
    """ISO-Text, ``date`` oder ``datetime`` → ``date`` (leer → ``None``)."""
    if wert in (None, ""):
        return None
    if isinstance(wert, datetime):
        return wert.date()
    if isinstance(wert, date):
        return wert
    return date.fromisoformat(str(wert)[:10])


def _zahl(wert: Any) -> float | None:
    if wert in (None, ""):
        return None
    try:
        return float(wert)
    except (TypeError, ValueError):
        return None


def _r(wert: float | None, stellen: int = 0) -> float | int | None:
    if wert is None:
        return None
    if stellen == 0:
        return round(wert)
    return round(wert, stellen)


# ---------------------------------------------------------------------------------------------------------------------
# Vertrag und Änderungen
# ---------------------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Aenderung:
    """Eine Vertragsänderung (angenommen) oder ein Angebot (nur zum Vergleichen)."""

    id: str
    datum: date
    titel: str = ""
    status: str = STATUS_AKTIV
    rate: float | None = None
    km_jahr: float | None = None
    km_rueckwirkend: bool = False
    ende: date | None = None
    km_zusatz: float | None = None
    km_gesamt: float | None = None
    mehrkm_satz: float | None = None
    minderkm_satz: float | None = None
    freikm: float | None = None
    einmalzahlung: float | None = None
    notiz: str = ""

    @property
    def aendert_km(self) -> bool:
        return self.km_jahr is not None or self.ende is not None or bool(self.km_zusatz)

    def als_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "datum": self.datum.isoformat(),
            "titel": self.titel,
            "status": self.status,
            "rate": self.rate,
            "km_jahr": self.km_jahr,
            "km_rueckwirkend": self.km_rueckwirkend,
            "ende": self.ende.isoformat() if self.ende else None,
            "km_zusatz": self.km_zusatz,
            "km_gesamt": self.km_gesamt,
            "mehrkm_satz": self.mehrkm_satz,
            "minderkm_satz": self.minderkm_satz,
            "freikm": self.freikm,
            "einmalzahlung": self.einmalzahlung,
            "notiz": self.notiz,
        }


@dataclass(frozen=True)
class Vertrag:
    fahrzeug: str
    beginn: date
    ende: date
    km_jahr: float
    rate: float
    kennzeichen: str = ""
    leasinggeber: str = ""
    vertragsnummer: str = ""
    km_gesamt: float | None = None
    sonderzahlung: float = 0.0
    nebenkosten: float = 0.0
    start_km: float = 0.0
    mehrkm_satz: float = 0.0
    minderkm_satz: float = 0.0
    freikm: float = 0.0
    freikm_art: str = FREIBETRAG
    minderkm_max: float = 0.0  # 0 = unbegrenzt
    aenderungen: tuple[Aenderung, ...] = ()


def aenderung_aus_dict(d: dict[str, Any]) -> Aenderung:
    return Aenderung(
        id=str(d.get("id") or ""),
        datum=datum(d.get("datum")),  # type: ignore[arg-type]
        titel=str(d.get("titel") or ""),
        status=d.get("status") or STATUS_AKTIV,
        rate=_zahl(d.get("rate")),
        km_jahr=_zahl(d.get("km_jahr")),
        km_rueckwirkend=bool(d.get("km_rueckwirkend")),
        ende=datum(d.get("ende")),
        km_zusatz=_zahl(d.get("km_zusatz")),
        km_gesamt=_zahl(d.get("km_gesamt")),
        mehrkm_satz=_zahl(d.get("mehrkm_satz")),
        minderkm_satz=_zahl(d.get("minderkm_satz")),
        freikm=_zahl(d.get("freikm")),
        einmalzahlung=_zahl(d.get("einmalzahlung")),
        notiz=str(d.get("notiz") or ""),
    )


def vertrag_aus_einstellungen(e: dict[str, Any]) -> Vertrag:
    """Einstellungen des Integrationseintrags (Daten + Optionen) → ``Vertrag``."""
    beginn = datum(e.get("beginn"))
    if beginn is None:
        raise ValueError("Vertragsbeginn fehlt")
    laufzeit = int(_zahl(e.get("laufzeit_monate")) or 48)
    ende = datum(e.get("ende")) or ende_aus_laufzeit(beginn, laufzeit)
    aenderungen = tuple(aenderung_aus_dict(a) for a in (e.get("aenderungen") or []) if a and a.get("datum"))
    return Vertrag(
        fahrzeug=str(e.get("fahrzeug") or "Leasingfahrzeug"),
        beginn=beginn,
        ende=ende,
        km_jahr=_zahl(e.get("km_jahr")) or 0.0,
        rate=_zahl(e.get("rate")) or 0.0,
        kennzeichen=str(e.get("kennzeichen") or ""),
        leasinggeber=str(e.get("leasinggeber") or ""),
        vertragsnummer=str(e.get("vertragsnummer") or ""),
        km_gesamt=_zahl(e.get("km_gesamt")) or None,
        sonderzahlung=_zahl(e.get("sonderzahlung")) or 0.0,
        nebenkosten=_zahl(e.get("nebenkosten")) or 0.0,
        start_km=_zahl(e.get("start_km")) or 0.0,
        mehrkm_satz=_zahl(e.get("mehrkm_satz")) or 0.0,
        minderkm_satz=_zahl(e.get("minderkm_satz")) or 0.0,
        freikm=_zahl(e.get("freikm")) or 0.0,
        freikm_art=e.get("freikm_art") or FREIBETRAG,
        minderkm_max=_zahl(e.get("minderkm_max")) or 0.0,
        aenderungen=aenderungen,
    )


# ---------------------------------------------------------------------------------------------------------------------
# Wirksamer Plan (Vertrag + angenommene Änderungen)
# ---------------------------------------------------------------------------------------------------------------------


@dataclass
class Plan:
    beginn: date
    ende: date  # letzter Vertragstag
    km_abschnitte: list[tuple[date, float]]  # (ab, km pro Jahr), sortiert
    km_pakete: list[tuple[date, float]]  # (ab, zusätzliche km) – bis zum Ende verteilt
    gesamt_vorgabe: float | None  # vom Leasinggeber bestätigte Gesamtlaufleistung
    raten: list[tuple[date, float]]  # (ab, € pro Monat), sortiert
    einmal: list[tuple[date, float, str]]
    mehrkm_satz: float
    minderkm_satz: float
    freikm: float
    freikm_art: str
    minderkm_max: float
    sonderzahlung: float
    nebenkosten: float
    start_km: float
    angewendet: list[Aenderung]

    # Zeitachse: Tage ab Vertragsbeginn 0:00 Uhr; Ende = Mitternacht nach dem letzten Vertragstag
    def tag(self, d: date) -> int:
        return (d - self.beginn).days

    @property
    def ende_tag(self) -> int:
        return self.tag(self.ende) + 1

    def _roh(self, x: float) -> float:
        e = float(self.ende_tag)
        x = min(max(x, 0.0), e)
        summe = 0.0
        for i, (ab, km_jahr) in enumerate(self.km_abschnitte):
            s = min(max(float(self.tag(ab)), 0.0), e)
            folge = self.km_abschnitte[i + 1][0] if i + 1 < len(self.km_abschnitte) else None
            t = e if folge is None else min(max(float(self.tag(folge)), 0.0), e)
            if t > s:
                summe += km_jahr / TAGE_JAHR * max(0.0, min(x, t) - s)
        for ab, km in self.km_pakete:
            s = min(max(float(self.tag(ab)), 0.0), e)
            if e - s < 1:
                summe += km if x >= e else 0.0
            else:
                summe += km * min(max((x - s) / (e - s), 0.0), 1.0)
        return summe

    @property
    def soll_gesamt_berechnet(self) -> float:
        return self._roh(self.ende_tag)

    @property
    def soll_gesamt(self) -> float:
        return self.gesamt_vorgabe if self.gesamt_vorgabe else self.soll_gesamt_berechnet

    def soll(self, x: float) -> float:
        """Erlaubte Kilometer von Vertragsbeginn bis zum Zeitpunkt ``x`` (Tage ab Beginn)."""
        roh_gesamt = self.soll_gesamt_berechnet
        if self.gesamt_vorgabe:
            if roh_gesamt > 0:
                return self._roh(x) * self.gesamt_vorgabe / roh_gesamt
            return self.gesamt_vorgabe * min(max(x, 0.0), self.ende_tag) / self.ende_tag
        return self._roh(x)

    def soll_am_tagesende(self, d: date) -> float:
        return self.soll(self.tag(d) + 1)

    def km_jahr_am(self, d: date) -> float:
        """Vereinbarte Kilometer pro Jahr am Tag ``d`` (inkl. Pakete und Streckung)."""
        x = float(self.tag(d))
        return (self.soll(x + 1) - self.soll(x)) * TAGE_JAHR

    def rate_am(self, d: date) -> float:
        wert = self.raten[0][1]
        for ab, rate in self.raten:
            if ab <= d:
                wert = rate
            else:
                break
        return wert

    def monatsabrechnung(self) -> list[tuple[date, date, float]]:
        """(fällig am, Monat, Betrag) je Kalendermonat – erster und letzter Monat anteilig nach Tagen."""
        posten: list[tuple[date, date, float]] = []
        monat = date(self.beginn.year, self.beginn.month, 1)
        while monat <= self.ende:
            tage = calendar.monthrange(monat.year, monat.month)[1]
            erster = max(self.beginn, monat)
            letzter = min(self.ende, date(monat.year, monat.month, tage))
            grenzen = [erster] + [ab for ab, _ in self.raten if erster < ab <= letzter] + [letzter + timedelta(days=1)]
            betrag = sum(self.rate_am(a) * (b - a).days / tage for a, b in pairwise(grenzen))
            posten.append((erster, monat, round(betrag, 2)))
            monat = monate_addieren(monat, 1)
        return posten

    def abrechnung(self, differenz: float) -> dict[str, Any]:
        """Kilometer-Abrechnung zum Vertragsende. ``differenz`` = gefahren − erlaubt (positiv = zu viel).

        ``betrag`` > 0 ist eine Nachzahlung, < 0 eine Erstattung.
        """
        frei = max(self.freikm, 0.0)
        if differenz > 0:
            if self.freikm_art == FREIGRENZE:
                km = differenz if differenz > frei else 0.0
            else:
                km = max(differenz - frei, 0.0)
            return {"art": "mehr" if km > 0 else "keine", "km": km, "betrag": km * self.mehrkm_satz}
        unter = -differenz
        if self.freikm_art == FREIGRENZE:
            km = unter if unter > frei else 0.0
        else:
            km = max(unter - frei, 0.0)
        gedeckelt = False
        if self.minderkm_max > 0 and km > self.minderkm_max:
            km = self.minderkm_max
            gedeckelt = True
        return {"art": "minder" if km > 0 else "keine", "km": km, "betrag": -km * self.minderkm_satz, "gedeckelt": gedeckelt}

    @property
    def laufzeit_monate(self) -> float:
        jahre, monate, tage = zeitspanne(self.beginn, self.ende + timedelta(days=1))
        return jahre * 12 + monate + tage / TAGE_MONAT


def plan_erstellen(v: Vertrag, zusaetzlich: tuple[Aenderung, ...] = ()) -> Plan:
    """Vertrag + angenommene Änderungen (+ optional weitere, z. B. ein Angebot) → wirksamer Plan."""
    liste = [a for a in v.aenderungen if a.status == STATUS_AKTIV] + list(zusaetzlich)
    liste.sort(key=lambda a: (a.datum, a.id))
    ende = v.ende
    km: list[tuple[date, float]] = [(v.beginn, float(v.km_jahr))]
    pakete: list[tuple[date, float]] = []
    vorgabe = float(v.km_gesamt) if v.km_gesamt else None
    raten: list[tuple[date, float]] = [(v.beginn, float(v.rate))]
    einmal: list[tuple[date, float, str]] = []
    mehr, minder, frei = v.mehrkm_satz, v.minderkm_satz, v.freikm
    for a in liste:
        ab = max(a.datum, v.beginn)
        if a.ende is not None:
            ende = a.ende
        if a.km_jahr is not None:
            if a.km_rueckwirkend:
                km = [(v.beginn, float(a.km_jahr))]
            else:
                km = [(d, k) for d, k in km if d < ab] + [(ab, float(a.km_jahr))]
        if a.km_zusatz:
            pakete.append((ab, float(a.km_zusatz)))
        if a.aendert_km:
            vorgabe = None
        if a.km_gesamt:
            vorgabe = float(a.km_gesamt)
        if a.rate is not None:
            raten = [(d, r) for d, r in raten if d < ab] + [(ab, float(a.rate))]
        if a.mehrkm_satz is not None:
            mehr = a.mehrkm_satz
        if a.minderkm_satz is not None:
            minder = a.minderkm_satz
        if a.freikm is not None:
            frei = a.freikm
        if a.einmalzahlung:
            einmal.append((a.datum, float(a.einmalzahlung), a.titel or "Einmalzahlung"))
    return Plan(
        beginn=v.beginn,
        ende=ende,
        km_abschnitte=km,
        km_pakete=pakete,
        gesamt_vorgabe=vorgabe,
        raten=raten,
        einmal=einmal,
        mehrkm_satz=mehr,
        minderkm_satz=minder,
        freikm=frei,
        freikm_art=v.freikm_art,
        minderkm_max=v.minderkm_max,
        sonderzahlung=v.sonderzahlung,
        nebenkosten=v.nebenkosten,
        start_km=v.start_km,
        angewendet=liste,
    )


# ---------------------------------------------------------------------------------------------------------------------
# Kilometerverlauf (Tachostände je Tag)
# ---------------------------------------------------------------------------------------------------------------------


def verlauf_bereinigen(roh: dict[date, float]) -> dict[date, float]:
    """Tachostände je Tag: Aussetzer (0, Rücksprünge) und unmögliche Sprünge entfernen."""
    sauber: dict[date, float] = {}
    letzter_tag: date | None = None
    letzter = 0.0
    for tag in sorted(roh):
        wert = roh[tag]
        if wert is None or wert <= 0:
            continue
        if letzter_tag is not None:
            if wert < letzter - 0.5:
                continue
            if wert - letzter > MAX_KM_PRO_TAG * max((tag - letzter_tag).days, 1):
                continue
        sauber[tag] = float(wert)
        letzter_tag, letzter = tag, float(wert)
    return sauber


def km_am(verlauf: dict[date, float], tag: date) -> float | None:
    """Tachostand am Ende von ``tag`` – zwischen zwei bekannten Tagen linear, nach dem letzten der letzte Wert."""
    if not verlauf:
        return None
    tage = sorted(verlauf)
    if tag < tage[0]:
        return None
    i = bisect.bisect_right(tage, tag) - 1
    if tage[i] == tag or i == len(tage) - 1:
        return verlauf[tage[i]]
    a, b = tage[i], tage[i + 1]
    anteil = (tag - a).days / (b - a).days
    return verlauf[a] + (verlauf[b] - verlauf[a]) * anteil


def km_am_genau(verlauf: dict[date, float], tag: date, toleranz: int = 2) -> bool:
    """Gibt es einen echten Messwert höchstens ``toleranz`` Tage neben ``tag``? (sonst ist der Wert geschätzt)."""
    if not verlauf:
        return False
    tage = sorted(verlauf)
    i = bisect.bisect_left(tage, tag - timedelta(days=toleranz))
    return i < len(tage) and tage[i] <= tag + timedelta(days=toleranz)


def _tage_seit(jetzt: datetime, d: date) -> float:
    return (jetzt - datetime.combine(d, time.min)).total_seconds() / 86400


def tempi(
    plan: Plan,
    jetzt: datetime,
    km_stand: float,
    verlauf: dict[date, float],
    letzte_aenderung: date | None,
) -> dict[str, float | None]:
    """Gefahrene km pro Tag je Prognose-Basis (``None`` = zu wenig Daten)."""
    heute = jetzt.date()
    erg: dict[str, float | None] = {}
    x = _tage_seit(jetzt, plan.beginn)
    gefahren = km_stand - plan.start_km
    erg[BASIS_BEGINN] = max(gefahren / x, 0.0) if x >= 1 else None
    for basis, n in BASIS_TAGE.items():
        ref_tag = heute - timedelta(days=n)
        ref = km_am(verlauf, ref_tag) if ref_tag >= plan.beginn else None
        spanne = _tage_seit(jetzt, ref_tag + timedelta(days=1))
        erg[basis] = max((km_stand - ref) / spanne, 0.0) if ref is not None and spanne >= 0.5 else None
    erg[BASIS_AENDERUNG] = None
    if letzte_aenderung and plan.beginn < letzte_aenderung <= heute:
        ref = km_am(verlauf, letzte_aenderung - timedelta(days=1))
        spanne = _tage_seit(jetzt, letzte_aenderung)
        if ref is not None and spanne >= 1:
            erg[BASIS_AENDERUNG] = max((km_stand - ref) / spanne, 0.0)
    return erg


# ---------------------------------------------------------------------------------------------------------------------
# Hauptrechnung
# ---------------------------------------------------------------------------------------------------------------------


def _szenario(plan: Plan, jetzt: datetime, km_stand: float | None, tempo_tag: float | None) -> dict[str, Any]:
    """Kosten und Kilometer eines Plans bis zum Vertragsende (für Ergebnis und Angebotsvergleich)."""
    e = float(plan.ende_tag)
    x = min(max(_tage_seit(jetzt, plan.beginn), 0.0), e)
    posten = plan.monatsabrechnung()
    raten_gesamt = sum(p[2] for p in posten)
    einmal = sum(b for _, b, _ in plan.einmal)
    erg: dict[str, Any] = {
        "ende": plan.ende.isoformat(),
        "laufzeit_monate": round(plan.laufzeit_monate, 1),
        "soll_gesamt": plan.soll_gesamt,
        "raten_gesamt": raten_gesamt,
        "einmal_gesamt": einmal,
        "mehrkm_satz": plan.mehrkm_satz,
        "prognose_gefahren_ende": None,
        "prognose_differenz": None,
        "abrechnung": None,
        "gesamtkosten": None,
        "kosten_pro_monat": None,
        "kosten_pro_km": None,
    }
    if km_stand is None:
        return erg
    gefahren = max(km_stand - plan.start_km, 0.0)
    prognose = gefahren + (tempo_tag or 0.0) * max(e - x, 0.0)
    differenz = prognose - plan.soll_gesamt
    abr = plan.abrechnung(differenz)
    gesamt = raten_gesamt + plan.sonderzahlung + plan.nebenkosten + einmal + abr["betrag"]
    erg.update(
        prognose_gefahren_ende=prognose,
        prognose_differenz=differenz,
        abrechnung=abr,
        gesamtkosten=gesamt,
        kosten_pro_monat=gesamt / plan.laufzeit_monate if plan.laufzeit_monate > 0 else None,
        kosten_pro_km=gesamt / prognose if prognose > 0 else None,
    )
    return erg


def angebot_vergleichen(
    v: Vertrag, angebot: Aenderung, jetzt: datetime, km_stand: float | None, tempo_tag: float | None
) -> dict[str, Any]:
    """Wie stehe ich mit und ohne dieses Angebot da? (gleiches Fahrtempo in beiden Fällen)."""
    ohne = _szenario(plan_erstellen(v), jetzt, km_stand, tempo_tag)
    mit = _szenario(plan_erstellen(v, (replace(angebot, status=STATUS_AKTIV),)), jetzt, km_stand, tempo_tag)

    def _runden(s: dict[str, Any]) -> dict[str, Any]:
        abr = s.get("abrechnung") or {}
        return {
            "ende": s["ende"],
            "laufzeit_monate": s["laufzeit_monate"],
            "soll_gesamt": _r(s["soll_gesamt"]),
            "prognose_gefahren_ende": _r(s["prognose_gefahren_ende"]),
            "prognose_differenz": _r(s["prognose_differenz"]),
            "abrechnung": _r(abr.get("betrag"), 2) if abr else None,
            "abrechnung_km": _r(abr.get("km")) if abr else None,
            "mehrkm_satz": s["mehrkm_satz"],
            "raten_gesamt": _r(s["raten_gesamt"], 2),
            "einmal_gesamt": _r(s["einmal_gesamt"], 2),
            "gesamtkosten": _r(s["gesamtkosten"], 2),
            "kosten_pro_monat": _r(s["kosten_pro_monat"], 2),
            "kosten_pro_km": _r(s["kosten_pro_km"], 4),
        }

    o, m = _runden(ohne), _runden(mit)
    gleiche_laufzeit = o["ende"] == m["ende"]
    ersparnis_monat = (
        round(o["kosten_pro_monat"] - m["kosten_pro_monat"], 2)
        if o["kosten_pro_monat"] is not None and m["kosten_pro_monat"] is not None
        else None
    )
    ersparnis_gesamt = (
        round(o["gesamtkosten"] - m["gesamtkosten"], 2)
        if o["gesamtkosten"] is not None and m["gesamtkosten"] is not None
        else None
    )
    if ersparnis_monat is None:
        fazit = "Für den Vergleich fehlt noch ein Kilometerstand."
    elif gleiche_laufzeit:
        fazit = (
            f"Mit dem Angebot zahlst du bis zum Vertragsende voraussichtlich {eur_text(abs(ersparnis_gesamt or 0))} "
            f"{'weniger' if (ersparnis_gesamt or 0) >= 0 else 'mehr'} (inkl. Kilometer-Abrechnung)."
        )
    else:
        fazit = (
            f"Das Angebot ändert das Vertragsende auf {datum_text(date.fromisoformat(m['ende']))}. Pro Monat kostet das "
            f"Auto dann voraussichtlich {eur_text(m['kosten_pro_monat'])} statt {eur_text(o['kosten_pro_monat'])} – "
            f"{eur_text(abs(ersparnis_monat))} {'weniger' if ersparnis_monat >= 0 else 'mehr'} (inkl. Kilometer-Abrechnung)."
        )
    return {
        "id": angebot.id,
        "titel": angebot.titel or "Angebot",
        "datum": angebot.datum.isoformat(),
        "aenderung": angebot.als_dict(),
        "ohne": o,
        "mit": m,
        "gleiche_laufzeit": gleiche_laufzeit,
        "ersparnis_pro_monat": ersparnis_monat,
        "ersparnis_gesamt": ersparnis_gesamt,
        "fazit": fazit,
    }


def _zeitleiste(v: Vertrag, plan: Plan) -> list[dict[str, Any]]:
    eintraege: list[dict[str, Any]] = [
        {
            "datum": v.beginn.isoformat(),
            "titel": "Vertragsbeginn",
            "art": "beginn",
            "status": STATUS_AKTIV,
            "rate": v.rate,
            "km_jahr": v.km_jahr,
            "ende": v.ende.isoformat(),
            "km_gesamt": v.km_gesamt,
            "mehrkm_satz": v.mehrkm_satz,
            "minderkm_satz": v.minderkm_satz,
            "freikm": v.freikm,
        }
    ]
    for a in sorted(v.aenderungen, key=lambda a: (a.datum, a.id)):
        eintrag = {k: w for k, w in a.als_dict().items() if w not in (None, "", False) or k in ("id", "status")}
        eintrag["art"] = "aenderung"
        eintraege.append(eintrag)
    eintraege.append({"datum": plan.ende.isoformat(), "titel": "Vertragsende", "art": "ende", "status": STATUS_AKTIV})
    return eintraege


def _verlauf_monate(plan: Plan, heute: date, verlauf: dict[date, float], gefahren: float | None) -> list[dict[str, Any]]:
    """Je Monatsende: Soll und – soweit bekannt – Ist (gefahrene km)."""
    punkte: list[dict[str, Any]] = [{"datum": plan.beginn.isoformat(), "soll": 0, "ist": 0 if gefahren is not None else None}]
    monat = date(plan.beginn.year, plan.beginn.month, 1)
    while monat <= plan.ende:
        letzter = date(monat.year, monat.month, calendar.monthrange(monat.year, monat.month)[1])
        tag = min(letzter, plan.ende)
        if tag >= plan.beginn:
            ist = None
            if tag < heute:
                km = km_am(verlauf, tag)
                if km is not None:
                    ist = _r(max(km - plan.start_km, 0.0))
            punkte.append({"datum": tag.isoformat(), "soll": _r(plan.soll_am_tagesende(tag)), "ist": ist})
        monat = monate_addieren(monat, 1)
    if gefahren is not None and plan.beginn <= heute <= plan.ende:
        punkte.append({"datum": heute.isoformat(), "soll": None, "ist": _r(gefahren), "heute": True})
        punkte.sort(key=lambda p: p["datum"])
    return punkte


def _empfehlung(erg: dict[str, Any], plan: Plan) -> str:
    zustand = erg["zustand"]
    if zustand == "nicht_begonnen":
        return f"Der Vertrag beginnt am {datum_text(plan.beginn)}."
    if erg.get("gefahren") is None:
        return "Noch kein Kilometerstand bekannt – Sensor wählen oder Kilometerstand eintragen."
    if zustand == "beendet":
        abr = erg.get("prognose_abrechnung") or 0
        art = "Nachzahlung" if abr > 0 else "Erstattung" if abr < 0 else "keine Abrechnung"
        return (
            f"Der Vertrag ist am {datum_text(plan.ende)} ausgelaufen. Gefahren: {km_text(erg['gefahren'])} bei "
            f"{km_text(erg['soll_gesamt'])} erlaubt – {art}"
            + (f" von etwa {eur_text(abs(abr))}." if abr else ".")
        )
    teile = []
    abw = erg["abweichung"]
    if erg["status"] == "ueber_plan":
        teile.append(f"Du liegst {km_text(abw)} über dem Soll (erlaubt bis heute: {km_text(erg['soll_heute'])}).")
    elif erg["status"] == "unter_plan":
        teile.append(f"Du liegst {km_text(-abw)} unter dem Soll (erlaubt bis heute: {km_text(erg['soll_heute'])}).")
    else:
        teile.append(f"Du liegst im Plan ({'+' if abw >= 0 else '−'}{km_text(abs(abw))} zum Soll).")
    if erg.get("tempo_jahr") is not None:
        teile.append(
            f"Bei deinem Tempo {BASIS_SATZ[erg['basis_genutzt']]} ({km_text(erg['tempo_jahr'], 100)}/Jahr) "
            f"kommst du bis zum {datum_text(plan.ende)} auf etwa {km_text(erg['prognose_km_stand_ende'], 100)} Tachostand."
        )
        diff = erg["prognose_differenz"]
        abr = erg["prognose_abrechnung"]
        if diff > 0:
            satz = f"Das sind rund {km_text(diff, 100)} mehr als erlaubt"
            if abr > 0:
                satz += (
                    f" – nach {_tsd(plan.freikm)} Freikilometern etwa {eur_text(abr)} Nachzahlung."
                    if plan.freikm
                    else f" – etwa {eur_text(abr)} Nachzahlung."
                )
            else:
                satz += f", das deckt die Freigrenze ({km_text(plan.freikm)}) noch ab."
            teile.append(satz)
        else:
            satz = f"Das sind rund {km_text(-diff, 100)} weniger als erlaubt"
            satz += f" – etwa {eur_text(-abr)} Erstattung." if abr < 0 else "."
            teile.append(satz)
    rest = erg["rest_km"]
    if rest <= 0:
        teile.append(
            f"Die erlaubten Kilometer sind schon aufgebraucht; jeder weitere Kilometer kostet {eur_text(plan.mehrkm_satz)}"
            + (" (nach den Freikilometern)." if plan.freikm else ".")
        )
    elif erg.get("tempo_jahr") is not None and erg["prognose_differenz"] > 0:
        teile.append(
            f"Ohne Nachzahlung bleibst du, wenn du ab jetzt im Schnitt höchstens "
            f"{km_text(erg['erlaubt_pro_monat_mit_freikm'], 10)} pro Monat fährst "
            f"(ohne Freikilometer {km_text(erg['erlaubt_pro_monat'], 10)})."
        )
    if erg.get("abweichung_prozent") is not None and abs(erg["abweichung_prozent"]) > 10:
        teile.append(
            "Die Abweichung liegt über 10 % – viele Leasinggeber bieten dann eine Vertragsanpassung an. "
            "Trag so ein Angebot als „Angebot“ ein, dann rechnet der Leasingrechner es gegen."
        )
    return " ".join(teile)


def berechnen(
    v: Vertrag,
    jetzt: datetime,
    km_stand: float | None,
    verlauf: dict[date, float] | None = None,
    basis: str = STANDARD_BASIS,
) -> dict[str, Any]:
    """Alle Kennzahlen zum Zeitpunkt ``jetzt`` (naive Ortszeit)."""
    verlauf = verlauf or {}
    plan = plan_erstellen(v)
    heute = jetzt.date()
    e = float(plan.ende_tag)
    x_roh = _tage_seit(jetzt, plan.beginn)
    x = min(max(x_roh, 0.0), e)
    if x_roh < 0:
        zustand = "nicht_begonnen"
    elif x_roh >= e:
        zustand = "beendet"
    else:
        zustand = "laeuft"

    letzte_aenderung = max((a.datum for a in plan.angewendet if a.datum <= heute), default=None)
    soll_heute = plan.soll(x)
    soll_gesamt = plan.soll_gesamt
    rest_tage = max(e - x, 0.0)
    if zustand == "laeuft":
        rest_tage_ganz = (plan.ende - heute).days
        rest_text = zeitspanne_text(heute, plan.ende) if rest_tage_ganz > 0 else "letzter Vertragstag"
    elif zustand == "beendet":
        rest_tage_ganz, rest_text = 0, "abgelaufen"
    else:
        rest_tage_ganz = (plan.ende - plan.beginn).days + 1
        rest_text = f"beginnt am {datum_text(plan.beginn)}"

    erg: dict[str, Any] = {
        "typ": TYP,
        "fahrzeug": v.fahrzeug,
        "kennzeichen": v.kennzeichen,
        "leasinggeber": v.leasinggeber,
        "vertragsnummer": v.vertragsnummer,
        "zustand": zustand,
        "beginn": plan.beginn.isoformat(),
        "ende": plan.ende.isoformat(),
        "ende_urspruenglich": v.ende.isoformat(),
        "laufzeit_monate": round(plan.laufzeit_monate, 1),
        "monat_nr": _monat_nr(plan, heute),
        "restlaufzeit_tage": rest_tage_ganz,
        "restlaufzeit_text": rest_text,
        "fortschritt": round(x / e * 100, 1) if e > 0 else 0.0,
        "start_km": _r(plan.start_km),
        "soll_heute": _r(soll_heute),
        "soll_km_stand_heute": _r(plan.start_km + soll_heute),
        "soll_gesamt": _r(soll_gesamt),
        "soll_gesamt_berechnet": _r(plan.soll_gesamt_berechnet),
        "soll_gesamt_bestaetigt": plan.gesamt_vorgabe is not None,
        "soll_km_stand_ende": _r(plan.start_km + soll_gesamt),
        "freikm": _r(plan.freikm),
        "freikm_art": plan.freikm_art,
        "vertrags_km_jahr": _r(plan.km_jahr_am(min(max(heute, plan.beginn), plan.ende))),
        "mehrkm_satz": plan.mehrkm_satz,
        "minderkm_satz": plan.minderkm_satz,
        "minderkm_max": _r(plan.minderkm_max),
        "basis": basis if basis in BASEN else STANDARD_BASIS,
    }

    # Zahlungen
    posten = plan.monatsabrechnung()
    raten_gesamt = sum(p[2] for p in posten)
    raten_bezahlt = sum(p[2] for p in posten if p[0] <= heute)
    einmal_gesamt = sum(b for _, b, _ in plan.einmal)
    einmal_bezahlt = sum(b for d, b, _ in plan.einmal if d <= heute)
    vorab = (plan.sonderzahlung + plan.nebenkosten) if heute >= plan.beginn else 0.0
    erg.update(
        rate_aktuell=_r(plan.rate_am(min(max(heute, plan.beginn), plan.ende)), 2),
        raten_gesamt=_r(raten_gesamt, 2),
        bezahlt=_r(raten_bezahlt + einmal_bezahlt + vorab, 2),
        offen=_r(raten_gesamt - raten_bezahlt + einmal_gesamt - einmal_bezahlt + (plan.sonderzahlung + plan.nebenkosten - vorab), 2),
        sonderzahlung=_r(plan.sonderzahlung, 2),
        nebenkosten=_r(plan.nebenkosten, 2),
        einmal_gesamt=_r(einmal_gesamt, 2),
    )

    # Kilometer
    gefahren = None if km_stand is None else max(km_stand - plan.start_km, 0.0)
    erg["km_stand"] = _r(km_stand)
    erg["gefahren"] = _r(gefahren)
    tempo = tempi(plan, jetzt, km_stand, verlauf, letzte_aenderung) if km_stand is not None else {b: None for b in BASEN}
    erg["tempo"] = {b: (_r(t * TAGE_JAHR) if t is not None else None) for b, t in tempo.items()}
    erg["basen"] = [{"key": b, "name": BASIS_NAMEN[b], "km_jahr": erg["tempo"][b]} for b in BASEN]
    genutzt = erg["basis"] if tempo.get(erg["basis"]) is not None else BASIS_BEGINN
    tempo_tag = tempo.get(genutzt)
    erg["basis_genutzt"] = genutzt
    erg["basis_name"] = BASIS_NAMEN[genutzt]

    if gefahren is None:
        for schluessel in (
            "abweichung", "abweichung_prozent", "rest_km", "erlaubt_pro_tag", "erlaubt_pro_monat", "erlaubt_pro_monat_mit_freikm",
            "erlaubt_pro_jahr", "tempo_jahr", "tempo_monat", "tempo_tag", "prognose_gefahren_ende", "prognose_km_stand_ende",
            "prognose_differenz", "prognose_abrechnung", "prognose_abrechnung_km", "prognose_abrechnung_art",
            "abrechnung_vertragstempo", "abrechnung_vertragstempo_km", "gesamtkosten", "kosten_pro_monat", "kosten_pro_km",
            "kosten_pro_km_bisher",
        ):
            erg[schluessel] = None
        erg["status"] = "unbekannt" if zustand == "laeuft" else zustand
    else:
        abweichung = gefahren - soll_heute
        rest_km = soll_gesamt - gefahren
        pro_tag = max(rest_km, 0.0) / rest_tage if rest_tage >= 1 else 0.0
        pro_tag_frei = max(rest_km + plan.freikm, 0.0) / rest_tage if rest_tage >= 1 else 0.0
        prognose = gefahren + (tempo_tag or 0.0) * rest_tage
        differenz = prognose - soll_gesamt
        abr = plan.abrechnung(differenz)
        abr_vertrag = plan.abrechnung(abweichung if zustand == "laeuft" else gefahren - soll_gesamt)
        gesamt = raten_gesamt + plan.sonderzahlung + plan.nebenkosten + einmal_gesamt + abr["betrag"]
        grenze = max(250.0, 0.02 * soll_heute)
        if zustand != "laeuft":
            status = zustand
        elif abweichung > grenze:
            status = "ueber_plan"
        elif abweichung < -grenze:
            status = "unter_plan"
        else:
            status = "im_plan"
        erg.update(
            abweichung=_r(abweichung),
            abweichung_prozent=_r(abweichung / soll_heute * 100, 1) if soll_heute > 0 else None,
            rest_km=_r(rest_km),
            erlaubt_pro_tag=_r(pro_tag, 1),
            erlaubt_pro_monat=_r(pro_tag * TAGE_MONAT),
            erlaubt_pro_monat_mit_freikm=_r(pro_tag_frei * TAGE_MONAT),
            erlaubt_pro_jahr=_r(pro_tag * TAGE_JAHR),
            tempo_tag=_r(tempo_tag, 1) if tempo_tag is not None else None,
            tempo_monat=_r(tempo_tag * TAGE_MONAT) if tempo_tag is not None else None,
            tempo_jahr=_r(tempo_tag * TAGE_JAHR) if tempo_tag is not None else None,
            prognose_gefahren_ende=_r(prognose),
            prognose_km_stand_ende=_r(plan.start_km + prognose),
            prognose_differenz=_r(differenz),
            prognose_abrechnung=_r(abr["betrag"], 2),
            prognose_abrechnung_km=_r(abr["km"]),
            prognose_abrechnung_art=abr["art"],
            abrechnung_vertragstempo=_r(abr_vertrag["betrag"], 2),
            abrechnung_vertragstempo_km=_r(abr_vertrag["km"]),
            gesamtkosten=_r(gesamt, 2),
            kosten_pro_monat=_r(gesamt / plan.laufzeit_monate, 2) if plan.laufzeit_monate > 0 else None,
            kosten_pro_km=_r(gesamt / prognose, 4) if prognose > 0 else None,
            kosten_pro_km_bisher=_r(erg["bezahlt"] / gefahren, 4) if gefahren > 0 else None,
            status=status,
        )

    erg["empfehlung"] = _empfehlung(erg, plan)
    erg["zeitleiste"] = _zeitleiste(v, plan)
    erg["aenderungen_aktiv"] = sum(1 for a in v.aenderungen if a.status == STATUS_AKTIV)
    erg["verlauf"] = _verlauf_monate(plan, heute, verlauf, gefahren)
    erg["angebote"] = [
        angebot_vergleichen(v, a, jetzt, km_stand, tempo_tag)
        for a in sorted(v.aenderungen, key=lambda a: (a.datum, a.id))
        if a.status == STATUS_ANGEBOT
    ]
    erg["cockpit"] = _cockpit(v, plan, jetzt, verlauf, erg, tempo, tempo_tag)
    return erg


def _monat_nr(plan: Plan, heute: date) -> int:
    """Laufender Vertragsmonat (1 = erster Monat)."""
    if heute < plan.beginn:
        return 0
    jahre, monate, tage = zeitspanne(plan.beginn, min(heute, plan.ende) + timedelta(days=1))
    return jahre * 12 + monate + (1 if tage else 0)


# ---------------------------------------------------------------------------------------------------------------------
# Cockpit: Monats- und Jahreswerte, Prognosen je Basis, Szenarien und Gegenüberstellungen
# ---------------------------------------------------------------------------------------------------------------------

SZENARIO_KM_MONAT = (1500, 2000, 2500, 3000, 3500, 4000)


def _ist_bis(
    plan: Plan, d: date, heute: date, verlauf: dict[date, float], gefahren: float | None
) -> tuple[float | None, bool]:
    """Gefahrene km bis zum Ende von ``d`` (bis jetzt, wenn ``d`` heute oder später ist) – und ob der Wert geschätzt ist."""
    if d < plan.beginn:
        return 0.0, False
    if d >= heute:
        return gefahren, False
    km = km_am(verlauf, d)
    if km is None:
        return None, False
    return max(km - plan.start_km, 0.0), not km_am_genau(verlauf, d)


def _monate(plan: Plan, jetzt: datetime, verlauf: dict[date, float], gefahren: float | None) -> list[dict[str, Any]]:
    """Je Kalendermonat der Laufzeit: erlaubte und gefahrene km, kumulierte Abweichung, Rate."""
    heute = jetzt.date()
    x_jetzt = min(max(_tage_seit(jetzt, plan.beginn), 0.0), float(plan.ende_tag))
    raten = {monat: (faellig, betrag) for faellig, monat, betrag in plan.monatsabrechnung()}
    zeilen: list[dict[str, Any]] = []
    soll_vorher = 0.0
    ist_vorher: float | None = 0.0
    geschaetzt_vorher = False
    rate_kum = 0.0
    monat = date(plan.beginn.year, plan.beginn.month, 1)
    while monat <= plan.ende:
        erster = max(plan.beginn, monat)
        letzter = min(plan.ende, date(monat.year, monat.month, calendar.monthrange(monat.year, monat.month)[1]))
        zukunft = erster > heute
        laufend = not zukunft and letzter >= heute
        soll_kum = plan.soll_am_tagesende(letzter)
        faellig, betrag = raten.get(monat, (erster, 0.0))
        rate_kum += betrag
        if zukunft:
            ist_kum, geschaetzt_ende = None, False
        else:
            ist_kum, geschaetzt_ende = _ist_bis(plan, letzter, heute, verlauf, gefahren)
        ist_m = ist_kum - ist_vorher if ist_kum is not None and ist_vorher is not None else None
        # Monatswert = Stand am Monatsende − Stand am Vormonatsende: geschätzt, wenn einer der beiden geschätzt ist
        geschaetzt = ist_m is not None and (geschaetzt_ende or geschaetzt_vorher)
        soll_bezug = plan.soll(x_jetzt) if laufend else soll_kum
        zeilen.append(
            {
                "monat": monat.strftime("%Y-%m"),
                "tage": (letzter - erster).days + 1,
                "soll": _r(soll_kum - soll_vorher),
                "soll_bis_jetzt": _r(plan.soll(x_jetzt) - soll_vorher) if laufend else None,
                "soll_kum": _r(soll_kum),
                "ist": _r(ist_m),
                "ist_kum": _r(ist_kum),
                "abw_kum": _r(ist_kum - soll_bezug) if ist_kum is not None else None,
                "rate": round(betrag, 2),
                "rate_kum": round(rate_kum, 2),
                "bezahlt": faellig <= heute,
                "laufend": laufend,
                "zukunft": zukunft,
                "geschaetzt": geschaetzt,
            }
        )
        soll_vorher = soll_kum
        ist_vorher = ist_kum
        geschaetzt_vorher = geschaetzt_ende
        monat = monate_addieren(monat, 1)
    return zeilen


def _zeitraeume(
    plan: Plan,
    jetzt: datetime,
    verlauf: dict[date, float],
    gefahren: float | None,
    perioden: list[tuple[str, date, date]],
) -> list[dict[str, Any]]:
    """Erlaubt/gefahren/Raten je Zeitraum (Kalenderjahre oder Vertragsjahre)."""
    heute = jetzt.date()
    x_jetzt = min(max(_tage_seit(jetzt, plan.beginn), 0.0), float(plan.ende_tag))
    posten = plan.monatsabrechnung()
    zeilen: list[dict[str, Any]] = []
    for name, von, bis in perioden:
        von, bis = max(von, plan.beginn), min(bis, plan.ende)
        if bis < von:
            continue
        zukunft = von > heute
        laufend = not zukunft and bis >= heute
        soll_anfang = plan.soll(float(plan.tag(von)))
        soll = plan.soll_am_tagesende(bis) - soll_anfang
        soll_jetzt = None if zukunft else (plan.soll(x_jetzt) - soll_anfang if laufend else soll)
        if zukunft:
            ist, geschaetzt = None, False
        else:
            ende, g1 = _ist_bis(plan, bis, heute, verlauf, gefahren)
            anfang, g2 = _ist_bis(plan, von - timedelta(days=1), heute, verlauf, gefahren)
            ist = ende - anfang if ende is not None and anfang is not None else None
            geschaetzt = g1 or g2
        zeilen.append(
            {
                "name": name,
                "von": von.isoformat(),
                "bis": bis.isoformat(),
                "soll": _r(soll),
                "soll_bis_jetzt": _r(soll_jetzt),
                "ist": _r(ist),
                "differenz": _r(ist - soll_jetzt) if ist is not None and soll_jetzt is not None else None,
                "raten": round(sum(b for f, _, b in posten if von <= f <= bis), 2),
                "laufend": laufend,
                "zukunft": zukunft,
                "geschaetzt": geschaetzt,
            }
        )
    return zeilen


def _prognosen(plan: Plan, gefahren: float, rest_tage: float, tempo: dict[str, float | None]) -> list[dict[str, Any]]:
    zeilen = []
    for basis in BASEN:
        t = tempo.get(basis)
        zeile: dict[str, Any] = {"key": basis, "name": BASIS_NAMEN[basis], "km_jahr": None}
        if t is not None:
            prognose = gefahren + t * rest_tage
            differenz = prognose - plan.soll_gesamt
            abr = plan.abrechnung(differenz)
            zeile.update(
                km_jahr=_r(t * TAGE_JAHR),
                km_monat=_r(t * TAGE_MONAT),
                prognose_km_stand=_r(plan.start_km + prognose),
                prognose_gefahren=_r(prognose),
                differenz=_r(differenz),
                abrechnung=round(abr["betrag"], 2),
                abrechnung_km=_r(abr["km"]),
                art=abr["art"],
            )
        zeilen.append(zeile)
    return zeilen


def _szenarien(
    plan: Plan, gefahren: float, rest_tage: float, besondere: list[tuple[float | None, str]]
) -> list[dict[str, Any]]:
    """Was wäre, wenn ich ab jetzt x km pro Monat fahre?"""
    werte: dict[int, list[str]] = {k: [] for k in SZENARIO_KM_MONAT}
    for wert, label in besondere:
        if wert is not None and wert > 0:
            werte.setdefault(round(wert), []).append(label)
    zeilen = []
    for km_monat in sorted(werte):
        prognose = gefahren + km_monat / TAGE_MONAT * rest_tage
        differenz = prognose - plan.soll_gesamt
        abr = plan.abrechnung(differenz)
        zeilen.append(
            {
                "km_monat": km_monat,
                "km_jahr": _r(km_monat * 12),
                "label": " · ".join(werte[km_monat]),
                "prognose_km_stand": _r(plan.start_km + prognose),
                "differenz": _r(differenz),
                "abrechnung": round(abr["betrag"], 2),
                "abrechnung_km": _r(abr["km"]),
                "art": abr["art"],
            }
        )
    return zeilen


def _vertragsdaten(v: Vertrag, plan: Plan, szenario: dict[str, Any]) -> dict[str, Any]:
    abr = szenario.get("abrechnung") or {}
    return {
        "beginn": plan.beginn.isoformat(),
        "ende": plan.ende.isoformat(),
        "laufzeit_monate": round(plan.laufzeit_monate, 1),
        "km_jahr": _r(plan.km_abschnitte[-1][1]),
        "soll_gesamt": _r(plan.soll_gesamt),
        "rate": round(plan.raten[-1][1], 2),
        "sonderzahlung": round(plan.sonderzahlung, 2),
        "mehrkm_satz": plan.mehrkm_satz,
        "minderkm_satz": plan.minderkm_satz,
        "freikm": _r(plan.freikm),
        "freikm_art": plan.freikm_art,
        "minderkm_max": _r(plan.minderkm_max),
        "raten_gesamt": round(szenario["raten_gesamt"], 2),
        "prognose_gefahren_ende": _r(szenario["prognose_gefahren_ende"]),
        "prognose_differenz": _r(szenario["prognose_differenz"]),
        "abrechnung": round(abr["betrag"], 2) if abr else None,
        "abrechnung_km": _r(abr.get("km")) if abr else None,
        "gesamtkosten": round(szenario["gesamtkosten"], 2) if szenario["gesamtkosten"] is not None else None,
        "kosten_pro_monat": round(szenario["kosten_pro_monat"], 2) if szenario["kosten_pro_monat"] is not None else None,
        "kosten_pro_km": round(szenario["kosten_pro_km"], 4) if szenario["kosten_pro_km"] is not None else None,
    }


def _vertragsvergleich(
    v: Vertrag, jetzt: datetime, km_stand: float | None, verlauf: dict[date, float], tempo_tag: float | None
) -> dict[str, Any]:
    """Ursprünglicher Vertrag (ohne Änderungen) gegen den heutigen Stand – bei gleichem Fahrtempo."""
    heute = jetzt.date()
    ergebnisse = {}
    for name, plan in (("ursprung", plan_erstellen(replace(v, aenderungen=()))), ("aktuell", plan_erstellen(v))):
        km = km_stand
        if km_stand is not None and plan.ende < heute:
            # Vertrag wäre schon ausgelaufen: Stand am damaligen Vertragsende
            km = km_am(verlauf, plan.ende) or km_stand
        ergebnisse[name] = _vertragsdaten(v, plan, _szenario(plan, jetzt, km, tempo_tag))
    u, a = ergebnisse["ursprung"], ergebnisse["aktuell"]
    hat_aenderungen = any(x.status == STATUS_AKTIV for x in v.aenderungen)
    fazit = ""
    if hat_aenderungen and u["kosten_pro_monat"] is not None and a["kosten_pro_monat"] is not None:
        diff = u["kosten_pro_monat"] - a["kosten_pro_monat"]
        fazit = (
            f"Mit den Vertragsänderungen kostet das Auto voraussichtlich {eur_text(a['kosten_pro_monat'])} statt "
            f"{eur_text(u['kosten_pro_monat'])} pro Monat (inkl. Kilometer-Abrechnung) – "
            f"{eur_text(abs(diff))} {'weniger' if diff >= 0 else 'mehr'}."
        )
        u_abr = max(0.0, u["abrechnung"] or 0.0)
        a_abr = max(0.0, a["abrechnung"] or 0.0)
        if u_abr > 0 or a_abr > 0:
            fazit += (
                f" Ohne Änderung kämen am {datum_text(date.fromisoformat(u['ende']))} etwa {eur_text(u_abr)} "
                f"Mehrkilometer-Kosten auf dich zu, so sind es etwa {eur_text(a_abr)}."
            )
    return {"hat_aenderungen": hat_aenderungen, "ursprung": u, "aktuell": a, "fazit": fazit}


HISTORIE_FELDER = (
    "ende", "laufzeit_monate", "km_jahr", "soll_gesamt", "rate", "mehrkm_satz", "minderkm_satz", "freikm",
    "minderkm_max", "sonderzahlung",
)


def _vertragshistorie(
    v: Vertrag, jetzt: datetime, km_stand: float | None, verlauf: dict[date, float], tempo_tag: float | None
) -> list[dict[str, Any]]:
    """Listenansicht: Erstvertrag, danach jede angenommene Änderung mit dem Stand danach, zuletzt offene Angebote."""
    heute = jetzt.date()
    aktive = sorted((a for a in v.aenderungen if a.status == STATUS_AKTIV), key=lambda a: (a.datum, a.id))
    angebote = sorted((a for a in v.aenderungen if a.status == STATUS_ANGEBOT), key=lambda a: (a.datum, a.id))

    def _werte(plan: Plan) -> dict[str, Any]:
        km = km_stand
        if km_stand is not None and plan.ende < heute:
            km = km_am(verlauf, plan.ende) or km_stand
        werte = _vertragsdaten(v, plan, _szenario(plan, jetzt, km, tempo_tag))
        werte["km_jahr_ab"] = plan.km_abschnitte[-1][0].isoformat()
        werte["rate_ab"] = plan.raten[-1][0].isoformat()
        return werte

    zeilen: list[dict[str, Any]] = []
    vorher: dict[str, Any] | None = None
    for i in range(len(aktive) + 1):
        werte = _werte(plan_erstellen(replace(v, aenderungen=tuple(aktive[:i]))))
        if i == 0:
            zeile = {"art": "erstvertrag", "datum": v.beginn.isoformat(), "titel": "Erstvertrag", "notiz": "", "aenderung": None}
        else:
            a = aktive[i - 1]
            zeile = {
                "art": "aenderung",
                "datum": a.datum.isoformat(),
                "titel": a.titel or "Vertragsänderung",
                "notiz": a.notiz,
                "aenderung": a.als_dict(),
            }
        zeile["nr"] = i
        zeile["werte"] = werte
        zeile["vorher"] = {k: vorher[k] for k in HISTORIE_FELDER} if vorher else None
        zeile["geaendert"] = [k for k in HISTORIE_FELDER if vorher is not None and werte[k] != vorher[k]]
        zeilen.append(zeile)
        vorher = werte
    aktuell = vorher
    for a in angebote:
        werte = _werte(plan_erstellen(replace(v, aenderungen=(*aktive, replace(a, status=STATUS_AKTIV)))))
        zeilen.append(
            {
                "art": "angebot",
                "nr": None,
                "datum": a.datum.isoformat(),
                "titel": a.titel or "Angebot",
                "notiz": a.notiz,
                "aenderung": a.als_dict(),
                "werte": werte,
                "vorher": {k: aktuell[k] for k in HISTORIE_FELDER} if aktuell else None,
                "geaendert": [k for k in HISTORIE_FELDER if aktuell is not None and werte[k] != aktuell[k]],
            }
        )
    return zeilen


def _cockpit(
    v: Vertrag,
    plan: Plan,
    jetzt: datetime,
    verlauf: dict[date, float],
    erg: dict[str, Any],
    tempo: dict[str, float | None],
    tempo_tag: float | None,
) -> dict[str, Any]:
    """Zusatzdaten für die Cockpit-Karte."""
    heute = jetzt.date()
    gefahren = None if erg.get("gefahren") is None else max((erg["km_stand"] or 0) - plan.start_km, 0.0)
    e = float(plan.ende_tag)
    x = min(max(_tage_seit(jetzt, plan.beginn), 0.0), e)
    rest_tage = max(e - x, 0.0)
    monate = _monate(plan, jetzt, verlauf, gefahren)

    kalenderjahre = [(str(j), date(j, 1, 1), date(j, 12, 31)) for j in range(plan.beginn.year, plan.ende.year + 1)]
    vertragsjahre = []
    n = 0
    while monate_addieren(plan.beginn, 12 * n) <= plan.ende:
        von = monate_addieren(plan.beginn, 12 * n)
        bis = monate_addieren(plan.beginn, 12 * (n + 1)) - timedelta(days=1)
        vertragsjahre.append((f"{n + 1}. Vertragsjahr", von, bis))
        n += 1

    posten = plan.monatsabrechnung()
    naechste = next(((f, b) for f, _, b in posten if f > heute), None)
    raten_offen_anzahl = sum(1 for f, _, _ in posten if f > heute)
    kosten_fix = (erg.get("raten_gesamt") or 0) + plan.sonderzahlung + plan.nebenkosten + (erg.get("einmal_gesamt") or 0)

    cockpit: dict[str, Any] = {
        "monate": monate,
        "kalenderjahre": _zeitraeume(plan, jetzt, verlauf, gefahren, kalenderjahre),
        "vertragsjahre": _zeitraeume(plan, jetzt, verlauf, gefahren, vertragsjahre),
        "vertragsvergleich": _vertragsvergleich(v, jetzt, erg.get("km_stand"), verlauf, tempo_tag),
        "historie": _vertragshistorie(v, jetzt, erg.get("km_stand"), verlauf, tempo_tag),
        "naechste_rate": {"datum": naechste[0].isoformat(), "betrag": naechste[1]} if naechste else None,
        "raten_offen_anzahl": raten_offen_anzahl,
        "laufzeit_tage": int(e),
        "vergangene_tage": int(x),
        "kosten_pro_tag": round(erg["gesamtkosten"] / e, 2) if erg.get("gesamtkosten") is not None and e > 0 else None,
        "kosten_aufteilung": {
            "raten_bezahlt": round(sum(b for f, _, b in posten if f <= heute), 2),
            "raten_offen": round(sum(b for f, _, b in posten if f > heute), 2),
            "sonstiges": round(plan.sonderzahlung + plan.nebenkosten + (erg.get("einmal_gesamt") or 0), 2),
            "abrechnung": erg.get("prognose_abrechnung"),
        },
        "ringe": {
            "laufzeit": erg.get("fortschritt"),
            "kilometer": round(gefahren / plan.soll_gesamt * 100, 1) if gefahren is not None and plan.soll_gesamt else None,
            "kosten": round((erg.get("bezahlt") or 0) / kosten_fix * 100, 1) if kosten_fix else None,
        },
        "prognosen": [],
        "szenarien": [],
        "budget": None,
        "statistik": {},
    }
    if gefahren is None:
        return cockpit

    cockpit["prognosen"] = _prognosen(plan, gefahren, rest_tage, tempo)
    if rest_tage >= 1:
        cockpit["szenarien"] = _szenarien(
            plan,
            gefahren,
            rest_tage,
            [
                (erg.get("erlaubt_pro_monat"), "genau im Rahmen"),
                (erg.get("erlaubt_pro_monat_mit_freikm"), "mit Freikilometern"),
                (erg.get("tempo_monat"), "dein Tempo"),
            ],
        )
    # Wann sind die erlaubten Kilometer aufgebraucht?
    if tempo_tag and tempo_tag > 0:
        def _datum(rest: float) -> str | None:
            if rest <= 0:
                return None
            return (jetzt + timedelta(days=rest / tempo_tag)).date().isoformat()

        rest = plan.soll_gesamt - gefahren
        ohne = _datum(rest)
        mit = _datum(rest + plan.freikm)
        cockpit["budget"] = {
            "aufgebraucht": rest <= 0,
            "datum": ohne,
            "datum_mit_freikm": mit,
            "monate_vor_ende": round((plan.ende - date.fromisoformat(ohne)).days / TAGE_MONAT, 1) if ohne else None,
        }
    # Kennzahlen aus den Monaten
    vergangen = [m for m in monate if m["ist"] is not None and not m["laufend"] and not m["geschaetzt"] and m["tage"] >= 28]
    km_jahr_jetzt = erg.get("vertrags_km_jahr") or 0
    statistik: dict[str, Any] = {
        "km_pro_tag_schnitt": round(gefahren / x, 1) if x >= 1 else None,
        "abweichung_monate": round(erg["abweichung"] / (km_jahr_jetzt / 12), 1) if erg.get("abweichung") is not None and km_jahr_jetzt else None,
        "monate_ueber_soll": sum(1 for m in vergangen if m["ist"] > m["soll"]),
        "monate_unter_soll": sum(1 for m in vergangen if m["ist"] <= m["soll"]),
    }
    if vergangen:
        hoch = max(vergangen, key=lambda m: m["ist"])
        tief = min(vergangen, key=lambda m: m["ist"])
        statistik["staerkster_monat"] = {"monat": hoch["monat"], "km": hoch["ist"]}
        statistik["ruhigster_monat"] = {"monat": tief["monat"], "km": tief["ist"]}
        statistik["schnitt_monat"] = _r(sum(m["ist"] for m in vergangen) / len(vergangen))
    cockpit["statistik"] = statistik
    return cockpit


# ---------------------------------------------------------------------------------------------------------------------
# Abgleich mit dem Konto (Abbuchungen aus „peBs Kontoauszüge“)
# ---------------------------------------------------------------------------------------------------------------------

_KONTO_FUELL = {"gmbh", "ag", "se", "kg", "co", "mbh", "deutschland", "germany", "bank", "leasing", "financial",
                "services", "service", "finance", "automotive", "fleet", "die", "der", "und", "the", "europe", "eu"}
_MONATSNAMEN = ("Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober",
                "November", "Dezember")
KONTO_KARENZ_TAGE = 20  # so lange nach Monatsbeginn darf die Abbuchung auf sich warten lassen


def konto_text(s: Any) -> str:
    t = str(s or "").lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        t = t.replace(a, b)
    return t


def konto_suchwort(leasinggeber: str | None) -> str | None:
    """Suchwort für die Abbuchungen: erstes aussagekräftiges Wort des Leasinggebers („Nordlicht Autoleasing GmbH“ → nordlicht)."""
    for wort in re.split(r"[^a-z0-9]+", konto_text(leasinggeber)):
        if len(wort) >= 3 and wort not in _KONTO_FUELL and not wort.isdigit():
            return wort
    return None


def konto_passt(gegenpartei: Any, wort: str) -> bool:
    """Gegenpartei gehört zum Leasinggeber: ein Wort beginnt mit dem Suchwort („Nordlicht Auto Leasing“, nicht „Camping Nord Licht“)."""
    return any(teil.startswith(wort) for teil in re.split(r"[^a-z0-9]+", konto_text(gegenpartei)) if teil)


def _monat_lang(m: date) -> str:
    return f"{_MONATSNAMEN[m.month - 1]} {m.year}"


def konto_abgleich(
    v: Vertrag,
    buchungen: list[dict[str, Any]],
    heute: date,
    konto_von: date | None = None,
    konto_bis: date | None = None,
    suchwort: str | None = None,
) -> dict[str, Any]:
    """Abbuchungen des Leasinggebers laut Kontoauszug gegen die Raten laut Vertrag.

    Je Kalendermonat wird die Rate laut Vertrag mit den Abbuchungen dieses Monats verglichen. Auffällig ist ein Monat
    erst, wenn sich die Abweichung nicht mit dem Vor- oder Folgemonat ausgleicht (Leasinggeber buchen den ersten
    Teilmonat oft mit dem zweiten ab und holen eine Ratenänderung im Folgemonat nach). Eine Gutschrift mit dem Betrag
    einer früheren Abbuchung (bis 90 Tage) hebt diese auf, z. B. eine zurückgezahlte doppelte Abbuchung.
    """
    plan = plan_erstellen(v)
    stand = min(konto_bis or heute, heute)
    roh: list[dict[str, Any]] = []
    for b in buchungen:
        d = datum(b.get("datum"))
        betrag = _zahl(b.get("betrag"))
        if d is None or not betrag:
            continue
        roh.append({"datum": d, "betrag": round(betrag, 2), "zweck": str(b.get("zweck") or "").strip()[:60],
                    "konto": str(b.get("konto") or "")})
    roh.sort(key=lambda x: x["datum"])
    abbuchungen = [x for x in roh if x["betrag"] < 0]
    erstattet: list[dict[str, Any]] = []
    gutschriften: list[dict[str, Any]] = []
    for g in (x for x in roh if x["betrag"] > 0):
        treffer = next((a for a in reversed(abbuchungen) if not a.get("weg") and abs(a["betrag"] + g["betrag"]) <= 0.01
                        and timedelta(0) <= g["datum"] - a["datum"] <= timedelta(days=90)), None)
        if treffer:
            treffer["weg"] = True
            erstattet.append({"abgebucht": treffer["datum"].isoformat(), "zurueck": g["datum"].isoformat(),
                              "betrag": g["betrag"]})
        else:
            gutschriften.append({"datum": g["datum"].isoformat(), "betrag": g["betrag"], "zweck": g["zweck"]})
    abbuchungen = [a for a in abbuchungen if not a.get("weg")]

    erster = date(konto_von.year, konto_von.month, 1) if konto_von else None
    monate: list[dict[str, Any]] = []
    im_vertrag: set[int] = set()
    for faellig, monat, soll in plan.monatsabrechnung():
        if faellig > stand:
            break
        if erster and monat < erster:
            continue
        treffer = [i for i, a in enumerate(abbuchungen) if (a["datum"].year, a["datum"].month) == (monat.year, monat.month)]
        im_vertrag.update(treffer)
        liste = [abbuchungen[i] for i in treffer]
        ist = round(-sum(a["betrag"] for a in liste), 2)
        monate.append({
            "monat": monat.isoformat()[:7], "faellig": faellig.isoformat(), "soll": round(soll, 2), "ist": ist,
            "anzahl": len(liste), "diff": round(ist - soll, 2),
            "buchungen": [[a["datum"].isoformat(), round(-a["betrag"], 2)] for a in liste],
            "vollstaendig": stand >= monat + timedelta(days=KONTO_KARENZ_TAGE) or ist >= soll - 0.01,
            "art": "ok",
        })

    def toleranz(m: dict[str, Any]) -> float:
        return max(2.0, m["soll"] * 0.03)

    for i, m in enumerate(monate):
        if not m["vollstaendig"]:
            m["art"] = "offen" if m["anzahl"] == 0 else "ok"
            continue
        if abs(m["diff"]) <= toleranz(m):
            continue
        vorher = monate[i - 1] if i else None
        nachher = monate[i + 1] if i + 1 < len(monate) else None
        if vorher and abs(vorher["diff"] + m["diff"]) <= toleranz(m):
            m["art"] = "ausgleich"
            continue
        if nachher and nachher["vollstaendig"] and abs(m["diff"] + nachher["diff"]) <= toleranz(m):
            m["art"] = "ausgleich"
            continue
        betraege = [b for _, b in m["buchungen"]]
        if len(betraege) >= 2 and len(set(betraege)) < len(betraege) and m["diff"] > 0:
            m["art"] = "doppelt"
        elif m["anzahl"] == 0:
            m["art"] = "fehlt"
        else:
            m["art"] = "mehr" if m["diff"] > 0 else "weniger"

    auffaellig: list[dict[str, Any]] = []
    # gleiche Abweichung in den letzten Monaten = Rate im Vertrag stimmt nicht (statt einer Meldung je Monat)
    rest = [m for m in monate if m["vollstaendig"]]
    serie: list[dict[str, Any]] = []
    for m in reversed(rest):
        if m["art"] in ("mehr", "weniger") and m["anzahl"] == 1 and (not serie or abs(m["ist"] - serie[0]["ist"]) <= 0.01):
            serie.insert(0, m)
        else:
            break
    if len(serie) >= 2:
        for m in serie:
            m["art"] = "rate"
        auffaellig.append({
            "art": "rate", "monat": serie[0]["monat"], "wichtig": False, "betrag": serie[-1]["ist"], "soll": serie[-1]["soll"],
            "text": f"Seit {_monat_lang(date.fromisoformat(serie[0]['monat'] + '-01'))} werden {eur_text(serie[-1]['ist'])} "
                    f"abgebucht, laut Vertrag sind es {eur_text(serie[-1]['soll'])} – Vertragsänderung eintragen?",
        })
    for m in monate:
        name = _monat_lang(date.fromisoformat(m["monat"] + "-01"))
        if m["art"] == "doppelt":
            gesehen: dict[float, str] = {}
            doppel = None
            for d, b in m["buchungen"]:
                if b in gesehen:
                    doppel = (gesehen[b], d, b)
                    break
                gesehen[b] = d
            erst, zweit, betrag = doppel or (m["buchungen"][0][0], m["buchungen"][-1][0], m["diff"])
            frist = date.fromisoformat(zweit) + timedelta(days=56)
            rueckgabe = (f" Eine SEPA-Lastschrift lässt sich bis {datum_text(frist)} über die Bank zurückgeben."
                         if frist >= heute else "")
            auffaellig.append({
                "art": "doppelt", "monat": m["monat"], "wichtig": True, "betrag": betrag, "frist": frist.isoformat(),
                "text": f"{name}: {eur_text(betrag)} doppelt abgebucht ({datum_text(date.fromisoformat(erst))} und "
                        f"{datum_text(date.fromisoformat(zweit))}), keine Erstattung gefunden – beim Leasinggeber "
                        f"nachfragen.{rueckgabe}",
            })
        elif m["art"] == "fehlt":
            auffaellig.append({"art": "fehlt", "monat": m["monat"], "wichtig": True, "betrag": m["soll"],
                               "text": f"{name}: keine Abbuchung gefunden (Rate {eur_text(m['soll'])}) – bezahlt? "
                                       "Sonst droht eine Mahnung."})
        elif m["art"] in ("mehr", "weniger"):
            auffaellig.append({"art": m["art"], "monat": m["monat"], "wichtig": m["art"] == "mehr", "betrag": m["diff"],
                               "text": f"{name}: {eur_text(m['ist'])} abgebucht statt {eur_text(m['soll'])} "
                                       f"({'+' if m['diff'] > 0 else '−'}{eur_text(abs(m['diff']))}) – Gebühr, "
                                       "Nachberechnung oder Vertragsänderung?"})
    sonstige = [{"datum": a["datum"].isoformat(), "betrag": round(-a["betrag"], 2), "zweck": a["zweck"]}
                for i, a in enumerate(abbuchungen) if i not in im_vertrag and a["datum"] <= stand]
    for s in sonstige:
        zweck = f" („{s['zweck']}“)" if s["zweck"] else ""
        auffaellig.append({"art": "sonstige", "monat": s["datum"][:7], "wichtig": False, "betrag": s["betrag"],
                           "text": f"Abbuchung außerhalb der Vertragsmonate: {datum_text(date.fromisoformat(s['datum']))} "
                                   f"{eur_text(s['betrag'])}{zweck}."})
    summe_soll = round(sum(m["soll"] for m in monate), 2)
    summe_ist = round(sum(m["ist"] for m in monate) - sum(g["betrag"] for g in gutschriften
                                                           if not erster or g["datum"] >= erster.isoformat()), 2)
    letzte = abbuchungen[-1] if abbuchungen else None
    return {
        "verfuegbar": True,
        "suchwort": suchwort,
        "stand": stand.isoformat(),
        "von": monate[0]["monat"] if monate else None,
        "monate": monate[-60:],
        "raten": len(monate),
        "raten_bezahlt": sum(1 for m in monate if m["art"] not in ("fehlt", "offen")),
        "abbuchungen": len(abbuchungen),
        "summe_soll": summe_soll,
        "summe_ist": summe_ist,
        "differenz": round(summe_ist - summe_soll, 2),
        "toleranz": round(max(2.0, 0.005 * summe_soll), 2),
        "letzte": {"datum": letzte["datum"].isoformat(), "betrag": round(-letzte["betrag"], 2)} if letzte else None,
        "erstattet": erstattet,
        "gutschriften": gutschriften,
        "sonstige": sonstige,
        "auffaellig": auffaellig,
    }

