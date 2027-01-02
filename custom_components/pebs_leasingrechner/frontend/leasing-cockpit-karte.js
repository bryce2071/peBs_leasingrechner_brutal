/*
 * peBs Leasing-Cockpit – die ausführliche Karte zum peBs Leasingrechner.
 * Tabs: Übersicht · Kilometer · Prognose · Kosten · Vertrag · Historie (Liste: Erstvertrag + jede Änderung als eigene Zeile).
 *
 *   type: custom:pebs-leasing-cockpit
 *   entity: sensor.leasing_muster_ev_status
 *   tab: uebersicht      (optional: Start-Tab – uebersicht, kilometer, prognose, kosten, vertrag, historie)
 *   alles: false         (optional: true = alle Bereiche untereinander statt Tabs)
 *   titel: Leasing       (optional)
 */

const KARTE = "pebs-leasing-cockpit";
const KARTE_VERSION = "1.10.2";
const TYP = "pebs_leasingrechner";
const HERKUNFT = "peBs Leasingrechner";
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

// ------------------------------------------------------------------ Position halten (gleich in allen peBs-Karten)
// Was man antippt, bleibt beim Neuzeichnen der Karte genau an seiner Stelle auf dem Bildschirm – auch wenn sie kurz
// nachlädt (solange hält die Karte ihre Höhe). Verschwindet es (z. B. ein erledigter Eintrag), rückt das Nächste an
// seine Stelle. Zeichnet die Karte ohne Tippen neu (neue Daten), bleibt stehen, was oben im Bild ist. Rollt man selbst
// (Wischen, Mausrad, Tasten), tippt man außerhalb der Karte oder ändert sich die Größe des Bildes (Tastatur auf dem
// Handy), hält der Baustein nichts mehr fest; Elemente in einem Fenster über der Seite hält er nie. Von selbst rollt
// eine Karte nie mehr ganz nach oben: PebsPosition.zeigen(el) bringt Aufgeklapptes nur so weit ins Bild, dass sein
// Anfang zu sehen ist ({ ganz: true }: das ganze Element, wenn es passt); nur Sprünge aus einer anderen Karte dürfen
// mit { oben: true } an den oberen Rand. Erkannt werden Elemente am Merkmal (data-…, id, name, for, href; sonst Tag und
// Klassen) und ihrer Nummer darunter – so übersteht der Halt das Neuzeichnen (innerHTML).
// „Weitere zeigen“ (Attribut data-pebs-weiter am Knopf, bei Umschaltern nur im zugeklappten Zustand): gehalten wird,
// was über dem Knopf steht, nicht der Knopf oder das Nächste – neue Zeilen wachsen nach unten, die Ansicht bleibt stehen.
// Einbinden: PebsPosition.anbinden(this.shadowRoot) direkt nach attachShadow; mehrfaches Anbinden schadet nicht.
class PebsPosition {
  static anbinden(wurzel) {
    if (!wurzel || typeof MutationObserver === "undefined" || typeof wurzel.addEventListener !== "function") return null;
    let p = PebsPosition.gebunden.get(wurzel);
    if (!p) {
      try {
        p = new PebsPosition(wurzel);
      } catch (_e) {
        return null; // Tests ohne echtes DOM: ohne Halt
      }
      PebsPosition.gebunden.set(wurzel, p);
    }
    return p;
  }

  // Element ins Bild bringen, ohne zu springen: nur wenn sein Anfang nicht zu sehen ist, und nur so weit wie nötig.
  static zeigen(el, { oben = false, ganz = false, glatt = true } = {}) {
    if (!el?.isConnected || typeof el.getBoundingClientRect !== "function") return;
    for (const w of [el.shadowRoot, el.getRootNode?.()]) {
      const p = w && PebsPosition.gebunden.get(w);
      if (!p) continue;
      p.loslassen(); // die Karte will selbst dorthin – nichts mehr festhalten …
      p.frei = Date.now() + 1200; // … auch nicht beim gleich folgenden Neuzeichnen
    }
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return;
    const kopf = PebsPosition.kopf(el);
    const hoehe = window.innerHeight || document.documentElement.clientHeight || 0;
    let dy = 0;
    if (oben || r.top < kopf) dy = r.top - kopf - 8;
    else {
      // so viel vom Anfang soll zu sehen sein: ein Drittel des Bildes – mit ganz das ganze Element, wenn es passt
      const passt = ganz && r.height <= hoehe - kopf - 16;
      const anfang = passt ? r.height : Math.min(r.height, Math.max(80, (hoehe - kopf) * 0.33));
      if (r.top + anfang > hoehe) dy = Math.min(r.top + anfang - hoehe + 8, r.top - kopf - 8);
    }
    if (Math.abs(dy) >= 1) PebsPosition.rollen(el, dy, glatt);
  }

  // Unterkante der Kopfleiste von Home Assistant (Titel und Tabs) – darunter beginnt das Sichtbare
  static kopf(start) {
    let n = start;
    for (let i = 0; i < 40 && n; i += 1) {
      const host = n.getRootNode?.()?.host;
      if (!host) break;
      if (host.localName === "hui-root") {
        const r = host.shadowRoot?.querySelector(".header")?.getBoundingClientRect();
        if (r) return r.height > 0 ? Math.max(0, r.bottom) : 0;
        break;
      }
      n = host;
    }
    try {
      const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height"));
      return Number.isFinite(h) && h > 0 ? h : 56;
    } catch (_e) {
      return 56;
    }
  }

  // Der Bereich, in dem die Karte rollt (in Home Assistant meist die ganze Seite)
  static rollbar(start) {
    for (let n = start; n;) {
      n = n.assignedSlot || n.parentElement || n.parentNode?.host || null;
      if (!n || n === document.body || n === document.documentElement) break;
      let oy = "";
      try {
        oy = getComputedStyle(n).overflowY;
      } catch (_e) {
        oy = "";
      }
      if (["auto", "scroll", "overlay"].includes(oy) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement || document.documentElement;
  }

  // Rollen; gibt den Bereich zurück und wie weit er sich (sofort) bewegt hat
  static rollen(start, dy, glatt = false) {
    const s = PebsPosition.rollbar(start);
    const vorher = s.scrollTop;
    let ruhig = false;
    try {
      ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_e) {
      ruhig = false;
    }
    try {
      s.scrollBy({ top: dy, behavior: glatt && !ruhig ? "smooth" : "instant" });
    } catch (_e) {
      s.scrollTop += dy;
    }
    return { s, bewegt: s.scrollTop - vorher };
  }

  // Merkmal eines Elements, das das Neuzeichnen übersteht (leer: keins)
  static merkmal(el) {
    if (!el || el.nodeType !== 1 || !el.attributes) return "";
    const teile = [];
    for (const a of el.attributes) {
      const stark = (a.name.startsWith("data-") && !a.name.startsWith("data-pebs")) ||
        ["id", "name", "for", "href"].includes(a.name);
      if (stark && a.value.length <= 300) teile.push(`[${a.name}="${window.CSS.escape(a.value)}"]`);
    }
    if (teile.length) return el.localName + teile.join("");
    const klassen = [...(el.classList || [])].filter((k) => !/^(auf|zu|offen|aktiv|an|aus|busy|laeuft|neu|gewaehlt|markiert)$/.test(k));
    return klassen.length ? el.localName + klassen.map((k) => `.${window.CSS.escape(k)}`).join("") : "";
  }

  static global() {
    if (PebsPosition.angemeldet) return;
    PebsPosition.angemeldet = true;
    const nutzer = () => {
      const t = Date.now();
      for (const p of PebsPosition.alle) {
        if (!p.wurzel.host?.isConnected) PebsPosition.alle.delete(p); // kommt beim nächsten Tippen wieder dazu
        p.bewegt = t;
        p.loslassen();
      }
    };
    let startY = null;
    window.addEventListener("wheel", nutzer, { passive: true, capture: true });
    window.addEventListener("touchstart", (ev) => { startY = ev.touches?.[0]?.clientY ?? null; }, { passive: true, capture: true });
    window.addEventListener("touchmove", (ev) => {
      const y = ev.touches?.[0]?.clientY;
      if (startY === null || y === undefined || Math.abs(y - startY) > 10) nutzer(); // kleines Zittern beim Tippen zählt nicht
    }, { passive: true, capture: true });
    window.addEventListener("keydown", (ev) => {
      const t = ev.composedPath?.()[0];
      if (t && (t.isContentEditable || ["input", "textarea", "select"].includes(t.localName))) return;
      if (["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End", " "].includes(ev.key)) nutzer();
    }, true);
    // Ein Tipp außerhalb einer Karte (auch auf die Bildlaufleiste) beendet ihren Halt
    window.addEventListener("pointerdown", (ev) => {
      const pfad = ev.composedPath?.() || [];
      for (const p of PebsPosition.alle) if (!pfad.includes(p.wurzel)) p.loslassen();
    }, { passive: true, capture: true });
    // Tastatur auf dem Handy, Drehen, anderes Fenster: das Bild ändert sich – der Browser rollt dann selbst
    window.addEventListener("resize", nutzer, { passive: true });
    window.visualViewport?.addEventListener("resize", nutzer, { passive: true });
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.halt = null; // nach dem Tippen: { kette, seit, ende, max, hoehe }
    this.oben = null; // ohne Tippen: was oben im Bild ist
    this.bewegt = 0;
    this.gerollt = 0;
    this.min = null;
    this.box = null;
    this.uhr = null;
    this.bild = 0;
    this.frei = 0; // bis dahin hält der Baustein nichts fest (die Karte rollt selbst, zeigen)
    const merken = (ev) => this.tippen(ev);
    wurzel.addEventListener("pointerdown", merken, true);
    wurzel.addEventListener("click", merken, true);
    wurzel.addEventListener("change", merken, true);
    wurzel.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") merken(ev); }, true);
    PebsPosition.global();
    this.zeichnenAbfangen();
    this.beob = new MutationObserver(() => this.neu());
    this.beob.observe(wurzel, { childList: true, subtree: true });
  }

  // Zeichnet die Karte alles neu (wurzel.innerHTML = …), ist die neue ha-card einen Moment lang leer. Der Browser
  // rollte dann ganz nach oben. Deshalb vorher die Höhe festhalten; neu() gibt sie wieder frei.
  zeichnenAbfangen() {
    const art = typeof ShadowRoot === "undefined" ? null : Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "innerHTML")
      || Object.getOwnPropertyDescriptor(window.Element?.prototype || {}, "innerHTML");
    if (!art?.set || !(this.wurzel instanceof ShadowRoot)) return;
    const p = this;
    Object.defineProperty(this.wurzel, "innerHTML", {
      configurable: true,
      get() { return art.get.call(this); },
      set(html) {
        const host = this.host;
        if (!p.min && host?.isConnected && host.style) {
          const h = host.getBoundingClientRect().height;
          if (h && PebsPosition.rollbar(host).scrollTop >= 1) {
            p.min = { alt: host.style.minHeight };
            host.style.minHeight = `${Math.round(h)}px`;
          }
        }
        art.set.call(this, html);
      },
    });
  }

  // Die neue ha-card, solange sie ihren Inhalt noch nicht zeigt (Lit zeichnet erst im nächsten Schritt)
  unfertig() {
    const k = this.wurzel.querySelector("ha-card");
    return k?.shadowRoot && !k.shadowRoot.querySelector("slot") ? k : null;
  }

  tippen(ev) {
    const jetzt = Date.now();
    if (ev.type !== "pointerdown" && this.halt && jetzt - this.halt.seit < 800) return; // schon gemerkt
    const host = this.wurzel.host;
    if (!host?.isConnected) return;
    const pfad = ev.composedPath?.() || [];
    const ziel = pfad.find((n) => n?.nodeType === 1 && n.getRootNode?.() === this.wurzel);
    const kette = [];
    for (let el = ziel; el && kette.length < 8; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) kette.push(k);
    }
    // Eindeutige Merkmale (data-…, id) zuerst: Klassen allein treffen nach dem Aufklappen leicht die nächste Zeile
    kette.sort((a, b) => b.sel.includes("[") - a.sel.includes("["));
    const oben = this.obenFinden();
    if (oben) kette.push(oben); // zur Not: was oben im Bild ist
    const weiter = pfad.find((n) => n?.nodeType === 1 && n.hasAttribute?.("data-pebs-weiter"));
    const fest = weiter ? this.darueber(weiter) : null;
    if (fest) kette.splice(0, kette.length, fest);
    if (!kette.length) return;
    PebsPosition.alle.add(this);
    this.anschliessen();
    this.mindestEnde();
    this.halt = { kette, seit: jetzt, ende: jetzt + PebsPosition.FENSTER, max: jetzt + PebsPosition.MAX,
      hoehe: host.getBoundingClientRect().height || 0 };
    this.wecker();
  }

  // Was über einem Knopf „Weitere zeigen“ steht (am Knopf hochsteigen, bis davor etwas mit Merkmal kommt)
  darueber(knopf) {
    for (let n = knopf; n && n.getRootNode?.() === this.wurzel; n = n.parentElement) {
      const oben = n.getBoundingClientRect().top;
      for (let v = n.previousElementSibling; v; v = v.previousElementSibling) {
        const k = v.getBoundingClientRect().bottom <= oben + 1 ? this.eintrag(v) : null;
        if (k) return { ...k, danach: null, davor: null };
      }
    }
    return null;
  }

  eintrag(el) {
    const sel = PebsPosition.merkmal(el);
    if (!sel) return null;
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return null;
    return { sel, nr: this.nummer(el, sel), top: r.top, danach: this.nachbar(el, "nextElementSibling"),
      davor: this.nachbar(el, "previousElementSibling") };
  }

  nachbar(el, richtung) {
    let n = el[richtung];
    for (let i = 0; n && i < 6; i += 1, n = n[richtung]) {
      const sel = PebsPosition.merkmal(n);
      const r = n.getBoundingClientRect();
      if (sel && (r.height || r.width)) return { sel, nr: this.nummer(n, sel), top: r.top };
    }
    return null;
  }

  nummer(el, sel) {
    try {
      return Math.max(0, [...this.wurzel.querySelectorAll(sel)].indexOf(el));
    } catch (_e) {
      return 0;
    }
  }

  finden(sel, nr) {
    try {
      return this.wurzel.querySelectorAll(sel)[nr] || null;
    } catch (_e) {
      return null;
    }
  }

  // Nach dem Neuzeichnen (MutationObserver – noch vor dem nächsten Bild)
  neu(versuch = 0) {
    const jetzt = Date.now();
    if (this.halt && jetzt > this.halt.ende) this.loslassen(false);
    const host = this.wurzel.host;
    if (!host?.isConnected) {
      this.mindestEnde();
      return;
    }
    const karte = versuch < 5 ? this.unfertig() : null;
    if (karte) { // erst messen, wenn die ha-card fertig ist – noch vor dem nächsten Bild, notfalls im nächsten
      const weiter = () => this.neu(versuch + 1);
      if (versuch < 4) Promise.resolve(karte.updateComplete).then(weiter, weiter);
      else requestAnimationFrame(weiter);
      return;
    }
    PebsPosition.alle.add(this);
    this.anschliessen(); // ab jetzt merkt sich der Baustein beim Rollen, was oben im Bild ist
    if (jetzt < this.frei) {
      // die Karte rollt gerade selbst (zeigen) – nichts festhalten
    } else if (this.halt) {
      this.halt.ende = Math.min(this.halt.max, Math.max(this.halt.ende, jetzt + PebsPosition.NACHLAUF));
      this.mindestHalten(); // erst die Höhe halten, dann messen – sonst rollt der Browser schon nach oben
      if (this.halten(this.halt.kette, true)) this.mindestEnde();
      this.wecker();
    } else if (this.oben && jetzt - this.bewegt > 400 && jetzt - this.gerollt > 200) {
      this.halten([this.oben], false); // nicht, während die Seite noch rollt (Schwung nach dem Wischen)
    }
    if (!this.halt) this.mindestEnde();
    this.oben = this.obenFinden();
  }

  halten(kette, tipp) {
    for (const k of kette) {
      let el = this.finden(k.sel, k.nr);
      let soll = k.top;
      if (!el && k.danach) el = this.finden(k.danach.sel, k.danach.nr); // das Nächste rückt an die Stelle
      if (!el && k.davor) {
        el = this.finden(k.davor.sel, k.davor.nr);
        soll = k.davor.top;
      }
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (!r.height && !r.width) continue;
      const dy = r.top - soll;
      if (Math.abs(dy) < 1) return true;
      const { s, bewegt } = PebsPosition.rollen(this.wurzel.host, dy, false);
      if (Math.abs(bewegt) >= 1 && Math.abs(el.getBoundingClientRect().top - r.top) < 0.5) {
        // bleibt beim Rollen stehen (z. B. in einem Fenster über der Seite): zurück, das Nächste versuchen
        try {
          s.scrollBy({ top: -bewegt, behavior: "instant" });
        } catch (_e) {
          s.scrollTop -= bewegt;
        }
        continue;
      }
      return true;
    }
    return !tipp;
  }

