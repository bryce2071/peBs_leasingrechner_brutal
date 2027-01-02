# Hinweise für Claude

**Erster Schritt bei jeder Änderung** (Regel des Nutzers vom 2.1.2027): die Prüfliste durchgehen – `docs/pruefliste.md` im Repo
peBs-ha-assistent. Sind alle festen Regeln in dieser Karte enthalten und richtig umgesetzt, und stimmen die Hilfetexte hinter dem
Fragezeichen noch? Was fehlt oder falsch ist, gleich mit ändern und ihm danach sagen. Schnellprüfung (zeigt nur Abweichungen):
`python werkzeuge/karten_pruefen.py <Repo-Ordner>` im Repo peBs-ha-assistent.

## Überblick

Domain `pebs_leasingrechner`, Karten `custom:pebs-leasingrechner-karte` (kompakt) und `custom:pebs-leasing-cockpit`
(Tabs Übersicht, Kilometer, Prognose, Kosten, Vertrag, Historie).

- Je Leasingvertrag ein Eintrag, also auch fürs nächste Leasing nutzbar.
- Restlaufzeit, erlaubte und gefahrene Kilometer, Prognose zum Vertragsende, Kosten.
- Vertragsänderungen (Rate, km/Jahr, Vertragsende, km-Pakete, Einmalzahlungen) und Angebote zum Gegenrechnen.
- Tachostand aus einem Sensor oder von Hand; Abgleich der Raten mit peBs Kontoauszüge.

## Thema → Datei

Zuerst hier nachsehen und nur die genannten Dateien öffnen. Pfade unter `custom_components/pebs_leasingrechner/`. „Einstieg“ sind Klassen und Funktionen
zum Suchen mit `grep`. Kommt eine Funktion dazu oder zieht sie um, Überblick und Tabelle mitpflegen.

| Thema | Dateien | Einstieg |
| --- | --- | --- |
| Rechenkern: alles zusammen | `rechner.py` | `berechnen` |
| Vertrag, Änderungen, Kilometerplan | `rechner.py` | `Vertrag`, `Aenderung`, `Plan`, `plan_erstellen` |
| Prognose und Szenarien | `rechner.py` | `_prognosen`, `_szenarien`, `tempi` |
| Angebote vergleichen | `rechner.py`, `kern.py` | `angebot_vergleichen`, `angebot_pruefen` |
| Empfehlungstext | `rechner.py` | `_empfehlung` |
| Daten für das Cockpit | `rechner.py` | `_cockpit`, `_vertragshistorie`, `_vertragsvergleich` |
| Abgleich mit dem Konto | `rechner.py`, `kern.py` | `konto_abgleich`, `konto_passt`, `async_konto_laden` |
| Tachostand, Verlauf aus der Statistik, Neuberechnung | `kern.py` | `LeasingKoordinator`, `async_statistik_laden`, `async_km_setzen` |
| Entitäten | `sensor.py`, `binary_sensor.py`, `number.py`, `select.py` | `LeasingSensor`, `AngebotSensor`, `NachzahlungDroht`, `KilometerstandManuell`, `PrognoseBasis` |
| Einrichtung, Änderungen und Angebote eintragen | `config_flow.py` | `async_step_abrechnung`, `async_step_aenderung_neu` |
| Karten als Dashboard-Ressource anmelden | `__init__.py` | `_ressourcen_pflegen` |
| Kompakte Karte | `frontend/leasingrechner-karte.js` | `_laufzeit`, `_kennzahlen`, `_diagramm` |
| Cockpit | `frontend/leasing-cockpit-karte.js` | `_uebersicht`, `_kilometer`, `_prognose`, `_kosten`, `_vertrag`, `_historie` |
| ✕ zum Leeren im Textfeld von „Claude fragen“ (gemeinsamer Baustein) | `frontend/leasingrechner-karte.js`, `frontend/leasing-cockpit-karte.js` | `PebsLeeren`, `PebsLeeren.anbinden` (in `setConfig`) |

Erlaubte Kilometer laufen tagesgenau auf (km pro Jahr / 365,25 je Tag). Neue Rechnungen in `rechner.py` (ohne Home Assistant) mit Test in `tests/test_rechner.py`.

Tests: `python -m pytest -q tests`.

## Versionsnummern und Releases

