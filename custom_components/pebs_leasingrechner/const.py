"""Konstanten des peBs Leasingrechners."""

from __future__ import annotations

DOMAIN = "pebs_leasingrechner"
NAME = "peBs Leasingrechner"
VERSION = "1.5.0"
REPO = "https://github.com/bryce2071/pebs_leasingrechner_brutal"

# Karten (werden von der Integration ausgeliefert und auf allen Dashboards geladen)
STATIC_URL = "/pebs_leasingrechner_dateien"
KARTEN_DATEIEN = ("leasingrechner-karte.js", "leasing-cockpit-karte.js")

SPEICHER_VERSION = 1

# Abgleich mit dem Konto: Abbuchungen des Leasinggebers aus „peBs Kontoauszüge“ (wenn installiert)
KONTO_DOMAIN = "pebs_kontoauszuege"
KONTO_DIENST = "buchungen"
KONTO_EREIGNIS = "pebs_kontoauszuege_import"
KONTO_ALTER_MINUTEN = 60
AKTUALISIERUNG_MINUTEN = 15
STATISTIK_ALTER_MINUTEN = 60
ABLESUNGEN_MAX_TAGE = 2500

# Vertragsdaten
CONF_FAHRZEUG = "fahrzeug"
CONF_KENNZEICHEN = "kennzeichen"
CONF_LEASINGGEBER = "leasinggeber"
CONF_VERTRAGSNUMMER = "vertragsnummer"
CONF_BEGINN = "beginn"
CONF_LAUFZEIT = "laufzeit_monate"
CONF_ENDE = "ende"
CONF_KM_JAHR = "km_jahr"
CONF_KM_GESAMT = "km_gesamt"
CONF_RATE = "rate"
CONF_SONDERZAHLUNG = "sonderzahlung"
CONF_NEBENKOSTEN = "nebenkosten"

# Kilometerquelle und Abrechnung
CONF_KM_SENSOR = "km_sensor"
CONF_START_KM = "start_km"
CONF_MEHRKM = "mehrkm_satz"
CONF_MINDERKM = "minderkm_satz"
CONF_FREIKM = "freikm"
CONF_FREIKM_ART = "freikm_art"
CONF_MINDERKM_MAX = "minderkm_max"

# Vertragsänderungen und Angebote (Liste in den Optionen)
CONF_AENDERUNGEN = "aenderungen"
A_ID = "id"
A_TITEL = "titel"
A_STATUS = "status"
A_DATUM = "datum"
A_RATE = "rate"
A_KM_JAHR = "km_jahr"
A_KM_RUECKWIRKEND = "km_rueckwirkend"
A_ENDE = "ende"
A_KM_GESAMT = "km_gesamt"
A_KM_ZUSATZ = "km_zusatz"
A_MEHRKM = "mehrkm_satz"
A_MINDERKM = "minderkm_satz"
A_FREIKM = "freikm"
A_EINMAL = "einmalzahlung"
A_NOTIZ = "notiz"
# Felder, von denen mindestens eines gesetzt sein muss
A_WIRKUNG = (A_RATE, A_KM_JAHR, A_ENDE, A_KM_GESAMT, A_KM_ZUSATZ, A_MEHRKM, A_MINDERKM, A_FREIKM, A_EINMAL)

VERTRAG_OPTIONAL = (CONF_KENNZEICHEN, CONF_LEASINGGEBER, CONF_VERTRAGSNUMMER, CONF_ENDE, CONF_KM_GESAMT)
ABRECHNUNG_OPTIONAL = (CONF_KM_SENSOR,)

DIENST_KM = "km_stand_setzen"
DIENST_ANGEBOT = "angebot_pruefen"
DIENST_NEU = "neu_berechnen"
FELD_EINTRAG = "eintrag"

STATUS_WERTE = ["im_plan", "ueber_plan", "unter_plan", "nicht_begonnen", "beendet", "unbekannt"]