  // Was oben im Bild ist (nur wenn die Karte oben aus dem Bild ragt)
  obenFinden() {
    const host = this.wurzel.host;
    if (!host?.isConnected || typeof this.wurzel.elementFromPoint !== "function") return null;
    const kopf = PebsPosition.kopf(host);
    const h = host.getBoundingClientRect();
    if (h.top >= kopf || h.bottom <= kopf + 20) return null;
    const x = Math.min(Math.max(h.left + h.width / 2, 1), (window.innerWidth || 1) - 1);
    let el = this.wurzel.elementFromPoint(x, kopf + 12);
    for (; el && el.getRootNode?.() === this.wurzel; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) return k;
    }
    return null;
  }

  anschliessen() {
    const s = PebsPosition.rollbar(this.wurzel.host);
    if (s === this.box) return;
    const auf = s === document.scrollingElement || s === document.documentElement ? window : s;
    if (this.box) (this.box === document.scrollingElement || this.box === document.documentElement ? window : this.box)
      .removeEventListener("scroll", this.beimRollen);
    this.beimRollen = this.beimRollen || (() => {
      this.gerollt = Date.now();
      if (this.bild) return;
      this.bild = requestAnimationFrame(() => {
        this.bild = 0;
        if (!this.halt) this.oben = this.obenFinden();
      });
    });
    auf.addEventListener("scroll", this.beimRollen, { passive: true });
    this.box = s;
  }

  mindestHalten() {
    const host = this.wurzel.host;
    if (this.min || !host?.style || !this.halt?.hoehe) return;
    this.min = { alt: host.style.minHeight };
    host.style.minHeight = `${Math.round(this.halt.hoehe)}px`;
  }

  mindestEnde() {
    const host = this.wurzel.host;
    if (!this.min) return;
    if (host?.style) host.style.minHeight = this.min.alt;
    this.min = null;
  }

  wecker() {
    clearTimeout(this.uhr);
    const h = this.halt;
    if (!h) return;
    this.uhr = setTimeout(() => {
      if (this.halt === h && Date.now() >= h.ende) this.loslassen();
      else if (this.halt === h) this.wecker();
    }, Math.max(50, h.ende - Date.now() + 20));
  }

  loslassen(freigeben = true) {
    this.halt = null;
    clearTimeout(this.uhr);
    if (freigeben) this.mindestEnde();
  }
}
PebsPosition.gebunden = new WeakMap();
PebsPosition.alle = new Set();
PebsPosition.angemeldet = false;
PebsPosition.FENSTER = 2500; // so lange nach dem Tippen hält der Baustein fest …
PebsPosition.NACHLAUF = 1500; // … und nach jedem Neuzeichnen noch so lange (die Antwort des Diensts kommt später) …
PebsPosition.MAX = 10000; // … höchstens aber so lange

// ------------------------------------------------------------------ ✕ zum Leeren (gleich in allen peBs-Karten)
// Jedes Eingabe- und Suchfeld (Text, Zahl, Suche, E-Mail, Telefon, Passwort, mehrzeilig) zeigt rechts ein ✕, sobald etwas
// drinsteht: in Suchfeldern immer, in den anderen Feldern, solange man darin schreibt (am Rechner auch beim Darüberfahren).
// Ein Tipp aufs ✕ leert das Feld und meldet das der Karte wie getippt: „input“ sofort, „change“ beim Verlassen des Felds –
// oder sofort, wenn das Feld nicht ausgewählt war. Ein Suchfeld, das nicht ausgewählt war, wird dabei nicht ausgewählt
// (am Handy geht keine Tastatur auf). Strg+Z direkt danach holt den Text zurück. Am Aufbau der Karte ändert sich nichts:
// Das ✕ ist ein Hintergrundbild im Feld, ein Tipp in seinen Bereich wird abgefangen. Ohne ✕ bleiben Datum und Uhrzeit,
// schreibgeschützte Felder und Felder mit data-pebs-x="aus" (z. B. mit eigenem Knopf zum Leeren).
// Einbinden: PebsLeeren.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
class PebsLeeren {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let l = PebsLeeren.gebunden.get(wurzel);
    if (!l) {
      l = new PebsLeeren(wurzel);
      PebsLeeren.gebunden.set(wurzel, l);
    }
    return l;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.treffer = null;
    this.ueber = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsLeeren.stil());
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), blatt];
    } catch (e) {
      return; // ältere Browser oder Tests ohne echtes DOM: ohne ✕
    }
    if (typeof wurzel.addEventListener !== "function") return;
    this.markieren(wurzel);
    if (typeof MutationObserver !== "undefined") {
      new MutationObserver((liste) => {
        for (const m of liste) for (const n of m.addedNodes) if (n.nodeType === 1) this.markieren(n);
      }).observe(wurzel, { childList: true, subtree: true });
    }
    const an = (art, f) => wurzel.addEventListener(art, f, true);
    an("pointerdown", (e) => this.runter(e));
    an("mousedown", (e) => {
      // Ohne frisches pointerdown hier prüfen: Am Handy schluckt der Griff zum Vergrößern niedriger Textfelder (unten rechts,
      // für Finger größer) die Berührung, nur mousedown und click kommen an (seit 28.12.2026).
      const t = this.treffer;
      if (!t || t.el !== e.target || Date.now() - t.zeit > 2500) this.runter(e);
      if (this.treffer && this.treffer.el === e.target) e.preventDefault(); // Fokus und Einfügemarke bleiben, wo sie sind
    });
    an("click", (e) => this.klick(e));
    an("pointerover", (e) => {
      if (e.pointerType === "mouse") this.breite(e.target);
    });
    an("pointermove", (e) => this.zeiger(e));
    an("pointerout", (e) => {
      if (e.target === this.ueber) this.zeiger(null);
    });
    an("focusin", (e) => this.breite(e.target));
    an("focusout", (e) => this.verlassen(e.target));
    an("input", (e) => {
      if (e.isTrusted && e.target) delete e.target._pebsLeerAlt; // danach selbst getippt: Strg+Z wie gewohnt
      if (e.target && e.target.localName === "textarea") this.breite(e.target); // Rollbalken kann dazukommen
    });
    an("change", (e) => {
      if (e.target) delete e.target._pebsLeerOffen;
    });
    an("keydown", (e) => this.taste(e));
  }

  static feld(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.localName === "textarea") return true;
    return el.localName === "input" && PebsLeeren.TYPEN.includes(el.type);
  }

  static suche(el) {
    if (el.type === "search" || el.getAttribute("role") === "searchbox") return true;
    const d = el.dataset ? Object.values(el.dataset) : [];
    const text = [el.name, el.getAttribute("class"), el.getAttribute("aria-label"), el.getAttribute("placeholder"), ...d].join(" ");
    return /such|search|filter/i.test(text);
  }

  // Felder kennzeichnen; ohne Platzhalter bekommen sie einen leeren, damit :placeholder-shown „leer“ anzeigt
  markieren(knoten) {
    const liste = PebsLeeren.feld(knoten) ? [knoten] : knoten.querySelectorAll ? knoten.querySelectorAll("input, textarea") : [];
    for (const el of liste) {
      if (!PebsLeeren.feld(el) || el.hasAttribute("data-pebs-x")) continue;
      const suche = PebsLeeren.suche(el);
      el.setAttribute("data-pebs-x", suche ? "suche" : "");
      if (!(el.getAttribute("placeholder") || "").trim()) el.setAttribute("placeholder", " ");
      if (suche && el.isConnected) this.breite(el);
    }
  }

  aktiv(el) {
    const a = el && el.getAttribute("data-pebs-x");
    return a !== null && a !== undefined && a !== "aus";
  }

  // Schmale Felder bekommen ein kleineres ✕; in mehrzeiligen Feldern rückt es links neben den Rollbalken
  breite(el) {
    if (!PebsLeeren.feld(el) || !this.aktiv(el)) return;
    if (el.localName === "textarea") {
      const st = getComputedStyle(el);
      const rb = el.offsetWidth - el.clientWidth - (parseFloat(st.borderLeftWidth) || 0) - (parseFloat(st.borderRightWidth) || 0);
      const neu = rb > 0 ? `${rb}px` : "";
      if (el.style.getPropertyValue("--pebs-x-rb") !== neu) {
        if (neu) el.style.setProperty("--pebs-x-rb", neu);
        else el.style.removeProperty("--pebs-x-rb");
      }
      return;
    }
    const w = el.offsetWidth;
    if (w) el.toggleAttribute("data-pebs-x-eng", w < 110);
  }

  leer(el) {
    try {
      return el.matches(":placeholder-shown");
    } catch (e) {
      return !el.value;
    }
  }

  // Ist das ✕ gerade zu sehen?
  sichtbar(el, e) {
    if (!this.aktiv(el) || el.readOnly || el.disabled || this.leer(el)) return false;
    if (el.getAttribute("data-pebs-x") === "suche" || this.wurzel.activeElement === el) return true;
    if (!e || e.pointerType !== "mouse") return false;
    try {
      return matchMedia("(any-hover: hover)").matches;
    } catch (x) {
      return true;
    }
  }

  // Liegt der Zeiger auf dem ✕? Rechts im Feld, bei mehrzeiligen Feldern oben rechts
  imX(el, e) {
    const r = el.getBoundingClientRect();
    if (!r.width) return false;
    const st = getComputedStyle(el);
    const rechts = el.localName === "textarea" // mehrzeilig: links vom Rollbalken
      ? r.left + (parseFloat(st.borderLeftWidth) || 0) + el.clientWidth
      : r.right - (parseFloat(st.borderRightWidth) || 0);
    const breite = el.hasAttribute("data-pebs-x-eng") ? 26 : 34;
    if (e.clientX < rechts - breite || e.clientX > rechts + 1) return false;
    if (el.localName === "textarea") return e.clientY <= r.top + (parseFloat(st.borderTopWidth) || 0) + 34;
    return true;
  }

  runter(e) {
    this.treffer = null;
    const el = e.target;
    if (e.button || !PebsLeeren.feld(el) || !this.sichtbar(el, e) || !this.imX(el, e)) return;
    this.treffer = { el, fokus: this.wurzel.activeElement === el, zeit: Date.now() };
  }

  klick(e) {
    const t = this.treffer;
    this.treffer = null;
    if (!t || t.el !== e.target || e.button || Date.now() - t.zeit > 2500 || !this.imX(t.el, e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.leeren(t.el, t.fokus);
  }

  leeren(el, fokus) {
    el._pebsLeerAlt = el.value;
    el.value = "";
    this.melden(el, fokus);
    if (fokus && !el.isConnected) this.wiederfinden(el); // die Karte hat das Feld neu gezeichnet: dort weiterschreiben
  }

  // input sofort; change beim Verlassen des Felds wie beim Tippen – oder sofort, wenn es nicht ausgewählt ist
  melden(el, fokus) {
    let ereignis;
    try {
      ereignis = new InputEvent("input", { bubbles: true, composed: true, inputType: "deleteContentBackward" });
    } catch (x) {
      ereignis = new Event("input", { bubbles: true, composed: true });
    }
    el.dispatchEvent(ereignis);
    if (fokus && el.isConnected && this.wurzel.activeElement === el) el._pebsLeerOffen = true;
    else el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  verlassen(el) {
    if (!el || !el._pebsLeerOffen) return;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  wiederfinden(alt) {
    const merkmal = (el) => [el.localName, el.type, el.name, el.getAttribute("class"),
      ...[...el.attributes].filter((a) => a.name.startsWith("data-") && !a.name.startsWith("data-pebs-x")).map((a) => `${a.name}=${a.value}`)].join("|");
    const m = merkmal(alt);
    const gleich = [...this.wurzel.querySelectorAll("input, textarea")].filter((el) => merkmal(el) === m);
    if (gleich.length === 1) {
      try {
        gleich[0].focus({ preventScroll: true });
      } catch (x) {
        /* nichts */
      }
    }
  }

  // Strg+Z gleich nach dem Leeren holt den Text zurück
  taste(e) {
    const el = e.target;
    if (!el || el._pebsLeerAlt === undefined || el.value !== "") return;
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || String(e.key).toLowerCase() !== "z") return;
    e.preventDefault();
    const alt = el._pebsLeerAlt;
    delete el._pebsLeerAlt;
    el.value = alt;
    const offen = el._pebsLeerOffen;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    if (!offen) el.dispatchEvent(new Event("change", { bubbles: true })); // war das Leeren schon gemeldet, auch das Zurückholen
  }

  // Maus über dem ✕: Hand als Zeiger, ✕ dunkler
  zeiger(e) {
    const el = e && e.pointerType === "mouse" && PebsLeeren.feld(e.target) && this.sichtbar(e.target, e) && this.imX(e.target, e)
      ? e.target : null;
    if (el === this.ueber) return;
    if (this.ueber) this.ueber.removeAttribute("data-pebs-x-ueber");
    this.ueber = el;
    if (el) el.setAttribute("data-pebs-x-ueber", "");
  }

  static stil() {
    const bild = (deckung) => `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><circle cx='12' cy='12' r='10' fill='#7a7a7a' fill-opacity='${deckung}'/>`
      + "<path d='M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6' stroke='#fff' stroke-width='2.2' stroke-linecap='round'/></svg>")}")`;
    const v = '[data-pebs-x]:not([data-pebs-x="aus"]):not(:placeholder-shown):read-write';
    const zu = (z) => [`${v}:is(:focus, [data-pebs-x="suche"])${z}`];
    const ueber = (z) => [`${v}:hover${z}`];
    const regel = (sel, inhalt) => `${sel.join(", ")} { ${inhalt} }`;
    const an = `padding-right:30px !important; background-image:${bild(0.6)} !important; background-repeat:no-repeat !important;
      background-size:18px 18px !important; background-position:right 7px center !important; background-origin:padding-box !important;`;
    const eng = "padding-right:24px !important; background-size:15px 15px !important; background-position:right 5px center !important;";
    const oben = "background-position:right calc(7px + var(--pebs-x-rb, 0px)) top 7px !important;";
    const ohneDreher = "-webkit-appearance:none; appearance:none; margin:0;";
    return `
      ${regel(zu(""), an)}
      ${regel(zu("[data-pebs-x-eng]"), eng)}
      ${regel(zu("").map((s) => `textarea${s}`), oben)}
      ${regel(zu("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
      @media (any-hover: hover) {
        ${regel(ueber(""), an)}
        ${regel(ueber("[data-pebs-x-eng]"), eng)}
        ${regel(ueber("").map((s) => `textarea${s}`), oben)}
        ${regel(ueber("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
        ${v}[data-pebs-x-ueber] { cursor:pointer !important; background-image:${bild(0.9)} !important; }
      }
      textarea[data-pebs-x]:not([data-pebs-x="aus"]):read-write { padding-right:30px !important; }
      input[type="search"][data-pebs-x]:not([data-pebs-x="aus"])::-webkit-search-cancel-button { -webkit-appearance:none; appearance:none; display:none; }
    `;
  }
}
PebsLeeren.TYPEN = ["text", "search", "number", "email", "url", "tel", "password"];
PebsLeeren.gebunden = new WeakMap();
// ------------------------------------------------------------------ Ende „✕ zum Leeren“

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

