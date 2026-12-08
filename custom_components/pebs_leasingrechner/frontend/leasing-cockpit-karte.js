/*
 * peBs Leasing-Cockpit – die ausführliche Karte zum peBs Leasingrechner.
 * Tabs: Übersicht · Kilometer · Prognose · Kosten · Vertrag · Historie (Liste: Erstvertrag + jede Änderung als eigene Zeile).
 *
 *   type: custom:pebs-leasing-cockpit
 *   entity: sensor.leasing_mg_zs_ev_status
 *   tab: uebersicht      (optional: Start-Tab – uebersicht, kilometer, prognose, kosten, vertrag, historie)
 *   alles: false         (optional: true = alle Bereiche untereinander statt Tabs)
 *   titel: Leasing MG    (optional)
 */

const KARTE = "pebs-leasing-cockpit";
const KARTE_VERSION = "1.4.0";
const TYP = "pebs_leasingrechner";
const TAG_MS = 86400000;
const SCHMAL = 560; // ab dieser Kartenbreite (px) abwärts: Handy-Layout
const TABS = [
  ["uebersicht", "Übersicht"],
  ["kilometer", "Kilometer"],
  ["prognose", "Prognose"],
  ["kosten", "Kosten"],
  ["vertrag", "Vertrag"],
  ["historie", "Historie"],
];
const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const STATUS = {
  im_plan: ["Im Plan", "gruen"],
  ueber_plan: ["Über Plan", "rot"],
  unter_plan: ["Unter Plan", "gruen"],
  nicht_begonnen: ["Noch nicht begonnen", "grau"],
  beendet: ["Beendet", "grau"],
  unbekannt: ["Kein Kilometerstand", "grau"],
};
const FELD_NAMEN = {
  ende: "Vertragsende",
  laufzeit_monate: "Laufzeit",
  km_jahr: "km pro Jahr",
  soll_gesamt: "Gesamtlaufleistung",
  rate: "Monatsrate",
  mehrkm_satz: "Mehrkilometer",
  minderkm_satz: "Minderkilometer",
  freikm: "Freikilometer",
  minderkm_max: "Minder-km-Deckel",
  sonderzahlung: "Sonderzahlung",
};

// ------------------------------------------------------------------------------------------------ Formatierung

const NF0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const NF1 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const NF01 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const NF4 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const EUR = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const EUR0 = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

const leer = (w) => w === null || w === undefined || Number.isNaN(w);
const zahl = (w) => (leer(w) ? "–" : NF0.format(w));
const km = (w) => (leer(w) ? "–" : `${NF0.format(w)} km`);
const eur = (w) => (leer(w) ? "–" : EUR.format(w));
const eur0 = (w) => (leer(w) ? "–" : EUR0.format(w));
const satz = (w) => (leer(w) ? "–" : `${NF4.format(w)} €`);
const ct = (w) => (leer(w) ? "–" : `${NF1.format(w * 100)} ct`);
const pz = (w) => (leer(w) ? "–" : `${NF1.format(w)} %`);
const kurz = (w) => (Math.abs(w) >= 1000 ? `${NF0.format(w / 1000)}k` : NF0.format(w));
const kurz1 = (w) => (leer(w) ? "–" : Math.abs(w) >= 1000 ? `${NF01.format(w / 1000)}k` : NF0.format(w));
const klemmen = (w, min, max) => Math.min(Math.max(w, min), max);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const datum = (iso) => {
  if (!iso) return "–";
  const [j, m, t] = String(iso).slice(0, 10).split("-");
  return `${t}.${m}.${j}`;
};
const datumKurz = (iso) => {
  if (!iso) return "–";
  const [j, m, t] = String(iso).slice(0, 10).split("-");
  return `${t}.${m}.${j.slice(2)}`;
};
const monatText = (ym, lang = false) => {
  const [j, m] = String(ym).split("-");
  return lang ? `${MONATE[Number(m) - 1]} ${j}` : `${MONATE[Number(m) - 1]} ${j.slice(2)}`;
};
const zeit = (iso) => {
  const [j, m, t] = String(iso).slice(0, 10).split("-").map(Number);
  return Date.UTC(j, m - 1, t);
};
const vz = (w, fn = km) => (leer(w) ? "–" : `${w > 0 ? "+" : w < 0 ? "−" : "±"}${fn(Math.abs(w))}`);
const farbe = (w, umgekehrt = false) => (leer(w) || w === 0 ? "" : (w > 0) !== umgekehrt ? "rot" : "gruen");
const laufzeitText = (m) => (leer(m) ? "–" : `${NF0.format(Math.round(m))} Monate`);
const abrechnungText = (w) => (leer(w) ? "–" : w > 0 ? eur(w) : w < 0 ? `${eur(-w)} zurück` : "0 €");

/** Vertragswert lesbar; ``knapp`` = Tabellenform ohne Einheit, wo der Spaltenkopf sie nennt. */
const feldWert = (feld, w, knapp = false) => {
  if (leer(w)) return "–";
  switch (feld) {
    case "ende":
      return knapp ? datumKurz(w) : datum(w);
    case "laufzeit_monate":
      return knapp ? `${NF0.format(Math.round(w))} Mon.` : laufzeitText(w);
    case "km_jahr":
    case "soll_gesamt":
    case "freikm":
      return knapp ? zahl(w) : km(w);
    case "minderkm_max":
      return !w ? "unbegrenzt" : knapp ? zahl(w) : km(w);
    case "rate":
    case "sonderzahlung":
      return eur(w);
    case "mehrkm_satz":
    case "minderkm_satz":
      return knapp ? satz(w) : `${satz(w)}/km`;
    default:
      return esc(w);
  }
};

function skala(maxWert, minWert = 0) {
  const spanne = Math.max(maxWert - minWert, 1);
  const roh = spanne / 4;
  const p10 = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 2.5, 5, 10].map((f) => f * p10).find((s) => s >= roh) || roh;
  const max = Math.ceil((maxWert + spanne * 0.04) / schritt) * schritt;
  const min = minWert < 0 ? Math.floor((minWert - spanne * 0.04) / schritt) * schritt : 0;
  return { max: max || schritt, min, schritt };
}

// ------------------------------------------------------------------------------------------------ Karte

// ------------------------------------------------------------------ Markieren und kopieren (gleich in allen peBs-Karten)
// Home Assistant sperrt im Dashboard das Markieren (hui-root: user-select:none). Der Baustein macht Texte und Zahlen der
// Karte wieder markierbar (am Handy lange drücken, am Rechner ziehen oder doppelklicken); Knöpfe, Reiter und Schalter
// bleiben ausgenommen. Solange etwas markiert oder ein Zettel offen ist, hält halten() das Neuzeichnen an und holt es
// danach nach. Der Klick am Ende einer Markierung löst nichts aus. In Diagrammen öffnet ein Tipp auf einen Teil mit
// data-tip (HTML) oder SVG-<title> einen Zettel mit den Werten: Er bleibt stehen, bis woanders getippt wird, lässt sich
// markieren und kopiert mit „Kopieren“ alles. zeigen(html|{text}, ereignis, element[, behaelter]) öffnet ihn auch für eigene Tooltips.
// Optionen: nurIn = nur diese Teile markierbar, tips = eigene Tooltips der Karte (bei offenem Zettel ausgeblendet),
// aktionen = weitere Teile, die selbst etwas tun (dort kein Zettel), titel = auch der Hinweistext (title) von HTML-Teilen.
class PebsMarkieren {
  constructor(wurzel, optionen = {}) {
    this.wurzel = wurzel;
    this.opt = optionen;
    this.wartet = new Map(); // aufgeschobenes Neuzeichnen, je Aufruf nur das letzte
    this.zettelEl = null;
    this.tippsBlatt = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsMarkieren.stil(optionen));
      const neu = [blatt];
      if (optionen.tips) {
        this.tippsBlatt = new CSSStyleSheet();
        this.tippsBlatt.replaceSync(`${optionen.tips} { visibility:hidden !important; }`);
        this.tippsBlatt.disabled = true;
        neu.push(this.tippsBlatt);
      }
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), ...neu];
    } catch (e) {
      /* ältere Browser: ohne eigenen Stil */
    }
    if (!wurzel || typeof wurzel.addEventListener !== "function") return; // ohne echtes DOM (Tests)
    wurzel.addEventListener("pointerdown", (e) => this._runter(e), true);
    wurzel.addEventListener("click", (e) => this._klickVorher(e), true);
    wurzel.addEventListener("click", (e) => this._klickNachher(e));
    PebsMarkieren.global();
  }

  static stil(o) {
    return `${o.nurIn || ":host"} { -webkit-user-select:text; user-select:text; -webkit-touch-callout:default; }
    ${PebsMarkieren.NICHT_MARKIERBAR} { -webkit-user-select:none; user-select:none; }
    input, textarea, [contenteditable]:not([contenteditable="false"]) { -webkit-user-select:text; user-select:text; }
    .pebs-mk-zettel { position:absolute; z-index:30; box-sizing:border-box; min-width:130px; max-width:min(300px, calc(100% - 8px));
      padding:8px 10px 6px; border-radius:10px; border:1px solid var(--divider-color, #ddd); text-align:left; white-space:normal;
      background:var(--card-background-color, var(--ha-card-background, #fff)); color:var(--primary-text-color, #212121);
      box-shadow:0 4px 14px rgba(0,0,0,.22); font-size:.82rem; line-height:1.4; font-weight:normal; letter-spacing:normal;
      -webkit-user-select:text; user-select:text; pointer-events:auto; cursor:auto; }
    .pebs-mk-inhalt { overflow-wrap:anywhere; }
    .pebs-mk-inhalt.pebs-mk-text { white-space:pre-line; }
    .pebs-mk-leiste { display:flex; justify-content:flex-end; gap:6px; margin-top:6px; }
    .pebs-mk-zettel button { all:unset; display:inline-flex; align-items:center; box-sizing:border-box; padding:3px 10px; min-height:26px;
      border-radius:13px; border:1px solid var(--divider-color, #ddd); font:inherit; font-size:.78rem; line-height:1.2;
      color:var(--primary-color, #03a9f4); background:transparent; cursor:pointer; -webkit-user-select:none; user-select:none; }
    .pebs-mk-zettel button:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:1px; }
    .pebs-mk-zettel button.pebs-mk-zu { color:var(--secondary-text-color, #727272); }`;
  }

  // Markierter Text in dieser Karte?
  markiert() {
    let s = null;
    try {
      s = this.wurzel.getSelection ? this.wurzel.getSelection() : document.getSelection();
    } catch (e) {
      s = null;
    }
    if (!s || s.isCollapsed || !s.rangeCount || !String(s).trim()) return false;
    const drin = (n) => !!n && (n === this.wurzel.host || this.wurzel.contains(n));
    if (drin(s.anchorNode) || drin(s.focusNode)) return true;
    try {
      const r = s.getComposedRanges ? s.getComposedRanges({ shadowRoots: [this.wurzel] })[0] : null;
      return !!r && (drin(r.startContainer) || drin(r.endContainer));
    } catch (e) {
      return false;
    }
  }

  belegt() {
    if (this.zettelEl && !this.zettelEl.isConnected) this.zettelZu(false);
    return !!this.zettelEl || this.markiert();
  }

  // Am Anfang des Neuzeichnens: if (this._mk.halten(() => this._render())) return; – später kommt jeder Aufruf einmal dran
  halten(weiter) {
    if (!this.belegt()) return false;
    const k = String(weiter);
    this.wartet.delete(k);
    this.wartet.set(k, weiter);
    PebsMarkieren.wartende.add(this);
    return true;
  }

  nachholen() {
    if (PebsMarkieren.unten || this.belegt()) return;
    PebsMarkieren.wartende.delete(this);
    const alle = [...this.wartet.values()];
    this.wartet.clear();
    alle.forEach((f) => {
      try {
        f();
      } catch (e) {
        console.error(e);
      }
    });
  }

  // Knopf antippen beendet die Markierung, damit er wirkt; in Text tippen erledigt der Browser selbst
  _runter(e) {
    if (e.button || !this.markiert()) return;
    let weg = !!this.opt.nurIn;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) {
        weg = true;
        break;
      }
      const st = getComputedStyle(el);
      const us = st.userSelect || st.webkitUserSelect;
      if (us && us !== "auto") {
        weg = us === "none";
        break;
      }
    }
    if (weg) {
      try {
        document.getSelection().removeAllRanges();
      } catch (e2) {
        /* nichts */
      }
    }
  }

  // Ende einer Markierung (ziehen, doppelt oder dreifach klicken): nicht auf- und zuklappen oder auswählen
  _klickVorher(e) {
    if (e.button || !this.markiert()) return;
    let zusammenfassung = false;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) return;
      if (el.localName === "summary") zusammenfassung = true;
    }
    e.stopImmediatePropagation();
    e.stopPropagation();
    if (zusammenfassung) e.preventDefault();
  }

  _klickNachher(e) {
    if (e.button || this.markiert()) return;
    let quelle = null;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.classList.contains("pebs-mk-zettel") || el.matches(PebsMarkieren.AKTION)) return;
      if (this.opt.aktionen && el.matches(this.opt.aktionen)) return;
      if (!quelle) quelle = PebsMarkieren.quelle(el, this.opt.titel);
    }
    if (!quelle) return;
    // erst nach den Klick-Handlern der Karte: zeichnet sie dabei neu, war es eine Aktion – dann kein Zettel
    const pfad = e.composedPath();
    const ort = { clientX: e.clientX, clientY: e.clientY, composedPath: () => pfad };
    setTimeout(() => {
      if (quelle.el.isConnected && !this.markiert()) {
        this.zeigen(quelle.html != null ? quelle.html : { text: quelle.text }, ort, quelle.el);
      }
    }, 0);
  }

  static quelle(el, mitTitel) {
    const tip = el.getAttribute("data-tip");
    if (tip && tip.trim()) return { el, html: tip };
    if (typeof SVGElement !== "undefined" && el instanceof SVGElement) {
      const t = [...el.children].find((k) => k.localName === "title");
      const text = t ? t.textContent.trim() : "";
      if (text) return { el, text };
    }
    const titel = mitTitel ? (el.getAttribute("title") || "").trim() : "";
    return titel ? { el, text: titel } : null;
  }

  // Zettel mit den Werten (html: Text mit HTML der Karte, sonst { text }); behaelter: wohin (auch die Wurzel selbst)
  zeigen(inhaltWert, ereignis, el, behaelter) {
    this.zettelZu(false);
    const pfad = ereignis && ereignis.composedPath ? ereignis.composedPath() : [];
    // Kind ohne eigenes Schatten-DOM (dort würde der Zettel nicht gezeigt), sonst die Wurzel selbst
    const ohne = (x) => x && x.nodeType === 1 && !x.shadowRoot && !/^(style|link|script|template)$/.test(x.localName);
    behaelter = behaelter
      || pfad.find((x) => x && x.localName === "ha-card" && this.wurzel.contains(x))
      || (el && el.closest && el.closest("ha-card"))
      || this.wurzel.querySelector("ha-card")
      || [...this.wurzel.children].find(ohne)
      || this.wurzel;
    const mass = behaelter.host || behaelter; // an der Wurzel selbst: an der Karte messen
    const z = document.createElement("div");
    z.className = "pebs-mk-zettel";
    z.setAttribute("role", "dialog");
    z.setAttribute("aria-label", "Werte");
    z.innerHTML = '<div class="pebs-mk-inhalt"></div><div class="pebs-mk-leiste">'
      + '<button type="button" class="pebs-mk-kopieren">Kopieren</button>'
      + '<button type="button" class="pebs-mk-zu" title="Schließen" aria-label="Schließen">✕</button></div>';
    const inhalt = z.firstElementChild;
    if (typeof inhaltWert === "string") inhalt.innerHTML = inhaltWert;
    else {
      inhalt.textContent = (inhaltWert && inhaltWert.text) || "";
      inhalt.classList.add("pebs-mk-text");
    }
    z.querySelector(".pebs-mk-kopieren").addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const k = ev.currentTarget;
      const ok = await PebsMarkieren.kopieren(inhalt.innerText.trim());
      k.textContent = ok ? "✓ Kopiert" : "✗ Nicht kopiert";
      clearTimeout(k._uhr);
      k._uhr = setTimeout(() => { k.textContent = "Kopieren"; }, 1800);
    });
    z.querySelector(".pebs-mk-zu").addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.zettelZu();
    });
    if (getComputedStyle(mass).position === "static") mass.style.position = "relative";
    behaelter.appendChild(z);
    this.zettelEl = z;
    PebsMarkieren.offen.add(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = false;
    this._legen(z, mass, ereignis, el);
  }

  _legen(z, b, e, el) {
    const er = el && el.getBoundingClientRect ? el.getBoundingClientRect() : b.getBoundingClientRect();
    const x = e && e.clientX ? e.clientX : er.left + er.width / 2;
    const y = e && e.clientY ? e.clientY : er.top + er.height / 2;
    const br = b.getBoundingClientRect();
    const ox = br.left + b.clientLeft;
    const oy = br.top + b.clientTop;
    const zb = z.offsetWidth;
    const zh = z.offsetHeight;
    const bb = b.clientWidth;
    const bh = b.clientHeight;
    const links = Math.max(4, Math.min(x - ox - zb / 2, bb - zb - 4));
    let oben = y - oy + 16;
    if (oben + zh > bh - 4 && y - oy - zh - 16 >= 4) oben = y - oy - zh - 16;
    const st = getComputedStyle(b);
    const schneidet = st.overflowX !== "visible" || st.overflowY !== "visible";
    if (schneidet && (oben + zh > bh - 2 || oben < 2 || zb > bb - 8)) {
      // Karte zu klein und schneidet ab: über allem am Bildschirm festmachen
      z.style.position = "fixed";
      const fl = Math.max(4, Math.min(x - zb / 2, window.innerWidth - zb - 4));
      const fo = y + 16 + zh > window.innerHeight - 4 ? Math.max(4, y - zh - 16) : y + 16;
      z.style.left = `${fl}px`;
      z.style.top = `${fo}px`;
      const ist = z.getBoundingClientRect(); // ein Vorfahr mit transform verschiebt „fixed“ – ausgleichen
      z.style.left = `${2 * fl - ist.left}px`;
      z.style.top = `${2 * fo - ist.top}px`;
      return;
    }
    z.style.left = `${links}px`;
    z.style.top = `${oben}px`;
  }

  zettelZu(nachholen = true) {
    if (this.zettelEl) this.zettelEl.remove();
    this.zettelEl = null;
    PebsMarkieren.offen.delete(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = true;
    if (nachholen) PebsMarkieren.spaeter();
  }

  static async kopieren(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      /* weiter mit dem alten Weg */
    }
    const feld = document.createElement("textarea");
    feld.value = text;
    feld.setAttribute("readonly", "");
    feld.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
    document.body.appendChild(feld);
    feld.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {
      ok = false;
    }
    feld.remove();
    return ok;
  }

  static spaeter(ms = 150) {
    clearTimeout(PebsMarkieren.uhr);
    PebsMarkieren.uhr = setTimeout(() => [...PebsMarkieren.wartende].forEach((m) => m.nachholen()), ms);
  }

  static global() {
    if (PebsMarkieren.bereit || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    PebsMarkieren.bereit = true;
    document.addEventListener("selectionchange", () => PebsMarkieren.spaeter());
    window.addEventListener("pointerdown", (e) => {
      PebsMarkieren.unten = true;
      const pfad = e.composedPath();
      [...PebsMarkieren.offen].forEach((m) => {
        if (!pfad.includes(m.zettelEl)) m.zettelZu();
      });
      // Tipp außerhalb einer wartenden Karte beendet deren Markierung – wo nichts markierbar ist, hebt der Browser
      // sie sonst nicht auf und die Karte bliebe angehalten
      if (!e.button) {
        [...PebsMarkieren.wartende].forEach((m) => {
          if (!pfad.includes(m.wurzel.host) && m.markiert()) {
            try {
              document.getSelection().removeAllRanges();
            } catch (e2) {
              /* nichts */
            }
          }
        });
      }
    }, true);
    const hoch = () => {
      PebsMarkieren.unten = false;
      PebsMarkieren.spaeter(300);
    };
    window.addEventListener("pointerup", hoch, true);
    window.addEventListener("pointercancel", hoch, true);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") [...PebsMarkieren.offen].forEach((m) => m.zettelZu());
    }, true);
  }
}
PebsMarkieren.wartende = new Set();
PebsMarkieren.offen = new Set();
PebsMarkieren.unten = false;
PebsMarkieren.LEER = { halten: () => false, zeigen() {}, zettelZu() {}, markiert: () => false };
PebsMarkieren.STEUERUNG = "button, a[href], input, select, textarea, label, option, [role=tab], [role=link], [role=menuitem], "
  + "[role=option], [role=checkbox], [role=switch], [role=slider], [contenteditable]:not([contenteditable=false]), ha-icon-button, "
  + "ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-select, ha-textfield, ha-slider, ha-formfield";
