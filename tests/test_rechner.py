"""Tests des Rechenkerns mit einem erfundenen Beispielvertrag (Verlängerung mit mehr Kilometern) und einfachen
Grenzfällen. Alle Namen, Nummern, Beträge und Kilometerstände sind ausgedacht."""

from __future__ import annotations

import importlib.util
import sys
from datetime import date, datetime
from pathlib import Path

import pytest

_PFAD = Path(__file__).parents[1] / "custom_components" / "pebs_leasingrechner" / "rechner.py"
_SPEC = importlib.util.spec_from_file_location("rechner", _PFAD)
rechner = importlib.util.module_from_spec(_SPEC)
sys.modules["rechner"] = rechner
_SPEC.loader.exec_module(rechner)

BEISPIEL = {
    "fahrzeug": "Beispiel EV",
    "kennzeichen": "XX-YZ 123",
    "leasinggeber": "Nordlicht Autoleasing GmbH",
    "vertragsnummer": "0000.000.000",
    "beginn": "2025-09-04",
    "laufzeit_monate": 48,
    "km_jahr": 18000,
    "rate": 289.0,
    "start_km": 0,
    "mehrkm_satz": 0.12,
    "minderkm_satz": 0.03,
    "freikm": 2000,
    "freikm_art": "freibetrag",
    "minderkm_max": 8000,
    "aenderungen": [
        {
            "id": "a2026",
            "datum": "2026-10-01",
            "titel": "Vertragsanpassung (12 Monate Verlängerung)",
            "status": "aktiv",
            "rate": 319.0,
            "km_jahr": 30000,
            "ende": "2030-09-03",
            "km_gesamt": 137000,
            "mehrkm_satz": 0.10,
        }
    ],
}
KM_JETZT = 69400


def _verlauf() -> dict[date, float]:
    # Monatsend-Stände wie aus der Langzeitstatistik eines Kilometer-Sensors (erfunden; Januar 2026 fehlt)
    return {
        date(2025, 9, 20): 1100,
        date(2025, 9, 30): 1700,
        date(2025, 10, 31): 3400,
        date(2025, 11, 30): 5200,
        date(2025, 12, 31): 5700,
        date(2026, 2, 28): 11200,
        date(2026, 3, 31): 13600,
        date(2026, 4, 30): 16200,
        date(2026, 5, 31): 18900,
        date(2026, 6, 30): 22000,
        date(2026, 7, 31): 24800,
        date(2026, 8, 31): 27500,
        date(2026, 9, 30): 29500,
        date(2026, 10, 31): 31800,
        date(2026, 11, 30): 34700,
        date(2026, 12, 31): 37200,
        date(2027, 1, 31): 40300,
        date(2027, 2, 28): 42900,
        date(2027, 3, 31): 46100,
        date(2027, 4, 30): 49400,
        date(2027, 5, 31): 52700,
        date(2027, 6, 30): 55900,
        date(2027, 7, 31): 58700,
        date(2027, 8, 31): 59700,
        date(2027, 9, 30): 62400,
        date(2027, 10, 31): 65600,
        date(2027, 11, 30): 69100,
    }


JETZT = datetime(2027, 12, 4, 23, 0)  # noqa: DTZ001 – der Rechenkern arbeitet bewusst mit naiver Ortszeit


def test_grundvertrag_genau_72000_km_und_ende():
    v = rechner.vertrag_aus_einstellungen({**BEISPIEL, "aenderungen": []})
    plan = rechner.plan_erstellen(v)
    assert v.ende == date(2029, 9, 3)
    assert plan.soll_gesamt == pytest.approx(72000, abs=0.01)  # 48 Monate × 18.000 km/Jahr
    assert plan.laufzeit_monate == pytest.approx(48)