// ------------------------------------------------------------------ Weitergeben (gleich in allen peBs-Karten)
// Unter jeder Einschätzung und jedem Eintrag – Befunden, Hinweisen, Empfehlungen, Fristen, Buchungen, Antworten von
// Claude … – stehen vier Knöpfe: „Kopieren“ legt Titel und Text in die Zwischenablage (auch ohne HTTPS). „Teilen“ schickt
// sie an eine App: in der Android-App von Home Assistant über die Android-Auswahl „Teilen mit …“ (ein intent:-Link, den
// die App an Android weiterreicht), im Browser mit HTTPS über die Teilen-Funktion des Systems, sonst wird kopiert.
// „Als Aufgabe“ öffnet das Formular „Neue Aufgabe“ von peBs Familienaufgaben vorausgefüllt über der Seite (ohne
// Familienaufgaben fehlt der Knopf). „Claude fragen“ schickt eine Frage samt Text des Eintrags an den peBs Assistenten
// (Dienst frage); dieselbe Claude-Aufgabe, die dort die Dokumente auswertet, beantwortet sie. Frage, Stand und Antwort
// stehen danach unter dem Eintrag (Websocket pebs_assistent/fragen) – die Antwort wieder mit Kopieren, Teilen, Als
// Aufgabe. Unter der letzten Antwort steht „Antworten“: Das Feld öffnet sich genau dort, die Antwort geht mit
// antwort_auf als weitere Frage zum selben Eintrag (Assistent ab 1.68.0). Mit erledigen = { domain, ziel, was } – nur
// bei Einträgen, die sich abhaken lassen, z. B. offenen Hinweisen – darf Claude den Eintrag abhaken, wenn die Frage
// sagt, dass er erledigt ist: Der Assistent ruft dann <domain>.eintrag_erledigt auf (ziel, auftrag, grund, antwort →
// ok, text, ziele); das Ergebnis steht unter der Antwort, mit „Rückgängig“ (Dienst auftrag, aktion erledigt_zurueck).
// Angelegte Aufgaben merkt sich peBs Familienaufgaben (ab 1.13.0, Feld „verweis“ = Schlüssel des Eintrags,
// Dienst verweise): Unter dem Eintrag steht dann auf jedem Gerät „Als Aufgabe angelegt: …“ mit Link, erledigte mit
// „erledigt“, gelöschte nicht mehr (bei älteren Fassungen nur auf dem Gerät, das sie angelegt hat).
// Karte: PebsWeitergeben.knoepfe(this, { id, titel, text, quelle, tags, aufgabe, notiz, kopieren, betreff, frist,
// geplant, fragen, dom }[, { klasse, kompakt }]) gibt die Leiste als HTML zurück – id = fester Schlüssel des Eintrags
// (sonst der Titel), quelle = Name der Integration, aufgabe = Titel der Aufgabe (sonst titel), notiz = Notiz der Aufgabe
// (sonst Titel, Text und Herkunft), kopieren = nur dieser Text beim Kopieren, frist bzw. geplant = Frist bzw. Termin der
// Aufgabe (JJJJ-MM-TT; vergangene Daten bleiben leer), fragen: false = ohne „Claude fragen“ (z. B. wo die Karte eigene
// Rückfragen hat), dom: true bzw. ein CSS-Selektor = den Text erst beim Tippen aus dem umgebenden Bereich lesen (was
// dort zu sehen ist, ohne Knöpfe und Eingabefelder) – für Abschnitte, deren Text sich schwer zusammensetzen lässt.
// Klicks und Eingaben fängt der Baustein selbst an this.shadowRoot ab, in der Erfassungsphase – so klappt ein
// umgebender Klick-Bereich nichts auf oder zu. PebsWeitergeben.text(...teile) setzt Zeilen ohne leere Teile zusammen.
class PebsWeitergeben {
  static knoepfe(karte, e, opt = {}) {
    if (!karte || !e || !(e.titel || e.text)) return "";
    const k = PebsWeitergeben.schluessel(e);
    PebsWeitergeben.ablegen(karte, k, e);
    PebsWeitergeben.binden(karte);
    if (!PebsWeitergeben.karten) PebsWeitergeben.karten = new Set();
    PebsWeitergeben.karten.add(karte);
    PebsWeitergeben.verweiseLaden(karte);
    const esc = PebsWeitergeben.esc;
    const knopf = (art, icon, text, hinweis) => `<button type="button" class="pebs-wg-knopf" data-pebs-wg="${art}" data-pebs-wg-k="${k}" title="${esc(hinweis)}"><ha-icon icon="${icon}"></ha-icon><span>${text}</span></button>`;
    const fragen = PebsWeitergeben.fragenDa(karte, e);
    if (fragen) PebsWeitergeben.fragenLaden(karte, e.quelle);
    const klassen = ["pebs-wg", opt.klasse || "", opt.kompakt ? "pebs-wg-kompakt" : ""].filter(Boolean).join(" ");
    return `<div class="${esc(klassen)}" data-pebs-wg-leiste="${k}">`
      + knopf("kopieren", "mdi:content-copy", "Kopieren", "Text in die Zwischenablage kopieren")
      + knopf("teilen", "mdi:share-variant", "Teilen", "An eine App senden, z. B. WhatsApp oder E-Mail")
      + (PebsWeitergeben.aufgabenDa(karte) ? knopf("aufgabe", "mdi:clipboard-plus-outline", "Als Aufgabe", "Als Aufgabe in peBs Familienaufgaben anlegen – das Formular öffnet sich vorausgefüllt") : "")
      + (fragen ? knopf("fragen", "mdi:chat-question-outline", "Claude fragen", "Frage zu diesem Eintrag an Claude – die Antwort erscheint hier") : "")
      + `<div class="pebs-wg-unten" data-pebs-wg-unten="${k}">${PebsWeitergeben.untenHtml(karte, k, e)}</div></div>`;
  }

  // Zeilen zusammensetzen: leere Teile fallen weg, Listen werden aufgelöst
  static text(...teile) {
    return teile.flat(3).map((t) => (t === null || t === undefined || t === false ? "" : String(t).trim())).filter(Boolean).join("\n");
  }