PebsMarkieren.AKTION = `${PebsMarkieren.STEUERUNG}, summary, [role=button], [data-aktion], [data-action], [data-a], [data-tab], [data-pick], [onclick]`;
PebsMarkieren.NICHT_MARKIERBAR = "button, label, select, option, [role=tab], [role=switch], [role=checkbox], [draggable=true], "
  + "ha-icon, ha-svg-icon, ha-state-icon, ha-icon-button, ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-slider, ha-select";
// ------------------------------------------------------------------ Ende „Markieren und kopieren“

class PebsLeasingCockpit extends HTMLElement {
  static getStubConfig(hass) {
    const id = Object.keys(hass.states).find((e) => hass.states[e].attributes?.daten?.typ === TYP);
    return { entity: id || "", tab: "uebersicht" };
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { filter: { integration: TYP, domain: "sensor" } } } },
        { name: "titel", selector: { text: {} } },
        {
          name: "tab",
          selector: { select: { mode: "dropdown", options: TABS.map(([value, label]) => ({ value, label })) } },
        },
        { name: "alles", selector: { boolean: {} } },
      ],
      computeLabel: (s) =>
        ({
          entity: "Status-Sensor des Leasingvertrags",
          titel: "Titel (optional)",
          tab: "Start-Tab",
          alles: "Alle Bereiche untereinander (ohne Tabs)",
        })[s.name],
    };
  }

  // Markieren und kopieren (Schatten-DOM entsteht erst in setConfig)
  get _mk() {
    if (!this.__mk && this.shadowRoot) this.__mk = new PebsMarkieren(this.shadowRoot);
    return this.__mk || PebsMarkieren.LEER;
  }
  setConfig(config) {
    if (!config || !config.entity) throw new Error("Bitte den Status-Sensor des Leasingrechners angeben (entity).");
    this._config = { alles: false, ...config };
    if (!this._tab || config.tab !== this._configTab) this._tab = config.tab || "uebersicht";
    this._configTab = config.tab;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._zuletzt = undefined;
    this._zeichnen();
  }

  set hass(hass) {
    this._hass = hass;
    const st = this._zustand();
    if (st !== this._zuletzt) {
      this._zuletzt = st;
      this._zeichnen();
    }
  }

  connectedCallback() {
    // Diagramme werden in echter Pixelbreite gezeichnet, damit die Schrift auf dem Handy lesbar bleibt.
    if (!this._ro && typeof ResizeObserver !== "undefined") {
      this._ro = new ResizeObserver((eintraege) => {
        const breite = Math.round(eintraege[eintraege.length - 1].contentRect.width);
        if (!breite || Math.abs(breite - (this._breite || 0)) < 24) return;
        this._breite = breite;
        cancelAnimationFrame(this._raf);
        this._raf = requestAnimationFrame(() => this._zeichnen());
      });
    }
    this._ro?.observe(this);
  }

  disconnectedCallback() {
    this._ro?.disconnect();
  }

  getCardSize() {
    return 16;
  }

  getGridOptions() {
    return { columns: "full", min_columns: 6, rows: "auto" };
  }

  _zustand() {
    const hass = this._hass;
    if (!hass || !this._config) return undefined;
    const st = hass.states[this._config.entity];
    if (st?.attributes?.daten) return st;
    const geraet = hass.entities?.[this._config.entity]?.device_id;
    if (geraet) {
      for (const [id, e] of Object.entries(hass.entities)) {
        if (e.device_id === geraet && hass.states[id]?.attributes?.daten) return hass.states[id];
      }
    }
    return st;
  }

  _zeichnen() {
    if (!this.shadowRoot || !this._config) return;
    if (this._mk.halten(() => this._zeichnen())) return;
    const st = this._zuletzt;
    const d = st?.attributes?.daten;
    if (!d || !d.cockpit) {
      this.shadowRoot.innerHTML = `${STIL}<ha-card><div class="leer">${
        !st
          ? `Entität ${esc(this._config.entity)} nicht gefunden.`
          : !d
          ? "Noch keine Daten vom Leasingrechner."
          : "Bitte den peBs Leasingrechner auf Version 1.1.0 oder neuer aktualisieren."
      }</div></ha-card>`;
      return;
    }
    const schmal = (this._breite || 900) < SCHMAL;
    const ctx = { schmal, W: Math.round(klemmen((this._breite || 738) - (schmal ? 50 : 58), 260, 1400)) };
    const bereiche = {
      uebersicht: () => this._uebersicht(d, ctx),
      kilometer: () => this._kilometer(d, ctx),
      prognose: () => this._prognose(d, ctx),
      kosten: () => this._kosten(d, ctx),
      vertrag: () => this._vertrag(d, ctx),
      historie: () => this._historie(d, ctx),
    };
    const alles = this._config.alles;
    const inhalt = alles
      ? TABS.map(([k, n]) => `<div class="abschnitt-titel">${n}</div>${this._hilfeTab(k, d)}${bereiche[k]()}`).join("")
      : this._hilfeTab(bereiche[this._tab] ? this._tab : "uebersicht", d) + (bereiche[this._tab] || bereiche.uebersicht)();
    const tabs = alles
      ? ""
      : `<div class="tabs" role="tablist">${TABS.map(
          ([k, n]) =>
            `<button role="tab" class="tab ${k === this._tab ? "aktiv" : ""}" data-tab="${k}" aria-selected="${k === this._tab}">${n}</button>`
        ).join("")}</div>`;
    this.shadowRoot.innerHTML = `${STIL}<ha-card class="${schmal ? "schmal" : ""}">${this._kopf(d)}${this._hilfeAllgemein(d)}${tabs}<div class="inhalt">${inhalt}</div></ha-card>`;
    this.shadowRoot.querySelectorAll("[data-tab]").forEach((b) =>
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._tab = b.dataset.tab;
        this._zeichnen();
      })
    );
    this.shadowRoot.querySelectorAll("[data-basis]").forEach((b) =>
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const ziel = d.entitaeten?.basis;
        if (ziel && this._hass) this._hass.callService("select", "select_option", { entity_id: ziel, option: b.dataset.basis });
      })
    );
    this.shadowRoot.querySelectorAll("[data-aktion='monate']").forEach((b) =>
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._alleMonate = !this._alleMonate;
        this._zeichnen();
      })
    );
  }

  // ---------------------------------------------------------------------------------------------- Erklärungen

  /* Zugeklappte Erklärung; ob offen oder zu, bleibt beim Neuzeichnen erhalten. Leere Punkte (false, "") fallen weg. */
  _hilfe(key, titel, punkte, nachsatz = "") {
    if (!this._hilfeOffen) {
      this._hilfeOffen = new Set();
      const wurzel = this.shadowRoot || this;
      // Der Klick merkt den neuen Zustand sofort (falls gleich neu gezeichnet wird), „toggle“ gleicht danach ab.
      wurzel.addEventListener("click", (ev) => {
        const el = ev.target.closest?.("summary")?.parentElement;
        if (el?.dataset?.hilfe) { if (el.open) this._hilfeOffen.delete(el.dataset.hilfe); else this._hilfeOffen.add(el.dataset.hilfe); }
      }, true);
      wurzel.addEventListener("toggle", (ev) => {
        const el = ev.target;
        if (el?.dataset?.hilfe) { if (el.open) this._hilfeOffen.add(el.dataset.hilfe); else this._hilfeOffen.delete(el.dataset.hilfe); }
      }, true);
    }
    return `<details class="pebs-hilfe" data-hilfe="${key}"${this._hilfeOffen.has(key) ? " open" : ""}><summary><ha-icon icon="mdi:help-circle-outline"></ha-icon><span>${titel}</span><ha-icon class="pebs-hilfe-pfeil" icon="mdi:chevron-down"></ha-icon></summary><div class="pebs-hilfe-text"><ul>${punkte.filter(Boolean).map((p) => `<li>${p}</li>`).join("")}</ul>${nachsatz ? `<p>${nachsatz}</p>` : ""}</div></details>`;
  }

  _hilfeAllgemein(d) {
    return this._hilfe("allgemein", "Wichtig zu wissen", [
      "Die erlaubten Kilometer laufen <b>tagesgenau</b> auf: km pro Jahr ÷ 365,25 je Tag. Eine Vertragsänderung gilt ab ihrem Datum – die Zeit davor behält ihre bisherigen km pro Jahr. Nennt der Leasinggeber eine Gesamtlaufleistung, richtet sich die Soll-Kurve danach.",
      "Die Raten zählen wie beim Leasinggeber: Kalendermonate, erster und letzter Monat anteilig, fällig am Monatsersten.",
      "Der Tachostand kommt aus dem Kilometer-Sensor des Autos, der Verlauf aus der Langzeitstatistik von Home Assistant. Aussetzer wie 0 km, Rücksprünge oder unmögliche Sprünge werden übergangen; Monate nach einer Datenlücke gelten als geschätzt.",
      d.freikm ? `Freikilometer (${esc(km(d.freikm))}) zählen als ${d.freikm_art === "freigrenze" ? "Freigrenze: Wird sie überschritten, zählt jeder Mehrkilometer" : "Freibetrag: Berechnet werden nur die Kilometer über der Toleranz"}.` : "",
      "Vertragsänderungen und Angebote trägst du unter Einstellungen → Geräte &amp; Dienste → peBs Leasingrechner → Konfigurieren ein – nur, was sich ändert. Ein Angebot wird nur gegengerechnet, bis du es annimmst.",
      "<b>Markieren und kopieren:</b> Texte und Zahlen lange antippen (Handy, Tablet) oder mit der Maus ziehen bzw. doppelt klicken – dann wie gewohnt kopieren. Solange etwas markiert ist, aktualisiert sich die Karte nicht, damit die Markierung bleibt; danach holt sie es nach. In Diagrammen zeigt ein Tipp auf einen Balken, Punkt oder ein Stück die Werte in einem Zettel: Er bleibt stehen, bis du daneben tippst, lässt sich markieren und hat „Kopieren“ für alles.",
      d.konto?.verfuegbar ? `Mit peBs Kontoauszüge werden die Abbuchungen${d.leasinggeber ? ` von ${esc(d.leasinggeber)}` : ""} stündlich mit den Raten laut Vertrag verglichen (Tab Kosten); gespeichert wird davon nichts.` : "",
    ]);
  }

  _hilfeTab(tab, d) {
    const titel = "So funktioniert's";
    const texte = {
      uebersicht: [
        "Die Ringe zeigen, wie viel der Laufzeit vorbei ist, wie viele der erlaubten Kilometer gefahren und wie viel bezahlt ist.",
        "„Im Plan“, „Über Plan“ oder „Unter Plan“ vergleicht den Tachostand mit dem bis heute erlaubten Stand.",
        "Im Diagramm: Soll-Kurve, gefahrene Kilometer und Prognose. Rot gefüllt ist, was zu viel gefahren wurde, grün, was weniger.",
        `Wann die erlaubten Kilometer aufgebraucht sind, rechnet die Karte mit deinem Tempo nach der gewählten Prognose-Basis${d.basis_name ? ` (zurzeit ${esc(d.basis_name)})` : ""}.`,
      ],
      kilometer: [
        "Kilometer je Monat gegen den Monatswert laut Vertrag; der laufende Monat ist markiert, geschätzte Monate (Datenlücke) sind schraffiert.",
        "Die kumulierte Abweichung zeigt, wie weit du insgesamt über oder unter dem Soll liegst.",
        "Darunter Kalenderjahre (erlaubt und gefahren), das Fahrtempo im Vergleich und Tabellen je Kalenderjahr, Vertragsjahr und Monat.",
      ],
      prognose: [
        "Die Prognose-Basis schaltest du per Tipp um: Tempo der letzten 30, 90 oder 365 Tage, seit Vertragsbeginn oder seit der letzten Vertragsänderung. Sie gilt auch für die Sensoren.",
        "Je Basis stehen Tachostand, Mehr- oder Minderkilometer und die Abrechnung in Euro am Vertragsende.",
        "„Was wäre, wenn du ab jetzt … km pro Monat fährst?“ rechnet mehrere Monatswerte bis zum Vertragsende durch.",
        d.freikm ? "Freikilometer und eine Obergrenze für erstattete Minderkilometer sind in der Abrechnung schon berücksichtigt." : "",
      ],
      kosten: [
        "Die Kacheln zeigen aktuelle Rate, bisher bezahlt, noch offen und die Gesamtkosten samt Prognose der Kilometer-Abrechnung – auch je Monat und je Kilometer.",
        "„Wofür das Geld geht“ teilt in bezahlte und offene Raten, Sonderzahlung und Einmaliges sowie die Kilometer-Abrechnung laut Prognose (oder eine Erstattung); dazu die Monatsraten und der Erstvertrag gegen den heutigen Vertrag.",
        "<b>Abgleich mit dem Konto</b> (mit peBs Kontoauszüge): bezahlt laut Konto gegen fällig laut Vertrag. Auffällig sind doppelte Abbuchungen (mit der Frist für die Rückgabe der Lastschrift), fehlende Raten, mehr oder weniger abgebucht und „Seit … wird eine andere Rate abgebucht“ – dann eine Vertragsänderung eintragen.",
      ],
      vertrag: [
        "Stammdaten des Vertrags und ein Laufzeitbalken mit allen Vertragsabschnitten und dem ursprünglichen Ende.",
        "Vertragswerte des Erstvertrags neben den heutigen und eine Zeitachse aller Änderungen.",
        "Eingetragene Angebote werden gegengerechnet: was sich mit und ohne Angebot ändert.",
      ],
      historie: [
        "Der Erstvertrag und jede Änderung stehen als eigene Zeile. Geänderte Werte sind farbig, mit dem Wert davor.",
        "Je Stand siehst du die Kosten pro Monat und den Unterschied zum Stand davor. Angebote stehen gestrichelt am Ende.",
        "Darunter folgen die Details je Stand.",
      ],
    };
    return this._hilfe(`tab:${tab}`, titel, texte[tab] || texte.uebersicht);
  }

  // ---------------------------------------------------------------------------------------------- Kopf

  _kopf(d) {
    const [statusText, statusFarbe] = STATUS[d.status] || [d.status, "grau"];
    const teile = [d.leasinggeber, d.vertragsnummer ? `Vertrag ${d.vertragsnummer}` : "", `${datum(d.beginn)} – ${datum(d.ende)}`]
      .filter(Boolean)
      .map((t) => `<span class="nw">${esc(t)}</span>`)
      .join(" · ");
    return `<div class="kopf">
      <div class="kopf-links">
        <div class="titel">${esc(this._config.titel || d.fahrzeug)}${d.kennzeichen ? ` <span class="kz">${esc(d.kennzeichen)}</span>` : ""}</div>
        <div class="unter">${teile}</div>
      </div>
      <div class="marke ${statusFarbe}">${esc(statusText)}</div>
    </div>`;
  }

  // ---------------------------------------------------------------------------------------------- Übersicht

  _uebersicht(d, ctx) {
    const c = d.cockpit;
    const r = c.ringe || {};
    const fix = (d.raten_gesamt || 0) + (d.sonderzahlung || 0) + (d.nebenkosten || 0) + (d.einmal_gesamt || 0);
    const kmVoraus = !leer(r.kilometer) && !leer(r.laufzeit) && r.kilometer > r.laufzeit + 1;
    const ringe = `<div class="ringe">
      ${ring(r.laufzeit, "blau", "Laufzeit", `Monat ${zahl(d.monat_nr)} von ${zahl(Math.round(d.laufzeit_monate))}`)}
      ${ring(r.kilometer, kmVoraus ? "rot" : "gruen", "Kilometer", `${kurz1(d.gefahren)} von ${kurz1(d.soll_gesamt)}`)}
      ${ring(r.kosten, "lila", "Bezahlt", `${eur0(d.bezahlt)} von ${eur0(fix)}`)}
    </div>`;
    const b = c.budget;
    const st = c.statistik || {};
    const abr = d.prognose_abrechnung || 0;
    const kacheln = [
      kachel("Tachostand", km(d.km_stand), d.km_zeit ? `Stand ${datum(d.km_zeit)}` : ""),
      kachel("Heute erlaubt", km(d.soll_km_stand_heute), `Vertragstempo ${kurz1(d.vertrags_km_jahr)} km/Jahr`),
      kachel(
        "Abweichung",
        vz(d.abweichung),
        leer(st.abweichung_monate)
          ? pz(d.abweichung_prozent)
          : `${pz(d.abweichung_prozent)} · ${NF1.format(Math.abs(st.abweichung_monate))} Monate ${st.abweichung_monate >= 0 ? "voraus" : "zurück"}`,
        farbe(d.abweichung)
      ),
      kachel("Restlaufzeit", `${zahl(d.restlaufzeit_tage)} Tage`, esc(d.restlaufzeit_text)),
      kachel("Ab jetzt erlaubt", `${zahl(d.erlaubt_pro_monat)} km/Monat`, `${leer(d.erlaubt_pro_tag) ? "–" : NF1.format(d.erlaubt_pro_tag)} km/Tag`),
      kachel(
        "Dein Tempo",
        `${zahl(d.tempo_monat)} km/Monat`,
        esc(d.basis_name || ""),
        leer(d.tempo_monat) || leer(d.erlaubt_pro_monat) ? "" : d.tempo_monat > d.erlaubt_pro_monat ? "rot" : "gruen"
      ),
      kachel(
        abr > 0 ? "Nachzahlung (Prognose)" : abr < 0 ? "Erstattung (Prognose)" : "Abrechnung (Prognose)",
        eur(Math.abs(abr)),
        `${vz(d.prognose_differenz)} am ${datum(d.ende)}`,
        abr > 0 ? "rot" : abr < 0 ? "gruen" : ""
      ),
      kachel(
        "Budget aufgebraucht",
        b ? (b.aufgebraucht ? "schon jetzt" : datum(b.datum)) : "–",
        b && !b.aufgebraucht && !leer(b.monate_vor_ende)
          ? b.monate_vor_ende > 0
            ? `${NF1.format(b.monate_vor_ende)} Monate vor Vertragsende`
            : "erst nach Vertragsende"
          : "",
        !b ? "" : b.aufgebraucht || (b.monate_vor_ende || 0) > 0 ? "rot" : "gruen"
      ),
      kachel(
        "Nächste Rate",
        c.naechste_rate ? eur(c.naechste_rate.betrag) : "–",
        c.naechste_rate ? `am ${datum(c.naechste_rate.datum)} · noch ${zahl(c.raten_offen_anzahl)} Raten` : "keine mehr"
      ),
      kachel("Kosten pro km", `${ct(d.kosten_pro_km)}`, `bisher ${ct(d.kosten_pro_km_bisher)}`),
    ].join("");
    const punkte = [];
    if (b && !b.aufgebraucht && b.datum)
      punkte.push([
        (b.monate_vor_ende || 0) > 0 ? "rot" : "gruen",
        `Bei deinem Tempo (${esc(d.basis_name)}) sind die erlaubten ${km(d.soll_gesamt)} am <b>${datum(b.datum)}</b> aufgebraucht${
          (b.monate_vor_ende || 0) > 0 ? ` – <b>${NF1.format(b.monate_vor_ende)} Monate vor Vertragsende</b>` : ""
        }${b.datum_mit_freikm && d.freikm ? `; mit Freikilometern am ${datum(b.datum_mit_freikm)}` : ""}.`,
      ]);
    if (b && b.aufgebraucht) punkte.push(["rot", `Die erlaubten <b>${km(d.soll_gesamt)}</b> sind schon aufgebraucht.`]);
    if (!leer(st.abweichung_monate) && st.abweichung_monate !== 0)
      punkte.push([
        st.abweichung_monate > 0 ? "rot" : "gruen",
        `Du bist dem Vertrag <b>${NF1.format(Math.abs(st.abweichung_monate))} Monate ${st.abweichung_monate > 0 ? "voraus" : "hinterher"}</b> (${vz(
          d.abweichung
        )} bei ${km(d.vertrags_km_jahr)} pro Jahr).`,
      ]);
    if (st.staerkster_monat && st.ruhigster_monat)
      punkte.push([
        "blau",
        `Stärkster Monat: <b>${monatText(st.staerkster_monat.monat, true)}</b> mit ${km(st.staerkster_monat.km)}, ruhigster: <b>${monatText(
          st.ruhigster_monat.monat,
          true
        )}</b> mit ${km(st.ruhigster_monat.km)}; im Schnitt ${km(st.schnitt_monat)} pro Monat.`,
      ]);
    const volle = (st.monate_ueber_soll || 0) + (st.monate_unter_soll || 0);
    if (volle)
      punkte.push([
        st.monate_ueber_soll > st.monate_unter_soll ? "rot" : "gruen",
        `<b>${st.monate_ueber_soll} von ${volle}</b> vollen Monaten lagen über dem erlaubten Monatswert.`,
      ]);
    if (c.vertragsvergleich?.hat_aenderungen && c.vertragsvergleich.fazit) punkte.push(["lila", esc(c.vertragsvergleich.fazit)]);
    for (const a of d.konto?.auffaellig || []) if (a.wichtig || a.art === "rate") punkte.unshift(["rot", `<b>Konto:</b> ${esc(a.text)}`]);
    return `${ringe}
      <div class="kacheln">${kacheln}</div>
      ${karte("Kilometer: erlaubt, gefahren und Prognose", diagrammKumuliert(d, ctx), legendeKumuliert(d))}
      ${d.empfehlung ? `<div class="hinweis">${esc(d.empfehlung)}</div>` : ""}
      ${punkte.length ? `<div class="punkte">${punkte.map(([f, t]) => `<div class="punkt ${f}">${t}</div>`).join("")}</div>` : ""}`;
  }

  // ---------------------------------------------------------------------------------------------- Kilometer

  _kilometer(d, ctx) {
    const c = d.cockpit;
    const bisJetzt = (c.monate || []).filter((m) => !m.zukunft);
    const tempo = [
      ["Vertragstempo jetzt", d.vertrags_km_jahr, "grau"],
      [`Dein Tempo (${d.basis_name || ""})`, d.tempo_jahr, (d.tempo_jahr || 0) > (d.erlaubt_pro_jahr || 0) ? "rot" : "gruen"],
      ["Ab jetzt erlaubt", d.erlaubt_pro_jahr, "blau"],
      ["Schnitt seit Vertragsbeginn", d.tempo?.seit_beginn, "lila"],
    ];
    return `
      ${karte(
        "Kilometer pro Monat",
        diagrammMonate(bisJetzt, d, ctx),
        `<div class="legende">
          <span><i class="q gruen"></i>im Rahmen</span><span><i class="q rot"></i>über dem Monatswert</span>
          <span><i class="q laufend"></i>laufender Monat</span><span><i class="q schraffur"></i>geschätzt (Datenlücke)</span>
          <span><i class="l grau gestrichelt"></i>erlaubt im Monat</span></div>`
      )}
      ${karte("Abweichung zum Soll (kumuliert)", diagrammAbweichung(bisJetzt, ctx), "")}
      ${karte(
        "Kalenderjahre: erlaubt und gefahren",
        diagrammJahre(c.kalenderjahre, ctx),
        `<div class="legende">
          <span><i class="q hell"></i>erlaubt (ganzes Jahr)</span><span><i class="q gruen"></i>gefahren im Rahmen</span>
          <span><i class="q rot"></i>gefahren über dem Soll</span><span><i class="l dunkel"></i>erlaubt bis heute</span></div>`
      )}
      ${karte(
        "Fahrtempo im Vergleich (km pro Jahr)",
        hBalken(tempo.map(([n, w, f]) => ({ name: n, wert: w, farbe: f, text: leer(w) ? "–" : km(w) }))),
        ""
      )}
      ${karte("Kalenderjahre", tabelleZeitraeume(c.kalenderjahre), "")}
      ${karte("Vertragsjahre", tabelleZeitraeume(c.vertragsjahre), "")}
      ${karte(
        "Monate",
        tabelleMonate(c.monate, this._alleMonate),
        `<button class="knopf" data-aktion="monate">${this._alleMonate ? "Nur die letzten 12 Monate" : `Alle ${(c.monate || []).length} Monate anzeigen`}</button>`
      )}`;
  }

  // ---------------------------------------------------------------------------------------------- Prognose

  _prognose(d) {
    const c = d.cockpit;
    const abr = d.prognose_abrechnung || 0;
    const chips = (d.basen || [])
      .map(
        (b) =>
          `<button class="chip ${b.key === d.basis ? "aktiv" : ""}" data-basis="${esc(b.name)}" ${leer(b.km_jahr) ? "disabled" : ""}>${esc(
            b.name
          )}<small>${leer(b.km_jahr) ? "zu wenig Daten" : `${kurz1(b.km_jahr)} km/Jahr`}</small></button>`
      )
      .join("");
    const prognosen = (c.prognosen || []).filter((p) => !leer(p.km_jahr));
    const balken = hBalken(
      prognosen.map((p) => ({
        name: p.name,
        wert: p.prognose_km_stand,
        farbe: p.abrechnung > 0 ? "rot" : "gruen",
        aktiv: p.key === d.basis_genutzt,
        text: `${kurz1(p.prognose_km_stand)} km · ${p.abrechnung > 0 ? eur0(p.abrechnung) : p.abrechnung < 0 ? `−${eur0(-p.abrechnung)}` : "0 €"}`,
      })),
      [
        { wert: d.soll_km_stand_ende, klasse: "grenze", label: `erlaubt ${kurz1(d.soll_km_stand_ende)}` },
        ...(d.freikm ? [{ wert: d.soll_km_stand_ende + d.freikm, klasse: "frei" }] : []),
      ]
    );
    const zeilen = (c.prognosen || []).map((p) => ({
      klasse: p.key === d.basis_genutzt ? "markiert" : "",
      zellen: leer(p.km_jahr)
        ? [esc(p.name), "–", "–", "zu wenig Daten", ""]
        : [
            esc(p.name),
            zahl(p.km_jahr),
            km(p.prognose_km_stand),
            `<span class="${farbe(p.differenz)}">${vz(p.differenz)}</span>`,
            `<span class="${farbe(p.abrechnung)}">${abrechnungText(p.abrechnung)}</span>`,
          ],
    }));
    const maxAbr = Math.max(...(c.szenarien || []).map((s) => Math.abs(s.abrechnung || 0)), 1);
    const szenarien = (c.szenarien || []).map((s) => ({
      klasse: s.label ? (s.label.includes("dein Tempo") ? "markiert" : "hervor") : "",
      zellen: [
        `<b>${zahl(s.km_monat)}</b>${s.label ? ` <span class="badge">${esc(s.label)}</span>` : ""}`,
        zahl(s.km_jahr),
        km(s.prognose_km_stand),
        `<span class="${farbe(s.differenz)}">${vz(s.differenz)}</span>`,
        `<div class="mini"><div class="mini-balken ${s.abrechnung > 0 ? "rot" : "gruen"}" style="width:${
          (Math.abs(s.abrechnung || 0) / maxAbr) * 100
        }%"></div><span class="${farbe(s.abrechnung)}">${abrechnungText(s.abrechnung)}</span></div>`,
      ],
    }));
    return `
      <div class="chips">${chips}</div>
      <div class="kacheln">
        ${kachel("Tacho am Ende", km(d.prognose_km_stand_ende), `am ${datum(d.ende)}`)}
        ${kachel("Differenz", vz(d.prognose_differenz), (d.prognose_differenz || 0) > 0 ? "mehr als erlaubt" : "weniger als erlaubt", farbe(d.prognose_differenz))}
        ${kachel(
          abr > 0 ? "Nachzahlung" : abr < 0 ? "Erstattung" : "Abrechnung",
          eur(Math.abs(abr)),
          abr ? `${zahl(d.prognose_abrechnung_km)} km × ${satz(abr > 0 ? d.mehrkm_satz : d.minderkm_satz)}` : "innerhalb der Freikilometer",
          farbe(abr)
        )}
        ${kachel("Bei Vertragstempo", abrechnungText(d.abrechnung_vertragstempo), "wenn du ab heute genau im Vertrag fährst", farbe(d.abrechnung_vertragstempo))}
      </div>
      ${karte("Tachostand am Vertragsende je Prognose-Basis", balken, "")}
      ${karte(
        "Prognosen im Vergleich",
        tabelle(["Basis", "km/Jahr", "Tacho am Ende", "Differenz", "Abrechnung"], zeilen, ["", "nur-breit", "nur-breit", "", ""]),
        ""
      )}
      ${karte(
        "Was wäre, wenn du ab jetzt … km pro Monat fährst?",
        tabelle(["km/Monat", "km/Jahr", "Tacho am Ende", "Differenz", "Abrechnung"], szenarien, ["", "nur-breit", "nur-breit", "", ""]),
        d.freikm
          ? `<div class="klein dunkel">Mit ${km(d.freikm)} Freikilometern (${d.freikm_art === "freigrenze" ? "Freigrenze" : "Freibetrag"}); Minderkilometer höchstens ${feldWert(
              "minderkm_max",
              d.minderkm_max
            )}.</div>`
          : ""
      )}`;
  }

  // ---------------------------------------------------------------------------------------------- Kosten

  _kosten(d, ctx) {
    const c = d.cockpit;
    const a = c.kosten_aufteilung || {};
    const teile = [
      ["Raten bezahlt", a.raten_bezahlt, "blau"],
      ["Raten offen", a.raten_offen, "hellblau"],
      ["Sonderzahlung & Einmaliges", a.sonstiges, "grau"],
      [(a.abrechnung || 0) >= 0 ? "Km-Abrechnung (Prognose)" : "Erstattung (Prognose)", Math.abs(a.abrechnung || 0), (a.abrechnung || 0) >= 0 ? "rot" : "gruen"],
    ].filter(([, w]) => (w || 0) > 0);
    const summe = teile.reduce((s, [, w]) => s + w, 0) || 1;
    const stapel = `<div class="stapel">${teile
      .map(([n, w, f]) => `<div class="stapel-teil ${f}" style="width:${(w / summe) * 100}%" title="${esc(n)}: ${eur(w)}"></div>`)
      .join("")}</div><div class="legende">${teile
      .map(([n, w, f]) => `<span><i class="q ${f}"></i>${esc(n)}: <b>${eur0(w)}</b> (${NF0.format((w / summe) * 100)} %)</span>`)
      .join("")}</div>`;
    const v = c.vertragsvergleich || {};
    const u = v.ursprung || {};
    const ak = v.aktuell || {};
    // besser: "kleiner" = weniger ist günstiger, "groesser" = mehr ist besser, "neutral" = nur Information
    const zeile = (name, wu, wa, fmt, besser = "kleiner", fmtDiff = fmt) => {
      const diff = !leer(wu) && !leer(wa) && typeof wu === "number" ? wa - wu : null;
      const klasse = besser === "neutral" || leer(diff) || diff === 0 ? "" : (diff < 0) === (besser === "kleiner") ? "gruen" : "rot";
      return {
        zellen: [esc(name), fmt(wu), fmt(wa), leer(diff) ? "" : `<span class="${klasse}">${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${fmtDiff(Math.abs(diff))}</span>`],
      };
    };
    const vergleich = v.hat_aenderungen
      ? karte(
          "Erstvertrag gegen heutigen Vertrag (bei deinem Tempo)",
          tabelle(
            ["", "Erstvertrag", "Heute", "Unterschied"],
            [
              { zellen: ["Vertragsende", datum(u.ende), datum(ak.ende), ""] },
              zeile("Laufzeit", u.laufzeit_monate, ak.laufzeit_monate, laufzeitText, "neutral"),
              zeile("Erlaubt gesamt", u.soll_gesamt, ak.soll_gesamt, km, "groesser"),
              zeile("Raten gesamt", u.raten_gesamt, ak.raten_gesamt, eur),
              zeile("Gefahren bis Ende (Prognose)", u.prognose_gefahren_ende, ak.prognose_gefahren_ende, km, "neutral"),
              zeile("Zu viel / zu wenig gefahren", u.prognose_differenz, ak.prognose_differenz, (w) => vz(w), "kleiner", km),
              zeile("Km-Abrechnung", u.abrechnung, ak.abrechnung, eur),
              zeile("Gesamtkosten", u.gesamtkosten, ak.gesamtkosten, eur, "neutral"),
              { ...zeile("Kosten pro Monat", u.kosten_pro_monat, ak.kosten_pro_monat, eur), klasse: "markiert" },
              zeile("Kosten pro km", u.kosten_pro_km, ak.kosten_pro_km, ct),
            ]
          ),
          v.fazit ? `<div class="hinweis">${esc(v.fazit)}</div>` : ""
        )
      : "";
    return `
      <div class="kacheln k3">
        ${kachel("Monatsrate", eur(d.rate_aktuell), c.naechste_rate ? `nächste am ${datum(c.naechste_rate.datum)}` : "keine mehr offen")}
        ${kachel("Bisher bezahlt", eur(d.bezahlt), `${pz(c.ringe?.kosten)} der festen Kosten`)}
        ${kachel("Noch offen", eur(d.offen), `${zahl(c.raten_offen_anzahl)} Raten`)}
        ${kachel("Gesamtkosten (Prognose)", eur(d.gesamtkosten), "inkl. Km-Abrechnung", farbe(d.prognose_abrechnung))}
        ${kachel("Pro Monat", eur(d.kosten_pro_monat), `${eur(c.kosten_pro_tag)} pro Tag`)}
        ${kachel("Pro km", ct(d.kosten_pro_km), `bisher ${ct(d.kosten_pro_km_bisher)}`)}
      </div>
      ${karte("Wofür das Geld geht", stapel, "")}
      ${karte("Monatsraten", diagrammRaten(c, ctx), `<div class="legende"><span><i class="q blau"></i>bezahlt</span><span><i class="q hellblau"></i>noch offen</span></div>`)}
      ${karte("Raten über die Laufzeit (kumuliert)", diagrammBezahlt(c, d, ctx), "")}
      ${this._konto(d)}
      ${vergleich}`;
  }

  // Abbuchungen des Leasinggebers laut „peBs Kontoauszüge“ gegen die Raten laut Vertrag
  _konto(d) {
    const k = d.konto;
    if (!k) return "";
    if (!k.verfuegbar) return karte("Abgleich mit dem Konto", `<div class="hinweis">${esc(k.grund || "Keine Kontodaten.")}</div>`, "");
    const passt = Math.abs(k.differenz || 0) <= (k.toleranz || 2);
    const ART = { ok: "", ausgleich: "ausgeglichen", doppelt: "doppelt", fehlt: "fehlt", mehr: "mehr", weniger: "weniger", rate: "andere Rate", offen: "noch offen" };
    const kacheln = `<div class="kacheln k3">
      ${kachel("Laut Konto bezahlt", eur(k.summe_ist), `${zahl(k.abbuchungen)} Abbuchungen seit ${k.von ? monatText(k.von, true) : "–"}`)}
      ${kachel("Laut Vertrag fällig", eur(k.summe_soll), `${zahl(k.raten_bezahlt)} von ${zahl(k.raten)} Raten bezahlt`)}
      ${kachel("Unterschied", passt ? "passt" : vz(k.differenz, eur), passt ? `±${eur(Math.abs(k.differenz || 0))}` : k.differenz > 0 ? "mehr abgebucht als vereinbart" : "weniger abgebucht als vereinbart", passt ? "gruen" : "rot")}
    </div>`;
    const auff = k.auffaellig || [];
    const punkte = auff.length
      ? `<div class="punkte">${auff.map((a) => `<div class="punkt ${a.wichtig ? "rot" : "blau"}">${esc(a.text)}</div>`).join("")}</div>`
      : `<div class="punkte"><div class="punkt gruen">Alle Raten wie vereinbart abgebucht – keine doppelte, fehlende oder abweichende Abbuchung.</div></div>`;
    const erstattet = (k.erstattet || []).length
      ? `<div class="legende">Erstattet: ${k.erstattet.map((e) => `${datum(e.zurueck)} ${eur(e.betrag)} (abgebucht ${datum(e.abgebucht)})`).join(" · ")}</div>`
      : "";
    const zeilen = (k.monate || []).slice(-12).reverse().map((m) => ({
      klasse: ["doppelt", "fehlt", "mehr", "weniger", "rate"].includes(m.art) ? "markiert" : "",
      zellen: [
        monatText(m.monat, true),
        eur(m.soll),
        m.anzahl ? m.buchungen.map(([dd, b]) => `${datumKurz(dd)}: ${eur(b)}`).join("<br>") : "–",
        { html: ART[m.art] ? `${ART[m.art]}${m.art !== "offen" && m.diff ? ` (${vz(m.diff, eur)})` : ""}` : "✓", klasse: ["doppelt", "fehlt", "mehr", "rate"].includes(m.art) ? "rot" : m.art === "ok" ? "gruen" : "" },
      ],
    }));
    const fuss = `<div class="legende">Abbuchungen mit „${esc(k.suchwort || "")}“ aus peBs Kontoauszüge, Stand ${datum(k.stand)}${k.letzte ? ` · letzte am ${datum(k.letzte.datum)} (${eur(k.letzte.betrag)})` : ""}. Die letzten 12 Monate; ein Teilmonat oder eine Nachberechnung, die der Folgemonat ausgleicht, gilt als „ausgeglichen“.</div>`;
    return karte("Abgleich mit dem Konto", `${kacheln}${punkte}${erstattet}${tabelle(["Monat", "Vertrag", "Abgebucht", "Ergebnis"], zeilen)}`, fuss);
  }

  // ---------------------------------------------------------------------------------------------- Vertrag

  _vertrag(d, ctx = {}) {
    const c = d.cockpit;
    const v = c.vertragsvergleich || {};
    const u = v.ursprung || {};
    const a = v.aktuell || {};
    const felder = ["ende", "laufzeit_monate", "km_jahr", "soll_gesamt", "rate", "sonderzahlung", "mehrkm_satz", "minderkm_satz", "freikm", "minderkm_max"];
    const stamm = [
      ["Fahrzeug", esc(d.fahrzeug)],
      ["Kennzeichen", esc(d.kennzeichen || "–")],
      ["Leasinggeber", esc(d.leasinggeber || "–")],
      ["Vertragsnummer", esc(d.vertragsnummer || "–")],
      ["Vertragsbeginn", datum(d.beginn)],
      ["Vertragsende", datum(d.ende)],
      ["Freikilometer gelten als", d.freikm_art === "freigrenze" ? "Freigrenze" : "Freibetrag"],
      ["Kilometerstand bei Übergabe", km(d.start_km)],
      ["Kilometerquelle", esc(d.km_sensor || "von Hand")],
      ["Änderungen angenommen", zahl(d.aenderungen_aktiv ?? (c.historie || []).filter((z) => z.art === "aenderung").length)],
    ];
    const tabelleVertrag = tabelle(
      v.hat_aenderungen ? ["", "Erstvertrag", "Heute"] : ["", "Vertrag"],
      felder.map((f) => {
        const anders = v.hat_aenderungen && JSON.stringify(u[f]) !== JSON.stringify(a[f]);
        return {
          klasse: anders ? "geaendert" : "",
          zellen: v.hat_aenderungen
            ? [FELD_NAMEN[f], feldWert(f, u[f]), anders ? `<b>${feldWert(f, a[f])}</b>` : feldWert(f, a[f])]
            : [FELD_NAMEN[f], feldWert(f, a[f])],
        };
      })
    );
    return `
      ${karte("Stammdaten", `<div class="kv">${stamm.map(([k, w]) => `<div class="kv-paar"><span class="k">${k}</span><span class="w">${w}</span></div>`).join("")}</div>`, "")}
      ${karte("Laufzeit und Vertragsabschnitte", abschnitte(d, ctx), `<div class="klein dunkel">Je Abschnitt: Monatsrate und erlaubte Kilometer pro Jahr. Der helle Teil liegt noch vor dir.</div>`)}
      ${karte(
        v.hat_aenderungen ? "Vertragswerte: Erstvertrag und heute" : "Vertragswerte",
        tabelleVertrag,
        v.hat_aenderungen ? `<div class="klein dunkel">Geänderte Werte sind hervorgehoben – die einzelnen Schritte zeigt der Tab „Historie“.</div>` : ""
      )}
      ${karte("Zeitachse", zeitachse(d), "")}
      ${this._angebote(d)}`;
  }

  _angebote(d) {
    if (!d.angebote || !d.angebote.length) return "";
    const karten = d.angebote
      .map((a) => {
        const e = a.ersparnis_pro_monat;
        const z = (n, o, m) => ({ zellen: [n, o, m] });
        return `<div class="angebot">
          <div class="zeile"><span><b>${esc(a.titel)}</b> <span class="klein dunkel">ab ${datum(a.datum)}</span></span>
          <span class="${leer(e) ? "" : e >= 0 ? "gruen" : "rot"}">${leer(e) ? "–" : `<b>${eur(Math.abs(e))}</b> pro Monat ${e >= 0 ? "günstiger" : "teurer"}`}</span></div>
          ${tabelle(["", "ohne", "mit Angebot"], [
            z("Vertragsende", datum(a.ohne?.ende), datum(a.mit?.ende)),
            z("Erlaubt gesamt", km(a.ohne?.soll_gesamt), km(a.mit?.soll_gesamt)),
            z("Km-Abrechnung", eur(a.ohne?.abrechnung), eur(a.mit?.abrechnung)),
            z("Gesamtkosten", eur(a.ohne?.gesamtkosten), eur(a.mit?.gesamtkosten)),
            z("Pro Monat", eur(a.ohne?.kosten_pro_monat), eur(a.mit?.kosten_pro_monat)),
          ])}
          <div class="klein">${esc(a.fazit)}</div>
        </div>`;
      })
      .join("");
    return karte("Angebote im Vergleich", karten, "");
  }

  // ---------------------------------------------------------------------------------------------- Historie (Listenansicht)

  _historie(d, ctx = {}) {
    const zeilen = d.cockpit.historie || [];
    if (!zeilen.length) return `<div class="leer">Keine Vertragsdaten.</div>`;
    const art = (z) =>
      z.art === "erstvertrag" ? ["Erstvertrag", "blau"] : z.art === "angebot" ? ["Angebot", "gelb"] : [`Änderung ${z.nr}`, "lila"];

    // 1) Liste: eine Zeile je Vertragsstand – breit als Tabelle, auf dem Handy als kompakte Liste
    const spalten = [
      ["rate", "Rate", ""],
      ["km_jahr", "km/Jahr", ""],
      ["soll_gesamt", "km gesamt", ""],
      ["ende", "Ende", ""],
      ["laufzeit_monate", "Laufzeit", ""],
      ["mehrkm_satz", "Mehr-km", "nur-breit"],
    ];
    let letzteAktive = null;
    const daten = zeilen.map((z) => {
      const w = z.werte || {};
      const vergleich = z.art === "erstvertrag" ? null : letzteAktive;
      if (z.art !== "angebot") letzteAktive = w;
      const diff =
        vergleich && !leer(w.kosten_pro_monat) && !leer(vergleich.kosten_pro_monat) ? w.kosten_pro_monat - vergleich.kosten_pro_monat : null;
      return { z, w, an: new Set(z.geaendert || []), diff, kennung: art(z) };
    });
    const diffText = (diff) => (leer(diff) ? "" : `${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${eur(Math.abs(diff))}`);
    const liste = ctx.schmal
      ? `<div class="hliste">${daten
          .map(
            ({ z, w, an, diff, kennung: [name, f] }) => `<div class="hl-zeile h-${z.art}">
              <div class="hl-kopf"><span class="marke ${f}">${name}</span><b>${datum(z.datum)}</b></div>
              <div class="klein dunkel">${esc(z.titel)}</div>
              <div class="hl-werte">${spalten
                .slice(0, 5)
                .map(([feld, n]) => `<span class="hl-wert ${an.has(feld) ? "an" : ""}">${n} <b>${feldWert(feld, w[feld], true)}</b></span>`)
                .join("")}<span class="hl-wert">pro Monat* <b>${eur(w.kosten_pro_monat)}</b>${
                leer(diff) ? "" : ` <span class="${farbe(diff)}">${diffText(diff)}</span>`
              }</span></div>
            </div>`
          )
          .join("")}</div>`
      : tabelle(
          ["Stand", ...spalten.map(([, n]) => n), "Kosten/Monat*"],
          daten.map(({ z, w, an, diff, kennung: [name, f] }) => ({
            klasse: `h-${z.art}`,
            zellen: [
              `<div class="stand"><span class="marke ${f}">${name}</span> <b>${datumKurz(z.datum)}</b></div><div class="klein dunkel">${esc(z.titel)}</div>`,
              ...spalten.map(([feld]) =>
                an.has(feld)
                  ? { klasse: "an", html: `<b>${feldWert(feld, w[feld], true)}</b><div class="vorher">vorher ${feldWert(feld, z.vorher?.[feld], true)}</div>` }
                  : feldWert(feld, w[feld], true)
              ),
              `<b>${eur(w.kosten_pro_monat)}</b>${leer(diff) ? "" : `<div class="vorher ${farbe(diff)}">${diffText(diff)}</div>`}`,
            ],
          })),
          ["", ...spalten.map(([, , k]) => k), ""]
        );

    // 2) Details je Stand
    const felder = ["ende", "laufzeit_monate", "km_jahr", "soll_gesamt", "rate", "mehrkm_satz", "minderkm_satz", "freikm"];
    const details = zeilen
      .map((z) => {
        const w = z.werte || {};
        const [name, f] = art(z);
        const an = new Set(z.geaendert || []);
        const ab = (feld) =>
          feld === "km_jahr" && w.km_jahr_ab && w.km_jahr_ab !== d.beginn
            ? `gilt ab ${datum(w.km_jahr_ab)}`
            : feld === "rate" && w.rate_ab && w.rate_ab !== d.beginn
            ? `gilt ab ${datum(w.rate_ab)}`
            : "";
        const werte = felder
          .map((feld) => {
            const unter = an.has(feld) && z.vorher ? `vorher ${feldWert(feld, z.vorher[feld])}` : ab(feld);
            return `<div class="feld ${an.has(feld) ? "an" : ""}"><div class="k">${FELD_NAMEN[feld]}</div><div class="w">${feldWert(feld, w[feld])}</div>${
              unter ? `<div class="vorher">${unter}</div>` : ""
            }</div>`;
          })
          .join("");
        const ae = z.aenderung || {};
        const extras = [];
        if (z.art === "erstvertrag") extras.push("Ausgangslage laut Leasingvertrag");
        if (z.art !== "erstvertrag" && !(z.geaendert || []).length) extras.push("Keine Änderung an den Vertragswerten");
        if (ae.km_rueckwirkend) extras.push("km pro Jahr rückwirkend ab Vertragsbeginn");
        if (!leer(ae.km_zusatz) && ae.km_zusatz) extras.push(`Kilometerpaket ${km(ae.km_zusatz)}`);
        if (!leer(ae.einmalzahlung) && ae.einmalzahlung) extras.push(`Einmalzahlung ${eur(ae.einmalzahlung)}`);
        return `<div class="eintrag ${z.art}">
          <div class="eintrag-kopf"><span class="marke ${f}">${name}</span><span><b>${datum(z.datum)}</b> · ${esc(z.titel)}</span></div>
          ${extras.length ? `<div class="klein dunkel">${extras.join(" · ")}</div>` : ""}
          <div class="felder">${werte}</div>
          <div class="kosten-zeile">
            <span>Raten gesamt <b>${eur(w.raten_gesamt)}</b></span>
            <span>Km-Abrechnung (Prognose) <b class="${farbe(w.abrechnung)}">${abrechnungText(w.abrechnung)}</b></span>
            <span>Gesamtkosten <b>${eur(w.gesamtkosten)}</b></span>
            <span>pro Monat <b>${eur(w.kosten_pro_monat)}</b></span>
          </div>
          ${z.notiz ? `<div class="notiz">${esc(z.notiz)}</div>` : ""}
        </div>`;
      })
      .join("");
    return `
      ${karte(
        "Vertragsstände – Erstvertrag und jede Änderung",
        liste,
        `<div class="klein dunkel">Je Zeile der Stand nach der Änderung; geänderte Werte sind farbig hervorgehoben${
          ctx.schmal ? " (die Werte davor stehen unten in den Details)" : " mit dem Wert davor"
        }. Angebote (gestrichelt) sind noch nicht angenommen.
          * Kosten pro Monat inkl. Raten, Einmalzahlungen und Km-Abrechnung bei deinem heutigen Tempo (${esc(d.basis_name || "")}), dazu der Unterschied zum Stand davor.</div>`
      )}
      <div class="abschnitt-unter">Details je Vertragsstand</div>
      <div class="historie">${details}</div>`;
  }
}

