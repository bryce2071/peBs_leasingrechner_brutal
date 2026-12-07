"""Tests des Rechenkerns mit dem echten MG-Vertrag (Arval 2024.155.131) und einfachen Grenzfällen."""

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

MG = {
    "fahrzeug": "MG ZS EV",
    "kennzeichen": "BH-ON500E",
    "leasinggeber": "Arval Deutschland GmbH",
    "vertragsnummer": "2024.155.131",
    "beginn": "2024-09-04",
    "laufzeit_monate": 48,
    "km_jahr": 20000,
    "rate": 325.66,
    "start_km": 0,
    "mehrkm_satz": 0.1301,
    "minderkm_satz": 0.0238,
    "freikm": 2500,
    "freikm_art": "freibetrag",
    "minderkm_max": 10000,
    "aenderungen": [
        {
            "id": "a2025",
            "datum": "2025-10-01",
            "titel": "Vertragsanpassung Arval (12 Monate Verlängerung)",
            "status": "aktiv",
            "rate": 363.24,
            "km_jahr": 33500,
            "ende": "2029-09-03",
            "km_gesamt": 152800,
            "mehrkm_satz": 0.1115,
        }
    ],
}


def _verlauf() -> dict[date, float]:
    # Monatsend-Stände aus der Langzeitstatistik von sensor.mg_zs_ev_mileage
    return {
        date(2024, 9, 20): 1256,
        date(2024, 9, 30): 1940,
        date(2024, 10, 31): 3792,
        date(2024, 11, 30): 5782,
        date(2024, 12, 31): 6277,
        date(2025, 2, 28): 12605,
        date(2025, 3, 31): 15215,
        date(2025, 4, 30): 18079,
        date(2025, 5, 31): 21121,
        date(2025, 6, 30): 24650,
        date(2025, 7, 31): 27747,
        date(2025, 8, 31): 30754,
        date(2025, 9, 30): 32989,
        date(2025, 10, 31): 35559,
        date(2025, 11, 30): 38827,
        date(2025, 12, 31): 41676,
        date(2026, 1, 31): 45226,
        date(2026, 2, 28): 48141,
        date(2026, 3, 31): 51725,
        date(2026, 4, 30): 55425,
        date(2026, 5, 31): 59142,
        date(2026, 6, 30): 62785,
        date(2026, 7, 31): 65969,
        date(2026, 8, 31): 67103,
        date(2026, 9, 30): 70175,
        date(2026, 10, 31): 73740,
        date(2026, 11, 30): 77725,
    }


JETZT = datetime(2026, 12, 4, 23, 0)  # noqa: DTZ001 – der Rechenkern arbeitet bewusst mit naiver Ortszeit


def test_grundvertrag_genau_80000_km_und_ende():
    v = rechner.vertrag_aus_einstellungen({**MG, "aenderungen": []})
    plan = rechner.plan_erstellen(v)
    assert v.ende == date(2028, 9, 3)
    assert plan.soll_gesamt == pytest.approx(80000, abs=0.01)
    assert plan.laufzeit_monate == pytest.approx(48)


def test_mg_mit_aenderung_soll_und_restlaufzeit():
    v = rechner.vertrag_aus_einstellungen(MG)
    plan = rechner.plan_erstellen(v)
    assert plan.ende == date(2029, 9, 3)
    assert plan.laufzeit_monate == pytest.approx(60)
    # eigene Rechnung (tagesgenau) und bestätigte Gesamtlaufleistung
    assert plan.soll_gesamt_berechnet == pytest.approx(21465.3 + 131523.6, abs=2)
    assert plan.soll_gesamt == 152800
    # bis 30.09.2025 gelten 20.000 km/Jahr (392 Tage), gestreckt auf 152.800
    faktor = 152800 / plan.soll_gesamt_berechnet
    assert plan.soll_am_tagesende(date(2025, 9, 30)) == pytest.approx(392 * 20000 / 365.25 * faktor, abs=0.5)
    erg = rechner.berechnen(v, JETZT, 78381, _verlauf(), "365_tage")
    assert erg["restlaufzeit_tage"] == 1004
    assert erg["restlaufzeit_text"] == "2 Jahre, 8 Monate, 30 Tage"
    assert erg["monat_nr"] == 28
    assert 60500 < erg["soll_heute"] < 61000
    assert erg["abweichung"] == erg["gefahren"] - erg["soll_heute"]
    assert erg["status"] == "ueber_plan"
    assert erg["rate_aktuell"] == 363.24
    assert erg["vertrags_km_jahr"] == pytest.approx(33500 * faktor, abs=1)