  static schluessel(e) {
    const s = `${e.quelle || ""}|${e.id || e.titel || e.text || ""}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `w${h.toString(36)}`;
  }

  static ablegen(karte, k, e) {
    if (!karte.__pebsWg) karte.__pebsWg = new Map();
    const m = karte.__pebsWg;
    m.delete(k);
    m.set(k, e);
    if (m.size > 800) [...m.keys()].slice(0, 400).forEach((alt) => m.delete(alt));
  }

  static binden(karte) {
    const w = karte.shadowRoot;
    if (!w || typeof w.addEventListener !== "function") return;
    if (!w.__pebsWgBlatt) {
      try {
        w.__pebsWgBlatt = new CSSStyleSheet();
        w.__pebsWgBlatt.replaceSync(PebsWeitergeben.STIL);
      } catch (x) {
        w.__pebsWgBlatt = "ohne"; // ältere Browser: ohne eigenen Stil
      }
    }
    // Setzt eine Karte ihre Stile später neu, den eigenen wieder dazunehmen
    if (w.__pebsWgBlatt !== "ohne" && Array.isArray(w.adoptedStyleSheets) && !w.adoptedStyleSheets.includes(w.__pebsWgBlatt)) {
      try {
        w.adoptedStyleSheets = [...w.adoptedStyleSheets, w.__pebsWgBlatt];
      } catch (x) {
        /* ohne eigenen Stil */
      }
    }
    if (w.__pebsWgAn) return;
    w.__pebsWgAn = true;
    w.addEventListener("click", (ev) => {
      const el = ev.target && ev.target.closest ? ev.target.closest("[data-pebs-wg]") : null;
      if (el) {
        ev.preventDefault();
        ev.stopPropagation();
        PebsWeitergeben.klick(karte, el);
      } else if (ev.target && ev.target.closest && ev.target.closest(".pebs-wg-form")) {
        ev.stopPropagation(); // Tipp ins Frage-Feld: nichts auf- oder zuklappen
      }
    }, true);
    // Eingaben im Frage-Feld merken (übersteht das Neuzeichnen der Karte) und nicht an die Karte weitergeben
    const eingabe = (ev) => {
      const el = ev.target;
      if (!el || !el.dataset || !el.dataset.pebsWgFeld) return;
      ev.stopPropagation();
      const f = karte.__pebsWgFrage;
      if (f) f[el.dataset.pebsWgFeld] = el.value;
      PebsWeitergeben.schreibmarke(karte, el);
    };
    w.addEventListener("input", eingabe, true);
    w.addEventListener("change", eingabe, true);
    w.addEventListener("keydown", (ev) => {
      if (ev.target && ev.target.dataset && ev.target.dataset.pebsWgFeld) ev.stopPropagation();
    }, true);
    ["focusin", "keyup", "pointerup"].forEach((art) => w.addEventListener(art, (ev) => PebsWeitergeben.schreibmarke(karte, ev.target), true));
    // Verlässt man das Frage-Feld selbst (es ist danach noch da), bleibt es beim Neuzeichnen unausgewählt
    w.addEventListener("focusout", (ev) => {
      const el = ev.target;
      if (!el || !el.dataset || el.dataset.pebsWgFeld !== "text") return;
      setTimeout(() => {
        const f = karte.__pebsWgFrage;
        if (f && el.isConnected && w.activeElement !== el) f.tippt = 0;
      }, 0);
    }, true);
    // Zeichnet die Karte neu, während im Frage-Feld getippt wird: Feld wieder auswählen, Schreibmarke an dieselbe Stelle
    if (!w.__pebsWgBeobachter && typeof MutationObserver === "function") {
      w.__pebsWgBeobachter = new MutationObserver(() => {
        const f = karte.__pebsWgFrage;
        if (!f || !f.tippt || Date.now() - f.tippt > 300000) return;
        const feld = w.querySelector(`[data-pebs-wg-unten="${f.k}"] textarea`);
        if (!feld || w.activeElement === feld || (w.activeElement && w.activeElement !== feld)) return;
        const pos = Math.min(typeof f.pos === "number" ? f.pos : feld.value.length, feld.value.length);
        try {
          feld.focus({ preventScroll: true }); // löst „focusin“ aus und würde die Stelle überschreiben – daher vorher gemerkt
          feld.setSelectionRange(pos, pos);
          f.pos = pos;
        } catch (x) {
          /* Feld nicht auswählbar */
        }
      });
      w.__pebsWgBeobachter.observe(w, { childList: true, subtree: true });
    }
  }

  // Merkt, dass im Frage-Feld getippt wird, und wo die Schreibmarke steht
  static schreibmarke(karte, el) {
    if (!el || !el.dataset || el.dataset.pebsWgFeld !== "text") return;
    const f = karte.__pebsWgFrage;
    if (!f) return;
    f.tippt = Date.now();
    if (typeof el.selectionStart === "number") f.pos = el.selectionStart;
  }

  static async klick(karte, el) {
    const art = el.dataset.pebsWg;
    if (art === "oeffnen") {
      PebsWeitergeben.navigieren(el.getAttribute("href"));
      return;
    }
    if (el.disabled) return;
    const k = el.dataset.pebsWgK;
    const e = karte.__pebsWg && karte.__pebsWg.get(k);
    if (art === "frage-weg") {
      await PebsWeitergeben.frageWeg(karte, el);
      return;
    }
    if (art === "erledigt-zurueck") {
      await PebsWeitergeben.erledigtZurueck(karte, el);
      return;
    }
    if (!e) return;
    if (e.dom) {
      e.text = PebsWeitergeben.bereichText(el, e);
      if (e.text.startsWith(`${e.titel}\n`)) e.text = e.text.slice(e.titel.length + 1);
    }
    if (art === "kopieren") {
      const ok = await PebsWeitergeben.kopieren(PebsWeitergeben.kopierText(e));
      PebsWeitergeben.meldung(karte, el, ok ? "Kopiert" : "Kopieren ging nicht", ok);
    } else if (art === "teilen") {
      await PebsWeitergeben.teilen(karte, el, e);
    } else if (art === "aufgabe") {
      await PebsWeitergeben.alsAufgabe(karte, el, e, k);
    } else if (art === "fragen") {
      PebsWeitergeben.fragenFormular(karte, k);
    } else if (art === "antworten") {
      PebsWeitergeben.fragenFormular(karte, k, el.dataset.pebsWgQ || "");
    } else if (art === "fragen-zu") {
      karte.__pebsWgFrage = null;
      PebsWeitergeben.aktualisieren(karte, k);
    } else if (art === "senden") {
      await PebsWeitergeben.fragenSenden(karte, el, e, k);
    }
  }

  // Sichtbarer Text des Bereichs um die Leiste (ohne Knöpfe, Felder, Symbole und Erklärungen)
  static bereichText(el, e) {
    const leiste = el && el.closest ? el.closest("[data-pebs-wg-leiste]") : null;
    if (!leiste) return e.text || "";
    const wurzel = (typeof e.dom === "string" && leiste.closest(e.dom)) || leiste.parentElement;
    return PebsWeitergeben.domText(wurzel);
  }

  static domText(wurzel) {
    if (!wurzel) return "";
    const BLOCK = /^(DIV|P|LI|TR|H[1-6]|SECTION|TABLE|THEAD|TBODY|UL|OL|DL|DT|DD|DETAILS|SUMMARY|FIGURE|ARTICLE|HEADER|FOOTER|BLOCKQUOTE|PRE|HA-CARD)$/;
    const WEG = /^(BUTTON|SELECT|OPTION|INPUT|TEXTAREA|SCRIPT|STYLE|SVG|HA-ICON|DATALIST|TEMPLATE|CANVAS|IMG)$/;
    // Anzeigeart laut Stil: Ausgeblendetes fällt weg; Kästchen in der Zeile (Chips, Marken) bekommen Abstand
    const anzeige = (n) => {
      try {
        return typeof getComputedStyle === "function" && n.isConnected ? getComputedStyle(n).display || "" : "";
      } catch (_) {
        return "";
      }
    };
    let aus = "";
    const gehe = (n) => {
      if (n.nodeType === 3) {
        aus += n.nodeValue.replace(/\s+/g, " ");
        return;
      }
      if (n.nodeType !== 1) return;
      const t = String(n.tagName).toUpperCase();
      const kl = n.classList;
      if (WEG.test(t) || (kl && (kl.contains("pebs-wg") || kl.contains("pebs-hilfe") || kl.contains("pebs-mk-zettel")))) return;
      if (t === "BR") {
        aus += "\n";
        return;
      }
      const d = n === wurzel ? "" : anzeige(n);
      if (d === "none") return;
      const block = BLOCK.test(t);
      const kaestchen = !block && d !== "" && d !== "inline" && d !== "contents" && !/^table-/.test(d);
      if (block) aus += "\n";
      else if (kaestchen) aus += " ";
      if (t === "DETAILS" && !n.open) {
        const kopf = [...n.children].find((c) => String(c.tagName).toUpperCase() === "SUMMARY");
        if (kopf) gehe(kopf);
        aus += "\n";
        return;
      }
      n.childNodes.forEach(gehe);
      if (t === "TH") aus += ": ";
      else if (t === "TD") aus += "  ";
      if (block) aus += "\n";
      else if (kaestchen) aus += " ";
    };
    gehe(wurzel);
    return aus.split("\n").map((z) => z.replace(/[ \t]+/g, " ").trim()).filter(Boolean).join("\n");
  }

  static kopierText(e) {
    if (e.kopieren !== undefined && e.kopieren !== null) return String(e.kopieren);
    return [e.titel, e.text].map((x) => String(x || "").trim()).filter(Boolean).join("\n\n");
  }

  static teilText(e) {
    const teile = [e.titel, e.text].map((x) => String(x || "").trim()).filter(Boolean);
    if (e.quelle) teile.push(`– aus ${e.quelle} (Home Assistant)`);
    return teile.join("\n\n");
  }

  static kuerzen(t, n) {
    const x = String(t || "").trim();
    return x.length <= n ? x : `${x.slice(0, n - 1).trimEnd()}…`;
  }

  // Zwischenablage – ohne HTTPS (lokale Adresse, VPN) gibt es navigator.clipboard nicht, dann über ein Textfeld
  static async kopieren(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (x) {
      /* weiter mit dem alten Weg */
    }
    const feld = document.createElement("textarea");
    feld.value = text;
    feld.setAttribute("readonly", "");
    feld.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
    document.body.appendChild(feld);
    feld.select();
    try {
      feld.setSelectionRange(0, text.length);
    } catch (x) {
      /* nicht überall nötig */
    }
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (x) {
      ok = false;
    }
    feld.remove();
    return ok;
  }

  // Android-App von Home Assistant (WebView mit der Schnittstelle „externalApp“)
  static androidApp() {
    const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
    return !!window.externalApp || (/Android/i.test(ua) && /Home ?Assistant\//i.test(ua));
  }

  // Die WebView der Android-App kennt navigator.share nicht – dort öffnet ein intent:-Link die Auswahl „Teilen mit …“
  static async teilen(karte, el, e) {
    const titel = e.betreff || e.titel || "";
    const text = PebsWeitergeben.teilText(e);
    if (PebsWeitergeben.androidApp()) {
      const k = encodeURIComponent;
      window.location.href = `intent:#Intent;action=android.intent.action.SEND;type=text/plain;S.android.intent.extra.SUBJECT=${k(titel)};S.android.intent.extra.TEXT=${k(text)};end`;
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: titel, text });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return; // Auswahl geschlossen
      }
    }
    const ok = await PebsWeitergeben.kopieren(text);
    PebsWeitergeben.meldung(karte, el, ok ? "Kopiert – in der App einfügen" : "Teilen geht hier nicht", ok);
  }

  static aufgabenDa(karte) {
    const h = karte && karte._hass;
    return !!((h && h.services && h.services.familienaufgaben)
      || (typeof customElements !== "undefined" && customElements.get(PebsWeitergeben.FA_KARTE)));
  }

  // Sprunglink zur Aufgabe auf der Seite mit der Karte von peBs Familienaufgaben (Option „Link“ der Integration)
  static faLink(hass, id) {
    const st = (hass && hass.states) || {};
    let s = st["sensor.familienaufgaben"];
    if (!s) {
      const n = Object.keys(st).find((x) => x.startsWith("sensor.familienaufgaben") && "in_planung" in ((st[x] && st[x].attributes) || {}));
      s = n ? st[n] : null;
    }
    const basis = (s && s.attributes && s.attributes.link) || "/familienaufgaben";
    return `${basis}${basis.includes("?") ? "&" : "?"}aufgabe=${encodeURIComponent(id)}`;
  }

  // Formular von peBs Familienaufgaben vorausgefüllt über dieser Seite (ab Familienaufgaben 1.10.0); ältere Fassungen
  // legen nach Rückfrage direkt an. Abbrechen, Schließen oder die Zurück-Taste legen nichts an.
  static async alsAufgabe(karte, el, e, k) {
    const hass = karte._hass;
    const vorlage = {
      titel: PebsWeitergeben.kuerzen(String(e.aufgabe || e.titel || e.text || "").replace(/\s+/g, " "), 120),
      notiz: PebsWeitergeben.kuerzen(e.notiz || PebsWeitergeben.teilText(e), 5000),
      tags: Array.isArray(e.tags) ? e.tags : e.tags ? [e.tags] : [],
      quelle: e.quelle || "",
      verweis: k,
    };
    const tag = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || "")) ? String(x) : "");
    if (tag(e.frist)) vorlage.frist = tag(e.frist);
    if (tag(e.geplant)) vorlage.geplant = tag(e.geplant);
    const K = typeof customElements !== "undefined" ? customElements.get(PebsWeitergeben.FA_KARTE) : null;
    let r = null;
    el.disabled = true;
    try {
      if (K && typeof K.neueAufgabe === "function") {
        r = await K.neueAufgabe(hass, vorlage); // null = abgebrochen
      } else if (hass && hass.services && hass.services.familienaufgaben && hass.services.familienaufgaben.speichern) {
        // eslint-disable-next-line no-alert
        if (!confirm(`Aufgabe „${vorlage.titel}“ in peBs Familienaufgaben anlegen?`)) return;
        const aufgabe = { titel: vorlage.titel, notiz: vorlage.notiz, tags: vorlage.tags, verweis: k };
        if (vorlage.frist && vorlage.frist >= PebsWeitergeben.heute()) aufgabe.frist = vorlage.frist;
        if (vorlage.geplant && vorlage.geplant >= PebsWeitergeben.heute()) aufgabe.geplant = vorlage.geplant;
        const w = await hass.callWS({ type: "call_service", domain: "familienaufgaben", service: "speichern", service_data: { aufgabe }, return_response: true });
        const a = (w && w.response) || {};
        if (!a.ok || !a.aufgabe) throw new Error(a.fehler || "Speichern ging nicht.");
        r = { id: a.aufgabe.id, titel: a.aufgabe.titel };
        PebsWeitergeben.meldung(karte, el, "Aufgabe angelegt", true);
      } else {
        PebsWeitergeben.meldung(karte, el, "peBs Familienaufgaben fehlt", false);
      }
    } catch (err) {
      PebsWeitergeben.meldung(karte, el, `Ging nicht: ${(err && err.message) || err}`, false);
    } finally {
      el.disabled = false;
    }
    if (r && r.id) {
      const mitVerweis = !!(hass && hass.services && hass.services.familienaufgaben && hass.services.familienaufgaben.verweise);
      PebsWeitergeben.merken(k, { id: r.id, titel: r.titel || vorlage.titel, link: r.link || PebsWeitergeben.faLink(hass, r.id), verweis: mitVerweis });
      PebsWeitergeben.aktualisieren(karte, k);
      PebsWeitergeben.verweiseLaden(karte, true);
    }
  }

  static heute() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // Angelegte Aufgaben aus peBs Familienaufgaben (ab 1.13.0): Verweis → { id, titel, status, link } – für alle Karten
  // der Seite zusammen, höchstens einmal je Minute (sofort = nach dem Anlegen); ohne den Dienst bleibt es beim Gerät
  static async verweiseLaden(karte, sofort = false) {
    const hass = karte && karte._hass;
    if (!hass || !hass.services || !hass.services.familienaufgaben || !hass.services.familienaufgaben.verweise) return;
    if (typeof hass.callWS !== "function") return;
    const s = PebsWeitergeben.server || (PebsWeitergeben.server = { zeit: 0, laeuft: null, liste: null });
    if (s.laeuft) {
      if (!sofort) return;
      await s.laeuft;
    }
    if (!sofort && Date.now() - s.zeit < 60000) return;
    const start = Date.now();
    s.zeit = start;
    s.laeuft = (async () => {
      try {
        const w = await hass.callWS({ type: "call_service", domain: "familienaufgaben", service: "verweise", service_data: {}, return_response: true });
        const v = w && w.response && w.response.verweise;
        if (v && typeof v === "object") {
          s.liste = v;
          s.stand = start;
        }
      } catch (x) {
        /* ohne Liste: nur, was dieses Gerät sich gemerkt hat */
      }
    })();
    await s.laeuft;
    s.laeuft = null;
    for (const kk of [...(PebsWeitergeben.karten || [])]) {
      if (!kk.isConnected) PebsWeitergeben.karten.delete(kk);
      else if (kk.shadowRoot && typeof kk.shadowRoot.querySelectorAll === "function") {
        kk.shadowRoot.querySelectorAll("[data-pebs-wg-unten]").forEach((u) => PebsWeitergeben.angelegtZeigen(kk, u.dataset.pebsWgUnten));
      }
    }
  }

  // Aufgabe zu einem Eintrag: aus peBs Familienaufgaben (jedes Gerät), sonst was sich dieses Gerät gemerkt hat
  static angelegt(k) {
    const liste = PebsWeitergeben.server && PebsWeitergeben.server.liste;
    const a = liste && liste[k];
    if (a && a.id) return { id: a.id, titel: a.titel, link: a.link, erledigt: a.status === "erledigt" };
    const g = PebsWeitergeben.gemerkt()[k] || null;
    // mit Verweis angelegt, laut der Liste (geholt nach dem Anlegen) aber nicht mehr da: inzwischen gelöscht
    if (g && (g.verweis || g.server) && liste && (PebsWeitergeben.server.stand || 0) > (g.zeit || 0)) return null;
    return g;
  }

  static angelegtHtml(k) {
    const a = PebsWeitergeben.angelegt(k);
    if (!a || !a.link) return "";
    const esc = PebsWeitergeben.esc;
    return `<span class="pebs-wg-angelegt"><ha-icon icon="mdi:clipboard-check-outline"></ha-icon><span>Als Aufgabe angelegt: <a href="${esc(a.link)}" data-pebs-wg="oeffnen" title="In peBs Familienaufgaben öffnen">${esc(a.titel || "öffnen")}</a>${a.erledigt ? " · erledigt" : ""}</span></span>`;
  }

  // Nur den Hinweis „Als Aufgabe angelegt“ unter einer Leiste erneuern (das Frage-Feld bleibt, wie es ist)
  static angelegtZeigen(karte, k) {
    const w = karte.shadowRoot;
    if (!w || typeof w.querySelectorAll !== "function") return;
    const neu = PebsWeitergeben.angelegtHtml(k);
    w.querySelectorAll(`[data-pebs-wg-unten="${k}"]`).forEach((u) => {
      const alt = u.querySelector(".pebs-wg-angelegt");
      if ((alt ? alt.outerHTML : "") === neu) return;
      if (alt) alt.remove();
      if (neu) u.insertAdjacentHTML("afterbegin", neu);
    });
  }

  // Angelegte Aufgaben je Eintrag auf diesem Gerät (Browser bzw. App) – peBs Familienaufgaben gleicht den Speicher ab,
  // daher nach 20 Sekunden neu lesen
  static gemerkt() {
    if (!PebsWeitergeben.liste || Date.now() - (PebsWeitergeben.listeZeit || 0) > 20000) {
      PebsWeitergeben.listeZeit = Date.now();
      let d = {};
      try {
        d = JSON.parse(window.localStorage.getItem(PebsWeitergeben.SPEICHER) || "{}") || {};
      } catch (x) {
        d = {};
      }
      PebsWeitergeben.liste = d && typeof d === "object" ? d : {};
    }
    return PebsWeitergeben.liste;
  }

  static merken(k, a) {
    PebsWeitergeben.liste = null; // andere Karten haben vielleicht inzwischen etwas gemerkt
    const d = PebsWeitergeben.gemerkt();
    d[k] = { ...a, zeit: Date.now() };
    const alle = Object.entries(d);
    if (alle.length > 300) alle.sort((x, y) => (x[1].zeit || 0) - (y[1].zeit || 0)).slice(0, alle.length - 300).forEach(([n]) => delete d[n]);
    try {
      window.localStorage.setItem(PebsWeitergeben.SPEICHER, JSON.stringify(d));
    } catch (x) {
      /* ohne Speicher nur bis zum Neuladen */
    }
  }

  // Unter den Knöpfen: angelegte Aufgabe, Hinweis nach dem Senden, Frage-Feld, Fragen mit Antworten
  static untenHtml(karte, k, e) {
    const esc = PebsWeitergeben.esc;
    let html = PebsWeitergeben.angelegtHtml(k);
    if (!e || e.fragen === false) return html;
    const h = PebsWeitergeben.hinweise.get(k);
    if (h && Date.now() - h.zeit < 120000) html += `<div class="pebs-wg-klein">${esc(h.text)}</div>`;
    const f = karte.__pebsWgFrage;
    if (f && f.k === k && !f.auf) html += PebsWeitergeben.formularHtml(f, k, e); // „Antworten“: unter der Antwort
    return html + PebsWeitergeben.fragenHtml(karte, k, e);
  }

  // Nach einer Änderung nur die Teile unter den Knöpfen neu zeichnen (die Karte selbst bleibt, wie sie ist)
  static aktualisieren(karte, k) {
    const w = karte.shadowRoot;
    if (!w || typeof w.querySelectorAll !== "function") return;
    const e = karte.__pebsWg && karte.__pebsWg.get(k);
    w.querySelectorAll(`[data-pebs-wg-unten="${k}"]`).forEach((u) => {
      u.innerHTML = PebsWeitergeben.untenHtml(karte, k, e);
    });
  }

  // ---- Claude fragen (über den peBs Assistenten)

  static fragenDa(karte, e) {
    if (!e || e.fragen === false || !e.quelle) return false;
    const h = karte && karte._hass;
    if (!(h && h.services && h.services.pebs_assistent && h.services.pebs_assistent.frage)) return false;
    const c = PebsWeitergeben.fragenCache.get(e.quelle);
    return !(c && c.darf === false);
  }

  static fragenLaden(karte, herkunft, jetzt = false) {
    const hass = karte && karte._hass;
    if (!hass || typeof hass.callWS !== "function") return Promise.resolve();
    let c = PebsWeitergeben.fragenCache.get(herkunft);
    if (!c) {
      c = { zeit: 0, liste: [], darf: true, laedt: null, karten: new Set() };
      PebsWeitergeben.fragenCache.set(herkunft, c);
    }
    c.karten.add(karte);
    if (c.laedt) return c.laedt;
    if (!jetzt && Date.now() - c.zeit < 120000) return Promise.resolve();
    c.laedt = hass.callWS({ type: "pebs_assistent/fragen", herkunft }).then((r) => {
      c.liste = (r && r.fragen) || [];
      c.sofort = !!(r && r.sofort);
      c.naechster = (r && r.naechster_lauf) || "";
      c.darf = true;
    }).catch((err) => {
      if (err && (err.code === "unauthorized" || /unauthori/i.test(String(err.message || err.code || "")))) c.darf = false;
    }).finally(() => {
      c.zeit = Date.now();
      c.laedt = null;
      [...c.karten].forEach((kt) => {
        if (kt.isConnected === false) {
          c.karten.delete(kt);
          return;
        }
        (kt.__pebsWg ? [...kt.__pebsWg.entries()] : []).forEach(([k, e]) => {
          if (e.quelle === herkunft) PebsWeitergeben.aktualisieren(kt, k);
        });
      });
      // Offene Fragen: in einer Minute wieder nachsehen
      clearTimeout(c.uhr);
      if (c.karten.size && c.liste.some((f) => (f.auftraege || []).some((x) => PebsWeitergeben.OFFEN.includes(x.status)))) {
        c.uhr = setTimeout(() => {
          const kt = [...c.karten].find((x) => x.isConnected !== false);
          if (kt) PebsWeitergeben.fragenLaden(kt, herkunft, true);
        }, 60000);
      }
    });
    return c.laedt;
  }

  // auf = Kennung der Antwort von Claude, auf die man antwortet („Antworten“) – das Feld steht dann unter ihr
  static fragenFormular(karte, k, auf = "") {
    const alt = karte.__pebsWgFrage;
    karte.__pebsWgFrage = alt && alt.k === k && (alt.auf || "") === auf ? null : { k, text: "", wann: "sofort", auf };
    if (alt && alt.k !== k) PebsWeitergeben.aktualisieren(karte, alt.k);
    PebsWeitergeben.aktualisieren(karte, k);
    if (karte.__pebsWgFrage) {
      const feld = karte.shadowRoot && karte.shadowRoot.querySelector(`[data-pebs-wg-unten="${k}"] textarea`);
      if (feld) feld.focus();
    }
  }

  static formularHtml(f, k, e) {
    const esc = PebsWeitergeben.esc;
    const c = PebsWeitergeben.fragenCache.get(e.quelle) || {};
    const optionen = [["sofort", c.sofort === false ? "Sofort (ohne Token: beim nächsten Lauf)" : "Sofort"], ["stunden:1", "In 1 Stunde"],
      ["stunden:3", "In 3 Stunden"], ["morgen", "Morgen früh"], ["lauf", "Mit dem nächsten Lauf"]];
    const platz = f.auf ? "Deine Antwort – z. B. „Passt so, ist für mich in Ordnung“"
      : "Frage an Claude zu diesem Eintrag – z. B. „Was ist das?“ oder „Was soll ich tun?“";
    const abhaken = e.erledigen ? " Schreibst du, dass die Sache für dich erledigt oder in Ordnung ist, hakt Claude den Eintrag selbst ab – mit „Rückgängig“ darunter." : "";
    return `<div class="pebs-wg-form${f.auf ? " pebs-wg-antwort" : ""}"><textarea data-pebs-wg-feld="text" rows="2" placeholder="${esc(platz)}">${esc(f.text || "")}</textarea>`
      + `<div class="pebs-wg-zeile"><select data-pebs-wg-feld="wann">${optionen.map(([w, t]) => `<option value="${w}"${w === f.wann ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`
      + `<button type="button" class="pebs-wg-knopf" data-pebs-wg="senden" data-pebs-wg-k="${k}"><ha-icon icon="mdi:send"></ha-icon><span>Senden</span></button>`
      + `<button type="button" class="pebs-wg-knopf pebs-wg-leise" data-pebs-wg="fragen-zu" data-pebs-wg-k="${k}"><span>Abbrechen</span></button></div>`
      + `<div class="pebs-wg-klein">${f.auf ? "Claude sieht dazu seine Antwort darüber und den Text dieses Eintrags." : "Claude bekommt dazu den Text dieses Eintrags (wie bei „Kopieren“) und kann in peBs Kontoauszüge und Paperless nachsehen – nur lesend."}${abhaken} Beantwortet wird über die Claude-Aufgabe des peBs Assistenten.</div></div>`;
  }

  static async fragenSenden(karte, el, e, k) {
    const f = karte.__pebsWgFrage || {};
    const feld = karte.shadowRoot && karte.shadowRoot.querySelector(`[data-pebs-wg-unten="${k}"] textarea`);
    const text = String((feld && feld.value) || f.text || "").trim();
    if (!text) {
      PebsWeitergeben.meldung(karte, el, "Bitte eine Frage eingeben", false);
      return;
    }
    const [wann, stunden] = String(f.wann || "sofort").split(":");
    if (e.dom) e.text = PebsWeitergeben.bereichText(el, e);
    el.disabled = true;
    try {
      const r = await karte._hass.callWS({
        type: "call_service", domain: "pebs_assistent", service: "frage", return_response: true,
        service_data: {
          herkunft: e.quelle, schluessel: k, titel: PebsWeitergeben.kuerzen(e.titel || "", 160),
          kontext: PebsWeitergeben.kuerzen([e.titel, e.text].filter(Boolean).join("\n\n"), 4000), text, wann,
          ...(stunden ? { stunden: Number(stunden) } : {}), pfad: `${window.location.pathname}${window.location.search}`.slice(0, 300),
          ...(f.auf ? { antwort_auf: f.auf } : {}), ...(e.erledigen ? { erledigen: e.erledigen } : {}),
          ...(PebsWeitergeben.reiterVon(karte) ? { reiter: PebsWeitergeben.reiterVon(karte) } : {}),
        },
      });
      const a = (r && r.response) || {};
      if (!a.ok) throw new Error(a.fehler || "Senden ging nicht.");
      karte.__pebsWgFrage = null;
      PebsWeitergeben.hinweise.set(k, { text: a.hinweis || "Gesendet.", zeit: Date.now() });
      PebsWeitergeben.aktualisieren(karte, k);
      await PebsWeitergeben.fragenLaden(karte, e.quelle, true);
    } catch (err) {
      PebsWeitergeben.meldung(karte, el, `Ging nicht: ${(err && err.message) || err}`, false);
    } finally {
      el.disabled = false;
    }
  }

  // ---- Fragen an Claude zählen (orange Zahl am Eintrag, am Bereich und am Reiter)

  static reiterVon(karte) {
    try {
      const r = karte && typeof karte.pebsReiter === "function" ? karte.pebsReiter() : "";
      const t = String(r || "").trim();
      return /^[^\s<>"'`\\/?#&]{1,40}$/.test(t) ? t : "";
    } catch (x) {
      return "";
    }
  }

  static claudeWerte(karte) {
    const h = karte && karte._hass;
    const st = h && h.states && h.states[PebsWeitergeben.CLAUDE_SENSOR];
    return (st && st.attributes) || {};
  }

  static claudeOffen(karte, ...eintraege) {
    const s = PebsWeitergeben.claudeWerte(karte).claude_schluessel;
    if (!s || typeof s !== "object") return 0;
    return eintraege.flat(4).filter(Boolean).reduce((n, e) => {
      const k = typeof e === "string" ? e : PebsWeitergeben.schluessel(e);
      return n + (Number(s[k]) || 0);
    }, 0);
  }

  static claudeAnzahl(karte, quelle, ...ids) {
    return PebsWeitergeben.claudeOffen(karte, ids.flat(4).filter((id) => id !== undefined && id !== null && id !== "").map((id) => ({ id: String(id), quelle })));
  }

  static claudeJeReiter(karte, quelle, reiter = [], rest = reiter[0]) {
    const r = PebsWeitergeben.claudeWerte(karte).claude_reiter;
    const q = r && typeof r === "object" && r[quelle] && typeof r[quelle] === "object" ? r[quelle] : {};
    const aus = {};
    reiter.forEach((x) => { aus[x] = 0; });
    Object.entries(q).forEach(([x, n]) => {
      const ziel = Object.prototype.hasOwnProperty.call(aus, x) ? x : rest;
      if (ziel !== undefined) aus[ziel] = (aus[ziel] || 0) + (Number(n) || 0);
    });
    return aus;
  }

  static claudeReiter(karte, quelle, reiter) {
    const r = PebsWeitergeben.claudeWerte(karte).claude_reiter;
    const q = r && typeof r === "object" ? r[quelle] : null;
    if (!q || typeof q !== "object") return 0;
    if (reiter === undefined || reiter === null) return Object.values(q).reduce((n, x) => n + (Number(x) || 0), 0);
    return Number(q[String(reiter)]) || 0;
  }

  static claudeZahl(karte, n, opt = {}) {
    const z = Number(n) || 0;
    if (z <= 0) return "";
    if (karte) PebsWeitergeben.binden(karte);
    const titel = opt.titel || `${z === 1 ? "1 Frage" : `${z} Fragen`} an Claude – offen oder die Antwort noch nicht gesehen`;
    return `<span class="pebs-claude-zahl" title="${PebsWeitergeben.esc(titel)}"><ha-icon icon="mdi:chat-question-outline"></ha-icon>${z > 99 ? "99+" : z}</span>`;
  }

  static claudeNeu(karte, hass) {
    const st = hass && hass.states && hass.states[PebsWeitergeben.CLAUDE_SENSOR];
    if (!karte || karte.__pebsClaudeObj === st) return false;
    karte.__pebsClaudeObj = st;
    const a = (st && st.attributes) || {};
    const stand = JSON.stringify([a.claude_schluessel || null, a.claude_reiter || null]);
    const erst = karte.__pebsClaudeStand === undefined;
    if (karte.__pebsClaudeStand === stand) return false;
    karte.__pebsClaudeStand = stand;
    return !erst;
  }

  static zeitText(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const heute = new Date();
    const uhr = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === heute.toDateString()) return `heute ${uhr}`;
    const morgen = new Date(heute.getTime() + 86400000);
    if (d.toDateString() === morgen.toDateString()) return `morgen ${uhr}`;
    return `${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })} ${uhr}`;
  }

  static fragenHtml(karte, k, e) {
    const c = PebsWeitergeben.fragenCache.get(e.quelle);
    const f = c && (c.liste || []).find((x) => x.schluessel === k);
    if (!f || !(f.auftraege || []).length) return "";
    const esc = PebsWeitergeben.esc;
    const zt = PebsWeitergeben.zeitText;
    const lauf = `beim nächsten Lauf${c.naechster ? ` (${zt(c.naechster)})` : ""}`;
    const liste = f.auftraege.slice(-5);
    const offenesFeld = karte.__pebsWgFrage && karte.__pebsWgFrage.k === k ? karte.__pebsWgFrage : null;
    return liste.map((x, i) => {
      const stand = {
        geplant: `geplant für ${zt(x.faellig)}`,
        faellig: x.wann === "lauf" || !c.sofort ? `kommt ${lauf} dran` : "Claude wird gestartet …",
        laeuft: `Claude arbeitet daran${x.gestartet ? ` (seit ${zt(x.gestartet)})` : ""}`,
        beantwortet: `beantwortet ${zt(x.beantwortet)}`,
        abgebrochen: "abgebrochen",
        fehler: x.fehler || "nicht beantwortet",
      }[x.status] || x.status;
      const neu = x.status === "beantwortet" && (!x.gelesen || PebsWeitergeben.neuGezeigt.has(x.id));
      if (x.status === "beantwortet" && !x.gelesen && !PebsWeitergeben.neuGezeigt.has(x.id)) {
        PebsWeitergeben.neuGezeigt.add(x.id);
        karte._hass.callWS({ type: "call_service", domain: "pebs_assistent", service: "auftrag", service_data: { aktion: "gelesen", auftrag: x.id } }).catch(() => {});
      }
      const offen = PebsWeitergeben.OFFEN.includes(x.status);
      let html = `<div class="pebs-wg-auftrag${neu ? " pebs-wg-neu" : ""}"><div class="pebs-wg-q"><ha-icon icon="mdi:account-question-outline"></ha-icon><div><div class="pebs-wg-text">${esc(x.text)}</div><div class="pebs-wg-klein">${esc(stand)}${neu ? " · <b>neu</b>" : ""}</div></div></div>`;
      if (x.antwort) {
        const quellen = (x.quellen || []).map((q) => q.titel || (q.paperless_id ? `Paperless #${q.paperless_id}` : "")).filter(Boolean);
        const wg = PebsWeitergeben.knoepfe(karte, {
          id: `antwort:${x.id}`, titel: `Antwort von Claude: ${e.titel || ""}`, fragen: false, quelle: e.quelle, tags: e.tags,
          aufgabe: `${e.titel || ""}: ${String(x.text || "").split("\n")[0]}`, kopieren: x.antwort,
          text: [`Frage (${zt(x.erstellt)}):\n${x.text}`, `Antwort von Claude (${zt(x.beantwortet)}):\n${x.antwort}`, x.erledigt && x.erledigt.ok && !x.erledigt.zurueck ? `Von Claude abgehakt: ${x.erledigt.text}` : "", quellen.length ? `Quellen:\n${quellen.map((q) => `• ${q}`).join("\n")}` : "", `Zum Eintrag:\n${e.text || ""}`].filter(Boolean).join("\n\n"),
        }, { kompakt: true });
        html += `<div class="pebs-wg-a"><ha-icon icon="mdi:robot-outline"></ha-icon><div><div class="pebs-wg-text">${esc(x.antwort)}</div>${quellen.length ? `<div class="pebs-wg-klein">Quellen: ${esc(quellen.join(" · "))}</div>` : ""}${PebsWeitergeben.erledigtHtml(k, x)}${wg}</div></div>`;
      }
      // „Antworten“ nur unter der letzten Antwort – das Feld öffnet sich direkt darunter
      const antworten = i === liste.length - 1 && x.status === "beantwortet" ? `<button type="button" class="pebs-wg-knopf" data-pebs-wg="antworten" data-pebs-wg-k="${k}" data-pebs-wg-q="${esc(x.id)}" title="Claude auf diese Antwort antworten – direkt hier"><ha-icon icon="mdi:reply-outline"></ha-icon><span>Antworten</span></button>` : "";
      html += `<div class="pebs-wg-zeile">${antworten}<button type="button" class="pebs-wg-knopf pebs-wg-leise" data-pebs-wg="frage-weg" data-pebs-wg-k="${k}" data-pebs-wg-q="${esc(x.id)}" data-pebs-wg-aktion="${offen ? "abbrechen" : "entfernen"}"><span>${offen ? "Abbrechen" : "Entfernen"}</span></button></div>`;
      if (offenesFeld && offenesFeld.auf === x.id) html += PebsWeitergeben.formularHtml(offenesFeld, k, e);
      return `${html}</div>`;
    }).join("");
  }

  static async frageWeg(karte, el) {
    const k = el.dataset.pebsWgK;
    const e = karte.__pebsWg && karte.__pebsWg.get(k);
    el.disabled = true;
    try {
      await karte._hass.callWS({ type: "call_service", domain: "pebs_assistent", service: "auftrag", return_response: true, service_data: { aktion: el.dataset.pebsWgAktion, auftrag: el.dataset.pebsWgQ } });
    } catch (err) {
      PebsWeitergeben.meldung(karte, el, `Ging nicht: ${(err && err.message) || err}`, false);
    }
    if (e) await PebsWeitergeben.fragenLaden(karte, e.quelle, true);
  }

  // Ab Assistent 1.68.0: Claude hat den Eintrag abgehakt (bzw. es ging nicht, bzw. es ist zurückgenommen)
  static erledigtHtml(k, x) {
    const r = x && x.erledigt;
    if (!r || !r.text) return "";
    const esc = PebsWeitergeben.esc;
    const zt = PebsWeitergeben.zeitText;
    if (r.zurueck) return `<div class="pebs-wg-erl pebs-wg-erl-zurueck"><ha-icon icon="mdi:undo-variant"></ha-icon><span>${esc(r.zurueck_text || "Abhaken zurückgenommen")} · ${esc(zt(r.zurueck))}</span></div>`;
    if (!r.ok) return `<div class="pebs-wg-erl pebs-wg-erl-fehler"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span>Nicht abgehakt: ${esc(r.text)}</span></div>`;
    return `<div class="pebs-wg-erl"><ha-icon icon="mdi:check-circle-outline"></ha-icon><span>${esc(String(r.text).replace(/\.\s*$/, ""))} – von Claude${r.zeit ? `, ${esc(zt(r.zeit))}` : ""}</span>`
      + `<button type="button" class="pebs-wg-knopf pebs-wg-leise" data-pebs-wg="erledigt-zurueck" data-pebs-wg-k="${k}" data-pebs-wg-q="${esc(x.id)}" title="Den Eintrag wieder öffnen"><ha-icon icon="mdi:undo-variant"></ha-icon><span>Rückgängig</span></button></div>`;
  }

  static async erledigtZurueck(karte, el) {
    const k = el.dataset.pebsWgK;
    const e = karte.__pebsWg && karte.__pebsWg.get(k);
    el.disabled = true;
    try {
      const r = await karte._hass.callWS({ type: "call_service", domain: "pebs_assistent", service: "auftrag", return_response: true, service_data: { aktion: "erledigt_zurueck", auftrag: el.dataset.pebsWgQ } });
      const a = (r && r.response) || {};
      if (!a.ok) throw new Error(a.fehler || "Zurücknehmen ging nicht.");
      PebsWeitergeben.hinweise.set(k, { text: a.text || "Zurückgenommen.", zeit: Date.now() });
    } catch (err) {
      PebsWeitergeben.meldung(karte, el, `Ging nicht: ${(err && err.message) || err}`, false);
    } finally {
      el.disabled = false;
    }
    if (e) await PebsWeitergeben.fragenLaden(karte, e.quelle, true);
  }

  // Kurze Rückmeldung am Knopf (ist er inzwischen neu gezeichnet, am neuen)
  static meldung(karte, el, text, ok = true) {
    const w = karte.shadowRoot;
    if (el && !el.isConnected && w && typeof w.querySelector === "function") {
      el = w.querySelector(`[data-pebs-wg="${el.dataset.pebsWg}"][data-pebs-wg-k="${el.dataset.pebsWgK}"]`) || el;
    }
    if (!el || !el.isConnected) return;
    if (el.__pebsWgVorher === undefined) el.__pebsWgVorher = el.innerHTML;
    el.innerHTML = `<ha-icon icon="${ok ? "mdi:check" : "mdi:alert-circle-outline"}"></ha-icon><span>${PebsWeitergeben.esc(text)}</span>`;
    el.classList.toggle("pebs-wg-ok", !!ok);
    el.classList.toggle("pebs-wg-fehler", !ok);
    clearTimeout(el.__pebsWgUhr);
    el.__pebsWgUhr = setTimeout(() => {
      el.innerHTML = el.__pebsWgVorher;
      el.__pebsWgVorher = undefined;
      el.classList.remove("pebs-wg-ok", "pebs-wg-fehler");
    }, 2500);
  }

  static navigieren(pfad) {
    if (!pfad) return;
    if (/^https?:/i.test(pfad)) {
      window.open(pfad, "_blank", "noopener");
      return;
    }
    window.history.pushState(null, "", pfad);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  static esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
}
PebsWeitergeben.FA_KARTE = "familienaufgaben-karte";
PebsWeitergeben.SPEICHER = "pebs-weitergeben-aufgaben";
PebsWeitergeben.OFFEN = ["geplant", "faellig", "laeuft"];
PebsWeitergeben.liste = null;
PebsWeitergeben.fragenCache = new Map(); // Herkunft → { zeit, liste, darf, sofort, naechster, laedt, karten, uhr }
PebsWeitergeben.hinweise = new Map(); // Schlüssel → Hinweis nach dem Senden
PebsWeitergeben.neuGezeigt = new Set(); // Antworten, die beim Zeigen neu waren (bleiben bis zum Neuladen markiert)
PebsWeitergeben.CLAUDE_SENSOR = "sensor.pebs_assistent_in_arbeit"; // Zahlen der Fragen an Claude (Assistent ab 1.97.0)
PebsWeitergeben.STIL = `.pebs-claude-zahl { display:inline-flex; align-items:center; justify-content:center; gap:2px; box-sizing:border-box;
    min-width:20px; height:20px; padding:0 6px 0 4px; margin-inline-start:6px; border-radius:10px; font-size:12px; font-weight:600; line-height:1;
    letter-spacing:0; vertical-align:middle; flex:none; white-space:nowrap; background:var(--accent-color, #ff9800); color:var(--text-accent-color, #fff); }
  .pebs-claude-zahl ha-icon { --mdc-icon-size:13px; width:13px; height:13px; display:inline-flex; flex:none; margin:0; color:inherit; }
  .pebs-wg { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin:8px 0 2px; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf { all:unset; box-sizing:border-box; display:inline-flex; align-items:center; gap:5px; min-height:30px;
    padding:4px 12px; margin:0; border-radius:16px; border:1px solid var(--divider-color, #ddd); font:inherit; font-size:.85rem; line-height:1.2;
    white-space:nowrap; color:var(--primary-color, #03a9f4); background:transparent; cursor:pointer; -webkit-user-select:none; user-select:none; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf ha-icon { --mdc-icon-size:18px; width:18px; height:18px; display:inline-flex; flex:none; margin:0; color:inherit; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf:hover { background:rgba(var(--rgb-primary-color, 3, 169, 244), .08); }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:1px; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf[disabled] { opacity:.55; cursor:progress; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf.pebs-wg-ok { color:var(--success-color, #43a047); border-color:currentColor; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf.pebs-wg-fehler { color:var(--error-color, #db4437); border-color:currentColor; white-space:normal; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf.pebs-wg-leise { color:var(--secondary-text-color, #727272); }
  .pebs-wg.pebs-wg-kompakt { margin:6px 0 0; gap:4px; }
  .pebs-wg.pebs-wg-kompakt .pebs-wg-knopf.pebs-wg-knopf { min-height:26px; padding:2px 9px; font-size:.78rem; }
  .pebs-wg.pebs-wg-kompakt .pebs-wg-knopf.pebs-wg-knopf ha-icon { --mdc-icon-size:16px; width:16px; height:16px; }
  .pebs-wg .pebs-wg-unten { flex-basis:100%; min-width:0; display:flex; flex-direction:column; gap:6px; }
  .pebs-wg .pebs-wg-unten:empty { display:none; }
  .pebs-wg .pebs-wg-angelegt { display:flex; align-items:center; gap:6px; font-size:.82rem; color:var(--secondary-text-color, #727272); }
  .pebs-wg .pebs-wg-angelegt ha-icon { --mdc-icon-size:16px; width:16px; height:16px; display:inline-flex; flex:none; margin:0; color:var(--success-color, #43a047); }
  .pebs-wg .pebs-wg-angelegt a { color:var(--primary-color, #03a9f4); cursor:pointer; text-decoration:none; }
  .pebs-wg .pebs-wg-klein { font-size:.78rem; line-height:1.35; color:var(--secondary-text-color, #727272); }
  .pebs-wg .pebs-wg-form { display:flex; flex-direction:column; gap:6px; padding:8px; border:1px solid var(--divider-color, #ddd); border-radius:10px; }
  .pebs-wg .pebs-wg-form textarea { box-sizing:border-box; width:100%; min-height:54px; resize:vertical; margin:0; font:inherit; font-size:.9rem;
    padding:6px 8px; border-radius:8px; border:1px solid var(--divider-color, #ddd); background:var(--card-background-color, #fff); color:var(--primary-text-color, #212121); }
  .pebs-wg .pebs-wg-form select { box-sizing:border-box; max-width:100%; margin:0; font:inherit; font-size:.85rem; padding:4px 6px; border-radius:8px;
    border:1px solid var(--divider-color, #ddd); background:var(--card-background-color, #fff); color:var(--primary-text-color, #212121); }
  .pebs-wg .pebs-wg-zeile { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
  .pebs-wg .pebs-wg-auftrag { border:1px solid var(--divider-color, #ddd); border-radius:10px; padding:6px 10px; font-size:.88rem; line-height:1.4; }
  .pebs-wg .pebs-wg-auftrag.pebs-wg-neu { border-color:var(--success-color, #43a047); }
  .pebs-wg .pebs-wg-q, .pebs-wg .pebs-wg-a { display:flex; align-items:flex-start; gap:8px; }
  .pebs-wg .pebs-wg-q > div, .pebs-wg .pebs-wg-a > div { min-width:0; flex:1; }
  .pebs-wg .pebs-wg-a { margin-top:6px; padding-top:6px; border-top:1px dashed var(--divider-color, #ddd); }
  .pebs-wg .pebs-wg-q > ha-icon, .pebs-wg .pebs-wg-a > ha-icon { --mdc-icon-size:18px; width:18px; height:18px; display:inline-flex; flex:none; margin:1px 0 0; color:var(--secondary-text-color, #727272); }
  .pebs-wg .pebs-wg-a > ha-icon { color:var(--primary-color, #03a9f4); }
  .pebs-wg .pebs-wg-text { white-space:pre-line; overflow-wrap:anywhere; }
  .pebs-wg .pebs-wg-auftrag .pebs-wg-zeile { margin-top:4px; }
  .pebs-wg .pebs-wg-auftrag .pebs-wg-form.pebs-wg-antwort { margin-top:6px; }
  .pebs-wg .pebs-wg-erl { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:6px; padding:4px 8px; border-radius:8px;
    font-size:.85rem; line-height:1.35; background:rgba(67, 160, 71, .1); }
  .pebs-wg .pebs-wg-erl > span { flex:1; min-width:160px; overflow-wrap:anywhere; }
  .pebs-wg .pebs-wg-erl > ha-icon { --mdc-icon-size:18px; width:18px; height:18px; display:inline-flex; flex:none; margin:0; color:var(--success-color, #43a047); }
  .pebs-wg .pebs-wg-erl.pebs-wg-erl-fehler { background:rgba(219, 68, 55, .08); }
  .pebs-wg .pebs-wg-erl.pebs-wg-erl-fehler > ha-icon { color:var(--error-color, #db4437); }
  .pebs-wg .pebs-wg-erl.pebs-wg-erl-zurueck { background:transparent; padding-left:0; color:var(--secondary-text-color, #727272); }
  .pebs-wg .pebs-wg-erl.pebs-wg-erl-zurueck > ha-icon { color:inherit; }
  @media print { .pebs-wg { display:none !important; } }`;