// ------------------------------------------------------------------------------------------------ Bausteine

function karte(titel, inhalt, fuss) {
  return `<div class="karte"><div class="karte-titel">${titel}</div>${inhalt}${fuss || ""}</div>`;
}

function kachel(name, wert, unter, f = "") {
  return `<div class="kachel ${f}"><div class="kachel-name">${name}</div><div class="kachel-wert">${wert}</div>${
    unter ? `<div class="kachel-unter">${unter}</div>` : ""
  }</div>`;
}

function ring(prozent, f, name, unter) {
  const p = leer(prozent) ? 0 : klemmen(prozent, 0, 100);
  const r = 42;
  const u = 2 * Math.PI * r;
  return `<div class="ring"><svg viewBox="0 0 100 100" role="img" aria-label="${esc(name)} ${NF0.format(p)} %">
    <circle class="ring-spur" cx="50" cy="50" r="${r}"/>
    ${p > 0 ? `<circle class="ring-wert ${f}" cx="50" cy="50" r="${r}" stroke-dasharray="${(u * p) / 100} ${u}" transform="rotate(-90 50 50)"/>` : ""}
    <text x="50" y="57" text-anchor="middle" class="ring-text">${leer(prozent) ? "–" : `${NF0.format(prozent)}%`}</text>
  </svg><div class="ring-name">${esc(name)}</div><div class="ring-unter">${unter}</div></div>`;
}