- Umbenannt am 28.12.2026: Das Repo hieß bis dahin `peBs_leasingrechner_brutal`. GitHub leitet alte Adressen weiter; der Marketplace
  behält in Home Assistant Ordner, Domain und Karten-Adresse unverändert – dort heißt also nichts neu.
- Jede Änderung an `custom_components/` bekommt eine neue Versionsnummer `x.y.z`: Fehlerbehebung → z, neue Funktion → y, große Umstellung → x.
- Die Nummer steht an diesen Stellen und muss überall gleich sein:
  - `custom_components/pebs_leasingrechner/manifest.json` („version“)
  - `custom_components/pebs_leasingrechner/const.py` (`VERSION`)
  - `custom_components/pebs_leasingrechner/frontend/leasingrechner-karte.js` (`KARTE_VERSION`)
  - `custom_components/pebs_leasingrechner/frontend/leasing-cockpit-karte.js` (`KARTE_VERSION`)
- Nach dem Push auf `main` legt die Action „Release“ (`.github/workflows/release.yml`) Tag und GitHub-Release mit dieser Nummer an (ohne „v“, z. B. `1.7.1`). Die Commit-Texte seit dem letzten Release werden zu den Release-Notes, die Home Assistant im Update-Dialog zeigt – deshalb als Betreff „x.y.z: Was ist neu“ und darunter kurz auf Deutsch, was sich ändert.
- Ohne neue Nummer gibt es kein Release, und der Marketplace in Home Assistant bietet kein Update an; die Action schlägt dann fehl. Tags und Releases nicht von Hand anlegen oder verschieben.
- In Home Assistant installieren: warten, bis GitHub das Release in der Liste zeigt (`gh api repos/bryce2071/peBs-ha-leasinganalyse/releases --jq '.[0].tag_name'` ergibt `x.y.z`; das dauert manchmal einige Minuten, vorher sieht es der Marketplace nicht), dann im Marketplace `update_information` und `download` für dieses Repo. Den Neustart nie selbst auslösen, sondern in die Neustart-Zentrale eintragen (`pebs_logs_auswertung.neustart`: vor der Installation `aktion: arbeite`, danach `aktion: wunsch`; Regel seit 29.12.2026).
- Nie den Zweig `main` über den Marketplace installieren (`download` mit `version: main`): Der Marketplace hält dann das
  letzte Release für neuer und bietet es als „Update“ an. Am 5.12.2026 wurde so nachts von 1.1.0 (main) auf 1.0.0
  zurückgestuft, danach fehlte die Cockpit-Karte. Immer erst das Release, dann genau diese Nummer installieren.

## Leasing-Cockpit (ab 1.1.0)

Gebaut am 4./5.12.2026. Wunsch des Nutzers: eine Karte mit allem – Vertragsinfo, Laufzeitdaten, strukturiert, viele
Diagramme, farbliche Hervorhebungen, Tabellen und Gegenüberstellungen.

- Daten: `rechner._cockpit` → `erg["cockpit"]` (Monate, Kalender- und Vertragsjahre, Prognosen je Basis, Szenarien
  `SZENARIO_KM_MONAT`, Vertragsvergleich Erstvertrag ↔ heute, Historie, „Budget aufgebraucht am“, Statistik). Alles
  steckt im Attribut `daten` des Status-Sensors (rund 30 KB), deshalb vom Recorder ausgenommen (`_unrecorded_attributes`).
- Reiter: Übersicht (Ringe, Kacheln, Soll/Ist/Prognose mit roter bzw. grüner Fläche, Auffälligkeiten), Kilometer (km je
  Monat bis heute, kumulierte Abweichung, Kalenderjahre, Tempo, Tabellen je Kalenderjahr, Vertragsjahr und Monat),
  Prognose (Basis per Chip umschalten → `select.select_option`, „Was wäre, wenn du ab jetzt … km pro Monat fährst?“),
  Kosten (Aufteilung, Monatsraten, Raten kumuliert, Erstvertrag gegen heute), Vertrag (Stammdaten, Laufzeitbalken mit
  Abschnitten und ursprünglichem Ende, Zeitachse, Angebote), Historie. Optionen `tab` (Start-Reiter) und `alles`.
- Historie ist ausdrücklich eine Listenansicht: oben der Erstvertrag, darunter jede Vertragsänderung als eigene Zeile
  mit dem Stand danach; geänderte Werte farbig mit „vorher …“, Kosten pro Monat bei heutigem Tempo und der Unterschied
  zum Stand davor; Angebote gestrichelt am Ende; darunter „Details je Vertragsstand“. Daten: `_vertragshistorie`
  (`HISTORIE_FELDER`, `vorher`, `geaendert`).
