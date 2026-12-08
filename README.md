# peBs Leasingrechner

Home-Assistant-Integration für Leasingverträge mit Kilometerabrechnung: Restlaufzeit, der **bis heute erlaubte
Kilometerstand**, Abweichung, Prognose bis Vertragsende, Mehr-/Minderkilometer-Kosten und alle Zahlungen – auch wenn der
Vertrag während der Laufzeit geändert wurde (neue Rate, mehr Kilometer ab einem Datum, Verlängerung).

Wiederverwendbar: Jeder Leasingvertrag ist ein eigener Eintrag. Fürs nächste Leasing einfach einen weiteren Eintrag anlegen.

## Was gerechnet wird

| | |
|---|---|
| **Laufzeit** | Restlaufzeit (Tage und „2 Jahre, 8 Monate, 30 Tage“), Vertragsmonat x von y, Fortschritt |
| **Kilometer** | Tachostand, gefahrene km, erlaubt bis heute, erlaubter Tachostand heute, Abweichung (km und %), erlaubt gesamt, verbleibend |
| **Ab jetzt** | wie viele km du ab heute pro Monat/Tag noch fahren darfst (mit und ohne Freikilometer) |
| **Prognose** | Tachostand und Mehr-/Minderkilometer am Vertragsende, Abrechnung in €, wählbar nach Tempo der letzten 30/90/365 Tage, seit Vertragsbeginn oder seit der letzten Vertragsänderung |
| **Kosten** | aktuelle Rate, bisher bezahlt, noch offen, Gesamtkosten inkl. Prognose, Kosten pro Monat und pro km |
| **Angebote** | Angebote des Leasinggebers eintragen und gegenrechnen (mit/ohne Angebot) |

### Rechenweise

- Erlaubte Kilometer laufen **tagesgenau** auf: km/Jahr ÷ 365,25 je Tag (48 Monate × 15.000 km/Jahr = genau 60.000 km).
- Eine **Vertragsänderung gilt ab ihrem Datum** – die Zeit davor behält ihre bisherigen km/Jahr. Beispiel: bis
  31.03.2026 15.000 km/Jahr, ab 01.04.2026 25.000 km/Jahr. Wahlweise rückwirkend ab Vertragsbeginn.
- Nennt der Leasinggeber eine **Gesamtlaufleistung** (z. B. „ca. 137.000 km“), wird die Soll-Kurve darauf abgestimmt.
- Raten wie beim Leasinggeber: Kalendermonate, erster und letzter Monat anteilig, fällig am Monatsersten.
- **Freikilometer**: als Freibetrag (nur km über der Toleranz werden berechnet) oder Freigrenze; erstattete
  Minderkilometer lassen sich deckeln (z. B. 8.000 km).
- Der Tachostand kommt aus einem Sensor (Fahrzeug-Integration); der Verlauf aus der Langzeitstatistik. Aussetzer
  (0 km, Rücksprünge, unmögliche Sprünge) werden ignoriert. Ohne Sensor: Kilometerstand von Hand eintragen.

## Installation

1. Marketplace (HACS) → ⋮ → Benutzerdefinierte Repositories → `https://github.com/bryce2071/pebs_leasingrechner_brutal`, Typ *Integration*.
2. **peBs Leasingrechner** herunterladen, Home Assistant neu starten.
3. Einstellungen → Geräte & Dienste → Integration hinzufügen → **peBs Leasingrechner**.

## Einrichtung

1. **Leasingvertrag**: Fahrzeug, Kennzeichen, Leasinggeber, Vertragsnummer, Beginn, Laufzeit, km/Jahr, Rate,
   Sonderzahlung – die Werte aus dem *ursprünglichen* Vertrag.
