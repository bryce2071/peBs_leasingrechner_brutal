/*
 * peBs Leasingrechner – Karte
 * Zeigt Restlaufzeit, Soll/Ist der Kilometer, Prognose bis Vertragsende, Kosten, Vertragsverlauf und Angebote.
 * Daten kommen aus dem Status-Sensor der Integration (Attribut „daten“).
 *
 *   type: custom:pebs-leasingrechner-karte
 *   entity: sensor.leasing_mg_zs_ev_status
 *   titel: Leasing MG          (optional)
 *   kompakt: false             (optional – nur Kopf, Kennzahlen und Prognose)
 */

const KARTE = "pebs-leasingrechner-karte";
const KARTE_VERSION = "1.4.0";
const TYP = "pebs_leasingrechner";

const NF0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const NF1 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const NF4 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const EUR = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

const leer = (w) => w === null || w === undefined || Number.isNaN(w);
const km = (w) => (leer(w) ? "–" : `${NF0.format(w)} km`);
const eur = (w) => (leer(w) ? "–" : EUR.format(w));
const satz = (w) => (leer(w) ? "–" : `${NF4.format(w)} €`);
const datum = (iso) => {
  if (!iso) return "–";
  const [j, m, t] = String(iso).slice(0, 10).split("-");
  return `${t}.${m}.${j}`;
};
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const mitZeichen = (w, fn = km) => (leer(w) ? "–" : `${w > 0 ? "+" : w < 0 ? "−" : "±"}${fn(Math.abs(w))}`);
const zeit = (iso) => {
  const [j, m, t] = String(iso).slice(0, 10).split("-").map(Number);
  return Date.UTC(j, m - 1, t);
};

const STATUS_TEXT = {
  im_plan: "Im Plan",
  ueber_plan: "Über Plan",
  unter_plan: "Unter Plan",
  nicht_begonnen: "Noch nicht begonnen",
  beendet: "Beendet",
  unbekannt: "Kein Kilometerstand",
};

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