- Handy: Diagramme werden in der echten Kartenbreite gezeichnet (`ResizeObserver`), damit die Schrift lesbar bleibt.
  Unter `SCHMAL` (560 px) werden die Reiter zu 3 × 2 Knöpfen, Spalten mit `nur-breit` fallen weg und die Historie wird
  zur kompakten Liste (`hliste`) statt Tabelle.
- Lücken in der Statistik: geschätzte Monate sind schraffiert (`ck-schr-*`). Ein Monat gilt als geschätzt, wenn sein
  End- oder sein Anfangswert geschätzt ist (`_monate`, `geschaetzt_vorher`).
- Optisch prüfen: Testdaten aus `tests/test_rechner.py` in eine Testseite, Screenshots mit Playwright bei 900 und 390 px,
  hell und dunkel; dabei auf `undefined`/`NaN`, überlaufende Elemente und quer scrollende Tabellen achten.

## Karten laden: Dashboard-Ressource (ab 1.1.0)

- Warum: Die Handy-App zeigt nach einer Änderung zuerst die zwischengespeicherte Startseite (Service Worker). Karten,
  die nur über `frontend.add_extra_js_url` kommen, fehlen dann („Custom element doesn't exist“, so am 5.12.2026 beim
  Cockpit). Die Ressourcenliste holt jedes Dashboard beim Öffnen frisch.
- `_ressourcen_pflegen`: je Kartendatei genau eine Lovelace-Ressource `/pebs_leasingrechner_dateien/<datei>?v=<sha1[:10]>`.
  Die Prüfsumme wird bei jedem Start nachgezogen, von Hand angelegte Einträge mit gleichem Pfad werden übernommen,
  doppelte gelöscht. Im YAML-Modus der Ressourcen oder bei einem Fehler weiter über `add_extra_js_url` (Warnung im Log).
- Die Ressourcen bleiben beim Neuladen der Integration; `async_remove_entry` trägt sie aus, wenn der letzte Vertrag
  gelöscht wird. Muster aus `location_history_card` (`LOVELACE_DATA`, `MODE_STORAGE`), dafür steht `lovelace` in den
  `dependencies` des Manifests.

## Abgleich mit dem Konto (ab 1.2.0)

Gebaut am 7.12.2026 (1.2.0–1.2.2): Raten laut Vertrag gegen die Abbuchungen laut peBs Kontoauszüge. Ohne diese
Integration bleibt `erg["konto"]` None und der Abschnitt im Cockpit weg.

- `kern.async_konto_laden`: holt über `pebs_kontoauszuege.buchungen` alle Buchungen mit dem Suchwort des Leasinggebers
  (`rechner.konto_suchwort`: erstes aussagekräftiges Wort, z. B. „Arval Deutschland GmbH“ → arval) ab Vertragsbeginn −45
  Tage, behält nur die, bei denen ein Wort der Gegenpartei mit dem Suchwort beginnt (`konto_passt` – die Suche der
  Kontoauszüge findet auch „Tar Vala“), dazu `daten` → `kennzahlen` (`von`, `stand`). Neu geladen wird stündlich
  (`KONTO_ALTER_MINUTEN`), nach dem Ereignis `pebs_kontoauszuege_import`, sobald der Dienst nach einem Start da ist
  (`EVENT_SERVICE_REGISTERED`), nach einem Fehler in 2 Minuten (`_konto_nochmal`) und mit `neu_berechnen`.
- `rechner.konto_abgleich`: je Kalendermonat die Rate aus `plan.monatsabrechnung()` gegen die Abbuchungen des Monats.
  Auffällig erst, wenn sich die Abweichung nicht mit Vor- oder Folgemonat ausgleicht (erster Teilmonat mit dem zweiten
  abgebucht, Nachberechnung nach einer Ratenänderung → `ausgleich`); Toleranz max(2 €, 3 %). Arten: `doppelt` (gleicher
  Betrag zweimal im Monat, mit Frist für die SEPA-Rückgabe = zweite Abbuchung + 56 Tage), `fehlt`, `mehr`, `weniger`,
  `rate` (die letzten mindestens zwei Monate gleich abweichend → ein Hinweis „Vertragsänderung eintragen?“ statt einer
  Meldung je Monat), `sonstige` (außerhalb der Vertragsmonate), `offen` (laufender Monat, `KONTO_KARENZ_TAGE` = 20).
  Eine Gutschrift mit dem Betrag einer früheren Abbuchung (bis 90 Tage) hebt diese auf (`erstattet`).