/** Tabelle; eine Zelle ist HTML oder {html, klasse}. ``spalten`` = CSS-Klassen je Spalte (z. B. "nur-breit"). */
function tabelle(kopf, zeilen, spalten = []) {
  const kl = (...k) => {
    const s = k.filter(Boolean).join(" ");
    return s ? ` class="${s}"` : "";
  };
  return `<div class="tabelle-rahmen"><table><thead><tr>${kopf.map((k, i) => `<th${kl(spalten[i])}>${k}</th>`).join("")}</tr></thead><tbody>${zeilen
    .map(
      (z) =>
        `<tr${kl(z.klasse)}>${z.zellen
          .map((w, i) => {
            const zelle = w !== null && typeof w === "object" ? w : { html: w };
            return `<td${kl(spalten[i], zelle.klasse)}>${zelle.html ?? ""}</td>`;
          })
          .join("")}</tr>`
    )
    .join("")}</tbody></table></div>`;
}

function tabelleZeitraeume(liste) {
  const zeilen = (liste || []).map((j) => ({
    klasse: j.laufend ? "markiert" : j.zukunft ? "zukunft" : "",
    zellen: [
      `${esc(j.name)}${j.laufend ? ' <span class="badge">läuft</span>' : ""}<div class="klein dunkel">${datumKurz(j.von)} – ${datumKurz(j.bis)}</div>`,
      j.laufend ? `${zahl(j.soll_bis_jetzt)}<div class="klein dunkel">von ${zahl(j.soll)}</div>` : zahl(j.soll),
      leer(j.ist) ? "–" : `${j.geschaetzt ? "≈ " : ""}${zahl(j.ist)}`,
      `<span class="${farbe(j.differenz)}">${vz(j.differenz, zahl)}</span>`,
      eur0(j.raten),
    ],
  }));
  return tabelle(["Zeitraum", "erlaubt", "gefahren", "Differenz", "Raten"], zeilen, ["", "", "", "", "nur-breit"]);
}