class PebsLeasingrechnerKarte extends HTMLElement {
  static getStubConfig(hass) {
    const id = Object.keys(hass.states).find((e) => hass.states[e].attributes?.daten?.typ === TYP);
    return { entity: id || "" };
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { filter: { integration: TYP, domain: "sensor" } } } },
        { name: "titel", selector: { text: {} } },
        { name: "kompakt", selector: { boolean: {} } },
      ],
      computeLabel: (s) =>
        ({ entity: "Status-Sensor des Leasingvertrags", titel: "Titel (optional)", kompakt: "Kompakte Ansicht" })[s.name],
    };
  }

  // Markieren und kopieren (Schatten-DOM entsteht erst in setConfig)
  get _mk() {
    if (!this.__mk && this.shadowRoot) this.__mk = new PebsMarkieren(this.shadowRoot);
    return this.__mk || PebsMarkieren.LEER;
  }
  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("Bitte den Status-Sensor des Leasingrechners angeben (entity).");
    }
    this._config = { kompakt: false, ...config };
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

  getCardSize() {
    return this._config?.kompakt ? 6 : 14;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  _zustand() {
    const hass = this._hass;
    if (!hass || !this._config) return undefined;
    const st = hass.states[this._config.entity];
    if (st?.attributes?.daten) return st;
    // anderer Sensor desselben Vertrags gewählt → Status-Sensor des Geräts suchen
    const geraet = hass.entities?.[this._config.entity]?.device_id;
    if (geraet) {
      for (const [id, eintrag] of Object.entries(hass.entities)) {
        if (eintrag.device_id === geraet && hass.states[id]?.attributes?.daten) return hass.states[id];
      }
    }
    return st;
  }

  _basisWaehlen(name) {
    const d = this._zuletzt?.attributes?.daten;
    const ziel = d?.entitaeten?.basis;
    if (!ziel || !this._hass) return;
    this._hass.callService("select", "select_option", { entity_id: ziel, option: name });
  }

  _zeichnen() {
    if (!this.shadowRoot || !this._config) return;
    if (this._mk.halten(() => this._zeichnen())) return;
    const st = this._zuletzt;
    const d = st?.attributes?.daten;
    if (!d) {
      this.shadowRoot.innerHTML = `${STIL}<ha-card><div class="leer">${
        st ? "Noch keine Daten vom Leasingrechner." : `Entität ${esc(this._config.entity)} nicht gefunden.`
      }</div></ha-card>`;
      return;
    }
    const k = this._config.kompakt;
    this.shadowRoot.innerHTML = `${STIL}<ha-card>
      ${this._kopf(d)}
      ${this._laufzeit(d)}
      ${this._kennzahlen(d)}
      ${k ? "" : `<div class="diagramm">${this._diagramm(d)}</div>${this._legende(d)}`}
      ${this._prognose(d)}
      ${k ? "" : this._kosten(d)}
      ${k ? "" : this._angebote(d)}
      ${k ? "" : this._zeitleiste(d)}
      ${k ? "" : this._hilfeAllgemein(d)}
    </ha-card>`;
    this.shadowRoot.querySelectorAll("button[data-basis]").forEach((b) =>
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._basisWaehlen(b.dataset.basis);
      })
    );
  }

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
      "Die erlaubten Kilometer laufen <b>tagesgenau</b> auf: km pro Jahr ÷ 365,25 je Tag. Eine Vertragsänderung gilt ab ihrem Datum – die Zeit davor behält ihre bisherigen km pro Jahr.",
      "Der Tachostand kommt aus dem Kilometer-Sensor des Autos; Aussetzer wie 0 km oder Rücksprünge werden übergangen.",
      "Die Prognose rechnet mit deinem bisherigen Tempo – die Basis (letzte 30, 90 oder 365 Tage, seit Vertragsbeginn oder seit der letzten Änderung) schaltest du per Tipp um.",
      "Vertragsänderungen und Angebote trägst du unter Einstellungen → Geräte &amp; Dienste → peBs Leasingrechner → Konfigurieren ein. Ein Angebot wird nur gegengerechnet, bis du es annimmst.",
      "<b>Markieren und kopieren:</b> Texte und Zahlen lange antippen (Handy, Tablet) oder mit der Maus ziehen bzw. doppelt klicken – dann wie gewohnt kopieren. Solange etwas markiert ist, aktualisiert sich die Karte nicht, damit die Markierung bleibt; danach holt sie es nach.",
      "Alle Diagramme, Tabellen und den Abgleich mit dem Konto zeigt die Karte „peBs Leasing-Cockpit“.",
    ]);
  }

  _kopf(d) {
    const titel = this._config.titel || d.fahrzeug;
    const unter = [d.leasinggeber, d.vertragsnummer ? `Vertrag ${d.vertragsnummer}` : ""].filter(Boolean).join(" · ");
    return `<div class="kopf">
      <div>
        <div class="titel">${esc(titel)}${d.kennzeichen ? ` <span class="kz">${esc(d.kennzeichen)}</span>` : ""}</div>
        ${unter ? `<div class="unter">${esc(unter)}</div>` : ""}
      </div>
      <div class="status s-${esc(d.status)}">${esc(STATUS_TEXT[d.status] || d.status)}</div>
    </div>`;
  }

  _laufzeit(d) {
    const breite = Math.min(Math.max(d.fortschritt || 0, 0), 100);
    const rest =
      d.zustand === "laeuft" ? `noch ${esc(d.restlaufzeit_text)} (${NF0.format(d.restlaufzeit_tage)} Tage)` : esc(d.restlaufzeit_text);
    return `<div class="block">
      <div class="zeile"><span class="dunkel">Laufzeit</span><span>Monat ${NF0.format(d.monat_nr)} von ${NF0.format(
      Math.round(d.laufzeit_monate)
    )}</span></div>
      <div class="balken"><div class="fuellung" style="width:${breite}%"></div></div>
      <div class="zeile klein"><span>${datum(d.beginn)}</span><span>${rest} · Ende <b>${datum(d.ende)}</b></span></div>
    </div>`;
  }

  _kennzahlen(d) {
    const abw = d.abweichung;
    const klasse = leer(abw) ? "" : d.status === "ueber_plan" ? "rot" : d.status === "unter_plan" ? "gruen" : "";
    const prozent = leer(d.abweichung_prozent) ? "" : ` (${mitZeichen(d.abweichung_prozent, (w) => `${NF1.format(w)} %`)})`;
    return `<div class="kacheln">
      <div class="kachel"><div class="wert">${km(d.km_stand)}</div><div class="label">Tachostand</div></div>
      <div class="kachel"><div class="wert">${km(d.soll_km_stand_heute)}</div><div class="label">heute erlaubt</div></div>
      <div class="kachel ${klasse}"><div class="wert">${mitZeichen(abw)}</div><div class="label">zum Soll${prozent}</div></div>
    </div>
    <div class="info klein dunkel">Erlaubt gesamt: <b>${km(d.soll_gesamt)}</b>${
      d.freikm ? ` + ${km(d.freikm)} frei` : ""
    } · Vertragstempo jetzt ${km(d.vertrags_km_jahr)}/Jahr${
      d.soll_gesamt_bestaetigt ? ` · bestätigt vom Leasinggeber (eigene Rechnung ${km(d.soll_gesamt_berechnet)})` : ""
    }</div>`;
  }

  _diagramm(d) {
    const W = 640;
    const H = 230;
    const L = 52;
    const R = 12;
    const O = 12;
    const U = 26;
    const t0 = zeit(d.beginn);
    const t1 = zeit(d.ende) + 86400000;
    const punkte = d.verlauf || [];
    const istWerte = punkte.filter((p) => !leer(p.ist)).map((p) => p.ist);
    const ymax0 = Math.max(
      (d.soll_gesamt || 0) + (d.freikm || 0),
      d.prognose_gefahren_ende || 0,
      ...istWerte,
      1
    );
    const roh = ymax0 / 4;
    const p10 = 10 ** Math.floor(Math.log10(roh));
    const schritt = [1, 2, 2.5, 5, 10].map((f) => f * p10).find((s) => s >= roh) || roh;
    const ymax = Math.ceil((ymax0 * 1.04) / schritt) * schritt;
    const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
    const y = (v) => O + (1 - v / ymax) * (H - O - U);
    const linie = (liste) => liste.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");

    const soll = punkte.filter((p) => !leer(p.soll)).map((p) => [zeit(p.datum) + (p.datum === d.beginn ? 0 : 86400000), p.soll]);
    const ist = punkte.filter((p) => !leer(p.ist)).map((p) => [zeit(p.datum) + (p.datum === d.beginn ? 0 : 86400000), p.ist]);
    const heute = punkte.find((p) => p.heute);
    let teile = "";

    // Gitter und Achsen
    for (let v = 0; v <= ymax + 1e-6; v += schritt) {
      teile += `<line class="gitter" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`;
      const text = v >= 1000 ? `${NF0.format(v / 1000)}k` : NF0.format(v);
      teile += `<text class="achse" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${text}</text>`;
    }
    const jahrBeginn = new Date(t0).getUTCFullYear();
    const jahrEnde = new Date(t1).getUTCFullYear();
    for (let j = jahrBeginn; j <= jahrEnde; j++) {
      const t = Date.UTC(j, 0, 1);
      if (t > t0 && t < t1) {
        teile += `<line class="gitter" x1="${x(t)}" x2="${x(t)}" y1="${O}" y2="${H - U}"/>`;
        teile += `<text class="achse" x="${x(t)}" y="${H - 8}" text-anchor="middle">${j}</text>`;
      }
    }
    // Erlaubt gesamt + Freikilometer
    if (d.freikm) {
      const yo = y((d.soll_gesamt || 0) + d.freikm);
      teile += `<rect class="frei" x="${L}" y="${yo}" width="${W - L - R}" height="${y(d.soll_gesamt || 0) - yo}"/>`;
    }
    teile += `<line class="grenze" x1="${L}" x2="${W - R}" y1="${y(d.soll_gesamt || 0)}" y2="${y(d.soll_gesamt || 0)}"/>`;
    // Vertragsänderungen
    for (const e of d.zeitleiste || []) {
      if (e.art !== "aenderung" || e.status !== "aktiv") continue;
      const t = zeit(e.datum);
      if (t <= t0 || t >= t1) continue;
      teile += `<line class="aenderung" x1="${x(t)}" x2="${x(t)}" y1="${O}" y2="${H - U}"/>`;
      teile += `<text class="achse klein" x="${x(t) + 4}" y="${O + 10}">${datum(e.datum)}</text>`;
    }
    // Linien
    if (soll.length > 1) teile += `<path class="soll" d="${linie(soll)}"/>`;
    if (ist.length > 1) teile += `<path class="ist" d="${linie(ist)}"/>`;
    if (heute && !leer(d.prognose_gefahren_ende) && d.zustand === "laeuft") {
      const th = zeit(heute.datum) + 86400000 / 2;
      const klasse = (d.prognose_abrechnung || 0) > 0 ? "prognose rot" : "prognose gruen";
      teile += `<path class="${klasse}" d="${linie([
        [th, heute.ist],
        [t1, d.prognose_gefahren_ende],
      ])}"/>`;
      teile += `<line class="heute" x1="${x(th)}" x2="${x(th)}" y1="${O}" y2="${H - U}"/>`;
      teile += `<circle class="punkt" cx="${x(th)}" cy="${y(heute.ist)}" r="4"/>`;
      const sollHeute = d.soll_heute;
      if (!leer(sollHeute)) teile += `<circle class="punkt-soll" cx="${x(th)}" cy="${y(sollHeute)}" r="3.5"/>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Kilometer: Soll, Ist und Prognose">${teile}</svg>`;
  }

  _legende(d) {
    const rot = (d.prognose_abrechnung || 0) > 0;
    return `<div class="legende">
      <span><i class="l-soll"></i>Soll</span>
      <span><i class="l-ist"></i>Ist</span>
      <span><i class="l-prognose ${rot ? "rot" : "gruen"}"></i>Prognose (${esc(d.basis_name || "")})</span>
      <span><i class="l-grenze"></i>erlaubt gesamt${d.freikm ? " + Freikilometer" : ""}</span>
    </div>`;
  }

  _prognose(d) {
    const abr = d.prognose_abrechnung;
    const klasse = leer(abr) ? "" : abr > 0 ? "rot" : abr < 0 ? "gruen" : "";
    const art = leer(abr) ? "Abrechnung" : abr > 0 ? "Nachzahlung" : abr < 0 ? "Erstattung" : "keine Abrechnung";
    const chips = (d.basen || [])
      .map(
        (b) =>
          `<button class="chip ${b.key === d.basis ? "aktiv" : ""}" data-basis="${esc(b.name)}" ${
            leer(b.km_jahr) ? "disabled" : ""
          } title="${leer(b.km_jahr) ? "zu wenig Daten" : `${NF0.format(b.km_jahr)} km/Jahr`}">${esc(b.name)}<small>${
            leer(b.km_jahr) ? "–" : `${NF0.format(Math.round(b.km_jahr / 100) * 100)} km/J`
          }</small></button>`
      )
      .join("");
    const diff = d.prognose_differenz;
    return `<div class="block">
      <div class="ueberschrift">Prognose bis ${datum(d.ende)}</div>
      <div class="chips">${chips}</div>
      <div class="kacheln">
        <div class="kachel"><div class="wert">${km(d.prognose_km_stand_ende)}</div><div class="label">Tachostand am Ende</div></div>
        <div class="kachel"><div class="wert">${mitZeichen(diff)}</div><div class="label">${
      leer(diff) ? "Differenz" : diff > 0 ? "mehr als erlaubt" : "weniger als erlaubt"
    }</div></div>
        <div class="kachel ${klasse}"><div class="wert">${leer(abr) ? "–" : eur(Math.abs(abr))}</div><div class="label">${art}</div></div>
      </div>
      <div class="zeile"><span class="dunkel">Ab jetzt erlaubt</span><span><b>${km(d.erlaubt_pro_monat)}</b> / Monat (${
      leer(d.erlaubt_pro_tag) ? "–" : NF1.format(d.erlaubt_pro_tag)
    } km/Tag)</span></div>
      ${
        d.freikm
          ? `<div class="zeile"><span class="dunkel">… mit Freikilometern</span><span>${km(d.erlaubt_pro_monat_mit_freikm)} / Monat</span></div>`
          : ""
      }
      <div class="zeile"><span class="dunkel">Dein Tempo (${esc(d.basis_name || "")})</span><span>${km(d.tempo_monat)} / Monat</span></div>
      <div class="zeile"><span class="dunkel">Abrechnung bei Vertragstempo ab heute</span><span>${
        leer(d.abrechnung_vertragstempo) ? "–" : eur(d.abrechnung_vertragstempo)
      }</span></div>
      ${d.empfehlung ? `<div class="hinweis">${esc(d.empfehlung)}</div>` : ""}
    </div>`;
  }

  _kosten(d) {
    const zeilen = [
      ["Monatsrate aktuell", eur(d.rate_aktuell)],
      ["Bisher bezahlt", eur(d.bezahlt)],
      ["Noch zu zahlen", eur(d.offen)],
      ["Raten gesamt", eur(d.raten_gesamt)],
    ];
    if (d.sonderzahlung) zeilen.push(["Sonderzahlung", eur(d.sonderzahlung)]);
    if (d.nebenkosten) zeilen.push(["Nebenkosten", eur(d.nebenkosten)]);
    if (d.einmal_gesamt) zeilen.push(["Einmalzahlungen", eur(d.einmal_gesamt)]);
    zeilen.push(["Kilometer-Abrechnung (Prognose)", eur(d.prognose_abrechnung)]);
    return `<div class="block">
      <div class="ueberschrift">Kosten</div>
      ${zeilen.map(([a, b]) => `<div class="zeile"><span class="dunkel">${a}</span><span>${b}</span></div>`).join("")}
      <div class="zeile summe"><span>Gesamt (Prognose)</span><span>${eur(d.gesamtkosten)}</span></div>
      <div class="zeile klein dunkel"><span>pro Monat ${eur(d.kosten_pro_monat)}</span><span>pro km ${
        leer(d.kosten_pro_km) ? "–" : `${NF4.format(d.kosten_pro_km)} €`
      } (bisher ${leer(d.kosten_pro_km_bisher) ? "–" : `${NF4.format(d.kosten_pro_km_bisher)} €`})</span></div>
    </div>`;
  }

  _zeitleiste(d) {
    const eintraege = (d.zeitleiste || [])
      .map((e) => {
        const teile = [];
        if (!leer(e.rate)) teile.push(`Rate ${eur(e.rate)}`);
        if (!leer(e.km_jahr)) teile.push(`${km(e.km_jahr)}/Jahr${e.km_rueckwirkend ? " (rückwirkend)" : ""}`);
        if (e.art !== "ende" && e.ende) teile.push(`Ende ${datum(e.ende)}`);
        if (!leer(e.km_gesamt)) teile.push(`gesamt ${km(e.km_gesamt)}`);
        if (!leer(e.km_zusatz)) teile.push(`Paket ${km(e.km_zusatz)}`);
        if (!leer(e.mehrkm_satz) && e.mehrkm_satz) teile.push(`Mehr-km ${satz(e.mehrkm_satz)}`);
        if (!leer(e.minderkm_satz) && e.minderkm_satz && e.art === "beginn") teile.push(`Minder-km ${satz(e.minderkm_satz)}`);
        if (!leer(e.freikm) && e.freikm) teile.push(`${km(e.freikm)} frei`);
        if (!leer(e.einmalzahlung)) teile.push(`Einmalzahlung ${eur(e.einmalzahlung)}`);
        const angebot = e.status === "angebot";
        return `<div class="ereignis ${angebot ? "angebot" : ""} ${e.art}">
          <div class="punkt-zeit"></div>
          <div><div><b>${datum(e.datum)}</b> · ${esc(e.titel || "")}${angebot ? ' <span class="marke">Angebot</span>' : ""}</div>
          ${teile.length ? `<div class="klein dunkel">${teile.join(" · ")}</div>` : ""}
          ${e.notiz ? `<div class="klein dunkel">${esc(e.notiz)}</div>` : ""}</div>
        </div>`;
      })
      .join("");
    return `<div class="block"><div class="ueberschrift">Vertragsverlauf</div><div class="zeitleiste">${eintraege}</div></div>`;
  }

  _angebote(d) {
    if (!d.angebote || !d.angebote.length) return "";
    const karten = d.angebote
      .map((a) => {
        const e = a.ersparnis_pro_monat;
        const klasse = leer(e) ? "" : e >= 0 ? "gruen" : "rot";
        const z = (label, o, m) => `<tr><td class="dunkel">${label}</td><td>${o}</td><td>${m}</td></tr>`;
        return `<div class="angebot-karte">
          <div class="zeile"><span><b>${esc(a.titel)}</b> <span class="klein dunkel">ab ${datum(a.datum)}</span></span>
          <span class="${klasse}">${leer(e) ? "–" : `<b>${eur(Math.abs(e))}</b> / Monat ${e >= 0 ? "günstiger" : "teurer"}`}</span></div>
          <table>
            <tr><th></th><th>ohne</th><th>mit Angebot</th></tr>
            ${z("Vertragsende", datum(a.ohne.ende), datum(a.mit.ende))}
            ${z("erlaubt gesamt", km(a.ohne.soll_gesamt), km(a.mit.soll_gesamt))}
            ${z("km-Abrechnung", eur(a.ohne.abrechnung), eur(a.mit.abrechnung))}
            ${z("Gesamtkosten", eur(a.ohne.gesamtkosten), eur(a.mit.gesamtkosten))}
            ${z("pro Monat", eur(a.ohne.kosten_pro_monat), eur(a.mit.kosten_pro_monat))}
          </table>
          <div class="klein">${esc(a.fazit)}</div>
        </div>`;
      })
      .join("");
    return `<div class="block"><div class="ueberschrift">Angebote im Vergleich</div>${karten}</div>`;
  }
}