2. **Kilometer und Abrechnung**: Kilometer-Sensor, Tachostand bei Übergabe, Mehr-/Minderkilometer-Satz, Freikilometer.
3. Änderungen während der Laufzeit: **Konfigurieren → Vertragsänderung oder Angebot eintragen** – nur ausfüllen, was sich
   ändert (Gilt ab, neue Rate, neue km/Jahr, neues Vertragsende, Gesamtlaufleistung laut Leasinggeber, neuer
   Mehrkilometer-Satz, km-Paket, Einmalzahlung). Als *Angebot* eingetragen, wird es nur gegengerechnet; mit
   *Angebot annehmen* gilt es im Vertrag.

## Karten

Beide Karten werden von der Integration automatisch als Dashboard-Ressource angemeldet (im YAML-Modus über die
Startseite geladen) und stehen in der Kartenauswahl.

### peBs Leasingrechner – die kompakte Karte

```yaml
type: custom:pebs-leasingrechner-karte
entity: sensor.leasing_muster_ev_status
# titel: Leasing
# kompakt: true
```

### peBs Leasing-Cockpit – alles auf einen Blick

Große Karte mit sechs Tabs, vielen Diagrammen, Tabellen und Gegenüberstellungen:

| Tab | Inhalt |
|---|---|
| **Übersicht** | Ringe für Laufzeit, Kilometer und Bezahltes, Kennzahlen-Kacheln, Soll/Ist/Prognose-Diagramm mit „zu viel gefahren“-Fläche, wann die erlaubten km aufgebraucht sind, Auffälligkeiten |
| **Kilometer** | km pro Monat (über/unter dem Monatswert, geschätzte Monate schraffiert), kumulierte Abweichung, Kalenderjahre erlaubt/gefahren, Fahrtempo im Vergleich, Tabellen je Kalenderjahr, Vertragsjahr und Monat |
| **Prognose** | Prognose-Basis per Klick umschalten, Tachostand am Ende je Basis, Prognosen im Vergleich, „Was wäre, wenn du ab jetzt … km pro Monat fährst?“ |
| **Kosten** | Kacheln, wofür das Geld geht, Monatsraten (bezahlt/offen), Raten kumuliert, Erstvertrag gegen heutigen Vertrag |
| **Vertrag** | Stammdaten, Laufzeitbalken mit Vertragsabschnitten und ursprünglichem Ende, Vertragswerte Erstvertrag/heute, Zeitachse, Angebote |
| **Historie** | Listenansicht: der Erstvertrag und jede Änderung als eigene Zeile – geänderte Werte farbig mit dem Wert davor, Kosten pro Monat und Unterschied zum Stand davor; Angebote gestrichelt am Ende. Darunter die Details je Stand |

```yaml
type: custom:pebs-leasing-cockpit
entity: sensor.leasing_muster_ev_status
# titel: Leasing
# tab: uebersicht   # Start-Tab: uebersicht, kilometer, prognose, kosten, vertrag, historie
# alles: true       # alle Bereiche untereinander statt Tabs
```

Die Diagramme werden in der echten Kartenbreite gezeichnet; auf dem Handy werden die Tabs zu Knöpfen, breite Tabellen
blenden Nebenspalten aus und die Historie wird zur kompakten Liste.

## Abgleich mit dem Konto