def test_beispiel_mit_aenderung_soll_und_restlaufzeit():
    v = rechner.vertrag_aus_einstellungen(BEISPIEL)
    plan = rechner.plan_erstellen(v)
    assert plan.ende == date(2030, 9, 3)
    assert plan.laufzeit_monate == pytest.approx(60)
    # eigene Rechnung (tagesgenau) und bestätigte Gesamtlaufleistung
    # 392 Tage (04.09.2025–30.09.2026) mit 18.000 km/Jahr, 1.434 Tage (01.10.2026–03.09.2030) mit 30.000 km/Jahr
    assert plan.soll_gesamt_berechnet == pytest.approx(392 * 18000 / 365.25 + 1434 * 30000 / 365.25, abs=2)
    assert plan.soll_gesamt == 137000
    # bis 30.09.2026 gelten 18.000 km/Jahr (392 Tage), gestreckt auf 137.000
    faktor = 137000 / plan.soll_gesamt_berechnet
    assert plan.soll_am_tagesende(date(2026, 9, 30)) == pytest.approx(392 * 18000 / 365.25 * faktor, abs=0.5)
    erg = rechner.berechnen(v, JETZT, KM_JETZT, _verlauf(), "365_tage")
    assert erg["restlaufzeit_tage"] == 1004
    assert erg["restlaufzeit_text"] == "2 Jahre, 8 Monate, 30 Tage"
    assert erg["monat_nr"] == 28
    # (392 × 18.000 + ≈ 430 × 30.000) / 365,25 × Faktor ≈ 54.600 km
    assert 54400 < erg["soll_heute"] < 54800
    assert erg["abweichung"] == erg["gefahren"] - erg["soll_heute"]
    assert erg["status"] == "ueber_plan"
    assert erg["rate_aktuell"] == 319.0
    assert erg["vertrags_km_jahr"] == pytest.approx(30000 * faktor, abs=1)


def test_beispiel_zahlungen():
    v = rechner.vertrag_aus_einstellungen(BEISPIEL)
    erg = rechner.berechnen(v, JETZT, KM_JETZT, _verlauf())
    # Sept 2025 anteilig (27/30), Okt 2025–Sep 2026 (12 × 289,00), Okt 2026–Dez 2027 (15 × 319,00)
    assert erg["bezahlt"] == pytest.approx(round(289.0 * 27 / 30, 2) + 12 * 289.0 + 15 * 319.0, abs=0.02)
    # Jan 2028–Aug 2030 (32 × 319,00) + Sep 2030 anteilig (3/30)
    assert erg["offen"] == pytest.approx(32 * 319.0 + round(319.0 * 3 / 30, 2), abs=0.02)


def test_beispiel_prognose_und_abrechnung():
    v = rechner.vertrag_aus_einstellungen(BEISPIEL)
    erg = rechner.berechnen(v, JETZT, KM_JETZT, _verlauf(), "365_tage")
    assert erg["basis_genutzt"] == "365_tage"
    # km am 04.12.2026 ≈ 34.700 + 4/31 × 2.500 ≈ 35.020 → ≈ 34.380 km im letzten Jahr
    assert 33800 < erg["tempo_jahr"] < 35000
    # bis zum Ende (1.004 Tage) ≈ 94.500 km dazu → ≈ 163.900 km, gut 26.000 km mehr als erlaubt
    assert erg["prognose_differenz"] > 25000
    erwartet = (erg["prognose_differenz"] - 2000) * 0.10
    assert erg["prognose_abrechnung"] == pytest.approx(erwartet, abs=1)
    assert erg["prognose_abrechnung_art"] == "mehr"
    # bei Vertragstempo ab heute bleibt nur die heutige Abweichung (minus Freikilometer)
    assert erg["abrechnung_vertragstempo"] == pytest.approx((erg["abweichung"] - 2000) * 0.10, abs=1)
    assert "Nachzahlung" in erg["empfehlung"]
    # Basis „seit Beginn“
    erg2 = rechner.berechnen(v, JETZT, KM_JETZT, _verlauf(), "seit_beginn")
    # 69.400 km in ≈ 822 Tagen → ≈ 30.840 km/Jahr
    assert 30300 < erg2["tempo_jahr"] < 31300
    # Basis „seit letzter Änderung“: (69.400 − 29.500) / Tage seit 01.10.2026
    erg3 = rechner.berechnen(v, JETZT, KM_JETZT, _verlauf(), "seit_aenderung")
    tage = (JETZT - datetime(2026, 10, 1)).total_seconds() / 86400  # noqa: DTZ001 – der Rechenkern arbeitet bewusst mit naiver Ortszeit
    assert erg3["tempo_jahr"] == pytest.approx((KM_JETZT - 29500) / tage * 365.25, abs=2)


def test_verlauf_fuer_karte():
    v = rechner.vertrag_aus_einstellungen(BEISPIEL)
    erg = rechner.berechnen(v, JETZT, KM_JETZT, _verlauf())
    punkte = erg["verlauf"]
    assert punkte[0] == {"datum": "2025-09-04", "soll": 0, "ist": 0}
    assert punkte[-1]["datum"] == "2030-09-03"
    sept = next(p for p in punkte if p["datum"] == "2026-09-30")
    assert sept["ist"] == 29500
    heute = next(p for p in punkte if p.get("heute"))
    assert heute["ist"] == KM_JETZT
    assert [p["datum"] for p in punkte] == sorted(p["datum"] for p in punkte)