- Ausgabe `erg["konto"]` und `konto_bezahlt`, `konto_differenz`, `konto_auffaellig`, `konto_stand`; Sensor
  „Bezahlt laut Konto“; Cockpit: Kosten → „Abgleich mit dem Konto“ (`_konto`, Tabelle der letzten 12 Monate), wichtige
  Auffälligkeiten als rote Punkte in der Übersicht. README-Abschnitt „Abgleich mit dem Konto“.
- Tests `test_konto_*` in `tests/test_rechner.py` nur mit erfundenem Vertrag („Muster Leasing“) – keine echten Buchungen.

## Erklärungen in der Karte

- Jede neue oder geänderte Funktion auch in den zugeklappten Erklärungen der Karte beschreiben – im Leasing-Cockpit „Wichtig zu wissen“ (`_hilfeAllgemein`) und „So funktioniert's“ je Reiter (`_hilfeTab`, Schlüssel `tab:<reiter>`), in der kleinen Leasingrechner-Karte `_hilfeAllgemein` –, damit man sie später nachlesen kann.
- Die kleine Leasingrechner-Karte zeigt die Erklärungen nur, wenn sie nicht auf `kompakt` steht.
- Baustein `_hilfe(key, titel, punkte, nachsatz)`: `<details class="pebs-hilfe" data-hilfe="…">`, leere Punkte fallen weg; Aufgeklapptes bleibt beim Neuzeichnen offen (`_hilfeOffen`). Eingebaut am 7.12.2026 (1.3.0).

## Öffentliches Repo

- Keine echten Vertragsdaten, Beträge, Kennzeichen oder Namen in Code, Tests, Beispielen oder Commits.

## Position halten (gemeinsamer Baustein)

- `PebsPosition` ist in allen peBs-Karten gleich (hier in beiden Kartendateien) – Änderungen in allen Karten mitziehen.
  Eingebunden mit `PebsPosition.anbinden(this.shadowRoot)` direkt nach `attachShadow`: Was angetippt wurde, bleibt beim
  Neuzeichnen an seiner Stelle. Von selbst rollt die Karte nur über `PebsPosition.zeigen(el)`.
- `PebsPosition` ab 1.7.1: fängt `wurzel.innerHTML = …` ab und hält die Höhe der Karte, bis die neue `ha-card` ihren
  Inhalt zeigt (Lit zeichnet erst im nächsten Microtask – vorher rollte die Seite beim Tippen ganz nach oben); beim
  Tippen gelten zuerst Elemente mit `data-…`/`id`, dann erst Klassen. Gleich in allen peBs-Karten (seit 24.12.2026).

## ✕ zum Leeren (ab 1.9.0, gemeinsamer Baustein)

- Wunsch des Nutzers (8.12.2026): in jedem Eingabe- und Suchfeld ein ✕ zum Löschen des Eingetippten; hier
  nachgerüstet am 28.12.2026 (sein „Ja“ vom 27.12.2026) – einziges Eingabefeld der Karte ist das Textfeld von
  „Claude fragen“ bzw. „Antworten“ (Baustein „Weitergeben“). `PebsLeeren` in
  `custom_components/pebs_leasingrechner/frontend/leasing-cockpit-karte.js` und `custom_components/pebs_leasingrechner/frontend/leasingrechner-karte.js` steht vor „Markieren und kopieren“ und ist in allen peBs-Karten mit Eingabefeldern gleich (am
  8.12.2026 in 14 Repos eingebaut, am 28.12.2026 in Portainer-Updates, Warmwasser, Leasingrechner, Diabetes-Live
  und Diabetes-Auswertung) – Änderungen in allen Karten mitziehen; für neue Karten unverändert aus einer
  bestehenden nehmen.
  Eingebunden mit `PebsLeeren.anbinden(this.shadowRoot)` in `setConfig` beider Karten direkt nach `PebsPosition.anbinden(this.shadowRoot)` – die Wurzel entsteht erst dort, `PebsMarkieren` noch später im Getter `_mk`. Neue Felder brauchen nichts: Der Baustein kennzeichnet sie selbst (MutationObserver, Attribut `data-pebs-x`).