// ------------------------------------------------------------------ Ende „Weitergeben“

// ------------------------------------------------------------------ Auf- und Zuklappen (gleich in allen peBs-Karten)
// Jeder aufklappbare Bereich (<details>) zeigt rechts in seiner Überschrift einen Doppelpfeil als Markierung: nach unten =
// lässt sich aufklappen, nach oben = ist offen. Die ganze Zeile der Überschrift reagiert auf Tipp und Klick, ein Tipp auf
// eine offene Überschrift klappt den Bereich wieder zu. Ist ein Bereich offen, steht an seinem Ende die Zeile „Zuklappen“
// mit Doppelpfeil nach oben – auch sie reagiert auf ganzer Breite. Danach rollt die Überschrift wieder ins Bild, falls sie
// nach oben hinausgeschoben war. Am Aufbau der Karte ändert sich nichts: Pfeil und Zeile unten sind reine Gestaltung
// (::after), der Tipp auf die Zeile unten wird an der Wurzel abgefangen; die Karte erfährt das Zuklappen wie gewohnt über
// „toggle“. Ausnehmen: <details data-pebs-klapp="aus"> (z. B. Menüs, die nur wie ein Aufklapp-Bereich gebaut sind).
// Bereiche mit eigenem Verfahren (die Karte merkt sich selbst, was offen ist, und zeichnet neu; ab 02.01.2027): In die Zeile
// oben kommt ${PebsKlappen.kopf(offen)} – Doppelpfeil rechts, mit kopf(offen, true) steht davor „aufklappen“ bzw.
// „zuklappen“, mit kopf(offen, false, true) sitzt der Pfeil oben (der aufgeklappte Inhalt steckt in derselben Zeile). Ans
// Ende des offenen Bereichs kommt ${PebsKlappen.fuss(`data-aktion="…"`)} mit genau den data-Angaben der Zeile oben: eine
// Zeile über die ganze Breite, die dasselbe auslöst; danach rollt die Zeile oben wieder ins Bild. Ein kleiner Knopf oder Link,
// der darunter etwas aufklappt, bekommt ${PebsKlappen.kopfKlein(offen)}: kleiner Doppelpfeil hinter dem Text.
// Einbinden: PebsKlappen.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
class PebsKlappen {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let k = PebsKlappen.gebunden.get(wurzel);
    if (!k) {
      k = new PebsKlappen(wurzel);
      PebsKlappen.gebunden.set(wurzel, k);
    }
    return k;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsKlappen.stil());
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), blatt];
    } catch (e) {
      return; // ältere Browser oder Tests ohne echtes DOM: ohne Pfeil und ohne Zeile unten
    }
    if (typeof wurzel.addEventListener !== "function") return;
    wurzel.addEventListener("click", (e) => this.klick(e));
    wurzel.addEventListener("click", (e) => this.fussKlick(e), true);
    wurzel.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || (e.key !== "Enter" && e.key !== " ") || !e.target?.classList?.contains("pebs-klapp-fuss")) return;
      e.preventDefault();
      e.target.click();
    });
  }

  // Angaben für die Zeile oben eines Bereichs mit eigenem Verfahren
  static kopf(auf, wort = false, innen = false) {
    return ` data-pebs-kopf="${auf ? "auf" : "zu"}"${wort ? " data-pebs-wort" : ""}${innen ? " data-pebs-innen" : ""}`;
  }

  // kleiner Doppelpfeil hinter einem Knopf oder Link, der darunter etwas aufklappt
  static kopfKlein(auf) {
    return ` data-pebs-auf="${auf ? "auf" : "zu"}"`;
  }

  // Zeile „Zuklappen“ unten; angaben = dieselben data-Angaben wie in der Zeile oben
  static fuss(angaben, text = "Zuklappen") {
    return `<div class="pebs-klapp-fuss" role="button" tabindex="0" ${angaben}>${text}</div>`;
  }

  // Tipp auf „Zuklappen“ unten: Die Karte klappt selbst zu (gleiche data-Angaben) – hier rollt nur die Zeile oben ins Bild
  fussKlick(e) {
    const f = e.target?.closest?.(".pebs-klapp-fuss");
    if (!f || typeof requestAnimationFrame !== "function") return;
    const daten = [...f.attributes].filter((a) => a.name.startsWith("data-") && !/^data-pebs-(kopf|auf|wort|innen|weiter)$/.test(a.name));
    if (!daten.length) return;
    const passt = (el) => daten.every((a) => el.getAttribute(a.name) === a.value);
    const wahl = daten.map((a) => `[${a.name}]`).join("");
    const zeigen = (rest) => {
      const kopf = [...this.wurzel.querySelectorAll(`[data-pebs-kopf]${wahl}, [data-pebs-auf]${wahl}`)].find(passt);
      if (kopf && (kopf.getAttribute("data-pebs-kopf") || kopf.getAttribute("data-pebs-auf")) === "zu") {
        if (typeof PebsPosition !== "undefined" && PebsPosition.zeigen) return PebsPosition.zeigen(kopf);
        const r = kopf.getBoundingClientRect();
        const hoehe = window.innerHeight || document.documentElement.clientHeight;
        if (r.top < 64 || r.top > hoehe - 40) kopf.scrollIntoView({ block: "center", behavior: "auto" });
      } else if (rest) setTimeout(() => zeigen(rest - 1), 120);
    };
    requestAnimationFrame(() => requestAnimationFrame(() => zeigen(5)));
  }

  // Ein Klick, der den Bereich selbst trifft (nicht seinen Inhalt), und zwar in der Zeile ganz unten
  klick(e) {
    const d = e.target;
    if (!d || d.localName !== "details" || !d.open || d.getAttribute("data-pebs-klapp") === "aus") return;
    if (!PebsKlappen.inZeileUnten(d, e.clientY)) return;
    e.preventDefault();
    d.open = false;
    const kopf = d.querySelector(":scope > summary") || d;
    const zeigen = () => {
      const r = kopf.getBoundingClientRect();
      const hoehe = window.innerHeight || document.documentElement.clientHeight;
      if (r.top < 64 || r.bottom > hoehe) kopf.scrollIntoView({ block: "center", behavior: "auto" });
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(zeigen);
    else zeigen();
  }

  static inZeileUnten(d, y) {
    const r = d.getBoundingClientRect();
    let hoehe = 40, rand = 0;
    try {
      const zeile = getComputedStyle(d, "::after"), eigen = getComputedStyle(d);
      const px = (v) => parseFloat(v) || 0;
      hoehe = (px(zeile.height) || 20) + px(zeile.paddingTop) + px(zeile.paddingBottom) + px(zeile.borderTopWidth);
      rand = px(eigen.paddingBottom) + px(eigen.borderBottomWidth);
    } catch (e) {
      /* dann mit den üblichen Maßen */
    }
    return y >= r.bottom - rand - hoehe - 1 && y <= r.bottom;
  }

  static pfeil(pfad) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#8a8a8a" d="${pfad}"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  static stil() {
    const K = `details:not([data-pebs-klapp="aus"])`;
    const runter = PebsKlappen.pfeil("M16.59,5.59L18,7L12,13L6,7L7.41,5.59L12,10.17L16.59,5.59M16.59,11.59L18,13L12,19L6,13L7.41,11.59L12,16.17L16.59,11.59Z");
    const hoch = PebsKlappen.pfeil("M7.41,18.41L6,17L12,11L18,17L16.59,18.41L12,13.83L7.41,18.41M7.41,12.41L6,11L12,5L18,11L16.59,12.41L12,7.83L7.41,12.41Z");
    return `
      ${K} > summary { cursor: pointer; list-style: none; position: relative; box-sizing: border-box; padding-right: 30px;
        min-height: 28px; -webkit-tap-highlight-color: transparent; }
      ${K} > summary::-webkit-details-marker { display: none; }
      ${K} > summary::marker { content: ""; }
      ${K} > summary::after { content: ""; position: absolute; right: 4px; top: 50%; width: 22px; height: 22px;
        margin: -11px 0 0; padding: 0; border: 0; transform: none; background: ${runter} center / 22px 22px no-repeat; }
      ${K}[open] > summary::after { background-image: ${hoch}; }
      ${K}[open]::after { content: "Zuklappen"; display: block; box-sizing: content-box; height: 20px; line-height: 20px;
        margin: 8px 0 0; padding: 10px 30px 10px 4px; border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
        color: var(--secondary-text-color, #727272); font-size: 13px; font-weight: 400; text-align: left; cursor: pointer;
        background: ${hoch} right 4px center / 22px 22px no-repeat; -webkit-tap-highlight-color: transparent; }
      [data-pebs-kopf] { position: relative; box-sizing: border-box; cursor: pointer; padding-right: 34px !important;
        -webkit-tap-highlight-color: transparent; }
      [data-pebs-kopf][data-pebs-innen] { padding-right: 0 !important; }
      [data-pebs-kopf]::after { content: ""; position: absolute; right: 6px; top: 50%; width: 22px; height: 22px; margin: -11px 0 0;
        padding: 0; border: 0; transform: none; background: #8a8a8a; pointer-events: none;
        -webkit-mask: ${runter} center / 22px 22px no-repeat; mask: ${runter} center / 22px 22px no-repeat; }
      [data-pebs-kopf="auf"]::after { -webkit-mask-image: ${hoch}; mask-image: ${hoch}; }
      [data-pebs-kopf][data-pebs-innen]::after { top: 10px; margin: 0; }
      [data-pebs-kopf][data-pebs-wort] { padding-right: 112px !important; }
      [data-pebs-kopf][data-pebs-wort]::before { content: "aufklappen"; position: absolute; right: 31px; top: 50%; height: 20px;
        margin: -10px 0 0; line-height: 20px; font-size: 12px; font-weight: 600; color: var(--primary-color, #03a9f4);
        white-space: nowrap; pointer-events: none; }
      [data-pebs-kopf="auf"][data-pebs-wort]::before { content: "zuklappen"; }
      [data-pebs-kopf][data-pebs-wort]::after { background: var(--primary-color, #03a9f4); }
      [data-pebs-auf]::after { content: ""; display: inline-block; flex: none; width: 16px; height: 16px; margin: 0 -2px 0 4px; padding: 0;
        border: 0; vertical-align: -3px; background: currentColor; -webkit-mask: ${runter} center / 16px 16px no-repeat;
        mask: ${runter} center / 16px 16px no-repeat; }
      [data-pebs-auf="auf"]::after { -webkit-mask-image: ${hoch}; mask-image: ${hoch}; }
      :is(.kpi, .kachel)[data-pebs-auf] { position: relative; }
      :is(.kpi, .kachel)[data-pebs-auf]::after { position: absolute; top: 7px; right: 8px; margin: 0; background: #8a8a8a; }
      .pebs-klapp-fuss { display: block; box-sizing: border-box; width: 100%; margin: 8px 0 2px; padding: 8px 34px 8px 10px;
        min-height: 36px; line-height: 20px; border: 0; border-radius: 8px; font-size: 13px; font-weight: 600; text-align: left;
        color: var(--secondary-text-color, #727272); cursor: pointer; user-select: none; -webkit-user-select: none;
        background: ${hoch} right 6px center / 22px 22px no-repeat rgba(127, 127, 127, 0.14);
        -webkit-tap-highlight-color: transparent; }
      @media (max-width: 480px) {
        [data-pebs-kopf][data-pebs-wort] { padding-right: 34px !important; }
        [data-pebs-kopf][data-pebs-wort]::before { display: none; }
      }
    `;
  }
}
PebsKlappen.gebunden = new WeakMap();
// ------------------------------------------------------------------ Ende „Auf- und Zuklappen“