def test_angebot_vergleich():
    angebot = {
        "id": "neu",
        "datum": "2028-01-01",
        "titel": "Angebot 40.000 km",
        "status": "angebot",
        "rate": 349.0,
        "km_jahr": 40000,
        "mehrkm_satz": 0.09,
    }
    v = rechner.vertrag_aus_einstellungen({**BEISPIEL, "aenderungen": BEISPIEL["aenderungen"] + [angebot]})
    erg = rechner.berechnen(v, JETZT, KM_JETZT, _verlauf(), "365_tage")
    # Angebote ändern die Hauptrechnung nicht
    assert erg["rate_aktuell"] == 319.0
    assert len(erg["angebote"]) == 1
    a = erg["angebote"][0]
    assert a["gleiche_laufzeit"] is True
    assert a["mit"]["soll_gesamt"] > a["ohne"]["soll_gesamt"]
    assert a["ersparnis_gesamt"] == pytest.approx(a["ohne"]["gesamtkosten"] - a["mit"]["gesamtkosten"], abs=0.02)
    assert "Angebot" in a["fazit"]


def test_freigrenze_und_minderkm_deckel():
    v = rechner.vertrag_aus_einstellungen(
        {**BEISPIEL, "aenderungen": [], "freikm_art": "freigrenze", "mehrkm_satz": 0.1, "minderkm_satz": 0.05}
    )
    plan = rechner.plan_erstellen(v)
    assert plan.abrechnung(1500)["betrag"] == 0  # innerhalb der Freigrenze (2.000 km)
    assert plan.abrechnung(3000)["betrag"] == pytest.approx(300)  # darüber: jeder Kilometer
    assert plan.abrechnung(-20000)["km"] == 8000  # Deckel
    v2 = rechner.vertrag_aus_einstellungen({**BEISPIEL, "aenderungen": [], "mehrkm_satz": 0.1})
    assert rechner.plan_erstellen(v2).abrechnung(3000)["betrag"] == pytest.approx(100)  # Freibetrag: (3.000 − 2.000) × 0,10


def test_rueckwirkend_und_kilometerpaket():
    basis = {**BEISPIEL, "aenderungen": []}
    rueck = {**basis, "aenderungen": [{"id": "r", "datum": "2026-10-01", "km_jahr": 25000, "km_rueckwirkend": True}]}
    plan = rechner.plan_erstellen(rechner.vertrag_aus_einstellungen(rueck))
    assert plan.soll_gesamt == pytest.approx(100000, abs=0.01)  # 48 Monate × 25.000 km/Jahr
    paket = {**basis, "aenderungen": [{"id": "p", "datum": "2027-09-04", "km_zusatz": 10000}]}
    plan = rechner.plan_erstellen(rechner.vertrag_aus_einstellungen(paket))
    assert plan.soll_gesamt == pytest.approx(82000, abs=0.01)
    assert plan.soll_am_tagesende(date(2027, 9, 3)) == pytest.approx(36000, abs=30)  # zwei Jahre × 18.000


def test_vor_beginn_ohne_km_und_nach_ende():
    v = rechner.vertrag_aus_einstellungen({**BEISPIEL, "aenderungen": []})
    vorher = rechner.berechnen(v, datetime(2025, 8, 1, 12), None)  # noqa: DTZ001 – der Rechenkern arbeitet bewusst mit naiver Ortszeit
    assert vorher["zustand"] == "nicht_begonnen"
    assert vorher["status"] == "nicht_begonnen"
    assert vorher["bezahlt"] == 0
    ohne_km = rechner.berechnen(v, JETZT, None)
    assert ohne_km["status"] == "unbekannt"
    assert ohne_km["prognose_abrechnung"] is None
    nachher = rechner.berechnen(v, datetime(2030, 1, 1, 12), 87000)  # noqa: DTZ001 – der Rechenkern arbeitet bewusst mit naiver Ortszeit
    assert nachher["zustand"] == "beendet"
    assert nachher["restlaufzeit_tage"] == 0
    assert nachher["prognose_differenz"] == 15000  # 87.000 − 72.000
    assert nachher["prognose_abrechnung"] == pytest.approx(13000 * 0.12, abs=0.01)  # nach 2.000 Freikilometern


def test_verlauf_bereinigen_und_km_am():
    roh = {date(2026, 1, 1): 100, date(2026, 1, 2): 0, date(2026, 1, 3): 50, date(2026, 1, 4): 300, date(2026, 1, 5): 99999}
    sauber = rechner.verlauf_bereinigen(roh)
    assert sauber == {date(2026, 1, 1): 100, date(2026, 1, 4): 300}
    assert rechner.km_am(sauber, date(2026, 1, 2)) == pytest.approx(100 + 200 / 3)
    assert rechner.km_am(sauber, date(2025, 12, 31)) is None
    assert rechner.km_am(sauber, date(2026, 2, 1)) == 300