def test_mg_zahlungen():
    v = rechner.vertrag_aus_einstellungen(MG)
    erg = rechner.berechnen(v, JETZT, 78381, _verlauf())
    # Sept 2024 anteilig (27/30), Okt 2024–Sep 2025 (12 × 325,66), Okt 2025–Dez 2026 (15 × 363,24)
    assert erg["bezahlt"] == pytest.approx(round(325.66 * 27 / 30, 2) + 12 * 325.66 + 15 * 363.24, abs=0.02)
    # Jan 2027–Aug 2029 (32 × 363,24) + Sep 2029 anteilig (3/30)
    assert erg["offen"] == pytest.approx(32 * 363.24 + round(363.24 * 3 / 30, 2), abs=0.02)


def test_mg_prognose_und_abrechnung():
    v = rechner.vertrag_aus_einstellungen(MG)
    erg = rechner.berechnen(v, JETZT, 78381, _verlauf(), "365_tage")
    assert erg["basis_genutzt"] == "365_tage"
    # km am 04.12.2025 ≈ 38.827 + 4/31 × 2.849 → ≈ 39.195 → ≈ 39.200 km im letzten Jahr
    assert 38500 < erg["tempo_jahr"] < 40000
    assert erg["prognose_differenz"] > 30000
    erwartet = (erg["prognose_differenz"] - 2500) * 0.1115
    assert erg["prognose_abrechnung"] == pytest.approx(erwartet, abs=1)
    assert erg["prognose_abrechnung_art"] == "mehr"
    # bei Vertragstempo ab heute bleibt nur die heutige Abweichung (minus Freikilometer)
    assert erg["abrechnung_vertragstempo"] == pytest.approx((erg["abweichung"] - 2500) * 0.1115, abs=1)
    assert "Nachzahlung" in erg["empfehlung"]
    # Basis „seit Beginn“
    erg2 = rechner.berechnen(v, JETZT, 78381, _verlauf(), "seit_beginn")
    assert 34000 < erg2["tempo_jahr"] < 35500
    # Basis „seit letzter Änderung“: (78.381 − 32.989) / Tage seit 01.10.2025
    erg3 = rechner.berechnen(v, JETZT, 78381, _verlauf(), "seit_aenderung")
    tage = (JETZT - datetime(2025, 10, 1)).total_seconds() / 86400  # noqa: DTZ001 – der Rechenkern arbeitet bewusst mit naiver Ortszeit
    assert erg3["tempo_jahr"] == pytest.approx((78381 - 32989) / tage * 365.25, abs=2)


def test_verlauf_fuer_karte():
    v = rechner.vertrag_aus_einstellungen(MG)
    erg = rechner.berechnen(v, JETZT, 78381, _verlauf())
    punkte = erg["verlauf"]
    assert punkte[0] == {"datum": "2024-09-04", "soll": 0, "ist": 0}
    assert punkte[-1]["datum"] == "2029-09-03"
    sept = next(p for p in punkte if p["datum"] == "2025-09-30")
    assert sept["ist"] == 32989
    heute = next(p for p in punkte if p.get("heute"))
    assert heute["ist"] == 78381
    assert [p["datum"] for p in punkte] == sorted(p["datum"] for p in punkte)


def test_angebot_vergleich():
    angebot = {
        "id": "neu",
        "datum": "2027-01-01",
        "titel": "Angebot 45.000 km",
        "status": "angebot",
        "rate": 399.0,
        "km_jahr": 45000,
        "mehrkm_satz": 0.11,
    }
    v = rechner.vertrag_aus_einstellungen({**MG, "aenderungen": MG["aenderungen"] + [angebot]})
    erg = rechner.berechnen(v, JETZT, 78381, _verlauf(), "365_tage")
    # Angebote ändern die Hauptrechnung nicht
    assert erg["rate_aktuell"] == 363.24
    assert len(erg["angebote"]) == 1
    a = erg["angebote"][0]
    assert a["gleiche_laufzeit"] is True
    assert a["mit"]["soll_gesamt"] > a["ohne"]["soll_gesamt"]
    assert a["ersparnis_gesamt"] == pytest.approx(a["ohne"]["gesamtkosten"] - a["mit"]["gesamtkosten"], abs=0.02)
    assert "Angebot" in a["fazit"]