function tabelleMonate(monate, alle) {
  const liste = monate || [];
  let auswahl = liste;
  if (!alle) {
    const i = liste.findIndex((m) => m.laufend);
    const ende = i >= 0 ? i + 1 : liste.filter((m) => !m.zukunft).length;
    auswahl = liste.slice(Math.max(0, ende - 12), ende);
  }
  const zeilen = [...auswahl].reverse().map((m) => {
    const ref = m.laufend ? m.soll_bis_jetzt : m.soll;
    const diff = leer(m.ist) || leer(ref) ? null : m.ist - ref;
    return {
      klasse: m.laufend ? "markiert" : m.zukunft ? "zukunft" : "",
      zellen: [
        `${monatText(m.monat, true)}${m.laufend ? ' <span class="badge">läuft</span>' : ""}`,
        m.laufend ? `${zahl(ref)}<div class="klein dunkel">von ${zahl(m.soll)}</div>` : zahl(m.soll),
        leer(m.ist) ? "–" : `${m.geschaetzt ? "≈ " : ""}${zahl(m.ist)}`,
        `<span class="${farbe(diff)}">${vz(diff, zahl)}</span>`,
        `<span class="${farbe(m.abw_kum)}">${vz(m.abw_kum, zahl)}</span>`,
        `${eur(m.rate)}${m.bezahlt ? "" : ' <span class="klein dunkel">offen</span>'}`,
      ],
    };
  });
  return tabelle(["Monat", "erlaubt", "gefahren", "± Monat", "± gesamt", "Rate"], zeilen, ["", "", "", "", "", "nur-breit"]);
}

function hBalken(zeilen, marker = []) {
  const werte = [...zeilen.map((z) => z.wert || 0), ...marker.map((m) => m.wert || 0)];
  const max = Math.max(...werte, 1) * 1.04;
  const mit = marker.filter((m) => !leer(m.wert));
  return `<div class="hbalken">${zeilen
    .map(
      (z) => `<div class="hb-zeile ${z.aktiv ? "aktiv" : ""}">
        <div class="hb-name">${esc(z.name)}</div>
        <div class="hb-spur">
          <div class="hb-fuellung ${z.farbe}" style="width:${leer(z.wert) ? 0 : (z.wert / max) * 100}%"></div>
          ${mit.map((m) => `<div class="hb-marker ${m.klasse}" style="left:${(m.wert / max) * 100}%"></div>`).join("")}
        </div>
        <div class="hb-wert">${z.text}</div>
      </div>`
    )
    .join("")}${
    mit.some((m) => m.label)
      ? `<div class="hb-zeile hb-achse"><div class="hb-name"></div><div class="hb-spur leer">${mit
          .filter((m) => m.label)
          .map((m) => `<span class="hb-marker-text" style="left:${(m.wert / max) * 100}%">${esc(m.label)}</span>`)
          .join("")}</div><div class="hb-wert"></div></div>`
      : ""
  }</div>`;
}