def test_texte():
    assert rechner.km_text(137000) == "137.000 km"
    assert rechner.eur_text(3446.5) == "3.446,50 €"
    assert rechner.zeitspanne_text(date(2027, 12, 4), date(2028, 1, 5)) == "1 Monat, 1 Tag"


def test_cockpit_daten():
    v = rechner.vertrag_aus_einstellungen(BEISPIEL)
    erg = rechner.berechnen(v, JETZT, KM_JETZT, _verlauf(), "365_tage")
    c = erg["cockpit"]
    # 61 Kalendermonate (Sep 2025 … Sep 2030), Monatswerte summieren sich zum Gesamt-Soll
    assert len(c["monate"]) == 61
    assert sum(m["soll"] for m in c["monate"]) == pytest.approx(137000, abs=40)
    assert sum(m["rate"] for m in c["monate"]) == pytest.approx(erg["raten_gesamt"], abs=0.05)
    laufend = [m for m in c["monate"] if m["laufend"]]
    assert len(laufend) == 1 and laufend[0]["monat"] == "2027-12" and laufend[0]["ist_kum"] == KM_JETZT
    assert laufend[0]["abw_kum"] == erg["abweichung"]
    sept26 = next(m for m in c["monate"] if m["monat"] == "2026-09")
    assert sept26["ist_kum"] == 29500
    # Datenlücke Ende Januar 2026: Januar (Ende geschätzt) und Februar (Anfang geschätzt) sind geschätzt
    geschaetzt = {m["monat"]: m["geschaetzt"] for m in c["monate"]}
    assert geschaetzt["2025-12"] is False and geschaetzt["2026-01"] is True
    assert geschaetzt["2026-02"] is True and geschaetzt["2026-03"] is False
    assert geschaetzt["2028-01"] is False  # Zukunft
    # Jahre: Summe der erlaubten km je Kalender-/Vertragsjahr = Gesamt-Soll
    assert sum(j["soll"] for j in c["kalenderjahre"]) == pytest.approx(137000, abs=10)
    assert sum(j["soll"] for j in c["vertragsjahre"]) == pytest.approx(137000, abs=10)
    assert [j["name"] for j in c["vertragsjahre"]][-1] == "5. Vertragsjahr"
    # Prognose je Basis = Hauptprognose bei gleicher Basis
    p365 = next(p for p in c["prognosen"] if p["key"] == "365_tage")
    assert p365["abrechnung"] == erg["prognose_abrechnung"]
    # Szenario „genau im Rahmen“ landet bei 0 km Differenz
    rahmen = next(s for s in c["szenarien"] if "genau im Rahmen" in s["label"])
    assert abs(rahmen["differenz"]) <= 15
    # Ursprungsvertrag: 48 Monate, 72.000 km, 0,12 €/km
    u = c["vertragsvergleich"]["ursprung"]
    assert u["ende"] == "2029-09-03" and u["soll_gesamt"] == 72000 and u["mehrkm_satz"] == 0.12
    assert c["vertragsvergleich"]["hat_aenderungen"] is True
    # bei diesem Tempo käme der Erstvertrag mit seiner Mehrkilometer-Abrechnung teurer – mit der Änderung kostet das Auto weniger pro Monat
    assert "weniger" in c["vertragsvergleich"]["fazit"]
    assert c["naechste_rate"] == {"datum": "2028-01-01", "betrag": 319.0}
    assert c["budget"]["datum"] < "2030-09-03"
    assert c["ringe"]["kilometer"] == pytest.approx(KM_JETZT / 137000 * 100, abs=0.1)


def test_vertragshistorie_listenansicht():
    angebot = {"id": "neu", "datum": "2028-01-01", "titel": "Angebot 40.000 km", "status": "angebot", "rate": 349.0, "km_jahr": 40000}
    v = rechner.vertrag_aus_einstellungen({**BEISPIEL, "aenderungen": BEISPIEL["aenderungen"] + [angebot]})
    erg = rechner.berechnen(v, JETZT, KM_JETZT, _verlauf(), "365_tage")
    h = erg["cockpit"]["historie"]
    assert [z["art"] for z in h] == ["erstvertrag", "aenderung", "angebot"]
    erst, aend, ang = h
    assert erst["titel"] == "Erstvertrag" and erst["geaendert"] == [] and erst["vorher"] is None
    assert erst["werte"]["ende"] == "2029-09-03" and erst["werte"]["rate"] == 289.0 and erst["werte"]["soll_gesamt"] == 72000
    assert aend["datum"] == "2026-10-01" and aend["werte"]["rate"] == 319.0 and aend["werte"]["km_jahr_ab"] == "2026-10-01"
    assert set(aend["geaendert"]) == {"ende", "laufzeit_monate", "km_jahr", "soll_gesamt", "rate", "mehrkm_satz"}
    assert aend["vorher"]["rate"] == 289.0
    assert ang["werte"]["rate"] == 349.0 and "km_jahr" in ang["geaendert"] and ang["vorher"]["rate"] == 319.0