def test_freigrenze_und_minderkm_deckel():
    v = rechner.vertrag_aus_einstellungen(
        {**MG, "aenderungen": [], "freikm_art": "freigrenze", "mehrkm_satz": 0.1, "minderkm_satz": 0.05}
    )
    plan = rechner.plan_erstellen(v)
    assert plan.abrechnung(2000)["betrag"] == 0
    assert plan.abrechnung(3000)["betrag"] == pytest.approx(300)
    assert plan.abrechnung(-20000)["km"] == 10000  # Deckel
    v2 = rechner.vertrag_aus_einstellungen({**MG, "aenderungen": [], "mehrkm_satz": 0.1})
    assert rechner.plan_erstellen(v2).abrechnung(3000)["betrag"] == pytest.approx(50)  # Freibetrag


def test_rueckwirkend_und_kilometerpaket():
    basis = {**MG, "aenderungen": []}
    rueck = {**basis, "aenderungen": [{"id": "r", "datum": "2025-10-01", "km_jahr": 30000, "km_rueckwirkend": True}]}
    plan = rechner.plan_erstellen(rechner.vertrag_aus_einstellungen(rueck))
    assert plan.soll_gesamt == pytest.approx(120000, abs=0.01)
    paket = {**basis, "aenderungen": [{"id": "p", "datum": "2026-09-04", "km_zusatz": 10000}]}
    plan = rechner.plan_erstellen(rechner.vertrag_aus_einstellungen(paket))
    assert plan.soll_gesamt == pytest.approx(90000, abs=0.01)
    assert plan.soll_am_tagesende(date(2026, 9, 3)) == pytest.approx(40000, abs=30)


def test_vor_beginn_ohne_km_und_nach_ende():
    v = rechner.vertrag_aus_einstellungen({**MG, "aenderungen": []})
    vorher = rechner.berechnen(v, datetime(2024, 8, 1, 12), None)  # noqa: DTZ001 – der Rechenkern arbeitet bewusst mit naiver Ortszeit
    assert vorher["zustand"] == "nicht_begonnen"
    assert vorher["status"] == "nicht_begonnen"
    assert vorher["bezahlt"] == 0
    ohne_km = rechner.berechnen(v, JETZT, None)
    assert ohne_km["status"] == "unbekannt"
    assert ohne_km["prognose_abrechnung"] is None
    nachher = rechner.berechnen(v, datetime(2029, 1, 1, 12), 95000)  # noqa: DTZ001 – der Rechenkern arbeitet bewusst mit naiver Ortszeit
    assert nachher["zustand"] == "beendet"
    assert nachher["restlaufzeit_tage"] == 0
    assert nachher["prognose_differenz"] == 15000
    assert nachher["prognose_abrechnung"] == pytest.approx(12500 * 0.1301, abs=0.01)


def test_verlauf_bereinigen_und_km_am():
    roh = {date(2025, 1, 1): 100, date(2025, 1, 2): 0, date(2025, 1, 3): 50, date(2025, 1, 4): 300, date(2025, 1, 5): 99999}
    sauber = rechner.verlauf_bereinigen(roh)
    assert sauber == {date(2025, 1, 1): 100, date(2025, 1, 4): 300}
    assert rechner.km_am(sauber, date(2025, 1, 2)) == pytest.approx(100 + 200 / 3)
    assert rechner.km_am(sauber, date(2024, 12, 31)) is None
    assert rechner.km_am(sauber, date(2025, 2, 1)) == 300


def test_texte():
    assert rechner.km_text(152800) == "152.800 km"
    assert rechner.eur_text(3446.5) == "3.446,50 €"
    assert rechner.zeitspanne_text(date(2026, 12, 4), date(2027, 1, 5)) == "1 Monat, 1 Tag"