- Verhalten: Steht etwas im Feld, zeigt es rechts ein ✕ – in Suchfeldern immer (`type="search"` oder „such“, „search“,
  „filter“ in Name, Klasse, Platzhalter bzw. `data-*` → `data-pebs-x="suche"`), in anderen Feldern nur mit Fokus, am
  Rechner auch beim Darüberfahren. Schmale Felder (unter 110 px, `data-pebs-x-eng`) bekommen ein kleineres ✕,
  mehrzeilige eins oben rechts (links vom Rollbalken). Tipp aufs ✕: Feld leer, `input` sofort, `change` beim Verlassen
  des Felds wie beim Tippen – oder sofort, wenn es nicht ausgewählt war; ein nicht ausgewähltes Suchfeld bekommt dabei
  keinen Fokus (am Handy geht keine Tastatur auf). Strg+Z gleich danach holt den Text zurück.
- Technik: Das ✕ ist ein Hintergrundbild im Feld (kein zusätzliches Element, das Layout bleibt); der Tipp in seinen
  Bereich wird in der Capture-Phase der Wurzel abgefangen (`pointerdown`, `mousedown`, `click`). Felder ohne Platzhalter
  bekommen `placeholder=" "`, damit `:placeholder-shown` „leer“ erkennt.
- Neu im Baustein (28.12.2026): Kommt kein `pointerdown` an, prüft `mousedown` den Tipp.
  Grund: Am Handy schluckt der Griff zum Vergrößern eines Textfelds (unten rechts, für Finger rund 30 px groß)
  die Berührung; bei niedrigen Textfeldern (etwa 2 Zeilen ohne `min-height`) liegt das ✕ darin, nur
  `mousedown` und `click` kommen an. Das Textfeld von „Claude fragen“ (`min-height:54px`) war nicht betroffen.
  Seit 28.12.2026 in allen peBs-Karten mit dem Baustein.
- Ohne ✕ bleiben Datum und Uhrzeit, Haken, Schieber und Dateiauswahl, schreibgeschützte Felder und Felder mit
  `data-pebs-x="aus"` – für Felder mit eigenem Knopf zum Leeren (hier keins).
- Erklärt zugeklappt unter „Wichtig zu wissen“ (Punkt „✕ zum Leeren“).

## Weitere zeigen: Ansicht bleibt stehen (ab 1.7.2)

- Jeder Knopf, der Zeilen nachlädt („Weitere zeigen“, „Alle … zeigen“), bekommt das Attribut `data-pebs-weiter` (bei
  Umschaltern nur zugeklappt). `PebsPosition` hält dann fest, was über dem Knopf steht; die neuen Zeilen wachsen nach unten.

## Dubletten (Regel für alle peBs-Integrationen, festgelegt am 27.12.2026)

- Wunsch des Nutzers: Vor jedem automatischen Anlegen oder Übernehmen prüfen, ob es das schon gibt.
  - Sicher doppelt: das neue Exemplar von selbst weg, das ältere bleibt mit allem, was daran hängt. Nur eine Meldung
    „… war eine Dublette“ – keine Aufgabe, zählt nirgends mit –, mit „Zurückholen“, wo es geht.
  - Unsicher: eine Frage „Ist das doppelt?“ mit Ja und Nein und beiden Dokumenten bzw. Einträgen direkt darunter
    (nebeneinander, am Handy untereinander). Nur dann eine Aufgabe.
  - Anderes Datum, anderer Betrag, andere Nummer oder eine andere Person im Haushalt: kein Doppel, keine Frage.
- Dokumente (Paperless, Synology Drive) prüft und löscht nur peBs Assistent; hier geht es um die eigenen Einträge.
  Vorbild: Repo peBs-ha-assistent, `dubletten_logik.py`, `dubletten.py`, in der Karte `_dublettenHtml` und
  `_dubletteFrageHtml` (dort in der CLAUDE.md: „Dubletten ab“).
- Diese Regel ist hier nur festgehalten. Was es in dieser Integration schon gegen Doppeltes gibt, steht oben; bei der
  nächsten passenden Änderung angleichen. Verlangt eine Regel oben ausdrücklich ein OK vor dem Löschen, vorher fragen.

## „Antworten“ im Baustein „Weitergeben“ (gemeinsamer Baustein, ab 1.7.0)