const STIL = `<style>
  :host { display: block; }
  details.pebs-hilfe { border: 1px dashed var(--divider-color); border-radius: 10px; padding: 6px 10px; }
  details.pebs-hilfe > summary { cursor: pointer; list-style: none; display: flex; gap: 6px; align-items: center; color: var(--primary-color); font-size: .9em; font-weight: 500; }
  details.pebs-hilfe > summary::-webkit-details-marker { display: none; }
  details.pebs-hilfe > summary ha-icon { --mdc-icon-size: 18px; flex: none; }
  details.pebs-hilfe .pebs-hilfe-pfeil { margin-left: auto; transition: transform .2s; }
  details.pebs-hilfe[open] .pebs-hilfe-pfeil { transform: rotate(180deg); }
  .pebs-hilfe-text { font-size: .88em; line-height: 1.45; padding-top: 6px; color: var(--primary-text-color); }
  .pebs-hilfe-text ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 5px; }
  .pebs-hilfe-text b { font-weight: 600; }
  ha-card { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
  .leer { padding: 8px; color: var(--secondary-text-color); }
  .kopf { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
  .titel { font-size: 1.25em; font-weight: 600; }
  .kz { font-size: 0.75em; font-weight: 600; border: 1px solid var(--divider-color); border-radius: 4px; padding: 1px 6px; margin-left: 4px; white-space: nowrap; }
  .unter, .dunkel { color: var(--secondary-text-color); }
  .klein { font-size: 0.85em; }
  .status { font-size: 0.85em; font-weight: 600; padding: 4px 10px; border-radius: 12px; white-space: nowrap; background: var(--secondary-background-color); }
  .s-ueber_plan { background: rgba(219, 68, 55, 0.15); color: var(--error-color, #db4437); }
  .s-unter_plan, .s-im_plan { background: rgba(67, 160, 71, 0.15); color: var(--success-color, #43a047); }
  .block { display: flex; flex-direction: column; gap: 4px; }
  .info { line-height: 1.4; margin-top: -4px; }
  .ueberschrift { font-weight: 600; margin-bottom: 2px; }
  .zeile { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
  .zeile span:last-child { text-align: right; }
  .summe { font-weight: 600; border-top: 1px solid var(--divider-color); padding-top: 4px; margin-top: 2px; }
  .balken { height: 10px; border-radius: 5px; background: var(--secondary-background-color); overflow: hidden; }
  .fuellung { height: 100%; background: var(--primary-color); border-radius: 5px; }
  .kacheln { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .kachel { background: var(--secondary-background-color); border-radius: 10px; padding: 8px 10px; }
  .kachel .wert { font-size: 1.15em; font-weight: 600; white-space: nowrap; }
  .kachel .label { font-size: 0.8em; color: var(--secondary-text-color); }
  .rot, .kachel.rot .wert { color: var(--error-color, #db4437); }
  .gruen, .kachel.gruen .wert { color: var(--success-color, #43a047); }
  .hinweis { margin-top: 4px; padding: 8px 10px; border-radius: 8px; background: var(--secondary-background-color); font-size: 0.9em; line-height: 1.35; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 2px 0 6px; }
  .chip { font: inherit; font-size: 0.8em; border: 1px solid var(--divider-color); background: none; color: var(--primary-text-color); border-radius: 14px; padding: 3px 10px; cursor: pointer; display: flex; flex-direction: column; align-items: center; line-height: 1.2; }
  .chip small { color: var(--secondary-text-color); font-size: 0.85em; }
  .chip.aktiv { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .chip.aktiv small { color: inherit; opacity: 0.85; }
  .chip:disabled { opacity: 0.4; cursor: default; }
  .diagramm svg { width: 100%; height: auto; display: block; }
  .gitter { stroke: var(--divider-color); stroke-width: 1; }
  .achse { fill: var(--secondary-text-color); font-size: 11px; }
  .achse.klein { font-size: 10px; }
  .soll { fill: none; stroke: var(--secondary-text-color); stroke-width: 2; stroke-dasharray: 5 4; }
  .ist { fill: none; stroke: var(--primary-color); stroke-width: 3; stroke-linejoin: round; }
  .prognose { fill: none; stroke-width: 2.5; stroke-dasharray: 3 4; }
  .prognose.rot { stroke: var(--error-color, #db4437); }
  .prognose.gruen { stroke: var(--success-color, #43a047); }
  .grenze { stroke: var(--warning-color, #ffa600); stroke-width: 1.5; stroke-dasharray: 8 4; }
  .frei { fill: var(--warning-color, #ffa600); opacity: 0.12; }
  .aenderung { stroke: var(--secondary-text-color); stroke-width: 1; stroke-dasharray: 2 3; }
  .heute { stroke: var(--primary-text-color); stroke-width: 1; opacity: 0.35; }
  .punkt { fill: var(--primary-color); stroke: var(--card-background-color, #fff); stroke-width: 2; }
  .punkt-soll { fill: var(--secondary-text-color); stroke: var(--card-background-color, #fff); stroke-width: 2; }
  .legende { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 0.8em; color: var(--secondary-text-color); margin-top: -6px; }
  .legende i { display: inline-block; width: 18px; height: 0; border-top: 3px solid; vertical-align: middle; margin-right: 5px; }
  .l-soll { border-color: var(--secondary-text-color) !important; border-top-style: dashed !important; border-top-width: 2px !important; }
  .l-ist { border-color: var(--primary-color) !important; }
  .l-prognose { border-top-style: dotted !important; }
  .l-prognose.rot { border-color: var(--error-color, #db4437) !important; }
  .l-prognose.gruen { border-color: var(--success-color, #43a047) !important; }
  .l-grenze { border-color: var(--warning-color, #ffa600) !important; border-top-style: dashed !important; border-top-width: 2px !important; }
  .zeitleiste { display: flex; flex-direction: column; gap: 8px; margin-top: 2px; }
  .ereignis { display: grid; grid-template-columns: 14px 1fr; gap: 8px; align-items: start; }
  .punkt-zeit { width: 10px; height: 10px; border-radius: 50%; background: var(--primary-color); margin-top: 5px; }
  .ereignis.ende .punkt-zeit { background: var(--secondary-text-color); }
  .ereignis.angebot .punkt-zeit { background: none; border: 2px dashed var(--warning-color, #ffa600); width: 6px; height: 6px; }
  .marke { font-size: 0.75em; border: 1px solid var(--warning-color, #ffa600); color: var(--warning-color, #ffa600); border-radius: 8px; padding: 0 6px; }
  .angebot-karte { border: 1px solid var(--divider-color); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
  .angebot-karte table { width: 100%; border-collapse: collapse; font-size: 0.85em; }
  .angebot-karte th { text-align: right; font-weight: 600; color: var(--secondary-text-color); }
  .angebot-karte td { text-align: right; padding: 1px 0; }
  .angebot-karte td:first-child { text-align: left; }
  @media (max-width: 420px) { .kachel .wert { font-size: 1em; } }
</style>`;

if (!customElements.get(KARTE)) {
  customElements.define(KARTE, PebsLeasingrechnerKarte);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: KARTE,
    name: "peBs Leasingrechner",
    description: "Restlaufzeit, erlaubter Kilometerstand, Prognose, Kosten und Angebote eines Leasingvertrags.",
    preview: false,
    documentationURL: "https://github.com/bryce2071/pebs_leasingrechner_brutal",
  });
  console.info(`%c peBs Leasingrechner %c ${KARTE_VERSION} `, "background:#1976d2;color:#fff;border-radius:3px 0 0 3px", "background:#555;color:#fff;border-radius:0 3px 3px 0");
}
