// Holt die in Deutschland zugelassenen Pflanzenschutzmittel von der offenen BVL-Schnittstelle
// (https://psm-api.bvl.bund.de) und speichert sie als bvl/mittel.json für die Schlagkartei.
// Läuft monatlich über GitHub Actions (.github/workflows/bvl.yml). Kein Schlüssel nötig.
import { readFile, writeFile, mkdir } from "node:fs/promises";

const BASE = "https://psm-api.bvl.bund.de/ords/psm/api-v1/";

// Alle Seiten einer Tabelle holen (die Schnittstelle liefert seitenweise)
async function alle(tabelle) {
  const out = [];
  let url = `${BASE}${tabelle}/?limit=500&offset=0`, runden = 0;
  while (url && runden++ < 3000) {
    const r = await fetch(url, { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(`${tabelle}: HTTP ${r.status}`);
    const j = await r.json();
    const items = Array.isArray(j.items) ? j.items : Array.isArray(j) ? j : [];
    out.push(...items);
    const next = (j.links || []).find(l => l.rel === "next");
    url = j.hasMore ? (next ? next.href : `${BASE}${tabelle}/?limit=500&offset=${(j.offset || 0) + items.length}`) : null;
  }
  return out;
}
const feld = (o, re) => Object.keys(o).find(k => re.test(k)) || "";

const mittel = await alle("mittel");
if (!mittel.length) throw new Error("Keine Mittel erhalten");
console.log("Felder der Tabelle mittel:", Object.keys(mittel[0]).join(", "));
const NAME = feld(mittel[0], /mittelname/i) || feld(mittel[0], /name/i);
const KENNR = feld(mittel[0], /^kennr$/i) || feld(mittel[0], /kennr|zulassungsn/i);
const ENDE = feld(mittel[0], /zul_?ende/i) || feld(mittel[0], /ende/i);
if (!NAME || !KENNR) throw new Error("Spalten für Name oder Zulassungsnummer nicht gefunden");

let stand = "";
try {
  const s = await alle("stand");
  const v = s[0] && Object.values(s[0]).find(x => /\d{4}-\d{2}-\d{2}/.test(String(x)));
  stand = v ? String(v).slice(0, 10) : "";
} catch (e) { console.log("Stand nicht abrufbar:", e.message); }

const seen = new Map();
for (const m of mittel) {
  const n = String(m[NAME] ?? "").trim(), k = String(m[KENNR] ?? "").trim();
  if (n && k) seen.set(n + "|" + k, [n, k, m[ENDE] ? String(m[ENDE]).slice(0, 10) : ""]);
}
const list = [...seen.values()].sort((a, b) => a[0].localeCompare(b[0], "de"));

// Nur schreiben, wenn sich etwas geändert hat (sonst kein Commit)
let alt = null;
try { alt = JSON.parse(await readFile("bvl/mittel.json", "utf8")); } catch (_) {}
if (alt && alt.stand === stand && JSON.stringify(alt.list) === JSON.stringify(list)) {
  console.log(`Unverändert: ${list.length} Mittel, Stand ${stand || "unbekannt"}`);
} else {
  await mkdir("bvl", { recursive: true });
  await writeFile("bvl/mittel.json", JSON.stringify({
    stand, abgerufen: new Date().toISOString().slice(0, 10), quelle: "BVL psm-api",
    spalten: { name: NAME, kennr: KENNR, ende: ENDE }, list
  }));
  console.log(`Gespeichert: ${list.length} Mittel, Stand ${stand || "unbekannt"}`);
}

// ---------- Pflichten je Mittel: Auflagen (NB6621/NB6623), Wartezeiten und BBCH-Stadien je Kultur ----------
// Spaltennamen werden tolerant gesucht; bvl/schema.json hält die echten Spalten + Beispielzeilen fest.
const schema = {};
async function tab(name) {
  try { const r = await alle(name); schema[name] = { n: r.length, spalten: r[0] ? Object.keys(r[0]) : [], beispiel: r.slice(0, 3) }; console.log(`${name}: ${r.length} Zeilen`); return r; }
  catch (e) { schema[name] = { fehler: e.message }; console.log(`${name} nicht abrufbar:`, e.message); return []; }
}
const norm = k => String(k ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
const zahl = v => { const m = String(v ?? "").match(/\d+/); return m ? +m[0] : null; };
const [awg, awgKultur, awgWz, auflagen] = [await tab("awg"), await tab("awg_kultur"), await tab("awg_wartezeit"), await tab("auflagen")];

const det = {}, bienenCodes = new Set();               // kennr(normiert) -> { t:1 (NB6621), m:1 (NB6623), w:{EPPO:Tage}, b:{EPPO:[von,bis]} }
const D = k => det[k] || (det[k] = {});
const awgKennr = new Map();   // awg_id -> kennr(normiert)
if (awg.length) {
  const A = awg[0], ID = feld(A, /^awg_id$/i), KN = feld(A, /^kennr$/i);
  const SV = feld(A, /stadium_kultur_von|stadium_von/i), SB = feld(A, /stadium_kultur_bis|stadium_bis/i);
  console.log("awg-Spalten:", Object.keys(A).join(", "));
  const kultByAwg = new Map();
  if (awgKultur.length) {
    const K = awgKultur[0], KID = feld(K, /^awg_id$/i), KK = feld(K, /^kultur$/i) || feld(K, /kultur/i), AUS = feld(K, /ausgenommen/i);
    for (const r of awgKultur) { if (AUS && /^(j|ja|true|1)$/i.test(String(r[AUS]))) continue; const a = r[KID]; if (!kultByAwg.has(a)) kultByAwg.set(a, []); kultByAwg.get(a).push(String(r[KK] || "").trim()); }
  }
  for (const r of awg) {
    const id = r[ID], k = norm(r[KN]); if (!id || !k) continue; awgKennr.set(id, k);
    const v = SV ? zahl(r[SV]) : null, b = SB ? zahl(r[SB]) : null;
    if (v != null || b != null) for (const ku of kultByAwg.get(id) || []) {
      const o = D(k).b || (D(k).b = {}), alt = o[ku];
      const nv = v ?? 0, nb = b ?? 99;   // mehrere Indikationen: weitesten Bereich nehmen
      o[ku] = alt ? [Math.min(alt[0], nv), Math.max(alt[1], nb)] : [nv, nb];
    }
  }
}
if (awgWz.length) {
  const W = awgWz[0], ID = feld(W, /^awg_id$/i), KU = feld(W, /^kultur$/i) || feld(W, /kultur/i), T = feld(W, /gesetzt_wartezeit$/i) || feld(W, /wartezeit$/i) || feld(W, /tage/i);
  console.log("awg_wartezeit-Spalten:", Object.keys(W).join(", "));
  for (const r of awgWz) {
    const k = awgKennr.get(r[ID]), t = zahl(r[T]), ku = String(r[KU] || "").trim(); if (!k || t == null || !ku) continue;
    const o = D(k).w || (D(k).w = {}); o[ku] = Math.max(o[ku] || 0, t);   // längste Wartezeit je Kultur
  }
}
if (auflagen.length) {
  const U = auflagen[0], EB = feld(U, /^ebene$/i), AU = feld(U, /^auflage$/i) || feld(U, /auflage/i);
  console.log("auflagen-Spalten:", Object.keys(U).join(", "));
  for (const r of auflagen) {
    const code = String(r[AU] || "").toUpperCase(); if (!/^NB66/.test(code)) continue;
    const e = String(r[EB] || ""), k = awgKennr.get(e) || norm(e); if (!k) continue;
    if (code === "NB6621") D(k).t = 1; if (code === "NB6623") D(k).m = 1;
    // Bienenschutz: alle NB66…-Auflagen merken (B1 NB661/NB6611, B2 NB6621, B3 NB663, B4 NB6641, Mischungsregeln NB6612/NB6623/NB6644)
    const bl = D(k).bi || (D(k).bi = []); if (!bl.includes(code)) bl.push(code); bienenCodes.add(code);
  }
}
// ---------- Abstandsauflagen (NW = Gewässer, NT = Saumbiotope/Nichtziel) inkl. reduzierter Abstände ----------
const [redu, kode] = [await tab("auflage_redu"), await tab("kode")];
const reduBy = new Map();     // auflagenr -> {Kategorie: Abstand}
if (redu.length) {
  const R = redu[0], NR = feld(R, /^auflagenr$/i), KA = feld(R, /kategorie|klasse|abdrift/i), AB = feld(R, /redu_abstand|abstand/i);
  console.log("auflage_redu-Spalten:", Object.keys(R).join(", "));
  for (const r of redu) { const k = zahl(r[KA]), a = r[AB]; if (k == null || a == null) continue; const o = reduBy.get(r[NR]) || {}; o[k] = +a; reduBy.set(r[NR], o); }
}
const awgKult = new Map();
if (awgKultur.length) { const K = awgKultur[0], KID = feld(K, /^awg_id$/i), KK = feld(K, /^kultur$/i), AUS = feld(K, /ausgenommen/i);
  for (const r of awgKultur) { if (AUS && /^j/i.test(String(r[AUS]))) continue; if (!awgKult.has(r[KID])) awgKult.set(r[KID], []); awgKult.get(r[KID]).push(String(r[KK] || "").trim()); } }
const txt = {}, aktiv = new Set(list.map(x => norm(x[1])));
for (const c of bienenCodes) txt[c] = "";
if (auflagen.length) {
  const U = auflagen[0], EB = feld(U, /^ebene$/i), AU = feld(U, /^auflage$/i), AB = feld(U, /^abstand$/i), KU = feld(U, /^kultur$/i), NR = feld(U, /^auflagenr$/i), RA = feld(U, /^redu_abstand$/i), TE = feld(U, /anwendungstechnik/i);
  for (const r of auflagen) {
    const code = String(r[AU] || "").toUpperCase(); if (!/^(NW|NT)\d/.test(code)) continue;
    const e = String(r[EB] || ""), k = awgKennr.get(e) || norm(e); if (!k || !aktiv.has(k)) continue;
    const ku = r[KU] ? [String(r[KU]).trim()] : (awgKennr.has(e) ? awgKult.get(e) || [] : []);
    const red = reduBy.get(r[NR]) || (r[RA] != null ? { x: +r[RA] } : null);
    const eintrag = [code, r[AB] != null ? +r[AB] : null, red, ku.length ? ku : null, r[TE] || null];
    const L = D(k).a || (D(k).a = []), key = JSON.stringify(eintrag);
    if (!L.some(x => JSON.stringify(x) === key)) L.push(eintrag);
    txt[code] = "";
  }
}
if (kode.length) {
  const C = kode[0], KO = feld(C, /^kode$/i), TX = feld(C, /kodetext|text/i), SP = feld(C, /sprache/i);
  console.log("kode-Spalten:", Object.keys(C).join(", "));
  for (const r of kode) { const c = String(r[KO] || "").toUpperCase(); if (c in txt && (!SP || /de/i.test(String(r[SP] || "de"))) && !txt[c]) txt[c] = String(r[TX] || "").replace(/\s+/g, " ").trim(); }
}
const detTxt = JSON.stringify({ stand, abgerufen: new Date().toISOString().slice(0, 10), det, txt });
let detAlt = ""; try { detAlt = JSON.stringify({ ...JSON.parse(await readFile("bvl/details.json", "utf8")), abgerufen: new Date().toISOString().slice(0, 10) }); } catch (_) {}
await mkdir("bvl", { recursive: true });
if (detAlt !== detTxt) await writeFile("bvl/details.json", detTxt);
await writeFile("bvl/schema.json", JSON.stringify(schema, null, 1));
const n = Object.values(det);
console.log(`Details: ${n.length} Mittel, ${n.filter(x => x.t).length} mit NB6621, ${n.filter(x => x.m).length} mit NB6623, ${n.filter(x => x.w).length} mit Wartezeiten, ${n.filter(x => x.b).length} mit BBCH, ${n.filter(x => x.a).length} mit Abstandsauflagen, ${n.filter(x => x.bi).length} mit Bienenschutz, ${Object.values(txt).filter(Boolean).length}/${Object.keys(txt).length} Auflagentexte`);