Ist die Integration [peBs Kontoauszüge](https://github.com/bryce2071/peBs-kontoauszuege) installiert, holt der
Leasingrechner stündlich (und nach jedem neuen Kontoauszug) die Abbuchungen des Leasinggebers – gesucht wird mit dem
ersten Wort des Leasinggebers aus den Vertragsdaten („Nordlicht Autoleasing GmbH“ → „nordlicht“) – und vergleicht sie Monat für
Monat mit den Raten laut Vertrag:

- **Bezahlt laut Konto** gegen **laut Vertrag fällig** und der Unterschied (Sensor `…_bezahlt_laut_konto`).
- **Doppelt abgebucht** (mit der Frist, bis zu der sich die SEPA-Lastschrift zurückgeben lässt), **Rate fehlt**,
  **mehr/weniger abgebucht** und **„Seit … wird eine andere Rate abgebucht“** (Vertragsänderung eintragen?).
- Ein erster Teilmonat, der mit dem zweiten abgebucht wird, und eine Nachberechnung nach einer Ratenänderung gleichen
  sich mit dem Nachbarmonat aus und sind nicht auffällig; eine erstattete Abbuchung zählt nicht.

Das Cockpit zeigt das unter **Kosten → Abgleich mit dem Konto** (mit Tabelle der letzten 12 Monate) und wichtige
Auffälligkeiten auch in der Übersicht. Gespeichert wird davon nichts.

## Entitäten (Beispiel „Muster EV“)

- `sensor.leasing_muster_ev_status` – Im Plan / Über Plan / Unter Plan, mit Empfehlung (Daten für die Karte)
- `sensor.leasing_muster_ev_restlaufzeit`, `…_vertragsende`, `…_laufzeit_fortschritt`
- `sensor.leasing_muster_ev_kilometerstand`, `…_gefahrene_kilometer`, `…_erlaubte_kilometer_bis_heute`,
  `…_erlaubter_kilometerstand_heute`, `…_abweichung_zum_soll`, `…_erlaubte_kilometer_gesamt`, `…_verbleibende_kilometer`,
  `…_ab_jetzt_erlaubt_pro_monat`, `…_fahrleistung_pro_jahr`
- `sensor.leasing_muster_ev_prognose_kilometerstand_bei_vertragsende`, `…_prognose_mehr_oder_minderkilometer`,
  `…_prognose_kilometer_abrechnung`, `…_abrechnung_bei_vertragstempo_ab_heute`
- `sensor.leasing_muster_ev_aktuelle_monatsrate`, `…_bisher_bezahlt`, `…_bezahlt_laut_konto`, `…_noch_zu_zahlen`, `…_gesamtkosten_prognose`,
  `…_kosten_pro_kilometer_prognose`
- `binary_sensor.leasing_muster_ev_nachzahlung_droht`
- `select.leasing_muster_ev_prognose_basis`, `number.leasing_muster_ev_kilometerstand_eintragen`
- je Angebot `sensor.leasing_muster_ev_angebot_…` (Ersparnis pro Monat, Vergleich als Attribute)

## Dienste

- `pebs_leasingrechner.km_stand_setzen` – Tachostand von Hand setzen
- `pebs_leasingrechner.angebot_pruefen` – ein Angebot gegenrechnen, ohne es zu speichern (Antwort mit Vergleich)
- `pebs_leasingrechner.neu_berechnen` – Verlauf neu laden und neu rechnen

## Versionen

- **1.3.0** – zugeklappte Erklärungen in beiden Karten: „Wichtig zu wissen“ (Rechenweise, Tachostand, Änderungen und
  Angebote, Kontoabgleich) und im Cockpit je Tab „So funktioniert's“.
- **1.2.0** – Abgleich mit dem Konto (peBs Kontoauszüge): Raten laut Konto gegen laut Vertrag, doppelte, fehlende und
  abweichende Abbuchungen, neuer Sensor „Bezahlt laut Konto“; Releases entstehen jetzt automatisch beim Push.
- **1.1.0** – neue Karte **peBs Leasing-Cockpit** (Übersicht, Kilometer, Prognose, Kosten, Vertrag, Historie als
  Listenansicht vom Erstvertrag über jede Änderung); die Karten werden als Dashboard-Ressource angemeldet und bei jedem
  Start aktuell gehalten (so findet auch die Handy-App neue Karten ohne Cache-Leeren); Monate nach einer Datenlücke gelten
  als geschätzt; keine „-0,00 €“ mehr.
- **1.0.0** – erste Version: Vertrag mit Änderungen und Angeboten, Prognose-Basis wählbar, Karte mit Soll/Ist-Diagramm.

## Lizenz

MIT – siehe [LICENSE](LICENSE).

## Haftungsausschluss

Privates Hobbyprojekt – kostenlos und ohne Gewähr. Die Nutzung erfolgt auf eigene Gefahr; prüfe Ergebnisse und
Einstellungen selbst, bevor du dich darauf verlässt.

*Private hobby project, provided free of charge and without any warranty – use at your own risk.*