// ------------------------------------------------------------------ Fragezeichen und Zahnrad (gleich in allen peBs-Karten)
// Über der Karte steht rechts außen eine schmale Zeile mit zwei Zeichen: Fragezeichen = Erklärungen (grün umrandet),
// Zahnrad = Einstellungen (blau umrandet). Nur die Zeichen öffnen (nicht die Zeile, kein Pfeil nach unten); der Bereich
// geht direkt darunter auf und schiebt die Karte nach unten. Oben und unten hat er je eine Zeile in der Rahmenfarbe mit
// Pfeil nach oben, die auf ganzer Breite schließt. Die Erklärungen sind nach Abschnitten gegliedert (Balken über die
// ganze Breite): „Zu den Einstellungen“ (nur solange sie offen sind), „Zum Reiter …“ (nur der gerade offene), „Allgemein“.
// Muster: peBs FRITZ!Box-Infos 1.14.0 (Wünsche des Nutzers vom 30.12.2026); Stand des Bausteins: 30.12.2026.
//
// Einbinden (Karten, die alles neu zeichnen – shadowRoot.innerHTML = …):
//   direkt nach dem Zeichnen, vor dem Anbinden der Klicks:
//     PebsLeiste.zeichnen(this, { hilfe: () => [[titel, html], …], einst: () => html, geaendert: bool, neu: () => this._render() });
//   hilfe  – Abschnitte der Erklärungen; leere fallen weg. Fehlt hilfe, gibt es kein Fragezeichen.
//   einst  – eigene Einstellungen der Karte als HTML (wird in den blauen Bereich gesetzt). Fehlt einst, zeigt die Karte
//            das Zahnrad nur, wenn „peBs Menü-Zahlen“ Schalter für sie hat (es fragt dann pebsEinstellungenPlatz() ab).
//   einstHilfe – Erklärung zu den Einstellungen (HTML), steht bei offenen Einstellungen als erster Abschnitt.
//   geaendert – oranger Punkt am Zahnrad (nicht gespeicherte Änderungen).
//   schonen – true: Erklärungen und Einstellungen nur bei Änderung neu setzen, die Einstellungen nie, während darin
//            getippt wird (für Karten, die nur Teile neu zeichnen und ihre Klicks an der Wurzel abfangen).
//   neu    – zeichnet die Karte neu, wenn ein Bereich auf- oder zugeht. Fehlt neu (Karten, die ihr Gerüst nur einmal bauen),
//            zeichnet nur der Baustein seine Zeile und Bereiche neu.
//   In der Karte außerdem: pebsEinstellungenPlatz() { return PebsLeiste.platz(this); }
// Der Baustein hält seine Zeile und die beiden Bereiche in einem eigenen Knoten und setzt ihn nach jedem Zeichnen wieder
// an den Anfang – so überleben die Schalter von „peBs Menü-Zahlen“ das Neuzeichnen. Offen/zu merkt er sich selbst:
// PebsLeiste.offen(karte, "einst" | "hilfe") und PebsLeiste.oeffnen(karte, name, auf = true, zeichnen = true).
class PebsLeiste {
  static stand(karte) {
    return (karte._pl ||= { hilfe: false, einst: false, mz: 0, knoten: null, opt: {}, gebunden: false });
  }