function abschnitte(d, ctx = {}) {
  const c = d.cockpit;
  const hist = (c.historie || []).filter((z) => z.art !== "angebot");
  if (!hist.length || !d.beginn || !d.ende) return "";
  const t0 = zeit(d.beginn);
  const t1 = zeit(d.ende) + TAG_MS;
  const pos = (t) => klemmen(((t - t0) / (t1 - t0)) * 100, 0, 100);
  const heute = pos(t0 + (c.vergangene_tage || 0) * TAG_MS);
  const urspr = c.vertragsvergleich?.hat_aenderungen ? c.vertragsvergleich.ursprung?.ende : null;
  const teile = hist
    .map((z, i) => {
      const von = i === 0 ? t0 : zeit(z.datum);
      const bis = i + 1 < hist.length ? zeit(hist[i + 1].datum) : t1;
      return { links: pos(von), breite: pos(bis) - pos(von), z, von, bis };
    })
    .filter((t) => t.breite > 0);
  const spur = teile
    .map(
      (t, i) => `<div class="ab-teil ${i % 2 ? "lila" : "blau"}" style="left:${t.links}%;width:${t.breite}%"
        title="${esc(t.z.titel)}: ${datum(new Date(t.von).toISOString())} – ${datum(new Date(t.bis - TAG_MS).toISOString())}">
        <div class="ab-wert">${eur(t.z.werte?.rate)}</div><div class="ab-unter">${kurz1(t.z.werte?.km_jahr)} km${ctx.schmal ? "/J" : " pro Jahr"}</div></div>`
    )
    .join("");
  const uPos = urspr && urspr !== d.ende ? pos(zeit(urspr) + TAG_MS) : null;
  const hLabel = klemmen(heute, 14, 86);
  return `<div class="abschnitte">
    <div class="ab-oben">${
      uPos !== null
        ? `<span class="mitte urspr" style="left:${klemmen(uPos, 18, 82)}%">ursprüngliches Ende ${datumKurz(urspr)}</span>`
        : ""
    }</div>
    <div class="ab-spur">${spur}
      <div class="ab-zukunft" style="left:${heute}%"></div>
      ${uPos !== null ? `<div class="ab-urspr" style="left:${uPos}%"></div>` : ""}
      <div class="ab-heute" style="left:${heute}%"></div>
    </div>
    <div class="ab-achse">
      <span style="left:0">${datumKurz(d.beginn)}</span>
      <span class="mitte heute-text" style="left:${hLabel}%">heute · Monat ${zahl(d.monat_nr)} von ${zahl(Math.round(d.laufzeit_monate))}</span>
      <span style="right:0">${datumKurz(d.ende)}</span>
    </div>
  </div>`;
}

function zeitachse(d) {
  return `<div class="zeitachse">${(d.zeitleiste || [])
    .map((e) => {
      const teile = [];
      if (!leer(e.rate)) teile.push(`Rate ${eur(e.rate)}`);
      if (!leer(e.km_jahr)) teile.push(`${km(e.km_jahr)} pro Jahr${e.km_rueckwirkend ? " (rückwirkend)" : ""}`);
      if (e.art !== "ende" && e.ende) teile.push(`Ende ${datum(e.ende)}`);
      if (!leer(e.km_gesamt) && e.km_gesamt) teile.push(`gesamt ${km(e.km_gesamt)}`);
      if (!leer(e.mehrkm_satz) && e.mehrkm_satz) teile.push(`Mehr-km ${satz(e.mehrkm_satz)}`);
      if (!leer(e.einmalzahlung) && e.einmalzahlung) teile.push(`Einmalzahlung ${eur(e.einmalzahlung)}`);
      return `<div class="za-eintrag za-${e.art}${e.status === "angebot" ? " za-angebot" : ""}"><div class="za-punkt"></div><div>
        <div><b>${datum(e.datum)}</b> · ${esc(e.titel || "")}${e.status === "angebot" ? ' <span class="badge gelb">Angebot</span>' : ""}</div>
        ${teile.length ? `<div class="klein dunkel">${teile.join(" · ")}</div>` : ""}</div></div>`;
    })
    .join("")}</div>`;
}

// ------------------------------------------------------------------------------------------------ Diagramme (SVG in echter Pixelbreite)

function rahmen(W, H, rand) {
  return { W, H, L: rand[0], R: rand[1], O: rand[2], U: rand[3] };
}

function svg(f, inhalt, name) {
  return `<svg viewBox="0 0 ${f.W} ${f.H}" width="${f.W}" height="${f.H}" role="img" aria-label="${esc(name)}">${inhalt}</svg>`;
}

function yAchse(f, y, sk, fmt = kurz) {
  let t = "";
  for (let v = sk.min; v <= sk.max + 1e-6; v += sk.schritt) {
    t += `<line class="gitter${v === 0 && sk.min < 0 ? " null" : ""}" x1="${f.L}" x2="${f.W - f.R}" y1="${y(v)}" y2="${y(v)}"/>`;
    t += `<text class="achse" x="${f.L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  }
  return t;
}

function legendeKumuliert(d) {
  const rot = (d.prognose_abrechnung || 0) > 0;
  return `<div class="legende">
    <span><i class="l grau gestrichelt"></i>erlaubt (Soll)</span>
    <span><i class="l blau"></i>gefahren (Ist)</span>
    <span><i class="l ${rot ? "rot" : "gruen"} gepunktet"></i>Prognose (${esc(d.basis_name || "")})</span>
    <span><i class="l hellgrau gepunktet"></i>andere Prognosen</span>
    <span><i class="l gelb gestrichelt"></i>erlaubt gesamt${d.freikm ? " + Freikilometer" : ""}</span>
    <span><i class="q rot-hell"></i>zu viel gefahren</span>
  </div>`;
}

function diagrammKumuliert(d, ctx) {
  const W = ctx.W;
  const f = rahmen(W, Math.round(klemmen(W * 0.42, 200, 300)), [ctx.schmal ? 40 : 52, 14, 14, 26]);
  const t0 = zeit(d.beginn);
  const t1 = zeit(d.ende) + TAG_MS;
  const punkte = d.verlauf || [];
  const tp = (p) => zeit(p.datum) + (p.datum === d.beginn ? 0 : p.heute ? TAG_MS / 2 : TAG_MS);
  const prognosen = (d.cockpit.prognosen || []).filter((p) => !leer(p.prognose_gefahren));
  const istWerte = punkte.filter((p) => !leer(p.ist)).map((p) => p.ist);
  const sk = skala(Math.max((d.soll_gesamt || 0) + (d.freikm || 0), ...prognosen.map((p) => p.prognose_gefahren), ...istWerte, 1));
  const x = (t) => f.L + ((t - t0) / (t1 - t0)) * (f.W - f.L - f.R);
  const y = (v) => f.O + (1 - (v - sk.min) / (sk.max - sk.min)) * (f.H - f.O - f.U);
  const pfad = (liste) => liste.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  const soll = punkte.filter((p) => !leer(p.soll)).map((p) => [tp(p), p.soll]);
  const istPkte = punkte.filter((p) => !leer(p.ist));
  const ist = istPkte.map((p) => [tp(p), p.ist]);
  const heute = punkte.find((p) => p.heute);
  let s = yAchse(f, y, sk);
  for (let j = new Date(t0).getUTCFullYear(); j <= new Date(t1).getUTCFullYear(); j++) {
    const t = Date.UTC(j, 0, 1);
    if (t > t0 && t < t1) {
      s += `<line class="gitter" x1="${x(t)}" x2="${x(t)}" y1="${f.O}" y2="${f.H - f.U}"/>`;
      s += `<text class="achse" x="${x(t)}" y="${f.H - 8}" text-anchor="middle">${j}</text>`;
    }
  }
  // Fläche zwischen Ist und Soll: rot, wo zu viel gefahren wurde, grün, wo weniger
  if (ist.length > 1 && soll.length > 1) {
    const sollBei = istPkte.map((p) => [tp(p), p.heute && !leer(d.soll_heute) ? d.soll_heute : p.soll]).filter((p) => !leer(p[1]));
    const flaeche = `${pfad(ist)} ${sollBei
      .slice()
      .reverse()
      .map((p) => `L${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`)
      .join(" ")} Z`;
    const sollLinie = soll.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
    s += `<defs>
      <clipPath id="ck-ueber"><polygon points="${sollLinie} ${x(t1)},${f.O} ${x(t0)},${f.O}"/></clipPath>
      <clipPath id="ck-unter"><polygon points="${sollLinie} ${x(t1)},${f.H - f.U} ${x(t0)},${f.H - f.U}"/></clipPath>
    </defs>
    <path class="fl-rot" d="${flaeche}" clip-path="url(#ck-ueber)"/>
    <path class="fl-gruen" d="${flaeche}" clip-path="url(#ck-unter)"/>`;
  }
  if (d.freikm) {
    const yo = y((d.soll_gesamt || 0) + d.freikm);
    s += `<rect class="frei" x="${f.L}" y="${yo}" width="${f.W - f.L - f.R}" height="${y(d.soll_gesamt || 0) - yo}"/>`;
  }
  s += `<line class="grenze" x1="${f.L}" x2="${f.W - f.R}" y1="${y(d.soll_gesamt || 0)}" y2="${y(d.soll_gesamt || 0)}"/>`;
  s += `<text class="achse" x="${f.L + 4}" y="${y(d.soll_gesamt || 0) - 4}">erlaubt ${kurz1(d.soll_gesamt || 0)}</text>`;
  for (const e of d.zeitleiste || []) {
    if (e.art !== "aenderung" || e.status !== "aktiv") continue;
    const t = zeit(e.datum);
    if (t <= t0 || t >= t1) continue;
    s += `<line class="aenderung" x1="${x(t)}" x2="${x(t)}" y1="${f.O}" y2="${f.H - f.U}"/>`;
    s += `<text class="achse klein" x="${x(t) + 4}" y="${f.O + 10}">${ctx.schmal ? "Änderung" : `Änderung ${datum(e.datum)}`}</text>`;
  }
  if (soll.length > 1) s += `<path class="soll" d="${pfad(soll)}"/>`;
  if (heute && d.zustand === "laeuft") {
    const th = tp(heute);
    for (const p of prognosen) {
      if (p.key === d.basis_genutzt) continue;
      s += `<path class="prognose-andere" d="${pfad([[th, heute.ist], [t1, p.prognose_gefahren]])}"/>`;
    }
    if (!leer(d.prognose_gefahren_ende)) {
      const klasse = (d.prognose_abrechnung || 0) > 0 ? "rot" : "gruen";
      s += `<path class="prognose ${klasse}" d="${pfad([[th, heute.ist], [t1, d.prognose_gefahren_ende]])}"/>`;
      s += `<circle class="punkt-ende ${klasse}" cx="${x(t1)}" cy="${y(d.prognose_gefahren_ende)}" r="4"/>`;
      s += `<text class="achse wert ${klasse}" x="${x(t1) - 6}" y="${y(d.prognose_gefahren_ende) - 8}" text-anchor="end">${kurz1(d.prognose_gefahren_ende)}</text>`;
    }
    const b = d.cockpit.budget;
    if (b && b.datum && !b.aufgebraucht) {
      const tb = zeit(b.datum);
      if (tb > th && tb < t1) {
        s += `<line class="budget" x1="${x(tb)}" x2="${x(tb)}" y1="${y(d.soll_gesamt || 0)}" y2="${f.H - f.U}"/>`;
        s += `<text class="achse klein rot" x="${x(tb) - 4}" y="${f.H - f.U - 6}" text-anchor="end">${ctx.schmal ? "Budget leer" : `Budget leer ${datum(b.datum)}`}</text>`;
      }
    }
    s += `<line class="heute" x1="${x(th)}" x2="${x(th)}" y1="${f.O}" y2="${f.H - f.U}"/>`;
  }
  if (ist.length > 1) s += `<path class="ist" d="${pfad(ist)}"/>`;
  if (heute && !leer(heute.ist)) {
    const th = tp(heute);
    s += `<circle class="punkt" cx="${x(th)}" cy="${y(heute.ist)}" r="4.5"/>`;
    if (!leer(d.soll_heute)) s += `<circle class="punkt-soll" cx="${x(th)}" cy="${y(d.soll_heute)}" r="3.5"/>`;
    s += `<text class="achse wert" x="${x(th) - 6}" y="${y(heute.ist) - 9}" text-anchor="end">${kurz1(heute.ist)}</text>`;
  }
  return svg(f, s, "Kilometer kumuliert");
}

function monatsAchse(f, monate, band) {
  let s = "";
  monate.forEach((m, i) => {
    const [j, mo] = m.monat.split("-");
    const jan = mo === "01";
    // Erste Beschriftung nur, wenn bis zum nächsten Januar Platz ist
    if (jan || (i === 0 && (13 - Number(mo)) * band >= 42)) {
      const x = f.L + i * band;
      s += `<line class="gitter" x1="${x}" x2="${x}" y1="${f.O}" y2="${f.H - f.U}"/>`;
      s += `<text class="achse" x="${x + 2}" y="${f.H - 8}">${jan ? j : monatText(m.monat)}</text>`;
    }
  });
  return s;
}

function aenderungsMarker(f, monate, band, d) {
  let s = "";
  for (const e of d.zeitleiste || []) {
    if (e.art !== "aenderung" || e.status !== "aktiv") continue;
    const i = monate.findIndex((m) => m.monat === String(e.datum).slice(0, 7));
    if (i < 0) continue;
    const x = f.L + i * band;
    s += `<line class="aenderung" x1="${x}" x2="${x}" y1="${f.O}" y2="${f.H - f.U}"/>`;
    s += `<text class="achse klein" x="${x + 3}" y="${f.O + 9}">Änderung</text>`;
  }
  return s;
}

function diagrammMonate(monate, d, ctx) {
  if (!monate.length) return `<div class="leer">Noch keine Monate.</div>`;
  const W = ctx.W;
  const f = rahmen(W, Math.round(klemmen(W * 0.36, 170, 250)), [ctx.schmal ? 36 : 46, 10, 14, 26]);
  const sk = skala(Math.max(...monate.map((m) => Math.max(m.ist || 0, m.soll || 0)), 1));
  const y = (v) => f.O + (1 - v / sk.max) * (f.H - f.O - f.U);
  const band = (f.W - f.L - f.R) / monate.length;
  const bw = Math.max(band * 0.72, 1.5);
  let s = `<defs>${["rot", "gruen"]
    .map(
      (k) => `<pattern id="ck-schr-${k}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" class="schr-grund ${k}"/><line x1="1" y1="0" x2="1" y2="6" class="schr-linie ${k}"/></pattern>`
    )
    .join("")}</defs>`;
  s += yAchse(f, y, sk) + monatsAchse(f, monate, band) + aenderungsMarker(f, monate, band, d);
  monate.forEach((m, i) => {
    if (leer(m.ist)) return;
    const ref = m.laufend ? m.soll_bis_jetzt : m.soll;
    const k = !leer(ref) && m.ist > ref ? "rot" : "gruen";
    const xb = f.L + i * band + (band - bw) / 2;
    const geschaetzt = m.geschaetzt && !m.laufend;
    const klasse = geschaetzt ? `b-geschaetzt ${k}` : `b-${k}${m.laufend ? " b-laufend" : ""}`;
    const stil = geschaetzt ? ` style="fill:url(#ck-schr-${k})"` : "";
    s += `<rect class="${klasse}"${stil} x="${xb.toFixed(1)}" y="${y(m.ist).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(0) - y(m.ist)).toFixed(1)}"><title>${monatText(
      m.monat,
      true
    )}: ${geschaetzt ? "≈ " : ""}${zahl(m.ist)} km (erlaubt ${zahl(m.soll)})</title></rect>`;
  });
  const stufen = monate
    .map((m, i) => `${i ? "L" : "M"}${(f.L + i * band).toFixed(1)},${y(m.soll).toFixed(1)} L${(f.L + (i + 1) * band).toFixed(1)},${y(m.soll).toFixed(1)}`)
    .join(" ");
  s += `<path class="soll" d="${stufen}"/>`;
  return svg(f, s, "Kilometer pro Monat");
}

function diagrammAbweichung(monate, ctx) {
  const mitWert = monate.filter((m) => !leer(m.abw_kum));
  if (!mitWert.length) return `<div class="leer">Noch keine Daten.</div>`;
  const W = ctx.W;
  const f = rahmen(W, Math.round(klemmen(W * 0.3, 150, 220)), [ctx.schmal ? 40 : 52, 12, 14, 26]);
  const werte = mitWert.map((m) => m.abw_kum);
  const sk = skala(Math.max(...werte, 0), Math.min(...werte, 0));
  const band = (f.W - f.L - f.R) / monate.length;
  const y = (v) => f.O + (1 - (v - sk.min) / (sk.max - sk.min)) * (f.H - f.O - f.U);
  const pkte = [[f.L, 0], ...mitWert.map((m) => [f.L + (monate.indexOf(m) + 1) * band, m.abw_kum])];
  const linie = pkte.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  const flaeche = `${linie} L${pkte[pkte.length - 1][0].toFixed(1)},${y(0)} L${f.L},${y(0)} Z`;
  let s = yAchse(f, y, sk) + monatsAchse(f, monate, band);
  s += `<defs>
    <clipPath id="ck-plus"><rect x="${f.L}" y="${f.O}" width="${f.W}" height="${Math.max(y(0) - f.O, 0)}"/></clipPath>
    <clipPath id="ck-minus"><rect x="${f.L}" y="${y(0)}" width="${f.W}" height="${Math.max(f.H - f.U - y(0), 0)}"/></clipPath>
  </defs>`;
  s += `<path class="fl-rot stark" d="${flaeche}" clip-path="url(#ck-plus)"/><path class="fl-gruen stark" d="${flaeche}" clip-path="url(#ck-minus)"/>`;
  s += `<path class="abw-linie" d="${linie}"/>`;
  const letzte = pkte[pkte.length - 1];
  const klasse = letzte[1] > 0 ? "rot" : "gruen";
  s += `<circle class="punkt-ende ${klasse}" cx="${letzte[0]}" cy="${y(letzte[1])}" r="4"/>`;
  s += `<text class="achse wert ${klasse}" x="${letzte[0] - 8}" y="${y(letzte[1]) - 8}" text-anchor="end">${vz(letzte[1], zahl)} km</text>`;
  return svg(f, s, "Abweichung kumuliert");
}

function diagrammJahre(jahre, ctx) {
  const liste = jahre || [];
  if (!liste.length) return "";
  const W = ctx.W;
  const f = rahmen(W, Math.round(klemmen(W * 0.34, 170, 240)), [ctx.schmal ? 36 : 46, 10, 22, 26]);
  const sk = skala(Math.max(...liste.map((j) => Math.max(j.soll || 0, j.ist || 0)), 1));
  const y = (v) => f.O + (1 - v / sk.max) * (f.H - f.O - f.U);
  const gruppe = (f.W - f.L - f.R) / liste.length;
  const bw = Math.min(gruppe * 0.34, 46);
  const eng = gruppe < 84; // zu schmal für zwei Beschriftungen nebeneinander
  let s = yAchse(f, y, sk);
  liste.forEach((j, i) => {
    const mitte = f.L + gruppe * (i + 0.5);
    const xa = mitte - bw - 2;
    const xb = mitte + 2;
    const hatIst = !leer(j.ist);
    s += `<rect class="b-hell" x="${xa}" y="${y(j.soll)}" width="${bw}" height="${y(0) - y(j.soll)}"><title>${esc(j.name)}: erlaubt ${zahl(j.soll)} km</title></rect>`;
    if (!eng || !hatIst) s += `<text class="achse wert" x="${xa + bw / 2}" y="${y(j.soll) - 4}" text-anchor="middle">${kurz1(j.soll)}</text>`;
    if (j.laufend && !leer(j.soll_bis_jetzt)) {
      s += `<line class="bis-jetzt" x1="${xa - 3}" x2="${xb + bw + 3}" y1="${y(j.soll_bis_jetzt)}" y2="${y(j.soll_bis_jetzt)}"/>`;
    }
    if (hatIst) {
      const k = !leer(j.soll_bis_jetzt) && j.ist > j.soll_bis_jetzt ? "rot" : "gruen";
      s += `<rect class="b-${k}" x="${xb}" y="${y(j.ist)}" width="${bw}" height="${y(0) - y(j.ist)}"><title>${esc(j.name)}: gefahren ${j.geschaetzt ? "≈ " : ""}${zahl(j.ist)} km</title></rect>`;
      s += `<text class="achse wert ${k}" x="${eng ? mitte : xb + bw / 2}" y="${y(j.ist) - 4}" text-anchor="middle">${kurz1(j.ist)}</text>`;
    }
    s += `<text class="achse" x="${mitte}" y="${f.H - 8}" text-anchor="middle">${esc(j.name)}${j.laufend && !eng ? " (läuft)" : ""}</text>`;
  });
  return svg(f, s, "Kalenderjahre");
}

function diagrammRaten(c, ctx) {
  const monate = c.monate || [];
  if (!monate.length) return "";
  const W = ctx.W;
  const f = rahmen(W, Math.round(klemmen(W * 0.3, 150, 210)), [ctx.schmal ? 44 : 52, 10, 18, 26]);
  const sk = skala(Math.max(...monate.map((m) => m.rate || 0), 1));
  const y = (v) => f.O + (1 - v / sk.max) * (f.H - f.O - f.U);
  const band = (f.W - f.L - f.R) / monate.length;
  const bw = Math.max(band * 0.72, 1.5);
  let s = yAchse(f, y, sk, (v) => `${NF0.format(v)} €`) + monatsAchse(f, monate, band);
  let vorher = null;
  let letzteX = -1e9;
  monate.forEach((m, i) => {
    const xb = f.L + i * band + (band - bw) / 2;
    s += `<rect class="${m.bezahlt ? "b-blau" : "b-hellblau"}" x="${xb.toFixed(1)}" y="${y(m.rate || 0).toFixed(1)}" width="${bw.toFixed(1)}" height="${(
      y(0) - y(m.rate || 0)
    ).toFixed(1)}"><title>${monatText(m.monat, true)}: ${eur(m.rate)}${m.bezahlt ? " (bezahlt)" : ""}</title></rect>`;
    if (m.tage >= 28 && m.rate !== vorher) {
      if (xb - letzteX > 64) {
        s += `<text class="achse wert" x="${xb}" y="${y(m.rate) - 5}">${eur(m.rate)}</text>`;
        letzteX = xb;
      }
      vorher = m.rate;
    }
  });
  return svg(f, s, "Monatsraten");
}