def test_cockpit_daten():
    v = rechner.vertrag_aus_einstellungen(MG)
    erg = rechner.berechnen(v, JETZT, 78381, _verlauf(), "365_tage")
    c = erg["cockpit"]
    # 61 Kalendermonate (Sep 2024 … Sep 2029), Monatswerte summieren sich zum Gesamt-Soll
    assert len(c["monate"]) == 61
    assert sum(m["soll"] for m in c["monate"]) == pytest.approx(152800, abs=40)
    assert sum(m["rate"] for m in c["monate"]) == pytest.approx(erg["raten_gesamt"], abs=0.05)
    laufend = [m for m in c["monate"] if m["laufend"]]
    assert len(laufend) == 1 and laufend[0]["monat"] == "2026-12" and laufend[0]["ist_kum"] == 78381
    assert laufend[0]["abw_kum"] == erg["abweichung"]
    sept25 = next(m for m in c["monate"] if m["monat"] == "2025-09")
    assert sept25["ist_kum"] == 32989
    # Datenlücke Ende Januar 2025: Januar (Ende geschätzt) und Februar (Anfang geschätzt) sind geschätzt
    geschaetzt = {m["monat"]: m["geschaetzt"] for m in c["monate"]}
    assert geschaetzt["2024-12"] is False and geschaetzt["2025-01"] is True
    assert geschaetzt["2025-02"] is True and geschaetzt["2025-03"] is False
    assert geschaetzt["2027-01"] is False  # Zukunft
    # Jahre: Summe der erlaubten km je Kalender-/Vertragsjahr = Gesamt-Soll
    assert sum(j["soll"] for j in c["kalenderjahre"]) == pytest.approx(152800, abs=10)
    assert sum(j["soll"] for j in c["vertragsjahre"]) == pytest.approx(152800, abs=10)
    assert [j["name"] for j in c["vertragsjahre"]][-1] == "5. Vertragsjahr"
    # Prognose je Basis = Hauptprognose bei gleicher Basis
    p365 = next(p for p in c["prognosen"] if p["key"] == "365_tage")
    assert p365["abrechnung"] == erg["prognose_abrechnung"]
    # Szenario „genau im Rahmen“ landet bei 0 km Differenz
    rahmen = next(s for s in c["szenarien"] if "genau im Rahmen" in s["label"])
    assert abs(rahmen["differenz"]) <= 15
    # Ursprungsvertrag: 48 Monate, 80.000 km, 0,1301 €/km
    u = c["vertragsvergleich"]["ursprung"]
    assert u["ende"] == "2028-09-03" and u["soll_gesamt"] == 80000 and u["mehrkm_satz"] == 0.1301
    assert c["vertragsvergleich"]["hat_aenderungen"] is True
    assert "weniger" in c["vertragsvergleich"]["fazit"]
    assert c["naechste_rate"] == {"datum": "2027-01-01", "betrag": 363.24}
    assert c["budget"]["datum"] < "2029-09-03"
    assert c["ringe"]["kilometer"] == pytest.approx(78381 / 152800 * 100, abs=0.1)


def test_vertragshistorie_listenansicht():
    angebot = {"id": "neu", "datum": "2027-01-01", "titel": "Angebot 45.000 km", "status": "angebot", "rate": 399.0, "km_jahr": 45000}
    v = rechner.vertrag_aus_einstellungen({**MG, "aenderungen": MG["aenderungen"] + [angebot]})
    erg = rechner.berechnen(v, JETZT, 78381, _verlauf(), "365_tage")
    h = erg["cockpit"]["historie"]
    assert [z["art"] for z in h] == ["erstvertrag", "aenderung", "angebot"]
    erst, aend, ang = h
    assert erst["titel"] == "Erstvertrag" and erst["geaendert"] == [] and erst["vorher"] is None
    assert erst["werte"]["ende"] == "2028-09-03" and erst["werte"]["rate"] == 325.66 and erst["werte"]["soll_gesamt"] == 80000
    assert aend["datum"] == "2025-10-01" and aend["werte"]["rate"] == 363.24 and aend["werte"]["km_jahr_ab"] == "2025-10-01"
    assert set(aend["geaendert"]) == {"ende", "laufzeit_monate", "km_jahr", "soll_gesamt", "rate", "mehrkm_satz"}
    assert aend["vorher"]["rate"] == 325.66
    assert ang["werte"]["rate"] == 399.0 and "km_jahr" in ang["geaendert"] and ang["vorher"]["rate"] == 363.24


# ------------------------------------------------------------------------------------------- Abgleich mit dem Konto

MUSTER = {"fahrzeug": "Musterauto", "leasinggeber": "Muster Leasing GmbH", "beginn": "2025-01-15", "laufzeit_monate": 36,
          "km_jahr": 10000, "rate": 300.0}


def _abbuchungen(liste):
    return [{"datum": d, "betrag": -b, "zweck": "Rate", "konto": "Giro Muster"} for d, b in liste]


def test_konto_suchwort():
    assert rechner.konto_suchwort("Muster Leasing GmbH") == "muster"
    assert rechner.konto_suchwort("Arval Deutschland GmbH") == "arval"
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
    assert rechner.konto_passt("Arval MG Leasing", "arval")
    assert rechner.konto_passt("ARVAL DEUTSCHLAND GMBH", "arval")
    assert not rechner.konto_passt("Trgovina Tar Vala Camp", "arval")
    assert not rechner.konto_passt("Karval Shop", "arval")