- Wunsch des Nutzers (20.12.2026): direkt unter Claudes Antwort antworten können, ohne woandershin zu springen.
- Unter der letzten beantworteten Rückfrage aus „Claude fragen“ steht „Antworten“ – das Feld öffnet sich genau dort
  (`fragenFormular(karte, k, auf)`), gesendet über `pebs_assistent.frage` mit `antwort_auf`; Claude sieht dabei Frage
  und Antwort davor. Erklärung zugeklappt in der Hilfe („Claude antworten (neu in 1.7)“). Abhaken durch Claude
  (`erledigen` → `<domain>.eintrag_erledigt`, peBs Assistent ab 1.68.0) gibt diese Karte nicht mit – ohne ändert sich
  nichts. Den Baustein in allen peBs-Karten gleich halten (Vorlage: eine aktuelle Karte, z. B. peBs Kontoauszüge).

## Fragen an Claude als orange Zahl (ab 1.8.0, Regel für alle peBs-Karten mit „Claude fragen“)

- Wunsch des Nutzers (27.12.2026): Alles, was er in Home Assistant in ein Claude-Feld eingibt, bekommt eine orange Zahl
  und zählt in jedem Bereich mit, wo das geht – vom Absenden, bis die Antwort gesehen ist.
- Der Baustein „Weitergeben“ (gleich in allen peBs-Karten, Stand peBs Assistent 1.97.0) schickt beim Fragen den Reiter
  mit (`pebsReiter()` der Karte) und hat die Helfer `claudeAnzahl` (je Eintrag, Schlüssel wie bei
  `PebsWeitergeben.knoepfe`), `claudeJeReiter` (Fragen ohne oder mit unbekanntem Reiter zählen beim angegebenen Reiter,
  so ergeben die Reiter zusammen alle Fragen der Karte), `claudeZahl` (orange mit Sprechblase, `.pebs-claude-zahl`) und
  `claudeNeu` (in `set hass`: neu zeichnen, wenn sich die Zahlen ändern). Daten: `sensor.pebs_assistent_in_arbeit`,
  Attribute `claude_schluessel` und `claude_reiter`. peBs Menü-Zahlen färbt die Zahl grau, wenn „Fragen an Claude“ der
  Karte nicht mitzählt.
- Hier: Leasing-Cockpit – Zahl je Reiter (`claudeJeReiter` über `TABS`, in der Ansicht „alles“ an den Abschnittstiteln), `pebsReiter()` = `this._tab`, `set hass` zeichnet bei `claudeNeu` neu; die Einträge (`<Fahrzeug>:<Bereich>`, z. B. Prognose, Kosten, Angebote, Stände) tragen die Zahl am Knopf „Claude fragen“ (peBs Menü-Zahlen). Leasingrechner-Karte: keine Reiter, Zahl nur am Knopf. Hilfe: Punkt in „Wichtig zu wissen“ beider Karten.
- Neue Einträge mit „Claude fragen“ bekommen die Zahl ebenso, neue Bereiche die Summe ihrer Einträge.

## Veröffentlichung: Lizenz, Haftungsausschluss, keine echten Daten

Das Repo ist öffentlich. Seit 6.12.2026 gilt (so für alle peBs-Repos festgelegt):

- Lizenz MIT (Datei `LICENSE`). Die README endet mit dem Abschnitt „Haftungsausschluss“ (privates Hobbyprojekt,
  kostenlos und ohne Gewähr, Nutzung auf eigene Gefahr, darunter eine englische Zeile) – beim Überarbeiten der
  README stehen lassen.
- Tests, Beispiele und Kommentare nur mit erfundenen Namen und Orten (z. B. „Musterstadt“): keine echten Namen,
  Adressen, Koordinaten, Kennzeichen, Vertrags- oder Versichertennummern, Zugangsdaten oder Messwerte.

## Fragezeichen und Zahnrad (ab 1.10.0, gemeinsamer Baustein `PebsLeiste`)

- Regel des Nutzers für alle peBs-Karten (30.12.2026, Muster: peBs FRITZ!Box-Infos 1.14.0): Erklärungen stehen nur hinter
  einem Fragezeichen, Einstellungen nur hinter einem Zahnrad – beide rechts außen in einer schmalen Zeile über der Karte.
  Nur die Zeichen öffnen (nicht die Zeile, kein Pfeil nach unten). Der Bereich geht direkt darunter auf: Erklärungen grün
  umrandet, Einstellungen blau (`#1976d2`), Kopf- und Fußzeile in der Rahmenfarbe mit Pfeil nach oben, beide schließen auf
  ganzer Breite. Abschnitte der Erklärungen als kräftige Balken: „Zu den Einstellungen“ (nur solange sie offen sind),
  „Zum Reiter …“ (nur der gerade offene Reiter – nicht überall dieselbe Hilfe), „Allgemein“.
