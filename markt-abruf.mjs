// Holt wöchentliche Agrarpreise für Deutschland aus dem Agri-food Data Portal der EU-Kommission
// (frei, ohne Schlüssel) und schreibt markt/preise.json für die App. Läuft per GitHub Action.
import { writeFileSync, readFileSync, existsSync } from "node:fs";
const BASE = "https://api.tech.ec.europa.eu/agrifood/api";
const tag = d => `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`;
const heute = new Date(), von = new Date(heute - 740*864e5);
const iso = s => { const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(s||""); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const zahl = p => typeof p === "number" ? p : parseFloat(String(p||"").replace(/[^\d.,-]/g,"").replace(/,(?=\d{3}\b)/g,"").replace(",", "."));
const log = [];
async function hole(pfad, q) {
  const url = `${BASE}${pfad}?${new URLSearchParams(q).toString().replace(/%2C/g,",").replace(/%2F/g,"/")}`;
  for (let i = 0; i < 3; i++) {
    try { console.log("hole", url); const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Maschinenpark-Hof-Teigeler/1.0" }, signal: AbortSignal.timeout(90000) });
      if (r.ok) { const j = await r.json(); log.push(`${pfad} ${JSON.stringify(q)} -> ${Array.isArray(j)?j.length:"?"} Zeilen`); return Array.isArray(j) ? j : []; }
      log.push(`${pfad} HTTP ${r.status}`); } catch (e) { log.push(`${pfad} Fehler ${e.message}`); }
    await new Promise(r => setTimeout(r, 10000));
  }
  return null;
}
const DE = { "Feed wheat":"Futterweizen","Milling wheat":"Brotweizen","Bread wheat":"Brotweizen","Soft wheat":"Weizen","Durum wheat":"Hartweizen",
  "Feed barley":"Futtergerste","Malting barley":"Braugerste","Barley":"Gerste","Feed maize":"Körnermais","Maize":"Körnermais","Rye":"Roggen","Feed rye":"Futterroggen","Bread rye":"Brotroggen",
  "Oats":"Hafer","Feed oats":"Futterhafer","Triticale":"Triticale","Rapeseed":"Raps","Sunflower seed":"Sonnenblumen","Soya beans":"Sojabohnen","Soybeans":"Sojabohnen",
  "Rapeseed meal":"Rapsschrot","Rapeseed oil":"Rapsöl","Soya bean meal":"Sojaschrot","Sunflower meal":"Sonnenblumenschrot","Peas":"Erbsen","Field beans":"Ackerbohnen" };
const de = s => DE[s] || s;
const reihen = new Map();
const ALT = existsSync("markt/preise.json") ? JSON.parse(readFileSync("markt/preise.json","utf8")) : null;
for (const r of (ALT && ALT.reihen) || []) if (!/^milk:/.test(r.id) && !(/^pig:(E|S)$/.test(r.id) && r.e !== "€/kg SG")) reihen.set(r.id, { ...r, p: [...r.p] });
function add(id, o, datum, preis) {
  if (!datum || !isFinite(preis)) return;
  if (!reihen.has(id)) reihen.set(id, { id, ...o, p: [] });
  reihen.get(id).p.push([datum, Math.round(preis*1000)/1000]);
}
const q0 = { memberStateCodes: "DE", beginDate: tag(von), endDate: tag(heute) };
const hat = pre => [...reihen.keys()].some(k => k.startsWith(pre));
async function holeStuecke(pfad, q, pre) {
  const start = hat(pre) ? new Date(heute - 70*864e5) : von, alle = [];let ok = false;
  for (let a = new Date(start); a < heute; a = new Date(+a + 91*864e5)) {
    const b = new Date(Math.min(+a + 90*864e5, +heute));
    const t = await hole(pfad, { ...q, beginDate: tag(a), endDate: tag(b) });
    if (t) { ok = true; alle.push(...t); }
  }
  return ok ? alle : null;
}

// Getreide
const ce = await holeStuecke("/cereal/prices", q0, "ce:");
const combos = new Map();
for (const r of ce || []) {
  const k = `${r.productName}|${r.marketName}|${r.stageName}`; combos.set(k, (combos.get(k)||0)+1);
  add("ce:"+k, { g:"Getreide", n: de(r.productName), ort: [r.marketName, r.stageName].filter(Boolean).join(" · "), e: "€/t" }, iso(r.beginDate), zahl(r.price));
}
// Ölsaaten
const oi = await holeStuecke("/oilseeds/prices", q0, "oi:");
for (const r of oi || []) {
  const k = `${r.product}|${r.productType}|${r.market}|${r.marketStage}`; combos.set(k, (combos.get(k)||0)+1);
  add("oi:"+k, { g:"Ölsaaten", n: de(r.product) + (r.productType && !/seed|bean/i.test(r.productType) ? " " + de(r.productType) : ""), ort: [r.market, r.marketStage].filter(Boolean).join(" · "), e: /ton/i.test(r.unit||"") ? "€/t" : (r.unit||"") }, iso(r.beginDate), zahl(r.price));
}
// Schweine (Schlachtschweine E, S; Ferkel)
for (const [cls, name, e] of [["E","Schlachtschweine Klasse E","€/kg SG"],["S","Schlachtschweine Klasse S","€/kg SG"],["Piglet","Ferkel","€/Stück"]]) {
  const pg = await holeStuecke("/pigmeat/prices", { ...q0, pigClasses: cls }, "pig:"+cls);
  for (const r of pg || []) { combos.set(`pig|${r.pigClass}|${r.unit}`, (combos.get(`pig|${r.pigClass}|${r.unit}`)||0)+1);
    const pr = zahl(r.price); add("pig:"+cls, { g:"Schweine", n:name, ort:"Deutschland (EU-Meldung)", e: cls==="Piglet" ? "€/Ferkel" : e }, iso(r.beginDate), cls==="Piglet" ? pr : pr/100); }
}
// Dünger (monatlich, EU-Durchschnitt bzw. Mitgliedstaaten)
const jahr = heute.getFullYear(), fe = await hole("/fertiliser/prices", { years: hat("fert:") ? `${jahr-1},${jahr}` : `${jahr-2},${jahr-1},${jahr}` });
const MON = {Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12};
const DUE = { "CAN":"Kalkammonsalpeter (KAS)","Urea":"Harnstoff","DAP":"DAP","Ammonium nitrate":"Ammonnitrat","UAN":"AHL (UAN)","Potash":"Kali","MOP":"Kali (MOP)","TSP":"Triplesuperphosphat" };
for (const r of fe || []) { const ms = r.memberStateName||""; combos.set(`fert|${ms}|${r.product}|${r.unit}`, 1);
  if (!/germany|deutschland|european union|^eu/i.test(ms)) continue;
  const m = MON[String(r.month).slice(0,3)] || +r.month; if (!m) continue;
  add(`fert:${ms}:${r.product}`, { g:"Dünger", n: DUE[r.product]||r.product, ort: /germany/i.test(ms)?"Deutschland":"EU-Durchschnitt", e: r.unit||"€/t" }, `${r.year}-${String(m).padStart(2,"0")}-01`, zahl(r.price)); }

// Beschriftung aus dem Schlüssel ableiten (gilt auch für alte Reihen)
const NAME = { ...DE, "Breadmaking common wheat":"Brotweizen","Milling wheat":"Brotweizen","Milling rye":"Brotroggen","Rye of breadmaking quality":"Brotroggen",
  "Wheat bran":"Weizenkleie","Crude rape oil":"Rapsöl (roh)","Crude soya bean oil":"Sojaöl (roh)","Soya meal":"Sojaschrot","Sunflower seed meal":"Sonnenblumenschrot",
  "Rapeseed meal":"Rapsschrot","Sunflower seed":"Sonnenblumen","Soya beans":"Sojabohnen","Rapeseed":"Raps" };
const STUFE = s => { s = s || "";
  if (/departure from silo|depsilo/i.test(s)) return "ab Lager"; if (/^fob/i.test(s)) return "FOB"; if (/^cif/i.test(s)) return "CIF";
  if (/depprod/i.test(s)) return "ab Werk"; if (/not specified/i.test(s)) return ""; return s; };
const ORT = m => !m || /not defined/i.test(m) ? "" : /national average/i.test(m) ? "Bundesschnitt" : m;
const FUTTER = /kleie|schrot|öl/i;
function beschriften(r) {
  const [art, rest] = [r.id.slice(0, r.id.indexOf(":")), r.id.slice(r.id.indexOf(":") + 1)];
  if (art === "ce") { const [pr, m, st] = rest.split("|"); const n = NAME[pr] || pr;
    return { ...r, n, g: FUTTER.test(n) ? "Futtermittel" : "Getreide", ort: [ORT(m), STUFE(st)].filter(Boolean).join(" · ") }; }
  if (art === "oi") { const [pr, typ, m, st] = rest.split("|"); let n = NAME[pr] || pr; if (typ && !/standard/i.test(typ)) n += " " + typ.replace("protein content", "Protein");
    const ms = /köln/i.test(st) ? "Köln" : ORT(m);
    return { ...r, n, g: FUTTER.test(n) ? "Futtermittel" : "Ölsaaten", ort: [ms, STUFE(st)].filter(Boolean).join(" · ") }; }
  if (art === "fert") { const pr = rest.split(":").pop(); const n = /^N /.test(pr) ? "Stickstoffdünger (N)" : /^P /.test(pr) ? "Phosphatdünger (P)" : /^K /.test(pr) ? "Kalidünger (K)" : pr;
    return { ...r, n, e: "€/t", ort: "EU-Durchschnitt" }; }
  if (art === "pig") return { ...r, ort: "Deutschland (EU-Meldung)", e: rest === "Piglet" ? "€/Ferkel" : "€/kg SG" };
  return r;
}
// zusammenstellen
let liste = [...reihen.values()].map(beschriften).map(r => { const p = [...new Map(r.p.sort((a,b)=>a[0].localeCompare(b[0]))).entries()]; return { ...r, p }; })
  .filter(r => r.p.length >= 4 && r.p[r.p.length-1][0] >= new Date(heute - (r.g === "Dünger" ? 150 : 75)*864e5).toISOString().slice(0,10));
const GR = ["Schweine","Getreide","Ölsaaten","Futtermittel","Dünger"];
liste.sort((a,b) => GR.indexOf(a.g)-GR.indexOf(b.g) || a.n.localeCompare(b.n,"de") || a.ort.localeCompare(b.ort,"de"));

const out = { stand: heute.toISOString(), quelle: "EU-Kommission, Agri-food Data Portal (DG AGRI)", quelleUrl: "https://agridata.ec.europa.eu/", reihen: liste };
writeFileSync("markt/preise.json", JSON.stringify(out));
writeFileSync("markt/abruf-log.txt", [...log, "", "Kombinationen:", ...[...combos].map(([k,v])=>`${v}\t${k}`).sort()].join("\n"));
console.log(log.join("\n")); console.log(`${liste.length} Reihen`);