function diagrammBezahlt(c, d, ctx) {
  const monate = c.monate || [];
  if (!monate.length) return "";
  const W = ctx.W;
  const f = rahmen(W, Math.round(klemmen(W * 0.3, 150, 210)), [ctx.schmal ? 46 : 58, 14, 18, 26]);
  const gesamt = monate[monate.length - 1].rate_kum || 1;
  const sk = skala(gesamt);
  const y = (v) => f.O + (1 - v / sk.max) * (f.H - f.O - f.U);
  const band = (f.W - f.L - f.R) / monate.length;
  const pkte = [[f.L, 0, true], ...monate.map((m, i) => [f.L + (i + 1) * band, m.rate_kum, m.bezahlt])];
  const bezahlt = pkte.filter((p) => p[2]);
  const pfad = (liste) => liste.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  let s = yAchse(f, y, sk, (v) => `${kurz(v)} €`) + monatsAchse(f, monate, band);
  s += `<path class="plan-linie" d="${pfad(pkte)}"/>`;
  if (bezahlt.length > 1) {
    const letzte = bezahlt[bezahlt.length - 1];
    s += `<path class="fl-blau" d="${pfad(bezahlt)} L${letzte[0]},${y(0)} L${f.L},${y(0)} Z"/>`;
    s += `<path class="ist" d="${pfad(bezahlt)}"/>`;
    s += `<circle class="punkt" cx="${letzte[0]}" cy="${y(letzte[1])}" r="4"/>`;
    s += `<text class="achse wert" x="${letzte[0] - 6}" y="${y(letzte[1]) - 9}" text-anchor="end">${eur0(d.bezahlt)} bezahlt</text>`;
  }
  const ende = pkte[pkte.length - 1];
  s += `<text class="achse wert" x="${ende[0] - 4}" y="${y(ende[1]) - 8}" text-anchor="end">${eur0(gesamt)} Raten gesamt</text>`;
  return svg(f, s, "Raten kumuliert");
}

// ------------------------------------------------------------------------------------------------ Stil