- Baustein `PebsLeiste` (Block „Fragezeichen und Zahnrad (gleich in allen peBs-Karten)“, Vorlage: peBs-ha-update-ueberwachung (ab 1.3.0)) –
  unverändert übernehmen. Er hält Zeile und Bereiche in einem eigenen Knoten (`#pl`) und setzt ihn nach jedem Zeichnen an
  den Anfang des Schattenbaums: `PebsLeiste.zeichnen(this, { hilfe, einst, einstHilfe, geaendert, neu })` direkt nach
  dem Zeichnen, vor dem Anbinden der Klicks. Offen/zu: `PebsLeiste.offen(karte, name)`, `PebsLeiste.oeffnen(…)`.
- peBs Menü-Zahlen (ab 2.14.0): `pebsEinstellungenPlatz()` gibt `PebsLeiste.platz(this)` zurück – bei offenen
  Einstellungen `#pl-mz`, sonst `null`. Dort stehen die Schalter „Im Menü mitzählen“; Menü-Zahlen zeigt für die Karte kein
  eigenes Zahnrad mehr. Hat die Karte keine eigenen Einstellungen, zeigt sie das Zahnrad nur, wenn Menü-Zahlen nachfragt.
- In dieser Karte:
  - Beide Karten (Leasing-Cockpit, Leasingrechner) ohne eigene Einstellungen: nur das Fragezeichen.
  - Cockpit: `_zeichnen` gibt `_hilfeTab(offener Reiter)` als „Zum Reiter …“ weiter (bei `alles` je Abschnitt), `_hilfeAllgemein` als „Allgemein“; nichts davon steht mehr in der Karte.
  - Leasingrechner: nur „Allgemein“; mit `kompakt` gibt es keine Zeile über der Karte.
- Auf- und Zuklappen: gemeinsamer Baustein `PebsKlappen` (unverändert aus peBs News 1.10.0), eingebunden mit
  `PebsKlappen.anbinden(shadowRoot)` – Doppelpfeil rechts an jeder aufklappbaren Zeile, ganze Zeile antippbar, Zeile
  „Zuklappen“ am Ende; ausnehmen mit `data-pebs-klapp="aus"`. Keine eigene `summary::after`-Gestaltung in der Karte.
- Neue Erklärungen weiter mit `_hilfe(…)` im betroffenen Reiter schreiben – sie landen von selbst hinter dem Fragezeichen.
  Nicht wieder unten in den Reiter oder als eigenen Reiter „Hilfe“/„Einstellungen“ bauen.
- Geprüft am 30.12.2026 im Test-Browser (echtes Chrome mit nachgebautem Home Assistant: Fragezeichen, Reiterwechsel,
  Zuklappen, Platz für Menü-Zahlen übersteht das Neuzeichnen); im echten Home Assistant vom Nutzer noch nicht angesehen.

### Zeilenfarben, Version in der Kopfzeile (ab 1.10.1, Baustein `PebsLeiste` wie in peBs-ha-youtube 1.26.5)

- Aufklappbare Zeilen im grünen und blauen Bereich hinterlegt (`--pl-zeile` grau, `--pl-zeile-offen` hellgrün/hellblau, oben und „Zuklappen“ unten) und schmaler.
- Im blauen Bereich keine Trennlinien (`section`, `hr`) und kein Leerraum vor den Überschriften-Balken.
- Versionsnummer rechts in der Kopfzeile: Getter `pebsVersion` der Karte (oder `version` an `PebsLeiste.zeichnen`); eigene Versionszeilen in Erklärungen/Einstellungen entfernt.

## Volle Breite

Regel des Nutzers (30.12.2026) für alle peBs-Karten: Die Karte nutzt immer die ganze Breite, passend zum Gerät. Keine feste
Höchstbreite (`max-width` in Pixeln) und kein `margin: 0 auto` am äußeren Rahmen (`:host`, `ha-card`, äußerster Behälter); begrenzt
werden dürfen nur Teile im Inneren. Steht eine Karte allein auf einer Ansicht, gehört sie in eine Ansicht vom Typ `panel`.