  static offen(karte, name) { return !!PebsLeiste.stand(karte)[name === "hilfe" ? "hilfe" : "einst"]; }

  static oeffnen(karte, name, auf = true, zeichnen = true) {
    const p = PebsLeiste.stand(karte), n = name === "hilfe" ? "hilfe" : "einst";
    if (p[n] === !!auf) return;
    p[n] = !!auf;
    if (!zeichnen) return;
    if (typeof p.opt.neu === "function") p.opt.neu(); else PebsLeiste.zeichnen(karte, p.opt); // ohne „neu“ zeichnet nur der Baustein neu
  }

  // Für „peBs Menü-Zahlen“ (ab 2.14.0): Platz für seine Schalter, solange die Einstellungen offen sind
  static platz(karte) {
    const p = PebsLeiste.stand(karte), neu = !PebsLeiste.mzDa(p);
    p.mz = Date.now();
    if (neu && p.knoten) PebsLeiste.leiste(karte); // jetzt ist bekannt, dass es Schalter gibt: Zahnrad zeigen
    return p.einst && p.knoten ? p.knoten.querySelector("#pl-mz") : null;
  }

  static mzDa(p) { return Date.now() - p.mz < 20000; }

  static esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  static bauen(karte) {
    const p = PebsLeiste.stand(karte);
    if (p.knoten) return p.knoten;
    const k = p.knoten = document.createElement("div");
    k.id = "pl";
    const zu = (name, icon, text) => `<div id="pl-${name}" class="pl pl-${name}" hidden><button type="button" class="pl-zu" data-pl="${name}-zu" title="${text} schließen"><ha-icon icon="${icon}"></ha-icon><span>${text}</span><i class="pl-version"></i><b>▴</b></button><div id="pl-${name}-inhalt" class="pl-inhalt"></div>${name === "einst" ? `<div id="pl-mz" class="pl-inhalt pl-mz"></div>` : ""}<button type="button" class="pl-zu unten" data-pl="${name}-zu" data-unten="1" title="${text} schließen"><b>▴</b>${text} schließen</button></div>`;
    k.innerHTML = `<style>${PebsLeiste.stil()}</style><div id="pl-leiste"></div>${zu("hilfe", "mdi:help-circle-outline", "Erklärungen")}${zu("einst", "mdi:cog-outline", "Einstellungen")}`;
    return k;
  }

  static binden(karte) {
    const p = PebsLeiste.stand(karte), w = karte.shadowRoot;
    if (p.gebunden || !w || typeof w.addEventListener !== "function") return;
    p.gebunden = true;
    w.addEventListener("click", (ev) => {
      const el = (ev.composedPath?.() || []).find((x) => x?.dataset?.pl);
      if (!el || !p.knoten?.contains(el)) return;
      ev.stopPropagation();
      const a = el.dataset.pl;
      if (a === "hilfe") PebsLeiste.oeffnen(karte, "hilfe", !p.hilfe);
      else if (a === "einst") PebsLeiste.oeffnen(karte, "einst", !p.einst);
      else if (a === "hilfe-zu" || a === "einst-zu") {
        PebsLeiste.oeffnen(karte, a.startsWith("hilfe") ? "hilfe" : "einst", false);
        // unten geschlossen: die Zeile mit den Zeichen wieder ins Bild holen (nur so weit wie nötig)
        if (el.dataset.unten) {
          const z = p.knoten.querySelector("#pl-leiste");
          if (typeof PebsPosition !== "undefined" && PebsPosition.zeigen) PebsPosition.zeigen(z);
        }
      }
    }, true);
  }

  static leiste(karte) {
    const p = PebsLeiste.stand(karte), o = p.opt, ziel = p.knoten.querySelector("#pl-leiste");
    const mitHilfe = typeof o.hilfe === "function", mitEinst = typeof o.einst === "function" || PebsLeiste.mzDa(p);
    if (!mitEinst && p.einst) p.einst = false;
    const html = !mitHilfe && !mitEinst ? "" : `<div class="pl-leiste">${mitHilfe ? `<button type="button" class="pl-knopf pl-k-hilfe${p.hilfe ? " an" : ""}" data-pl="hilfe" aria-expanded="${p.hilfe}" aria-label="Erklärungen" title="Erklärungen zu dem, was gerade offen ist"><ha-icon icon="mdi:help-circle-outline"></ha-icon></button>` : ""}${mitEinst ? `<button type="button" class="pl-knopf pl-k-einst${p.einst ? " an" : ""}" data-pl="einst" aria-expanded="${p.einst}" aria-label="Einstellungen" title="Einstellungen${o.geaendert ? " – nicht gespeicherte Änderungen" : ""}"><ha-icon icon="mdi:cog-outline"></ha-icon>${o.geaendert ? `<span class="pl-punkt">•</span>` : ""}</button>` : ""}</div>`;
    if (p.leisteHtml !== html) { ziel.innerHTML = html; p.leisteHtml = html; }
  }

  static zeichnen(karte, opt = {}) {
    const w = karte.shadowRoot;
    if (!w || typeof document === "undefined" || typeof w.insertBefore !== "function") return; // Tests ohne echtes DOM: ohne Zeile
    const p = PebsLeiste.stand(karte);
    p.opt = opt;
    const k = PebsLeiste.bauen(karte);
    PebsLeiste.binden(karte);
    if (w.firstChild !== k) w.insertBefore(k, w.firstChild);
    // Versionsnummer der Karte rechts in der Kopfzeile beider Bereiche (opt.version), statt unten in den Erklärungen
    k.querySelectorAll(".pl-version").forEach((v) => { const nr = opt.version || karte.pebsVersion; const s = nr ? `Version ${nr}` : ""; if (v.textContent !== s) v.textContent = s; });
    PebsLeiste.leiste(karte);
    const teil = (titel, html) => (html ? `<div class="pl-teil"><div class="pl-titel">${titel}</div>${html}</div>` : "");
    const hilfe = k.querySelector("#pl-hilfe"), einst = k.querySelector("#pl-einst");
    // zuerst die Einstellungen: Ihre Erklärung („Zu den Einstellungen“) kann dabei erst entstehen
    einst.hidden = !p.einst;
    const eigen = p.einst && typeof opt.einst === "function" ? opt.einst() || "" : "";
    const ziel = k.querySelector("#pl-einst-inhalt");
    // schonen: Bereich nur bei Änderung neu setzen und nie, während darin getippt wird (Karten, die nur Teile neu zeichnen)
    const aktiv = w.activeElement, tippt = opt.schonen && aktiv && ziel.contains(aktiv) && /^(INPUT|TEXTAREA|SELECT)$/.test(aktiv.tagName);
    if (!(opt.schonen && (tippt || p.einstHtml === eigen))) { ziel.innerHTML = eigen; p.einstHtml = eigen; }
    ziel.hidden = !eigen;
    const hilfeAuf = p.hilfe && typeof opt.hilfe === "function";
    hilfe.hidden = !hilfeAuf;
    const hilfeHtml = hilfeAuf
      ? (p.einst && opt.einstHilfe ? teil("Zu den Einstellungen", typeof opt.einstHilfe === "function" ? opt.einstHilfe() : opt.einstHilfe) : "")
        + (opt.hilfe() || []).filter(Boolean).map(([t, h]) => teil(t, h)).join("")
      : "";
    // schonen: Aufgeklapptes bleibt offen, solange sich der Text nicht ändert
    if (!(opt.schonen && p.hilfeHtml === hilfeHtml)) { k.querySelector("#pl-hilfe-inhalt").innerHTML = hilfeHtml; p.hilfeHtml = hilfeHtml; }
  }