const STIL = `<style>
  :host { display: block; --rot: var(--error-color, #db4437); --gruen: var(--success-color, #43a047); --gelb: var(--warning-color, #ffa600);
    --blau: var(--primary-color, #03a9f4); --lila: #8e5cd9; --grau: var(--secondary-text-color, #727272); }
  ha-card { padding: 16px; display: flex; flex-direction: column; gap: 12px; overflow: hidden; }
  ha-card.schmal { padding: 12px; gap: 10px; }
  .leer { padding: 8px; color: var(--secondary-text-color); }
  .kopf { display: flex; justify-content: space-between; gap: 8px; align-items: flex-start; }
  .titel { font-size: 1.3em; font-weight: 600; }
  .kz { font-size: 0.72em; border: 1px solid var(--divider-color); border-radius: 4px; padding: 1px 6px; margin-left: 4px; white-space: nowrap; }
  .unter, .dunkel { color: var(--secondary-text-color); }
  .nw { white-space: nowrap; }
  .klein { font-size: 0.82em; }
  .marke { font-size: 0.8em; font-weight: 600; padding: 3px 10px; border-radius: 12px; white-space: nowrap; background: var(--secondary-background-color); }
  .marke.rot { background: rgba(219, 68, 55, 0.15); color: var(--rot); }
  .marke.gruen { background: rgba(67, 160, 71, 0.15); color: var(--gruen); }
  .marke.blau { background: rgba(3, 169, 244, 0.15); color: var(--blau); }
  .marke.lila { background: rgba(142, 92, 217, 0.15); color: var(--lila); }
  .marke.gelb, .badge.gelb { background: rgba(255, 166, 0, 0.18); color: #b36b00; }
  .tabs { display: flex; gap: 4px; overflow-x: auto; border-bottom: 1px solid var(--divider-color); scrollbar-width: none; }
  .tab { font: inherit; font-size: 0.9em; background: none; border: none; border-bottom: 3px solid transparent; padding: 8px 10px; color: var(--secondary-text-color); cursor: pointer; white-space: nowrap; }
  .tab.aktiv { color: var(--primary-color); border-bottom-color: var(--primary-color); font-weight: 600; }
  .schmal .tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; border-bottom: none; }
  .schmal .tab { border: 1px solid var(--divider-color); border-radius: 8px; padding: 7px 2px; }
  .schmal .tab.aktiv { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .inhalt { display: flex; flex-direction: column; gap: 12px; }
  .abschnitt-titel { font-size: 1.1em; font-weight: 700; margin-top: 8px; padding-bottom: 4px; border-bottom: 2px solid var(--primary-color); }
  .abschnitt-unter { font-weight: 600; margin-top: 2px; }
  .karte { border: 1px solid var(--divider-color); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .karte-titel { font-weight: 600; }
  .karte svg { width: 100%; height: auto; display: block; overflow: visible; }
  .ringe { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .ring { text-align: center; }
  .ring svg { width: 100%; max-width: 112px; }
  .ring-spur { fill: none; stroke: var(--secondary-background-color); stroke-width: 10; }
  .ring-wert { fill: none; stroke-width: 10; stroke-linecap: round; }
  .ring-wert.blau { stroke: var(--blau); } .ring-wert.rot { stroke: var(--rot); } .ring-wert.gruen { stroke: var(--gruen); } .ring-wert.lila { stroke: var(--lila); }
  .ring-text { font-size: 20px; font-weight: 700; fill: var(--primary-text-color); }
  .ring-name { font-weight: 600; font-size: 0.9em; }
  .ring-unter { font-size: 0.75em; color: var(--secondary-text-color); }
  .schmal .ring-unter { font-size: 0.68em; }
  .kacheln { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
  .kacheln.k3 { grid-template-columns: repeat(3, 1fr); }
  .schmal .kacheln, .schmal .kacheln.k3 { grid-template-columns: repeat(2, 1fr); }
  .kachel { background: var(--secondary-background-color); border-radius: 10px; padding: 8px 10px; border-left: 4px solid transparent; min-width: 0; }
  .kachel.rot { border-left-color: var(--rot); } .kachel.gruen { border-left-color: var(--gruen); }
  .kachel-name { font-size: 0.78em; color: var(--secondary-text-color); }
  .kachel-wert { font-size: 1.15em; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .schmal .kachel-wert { font-size: 1.02em; }
  .kachel.rot .kachel-wert { color: var(--rot); } .kachel.gruen .kachel-wert { color: var(--gruen); }
  .kachel-unter { font-size: 0.75em; color: var(--secondary-text-color); }
  .rot { color: var(--rot); } .gruen { color: var(--gruen); }
  .hinweis { padding: 9px 11px; border-radius: 10px; background: var(--secondary-background-color); font-size: 0.9em; line-height: 1.4; border-left: 4px solid var(--primary-color); }
  .punkte { display: flex; flex-direction: column; gap: 6px; }
  .punkt { font-size: 0.9em; padding: 6px 10px; border-radius: 8px; border-left: 4px solid var(--grau); background: var(--secondary-background-color); line-height: 1.4; color: var(--primary-text-color); }
  .punkt.rot { border-left-color: var(--rot); color: var(--primary-text-color); } .punkt.rot b { color: var(--rot); }
  .punkt.gruen { border-left-color: var(--gruen); color: var(--primary-text-color); } .punkt.gruen b { color: var(--gruen); }
  .punkt.blau { border-left-color: var(--blau); } .punkt.lila { border-left-color: var(--lila); }
  .legende { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 0.78em; color: var(--secondary-text-color); }
  .legende i { display: inline-block; vertical-align: middle; margin-right: 5px; }
  .legende i.q { width: 11px; height: 11px; border-radius: 3px; }
  .legende i.l { width: 18px; height: 0; border-top: 3px solid; }
  .q.gruen { background: var(--gruen); } .q.rot { background: var(--rot); } .q.blau { background: var(--blau); } .q.hellblau { background: var(--blau); opacity: 0.35; }
  .q.grau { background: var(--grau); } .q.hell { background: var(--secondary-text-color); opacity: 0.25; } .q.laufend { background: var(--gruen); opacity: 0.45; }
  .q.rot-hell { background: var(--rot); opacity: 0.25; } .q.gelb { background: var(--gelb); }
  .q.schraffur { background: repeating-linear-gradient(45deg, var(--rot) 0 2px, transparent 2px 5px); border: 1px solid var(--rot); box-sizing: border-box; }
  .l.grau { border-color: var(--grau) !important; } .l.blau { border-color: var(--blau) !important; } .l.rot { border-color: var(--rot) !important; }
  .l.gruen { border-color: var(--gruen) !important; } .l.gelb { border-color: var(--gelb) !important; } .l.dunkel { border-color: var(--primary-text-color) !important; }
  .l.hellgrau { border-color: var(--grau) !important; opacity: 0.5; }
  .l.gestrichelt { border-top-style: dashed !important; border-top-width: 2px !important; } .l.gepunktet { border-top-style: dotted !important; }
  .gitter { stroke: var(--divider-color); stroke-width: 1; } .gitter.null { stroke: var(--secondary-text-color); stroke-width: 1.5; }
  .achse { fill: var(--secondary-text-color); font-size: 11px; } .achse.klein { font-size: 10px; }
  .achse.wert { font-size: 11px; font-weight: 600; fill: var(--primary-text-color); }
  .achse.rot { fill: var(--rot); } .achse.gruen { fill: var(--gruen); }
  .soll { fill: none; stroke: var(--grau); stroke-width: 2; stroke-dasharray: 5 4; }
  .ist { fill: none; stroke: var(--blau); stroke-width: 3; stroke-linejoin: round; }
  .prognose { fill: none; stroke-width: 2.5; stroke-dasharray: 3 4; } .prognose.rot { stroke: var(--rot); } .prognose.gruen { stroke: var(--gruen); }
  .prognose-andere { fill: none; stroke: var(--grau); stroke-width: 1.2; stroke-dasharray: 2 4; opacity: 0.6; }
  .grenze { stroke: var(--gelb); stroke-width: 1.5; stroke-dasharray: 8 4; } .frei { fill: var(--gelb); opacity: 0.12; }
  .aenderung { stroke: var(--lila); stroke-width: 1.2; stroke-dasharray: 3 3; }
  .heute { stroke: var(--primary-text-color); stroke-width: 1; opacity: 0.35; }
  .budget { stroke: var(--rot); stroke-width: 1.2; stroke-dasharray: 2 2; }
  circle.punkt { fill: var(--blau); stroke: var(--card-background-color, #fff); stroke-width: 2; }
  .punkt-soll { fill: var(--grau); stroke: var(--card-background-color, #fff); stroke-width: 2; }
  .punkt-ende.rot { fill: var(--rot); } .punkt-ende.gruen { fill: var(--gruen); }
  .fl-rot { fill: var(--rot); opacity: 0.14; } .fl-gruen { fill: var(--gruen); opacity: 0.14; } .fl-rot.stark, .fl-gruen.stark { opacity: 0.3; }
  .fl-blau { fill: var(--blau); opacity: 0.18; } .plan-linie { fill: none; stroke: var(--grau); stroke-width: 1.5; stroke-dasharray: 5 4; }
  .abw-linie { fill: none; stroke: var(--primary-text-color); stroke-width: 1.5; opacity: 0.7; }
  .b-rot { fill: var(--rot); } .b-gruen { fill: var(--gruen); } .b-laufend { opacity: 0.45; } .b-hell { fill: var(--secondary-text-color); opacity: 0.22; }
  .b-blau { fill: var(--blau); } .b-hellblau { fill: var(--blau); opacity: 0.3; }
  .b-geschaetzt { stroke-width: 1; } .b-geschaetzt.rot { stroke: var(--rot); } .b-geschaetzt.gruen { stroke: var(--gruen); }
  .schr-grund.rot { fill: var(--rot); opacity: 0.22; } .schr-grund.gruen { fill: var(--gruen); opacity: 0.22; }
  .schr-linie { stroke-width: 2.5; } .schr-linie.rot { stroke: var(--rot); } .schr-linie.gruen { stroke: var(--gruen); }
  .bis-jetzt { stroke: var(--primary-text-color); stroke-width: 2; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { font: inherit; font-size: 0.8em; border: 1px solid var(--divider-color); background: none; color: var(--primary-text-color); border-radius: 14px; padding: 3px 10px; cursor: pointer; display: flex; flex-direction: column; align-items: center; line-height: 1.2; }
  .chip small { color: var(--secondary-text-color); } .chip.aktiv { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .chip.aktiv small { color: inherit; opacity: 0.85; } .chip:disabled { opacity: 0.4; cursor: default; }
  .tabelle-rahmen { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 0.86em; }
  th { text-align: right; font-weight: 600; color: var(--secondary-text-color); padding: 4px 6px; border-bottom: 1px solid var(--divider-color); white-space: nowrap; }
  td { text-align: right; padding: 5px 6px; border-bottom: 1px solid var(--divider-color); white-space: nowrap; vertical-align: top; }
  th:first-child, td:first-child { text-align: left; white-space: normal; }
  .schmal table { font-size: 0.8em; } .schmal th, .schmal td { padding: 4px 3px; }
  .schmal .nur-breit { display: none; }
  tr.markiert td { background: rgba(3, 169, 244, 0.08); font-weight: 600; }
  tr.hervor td { background: rgba(67, 160, 71, 0.07); }
  tr.geaendert td { background: rgba(142, 92, 217, 0.09); }
  tr.zukunft td { color: var(--secondary-text-color); }
  tr.h-erstvertrag td:first-child { box-shadow: inset 4px 0 0 var(--blau); padding-left: 10px; }
  tr.h-aenderung td:first-child { box-shadow: inset 4px 0 0 var(--lila); padding-left: 10px; }
  tr.h-angebot td { background: rgba(255, 166, 0, 0.05); border-bottom-style: dashed; }
  tr.h-angebot td:first-child { box-shadow: inset 4px 0 0 var(--gelb); padding-left: 10px; }
  td.an { background: rgba(142, 92, 217, 0.13); }
  tr.h-angebot td.an { background: rgba(255, 166, 0, 0.18); }
  td .stand { white-space: nowrap; }
  .hliste { display: flex; flex-direction: column; }
  .hl-zeile { padding: 8px 0 8px 12px; border-bottom: 1px solid var(--divider-color); box-shadow: inset 4px 0 0 var(--blau); display: flex; flex-direction: column; gap: 3px; }
  .hl-zeile.h-aenderung { box-shadow: inset 4px 0 0 var(--lila); }
  .hl-zeile.h-angebot { box-shadow: inset 4px 0 0 var(--gelb); background: rgba(255, 166, 0, 0.05); border-bottom-style: dashed; }
  .hl-kopf { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .hl-werte { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
  .hl-wert { font-size: 0.8em; color: var(--secondary-text-color); background: var(--secondary-background-color); border-radius: 6px; padding: 2px 7px; white-space: nowrap; }
  .hl-wert b { color: var(--primary-text-color); }
  .hl-wert.an { background: rgba(142, 92, 217, 0.16); box-shadow: inset 0 0 0 1px rgba(142, 92, 217, 0.45); }
  .h-angebot .hl-wert.an { background: rgba(255, 166, 0, 0.18); box-shadow: inset 0 0 0 1px rgba(255, 166, 0, 0.5); }
  td .marke { font-size: 0.85em; padding: 1px 7px; }
  .badge { font-size: 0.75em; font-weight: 600; padding: 1px 6px; border-radius: 8px; background: rgba(3, 169, 244, 0.15); color: var(--blau); white-space: nowrap; }
  .mini { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
  .mini-balken { height: 6px; border-radius: 3px; max-width: 60px; min-width: 1px; } .mini-balken.rot { background: var(--rot); } .mini-balken.gruen { background: var(--gruen); }
  .schmal .mini-balken { display: none; }
  .knopf { font: inherit; font-size: 0.85em; align-self: flex-start; border: 1px solid var(--divider-color); background: none; color: var(--primary-color); border-radius: 8px; padding: 4px 10px; cursor: pointer; }
  .hbalken { display: flex; flex-direction: column; gap: 6px; }
  .hb-zeile { display: grid; grid-template-columns: minmax(90px, 30%) 1fr auto; gap: 4px 8px; align-items: center; font-size: 0.85em; }
  .schmal .hb-zeile { grid-template-columns: 1fr auto; } .schmal .hb-name { grid-column: 1 / -1; }
  .schmal .hb-achse .hb-name { display: none; }
  .hb-zeile.aktiv .hb-name { font-weight: 700; }
  .hb-spur { position: relative; height: 14px; background: var(--secondary-background-color); border-radius: 7px; }
  .hb-spur.leer { background: none; height: 14px; }
  .hb-fuellung { height: 100%; border-radius: 7px; }
  .hb-fuellung.rot { background: var(--rot); } .hb-fuellung.gruen { background: var(--gruen); } .hb-fuellung.blau { background: var(--blau); }
  .hb-fuellung.grau { background: var(--grau); } .hb-fuellung.lila { background: var(--lila); }
  .hb-zeile.aktiv .hb-fuellung { box-shadow: 0 0 0 2px var(--primary-text-color) inset; }
  .hb-marker { position: absolute; top: -3px; bottom: -3px; width: 0; border-left: 2px dashed var(--gelb); }
  .hb-marker.frei { border-left-style: dotted; opacity: 0.7; }
  .hb-marker-text { position: absolute; transform: translateX(-50%); font-size: 0.78em; color: #b36b00; white-space: nowrap; }
  .hb-wert { white-space: nowrap; font-weight: 600; }
  .stapel { display: flex; height: 22px; border-radius: 11px; overflow: hidden; background: var(--secondary-background-color); }
  .stapel-teil.blau { background: var(--blau); } .stapel-teil.hellblau { background: var(--blau); opacity: 0.35; } .stapel-teil.grau { background: var(--grau); }
  .stapel-teil.rot { background: var(--rot); } .stapel-teil.gruen { background: var(--gruen); }
  .kv { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 2px 28px; font-size: 0.9em; }
  .kv-paar { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; border-bottom: 1px dashed var(--divider-color); }
  .kv-paar .k { color: var(--secondary-text-color); } .kv-paar .w { font-weight: 600; text-align: right; overflow-wrap: anywhere; }
  .abschnitte { display: flex; flex-direction: column; gap: 3px; }
  .ab-oben, .ab-achse { position: relative; height: 16px; font-size: 0.75em; color: var(--secondary-text-color); }
  .ab-oben span, .ab-achse span { position: absolute; top: 0; white-space: nowrap; }
  .ab-oben .mitte, .ab-achse .mitte { transform: translateX(-50%); }
  .ab-oben .urspr { color: #b36b00; }
  .ab-achse .heute-text { color: var(--primary-text-color); font-weight: 600; }
  .ab-spur { position: relative; height: 44px; border-radius: 8px; overflow: hidden; background: var(--secondary-background-color); }
  .ab-teil { position: absolute; top: 0; bottom: 0; color: #fff; padding: 4px 7px; box-sizing: border-box; overflow: hidden; white-space: nowrap; border-right: 2px solid var(--card-background-color, #fff); }
  .ab-teil.blau { background: var(--blau); } .ab-teil.lila { background: var(--lila); }
  .ab-wert { font-weight: 700; font-size: 0.86em; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; }
  .ab-unter { font-size: 0.74em; opacity: 0.92; overflow: hidden; text-overflow: ellipsis; }
  .ab-zukunft { position: absolute; top: 0; bottom: 0; right: 0; background: var(--card-background-color, #fff); opacity: 0.45; }
  .ab-heute { position: absolute; top: 0; bottom: 0; width: 0; border-left: 2px solid var(--primary-text-color); }
  .ab-urspr { position: absolute; top: 0; bottom: 0; width: 0; border-left: 2px dashed var(--gelb); }
  .zeitachse { display: flex; flex-direction: column; gap: 8px; }
  .za-eintrag { display: grid; grid-template-columns: 14px 1fr; gap: 8px; }
  .za-punkt { width: 10px; height: 10px; border-radius: 50%; background: var(--primary-color); margin-top: 5px; }
  .za-aenderung .za-punkt { background: var(--lila); } .za-ende .za-punkt { background: var(--grau); }
  .za-angebot .za-punkt { background: none; border: 2px dashed var(--gelb); width: 6px; height: 6px; }
  .angebot { border: 1px dashed var(--gelb); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
  .zeile { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; flex-wrap: wrap; }
  .historie { display: flex; flex-direction: column; gap: 10px; }
  .eintrag { border: 1px solid var(--divider-color); border-left: 5px solid var(--blau); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
  .eintrag.aenderung { border-left-color: var(--lila); }
  .eintrag.angebot { border-color: var(--gelb); border-style: dashed; border-left: 5px solid var(--gelb); }
  .eintrag-kopf { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .felder { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 6px; }
  .feld { background: var(--secondary-background-color); border-radius: 8px; padding: 5px 8px; min-width: 0; }
  .feld .k { font-size: 0.72em; color: var(--secondary-text-color); } .feld .w { font-weight: 600; font-size: 0.92em; }
  .feld.an { background: rgba(142, 92, 217, 0.14); box-shadow: inset 0 0 0 1px rgba(142, 92, 217, 0.45); }
  .eintrag.angebot .feld.an { background: rgba(255, 166, 0, 0.16); box-shadow: inset 0 0 0 1px rgba(255, 166, 0, 0.5); }
  .vorher { font-size: 0.78em; color: var(--secondary-text-color); font-weight: 400; }
  .vorher.rot { color: var(--rot); } .vorher.gruen { color: var(--gruen); }
  .kosten-zeile { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 0.82em; color: var(--secondary-text-color); }
  .kosten-zeile b { color: var(--primary-text-color); } .kosten-zeile b.rot { color: var(--rot); } .kosten-zeile b.gruen { color: var(--gruen); }
  .notiz { font-size: 0.8em; color: var(--secondary-text-color); font-style: italic; line-height: 1.35; }
  details.pebs-hilfe { border: 1px dashed var(--divider-color); border-radius: 10px; padding: 6px 10px; }
  details.pebs-hilfe > summary { cursor: pointer; list-style: none; display: flex; gap: 6px; align-items: center; color: var(--primary-color); font-size: .9em; font-weight: 500; }
  details.pebs-hilfe > summary::-webkit-details-marker { display: none; }
  details.pebs-hilfe > summary ha-icon { --mdc-icon-size: 18px; flex: none; }
  details.pebs-hilfe .pebs-hilfe-pfeil { margin-left: auto; transition: transform .2s; }
  details.pebs-hilfe[open] .pebs-hilfe-pfeil { transform: rotate(180deg); }
  .pebs-hilfe-text { font-size: .88em; line-height: 1.45; padding-top: 6px; color: var(--primary-text-color); }
  .pebs-hilfe-text ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 5px; }
  .pebs-hilfe-text p { margin: 6px 0 0; }
  .pebs-hilfe-text b { font-weight: 600; }
</style>`;

if (!customElements.get(KARTE)) {
  customElements.define(KARTE, PebsLeasingCockpit);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: KARTE,
    name: "peBs Leasing-Cockpit",
    description: "Alles zum Leasingvertrag: Übersicht, Kilometer, Prognose, Kosten, Vertrag und Historie mit Diagrammen und Tabellen.",
    preview: false,
    documentationURL: "https://github.com/bryce2071/peBs_leasingrechner_brutal",
  });
  console.info(
    `%c peBs Leasing-Cockpit %c ${KARTE_VERSION} `,
    "background:#8e5cd9;color:#fff;border-radius:3px 0 0 3px",
    "background:#555;color:#fff;border-radius:0 3px 3px 0"
  );
}