# ------------------------------------------------------------------------------------------- Abgleich mit dem Konto

MUSTER = {"fahrzeug": "Musterauto", "leasinggeber": "Muster Leasing GmbH", "beginn": "2025-01-15", "laufzeit_monate": 36,
          "km_jahr": 10000, "rate": 300.0}


def _abbuchungen(liste):
    return [{"datum": d, "betrag": -b, "zweck": "Rate", "konto": "Giro Muster"} for d, b in liste]


def test_konto_suchwort():
    assert rechner.konto_suchwort("Muster Leasing GmbH") == "muster"
    assert rechner.konto_suchwort("Nordlicht Autoleasing GmbH") == "nordlicht"
    assert rechner.konto_suchwort("Leasing GmbH") is None
    assert rechner.konto_suchwort(None) is None


def test_konto_abgleich():
    """Erster Teilmonat mit dem zweiten abgebucht, eine Rate fehlt, eine doppelt (eine davon erstattet)."""
    v = rechner.vertrag_aus_einstellungen(MUSTER)
    raten = [("2025-02-05", 300.0 * 17 / 31 + 300.0)]  # Januar anteilig zusammen mit Februar
    raten += [(f"2025-{m:02d}-05", 300.0) for m in range(3, 13) if m != 6]  # Juni fehlt
    raten += [("2025-08-20", 300.0)]  # August doppelt …
    buchungen = _abbuchungen(raten) + [{"datum": "2025-09-02", "betrag": 300.0, "zweck": "Erstattung"}]  # … und zurück
    buchungen += _abbuchungen([("2025-11-20", 300.0)])  # November doppelt, nicht zurück
    erg = rechner.konto_abgleich(v, buchungen, date(2025, 12, 28), date(2024, 1, 1), date(2025, 12, 28), "muster")
    arten = {m["monat"]: m["art"] for m in erg["monate"] if m["art"] != "ok"}
    assert arten == {"2025-01": "ausgleich", "2025-02": "ausgleich", "2025-06": "fehlt", "2025-11": "doppelt"}
    assert [a["art"] for a in erg["auffaellig"]] == ["fehlt", "doppelt"]
    assert erg["erstattet"] == [{"abgebucht": "2025-08-20", "zurueck": "2025-09-02", "betrag": 300.0}]
    assert erg["raten"] == 12 and erg["raten_bezahlt"] == 11
    assert erg["differenz"] == pytest.approx(0.0, abs=0.02)  # fehlende und doppelte Rate heben sich auf
    doppelt = erg["auffaellig"][1]
    assert doppelt["frist"] == "2026-01-15" and "15.01.2026" in doppelt["text"]


def test_konto_abgleich_falsche_rate_und_offener_monat():
    """Wird dauerhaft mehr abgebucht, kommt ein Hinweis statt einer Meldung je Monat; der laufende Monat ist offen."""
    v = rechner.vertrag_aus_einstellungen({**MUSTER, "beginn": "2025-01-01"})
    raten = [(f"2025-{m:02d}-05", 300.0) for m in range(1, 7)] + [(f"2025-{m:02d}-05", 312.5) for m in range(7, 12)]
    erg = rechner.konto_abgleich(v, _abbuchungen(raten), date(2025, 12, 3), None, date(2025, 12, 3), "muster")
    assert [a["art"] for a in erg["auffaellig"]] == ["rate"]
    assert "Juli 2025" in erg["auffaellig"][0]["text"] and erg["monate"][-1]["art"] == "offen"


def test_konto_passt():
    assert rechner.konto_passt("Nordlicht Auto Leasing", "nordlicht")
    assert rechner.konto_passt("NORDLICHT AUTOLEASING GMBH", "nordlicht")
    assert not rechner.konto_passt("Camping Nord Licht", "nordlicht")  # über zwei Wörter verteilt
    assert not rechner.konto_passt("Karlsnordlicht Shop", "nordlicht")  # Wort beginnt nicht damit