  static stil() {
    const grund = "var(--card-background-color, var(--ha-card-background, #fff))";
    return `
      #pl { display: block; color: var(--primary-text-color); font-size: 14px; }
      .pl-leiste { display: flex; justify-content: flex-end; align-items: center; gap: 2px; min-height: 32px; padding: 0 8px; }
      .pl-knopf { position: relative; flex: none; display: flex; align-items: center; justify-content: center; width: 40px; height: 32px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--secondary-text-color); cursor: pointer; --mdc-icon-size: 20px; }
      .pl-knopf:hover, .pl-knopf:focus-visible { color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 10%, transparent); outline: none; }
      .pl-knopf.pl-k-einst.an { color: #1976d2; } .pl-knopf.pl-k-hilfe.an { color: var(--success-color, #43a047); }
      .pl-punkt { position: absolute; top: -2px; right: 4px; font-size: 20px; line-height: 1; color: var(--accent-color, #ff9800); }
      .pl { --pl-farbe: #1976d2; --pl-grund: color-mix(in srgb, var(--primary-text-color) 7%, ${grund}); --pl-kopf: color-mix(in srgb, var(--primary-text-color) 28%, ${grund});
        margin: 0 8px 8px; border: 2px solid var(--pl-farbe); border-radius: 12px; overflow: hidden; background: var(--pl-grund); color: var(--primary-text-color); }
      .pl[hidden], .pl-inhalt[hidden] { display: none; }
      .pl-hilfe { --pl-farbe: var(--success-color, #43a047); --pl-grund: color-mix(in srgb, var(--success-color, #43a047) 9%, ${grund}); --pl-kopf: color-mix(in srgb, var(--success-color, #43a047) 46%, ${grund}); }
      .pl-zu { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 26px; margin: 0; padding: 2px 12px; border: 0; border-radius: 0; background: var(--pl-farbe); font: inherit; font-size: 13px; font-weight: 600; color: #fff; cursor: pointer; text-align: left; --mdc-icon-size: 16px; }
      .pl-zu span { flex: 1; min-width: 0; } .pl-zu .pl-version { flex: none; font-style: normal; font-weight: 400; font-size: 12px; opacity: .9; } .pl-zu b { flex: none; font-size: 13px; padding: 0 6px; }
      .pl-zu.unten { justify-content: center; font-weight: 500; } .pl-zu.unten b { padding: 0 6px 0 0; }
      .pl-inhalt { padding: 6px 12px 8px; } .pl-mz:empty { display: none; } .pl-inhalt:not([hidden]) + .pl-mz { border-top: 1px solid var(--divider-color); }
      .pl-titel { margin: 10px -12px 4px; padding: 6px 12px; background: var(--pl-kopf); font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--primary-text-color); }
      .pl-hilfe .pl-inhalt { padding-top: 0; } .pl-hilfe .pl-teil:first-child > .pl-titel { margin-top: 0; }
      .pl-einst #pl-einst-inhalt h3, .pl-einst #pl-einst-inhalt h4 { margin: 14px -12px 8px; padding: 6px 12px; background: var(--pl-kopf); font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 6px; }
      .pl-einst #pl-einst-inhalt > :first-child > h4:first-child, .pl-einst #pl-einst-inhalt > h4:first-child { margin-top: -6px; }
      /* Einstellungen, die die Karte bisher als eigenen Kasten (.einst) in sich zeigte: ohne dessen Rahmen */
      #pl .pl-einst .einst { border: 0; border-radius: 0; padding: 0; margin: 0; background: none; }
      /* Einstellungen, die die Karte bisher als Fenster (.dialog) zeigte: hier ohne Kasten, Schatten und feste Breite */
      #pl .pl-einst .dialog { position: static; width: auto; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; overflow: visible; transform: none; animation: none; }
      /* … oder als Kasten in der Kopfzeile (.panel.settings mit eigener Überschrift .p-title) */
      #pl .pl-einst .panel { max-width: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
      #pl .pl-einst .panel > .p-title:first-child { display: none; }
      /* Erklärungen als Zeilen – gleich, wie die Karte ihre zugeklappten Erklärungen baut (details.pebs-hilfe, .hilfe, .erkl …) */
      #pl .pl-hilfe details { margin: 0; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; }
      #pl .pl-hilfe details + details { border-top: 1px solid color-mix(in srgb, var(--pl-farbe) 18%, transparent); }
      #pl .pl-hilfe details > summary { display: flex; align-items: center; gap: 6px; margin: 0; padding: 8px 0; font-size: 14px; font-weight: 400; color: var(--primary-text-color); cursor: pointer; list-style: none; }
      #pl .pl-hilfe details > summary::-webkit-details-marker { display: none; }
      #pl .pl-hilfe details > summary ha-icon { --mdc-icon-size: 18px; flex: none; color: var(--secondary-text-color); transform: none; }
      #pl .pl-hilfe details > summary .pebs-hilfe-pfeil, #pl .pl-hilfe details > summary .pfeil, #pl .pl-hilfe details > summary ha-icon[icon^="mdi:chevron"] { display: none; }
      #pl .pl-hilfe details > :not(summary) { font-size: 13.5px; line-height: 1.45; color: var(--primary-text-color); }
      #pl .pl-hilfe details ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 5px; }
      #pl .pl-hilfe details p { margin: 6px 0 0; }
      /* Aufklappbare Zeilen hinterlegt: zugeklappt grau, aufgeklappt oben und unten in der Farbe des Bereichs (hellgrün bzw. hellblau) */
      .pl { --pl-zeile: color-mix(in srgb, var(--primary-text-color) 9%, var(--pl-grund)); --pl-zeile-offen: color-mix(in srgb, var(--pl-farbe) 26%, var(--pl-grund)); }
      #pl .pl details > summary { background-color: var(--pl-zeile); }
      #pl .pl details[open] > summary, #pl .pl details[open]::after { background-color: var(--pl-zeile-offen); }
      #pl .pl details[open]::after { border-top: 0; color: var(--primary-text-color); }
      #pl .pl-hilfe details > summary { margin: 0 -12px; padding: 4px 42px 4px 12px; min-height: 0; }
      #pl .pl-hilfe details > summary::after { right: 12px; }
      #pl .pl-hilfe details[open]::after { margin: 10px -12px 0; padding: 2px 42px 2px 12px; background-position: right 12px center; }
      #pl .pl-einst details[open]::after { padding-top: 2px; padding-bottom: 2px; }
      /* Keine feinen Trennlinien zwischen den Abschnitten der Einstellungen: Die Überschriften-Balken trennen schon */
      #pl .pl-einst #pl-einst-inhalt section { border-top: 0; border-bottom: 0; margin: 0; padding: 0; }
      /* Kein Leerraum vor den Überschriften-Balken: oben direkt unter der Kopfzeile, dazwischen nur 6 px Luft zum Inhalt davor */
      #pl .pl-einst .pl-inhalt { padding-top: 0; }
      #pl .pl-einst #pl-einst-inhalt h3, #pl .pl-einst #pl-einst-inhalt h4 { margin-top: 6px; }
      #pl .pl-einst #pl-einst-inhalt > :first-child > h3:first-child, #pl .pl-einst #pl-einst-inhalt > :first-child > h4:first-child, #pl .pl-einst #pl-einst-inhalt > h3:first-child, #pl .pl-einst #pl-einst-inhalt > h4:first-child { margin-top: 0; }
      #pl .pl-einst #pl-einst-inhalt section > :last-child { margin-bottom: 0; }
      #pl .pl-einst #pl-einst-inhalt hr { display: none; }
      #pl .pl-hilfe details > :not(summary) { margin-top: 8px; }
      @media print { #pl { display: none; } }
    `;
  }
}
// ------------------------------------------------------------------ Ende „Fragezeichen und Zahnrad“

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
    PebsPosition.anbinden(this.shadowRoot);
    PebsKlappen.anbinden(this.shadowRoot);
    PebsLeeren.anbinden(this.shadowRoot); // ✕ zum Leeren in allen Eingabe- und Suchfeldern
    this._zuletzt = undefined;
    this._zeichnen();
  }

  // Reiter für die Fragen an Claude (Baustein „Weitergeben“ schickt ihn mit)
  pebsReiter() { return this._tab || ""; }

  set hass(hass) {
    this._hass = hass;
    const st = this._zustand();
    const claude = PebsWeitergeben.claudeNeu(this, hass);
    if (st !== this._zuletzt) {
      this._zuletzt = st;
      this._zeichnen();
    } else if (claude && st) this._zeichnen();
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

  // ab 1.10.0: Platz für die Schalter von „peBs Menü-Zahlen“ im Einstellungsbereich hinter dem Zahnrad
  pebsEinstellungenPlatz() { return PebsLeiste.platz(this); }
  get pebsVersion() { return KARTE_VERSION; } // steht rechts in der Kopfzeile des grünen und des blauen Bereichs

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
      PebsLeiste.zeichnen(this, {});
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
    const cz = PebsWeitergeben.claudeJeReiter(this, HERKUNFT, TABS.map((t) => t[0])); // Fragen an Claude je Reiter (ältere ohne Reiter beim ersten)
    const inhalt = alles
      ? TABS.map(([k, n]) => `<div class="abschnitt-titel">${n}${PebsWeitergeben.claudeZahl(this, cz[k])}</div>${bereiche[k]()}`).join("")
      : (bereiche[this._tab] || bereiche.uebersicht)();
    const tabs = alles
      ? ""
      : `<div class="tabs" role="tablist">${TABS.map(
          ([k, n]) =>
            `<button role="tab" class="tab ${k === this._tab ? "aktiv" : ""}" data-tab="${k}" aria-selected="${k === this._tab}">${n}${PebsWeitergeben.claudeZahl(this, cz[k])}</button>`
        ).join("")}</div>`;
    this.shadowRoot.innerHTML = `${STIL}<ha-card class="${schmal ? "schmal" : ""}">${this._kopf(d)}${tabs}<div class="inhalt">${inhalt}</div></ha-card>`;
    // ab 1.10.0: Erklärungen hinter dem Fragezeichen über der Karte – nur zum offenen Reiter (bzw. je Abschnitt bei „alles“)
    const offen = bereiche[this._tab] ? this._tab : "uebersicht";
    PebsLeiste.zeichnen(this, {
      hilfe: () => [
        ...(alles ? TABS.map(([k, n]) => [`Zum Abschnitt „${n}“`, this._hilfeTab(k, d)]) : [[`Zum Reiter „${(TABS.find((x) => x[0] === offen) || TABS[0])[1]}“`, this._hilfeTab(offen, d)]]),
        ["Allgemein", this._hilfeAllgemein(d)],
      ],
      neu: () => this._zeichnen(),
    });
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

  // Weitergeben (Kopieren, Teilen, Als Aufgabe, Claude fragen) – Text aus der Anzeige des Bereichs
  _wg(d, id, titel, bereich, kompakt = false) {
    const auto = d.fahrzeug || "Leasing";
    return PebsWeitergeben.knoepfe(this, { id: `${auto}:${id}`, titel: `Leasing ${auto}: ${titel}`, dom: bereich, quelle: HERKUNFT, tags: ["Auto"] }, { kompakt });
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
      "<b>Fragezeichen und Zahnrad (neu in 1.10):</b> Alle Erklärungen stehen jetzt hinter dem <b>Fragezeichen</b> rechts über der Karte – immer nur die zu dem, was gerade offen ist, und darunter „Allgemein“. Das <b>Zahnrad</b> daneben öffnet die Einstellungen; bei dieser Karte sind das die Schalter „Im Menü mitzählen“. Nur die beiden Zeichen öffnen. Der Bereich geht direkt darunter auf (Erklärungen grün, Einstellungen blau umrandet) und lässt sich oben und unten über die Zeile mit dem Pfeil schließen.",
      "<b>Auf- und Zuklappen (neu in 1.10):</b> Jede aufklappbare Zeile zeigt rechts einen Doppelpfeil und reagiert auf ganzer Breite. Ist sie offen, steht an ihrem Ende die Zeile „Zuklappen“; ein Tipp auf die offene Überschrift schließt sie ebenfalls. Neu in 1.10.1: Aufklappbare Zeilen sind hinterlegt (zugeklappt grau, offen hellgrün bzw. in den Einstellungen hellblau) und schmaler, in den Einstellungen gibt es keine Trennlinien und Leerräume mehr vor den Überschriften, und die Versionsnummer steht rechts in der Kopfzeile neben dem Pfeil.",
      "<b>Fragen an Claude als orange Zahl (neu in 1.8):</b> Fragst du Claude unter einem Eintrag, steht eine orange Zahl mit Sprechblase am Knopf „Claude fragen“ und am Reiter, an dem du gefragt hast – vom Absenden, bis du die Antwort gesehen hast. Links im Menü zählt sie unter „Fragen an Claude“ (peBs Menü-Zahlen, ausgeschaltet grau).",
      "Die erlaubten Kilometer laufen <b>tagesgenau</b> auf: km pro Jahr ÷ 365,25 je Tag. Eine Vertragsänderung gilt ab ihrem Datum – die Zeit davor behält ihre bisherigen km pro Jahr. Nennt der Leasinggeber eine Gesamtlaufleistung, richtet sich die Soll-Kurve danach.",
      "Die Raten zählen wie beim Leasinggeber: Kalendermonate, erster und letzter Monat anteilig, fällig am Monatsersten.",
      "Der Tachostand kommt aus dem Kilometer-Sensor des Autos, der Verlauf aus der Langzeitstatistik von Home Assistant. Aussetzer wie 0 km, Rücksprünge oder unmögliche Sprünge werden übergangen; Monate nach einer Datenlücke gelten als geschätzt.",
      d.freikm ? `Freikilometer (${esc(km(d.freikm))}) zählen als ${d.freikm_art === "freigrenze" ? "Freigrenze: Wird sie überschritten, zählt jeder Mehrkilometer" : "Freibetrag: Berechnet werden nur die Kilometer über der Toleranz"}.` : "",
      "Vertragsänderungen und Angebote trägst du unter Einstellungen → Geräte &amp; Dienste → peBs Leasingrechner → Konfigurieren ein – nur, was sich ändert. Ein Angebot wird nur gegengerechnet, bis du es annimmst.",
      "<b>Markieren und kopieren:</b> Texte und Zahlen lange antippen (Handy, Tablet) oder mit der Maus ziehen bzw. doppelt klicken – dann wie gewohnt kopieren. Solange etwas markiert ist, aktualisiert sich die Karte nicht, damit die Markierung bleibt; danach holt sie es nach. In Diagrammen zeigt ein Tipp auf einen Balken, Punkt oder ein Stück die Werte in einem Zettel: Er bleibt stehen, bis du daneben tippst, lässt sich markieren und hat „Kopieren“ für alles.",
      "<b>✕ zum Leeren:</b> Im Textfeld von „Claude fragen“ bzw. „Antworten“ steht oben rechts ein ✕, sobald etwas drinsteht und du darin schreibst (am Rechner auch beim Darüberfahren). Ein Tipp darauf leert das Feld, Strg+Z holt den Text gleich danach zurück.",
      `<b>Weitergeben und fragen:</b> Unter der Einschätzung, den Prognosen, den Kosten, dem Abgleich mit dem Konto, jedem Angebot und jedem Vertragsstand stehen ${"<b>Kopieren</b>, <b>Teilen</b>, <b>Als Aufgabe</b> und <b>Claude fragen</b>"}. Kopiert und geteilt wird, was dort zu sehen ist; Teilen schickt es an eine App (in der Android-App von Home Assistant „Teilen mit …“, dort „Nur einmal“ wählen), Als Aufgabe öffnet das Formular von peBs Familienaufgaben vorausgefüllt (Tag #Auto, danach steht dort „Als Aufgabe angelegt: …“ mit Link – auf jedem Gerät, erledigte mit „erledigt“ dahinter), Claude fragen schickt die Frage samt Text an den peBs Assistenten – die Antwort steht darunter. Unter der letzten Antwort von Claude steht <b>Antworten</b> (neu in 1.7): Das Feld öffnet sich genau dort, und Claude sieht beim Antworten seine Antwort davor.`,
      d.konto?.verfuegbar ? `Mit peBs Kontoauszüge werden die Abbuchungen${d.leasinggeber ? ` von ${esc(d.leasinggeber)}` : ""} stündlich mit den Raten laut Vertrag verglichen (Tab Kosten); gespeichert wird davon nichts.` : "",
      "<b>Ansicht bleibt stehen (neu in 1.6):</b> Was du antippst, bleibt an seiner Stelle auf dem Bildschirm – auch wenn die Karte neu zeichnet oder kurz lädt. Verschwindet es (etwa weil es erledigt ist), rückt das Nächste an seinen Platz. Aufgeklapptes rollt nur so weit ins Bild, dass sein Anfang zu sehen ist – nie mehr von selbst ganz nach oben. Sobald du selbst rollst, hält die Karte nichts mehr fest.",
      "<b>Volle Breite:</b> Die Karte nutzt immer die ganze Breite des Fensters – am Handy, am Tablet und am Rechner.",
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
        "Unter der Einschätzung (Empfehlung und Punkte): <b>Kopieren</b>, <b>Teilen</b>, <b>Als Aufgabe</b> und <b>Claude fragen</b> – z. B. „Lohnt sich ein Kilometerpaket?“ an Claude.",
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
        "Unter der Prognose, „Prognosen im Vergleich“ und „Was wäre, wenn …“: <b>Kopieren</b>, <b>Teilen</b>, <b>Als Aufgabe</b> und <b>Claude fragen</b>.",
      ],
      kosten: [
        "Die Kacheln zeigen aktuelle Rate, bisher bezahlt, noch offen und die Gesamtkosten samt Prognose der Kilometer-Abrechnung – auch je Monat und je Kilometer.",
        "„Wofür das Geld geht“ teilt in bezahlte und offene Raten, Sonderzahlung und Einmaliges sowie die Kilometer-Abrechnung laut Prognose (oder eine Erstattung); dazu die Monatsraten und der Erstvertrag gegen den heutigen Vertrag.",
        "<b>Abgleich mit dem Konto</b> (mit peBs Kontoauszüge): bezahlt laut Konto gegen fällig laut Vertrag. Auffällig sind doppelte Abbuchungen (mit der Frist für die Rückgabe der Lastschrift), fehlende Raten, mehr oder weniger abgebucht und „Seit … wird eine andere Rate abgebucht“ – dann eine Vertragsänderung eintragen.",
        "Unter „Wofür das Geld geht“, dem Abgleich mit dem Konto und dem Vergleich Erstvertrag/heute: <b>Kopieren</b>, <b>Teilen</b>, <b>Als Aufgabe</b> und <b>Claude fragen</b>.",
      ],
      vertrag: [
        "Stammdaten des Vertrags und ein Laufzeitbalken mit allen Vertragsabschnitten und dem ursprünglichen Ende.",
        "Vertragswerte des Erstvertrags neben den heutigen und eine Zeitachse aller Änderungen.",
        "Eingetragene Angebote werden gegengerechnet: was sich mit und ohne Angebot ändert.",
        "Unter jedem Angebot: <b>Kopieren</b>, <b>Teilen</b>, <b>Als Aufgabe</b> und <b>Claude fragen</b> – z. B. als Aufgabe „Angebot bis … beantworten“.",
      ],
      historie: [
        "Der Erstvertrag und jede Änderung stehen als eigene Zeile. Geänderte Werte sind farbig, mit dem Wert davor.",
        "Je Stand siehst du die Kosten pro Monat und den Unterschied zum Stand davor. Angebote stehen gestrichelt am Ende.",
        "Darunter folgen die Details je Stand.",
        "Unter jedem Vertragsstand: <b>Kopieren</b>, <b>Teilen</b>, <b>Als Aufgabe</b> und <b>Claude fragen</b>.",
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
      ${d.empfehlung || punkte.length ? `<div class="einschaetzung">${d.empfehlung ? `<div class="hinweis">${esc(d.empfehlung)}</div>` : ""}
      ${punkte.length ? `<div class="punkte">${punkte.map(([f, t]) => `<div class="punkt ${f}">${t}</div>`).join("")}</div>` : ""}${this._wg(d, "einschaetzung", "Einschätzung", ".einschaetzung")}</div>` : ""}`;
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
        `<button class="knopf" data-aktion="monate"${this._alleMonate ? "" : " data-pebs-weiter"}>${this._alleMonate ? "Nur die letzten 12 Monate" : `Alle ${(c.monate || []).length} Monate anzeigen`}</button>`
      )}`;
  }

  // ---------------------------------------------------------------------------------------------- Prognose

  _prognose(d) {
    const c = d.cockpit;
    const wg = (id, titel) => this._wg(d, id, titel, ".karte");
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
      <div class="prognose-kurz"><div class="kacheln">
        ${kachel("Tacho am Ende", km(d.prognose_km_stand_ende), `am ${datum(d.ende)}`)}
        ${kachel("Differenz", vz(d.prognose_differenz), (d.prognose_differenz || 0) > 0 ? "mehr als erlaubt" : "weniger als erlaubt", farbe(d.prognose_differenz))}
        ${kachel(
          abr > 0 ? "Nachzahlung" : abr < 0 ? "Erstattung" : "Abrechnung",
          eur(Math.abs(abr)),
          abr ? `${zahl(d.prognose_abrechnung_km)} km × ${satz(abr > 0 ? d.mehrkm_satz : d.minderkm_satz)}` : "innerhalb der Freikilometer",
          farbe(abr)
        )}
        ${kachel("Bei Vertragstempo", abrechnungText(d.abrechnung_vertragstempo), "wenn du ab heute genau im Vertrag fährst", farbe(d.abrechnung_vertragstempo))}
      </div>${this._wg(d, "prognose", `Prognose bis ${datum(d.ende)} (${d.basis_name || "Basis"})`, ".prognose-kurz")}</div>
      ${karte("Tachostand am Vertragsende je Prognose-Basis", balken, "")}
      ${karte(
        "Prognosen im Vergleich",
        tabelle(["Basis", "km/Jahr", "Tacho am Ende", "Differenz", "Abrechnung"], zeilen, ["", "nur-breit", "nur-breit", "", ""]),
        wg("prognosen", "Prognosen im Vergleich")
      )}
      ${karte(
        "Was wäre, wenn du ab jetzt … km pro Monat fährst?",
        tabelle(["km/Monat", "km/Jahr", "Tacho am Ende", "Differenz", "Abrechnung"], szenarien, ["", "nur-breit", "nur-breit", "", ""]),
        d.freikm
          ? `<div class="klein dunkel">Mit ${km(d.freikm)} Freikilometern (${d.freikm_art === "freigrenze" ? "Freigrenze" : "Freibetrag"}); Minderkilometer höchstens ${feldWert(
              "minderkm_max",
              d.minderkm_max
            )}.</div>${wg("szenarien", "Was wäre, wenn …")}`
          : wg("szenarien", "Was wäre, wenn …")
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
          `${v.fazit ? `<div class="hinweis">${esc(v.fazit)}</div>` : ""}${this._wg(d, "vertragsvergleich", "Erstvertrag gegen heutigen Vertrag", ".karte")}`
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
      ${karte("Wofür das Geld geht", stapel, this._wg(d, "kosten", "Wofür das Geld geht", ".karte"))}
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
    return karte("Abgleich mit dem Konto", `${kacheln}${punkte}${erstattet}${tabelle(["Monat", "Vertrag", "Abgebucht", "Ergebnis"], zeilen)}`, fuss + this._wg(d, "konto", "Abgleich mit dem Konto", ".karte"));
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
          ${this._wg(d, `angebot:${a.titel}|${a.datum}`, `Angebot „${a.titel}“`, ".angebot", true)}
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
          ${this._wg(d, `stand:${z.art}|${z.datum}|${z.titel}`, `${name} vom ${datum(z.datum)}${z.titel ? ` – ${z.titel}` : ""}`, ".eintrag", true)}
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
  .einschaetzung, .prognose-kurz { display: flex; flex-direction: column; gap: 8px; }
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
    documentationURL: "https://github.com/bryce2071/peBs-ha-leasinganalyse",
  });
  console.info(
    `%c peBs Leasing-Cockpit %c ${KARTE_VERSION} `,
    "background:#8e5cd9;color:#fff;border-radius:3px 0 0 3px",
    "background:#555;color:#fff;border-radius:0 3px 3px 0"
  );
}
