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
    try { console.log("hole", url); const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Maschinenpark-Hof-Teigeler/1.0" }, signal: AbortSignal.timeout(60000) });
      if (r.ok) { const j = await r.json(); log.push(`${pfad} ${JSON.stringify(q)} -> ${Array.isArray(j)?j.length:"?"} Zeilen`); return Array.isArray(j) ? j : []; }
      log.push(`${pfad} HTTP ${r.status}`); } catch (e) { log.push(`${pfad} Fehler ${e.message}`); }
    await new Promise(r => setTimeout(r, 3000));
  }
  return null;
}
const DE = { "Feed wheat":"Futterweizen","Milling wheat":"Brotweizen","Bread wheat":"Brotweizen","Soft wheat":"Weizen","Durum wheat":"Hartweizen",
  "Feed barley":"Futtergerste","Malting barley":"Braugerste","Barley":"Gerste","Feed maize":"Körnermais","Maize":"Körnermais","Rye":"Roggen","Feed rye":"Futterroggen","Bread rye":"Brotroggen",
  "Oats":"Hafer","Feed oats":"Futterhafer","Triticale":"Triticale","Rapeseed":"Raps","Sunflower seed":"Sonnenblumen","Soya beans":"Sojabohnen","Soybeans":"Sojabohnen",
  "Rapeseed meal":"Rapsschrot","Rapeseed oil":"Rapsöl","Soya bean meal":"Sojaschrot","Sunflower meal":"Sonnenblumenschrot","Peas":"Erbsen","Field beans":"Ackerbohnen" };
const de = s => DE[s] || s;
const reihen = new Map();
function add(id, o, datum, preis) {
  if (!datum || !isFinite(preis)) return;
  if (!reihen.has(id)) reihen.set(id, { id, ...o, p: [] });
  reihen.get(id).p.push([datum, Math.round(preis*100)/100]);
}
const q0 = { memberStateCodes: "DE", beginDate: tag(von), endDate: tag(heute) };

// Getreide
const ce = await hole("/cereal/prices", q0);
const combos = new Map();
for (const r of ce || []) {
  const k = `${r.productName}|${r.marketName}|${r.stageName}`; combos.set(k, (combos.get(k)||0)+1);
  add("ce:"+k, { g:"Getreide", n: de(r.productName), ort: [r.marketName, r.stageName].filter(Boolean).join(" · "), e: "€/t" }, iso(r.beginDate), zahl(r.price));
}
// Ölsaaten
const oi = await hole("/oilseeds/prices", q0);
for (const r of oi || []) {
  const k = `${r.product}|${r.productType}|${r.market}|${r.marketStage}`; combos.set(k, (combos.get(k)||0)+1);
  add("oi:"+k, { g:"Ölsaaten", n: de(r.product) + (r.productType && !/seed|bean/i.test(r.productType) ? " " + de(r.productType) : ""), ort: [r.market, r.marketStage].filter(Boolean).join(" · "), e: /ton/i.test(r.unit||"") ? "€/t" : (r.unit||"") }, iso(r.beginDate), zahl(r.price));
}
// Schweine (Schlachtschweine E, S; Ferkel)
for (const [cls, name, e] of [["E","Schlachtschweine Klasse E","€/100 kg SG"],["S","Schlachtschweine Klasse S","€/100 kg SG"],["Piglet","Ferkel","€/Stück"]]) {
  const pg = await hole("/pigmeat/prices", { ...q0, pigClasses: cls });
  for (const r of pg || []) { combos.set(`pig|${r.pigClass}|${r.unit}`, (combos.get(`pig|${r.pigClass}|${r.unit}`)||0)+1);
    add("pig:"+cls, { g:"Schweine", n:name, ort:"Deutschland", e: cls==="Piglet" && r.unit && !/head|piece|stück/i.test(r.unit) ? `€/${r.unit}` : e }, iso(r.beginDate), zahl(r.price)); }
}
// Rohmilch (monatlich)
const mi = await hole("/rawMilk/prices", { ...q0, beginDate: tag(von) });
for (const r of mi || []) { const d = iso(r.beginDate) || (r.year && r.month ? `${r.year}-${String(new Date(`${r.month} 1 2000`).getMonth()+1).padStart(2,"0")}-01` : null);
  combos.set(`milk|${r.product}|${r.unit}`, 1); add("milk:"+r.product, { g:"Milch", n: r.product==="Raw Milk"?"Rohmilch":(r.product||"Milch"), ort:"Deutschland", e: r.unit||"€/100 kg" }, d, zahl(r.price)); }
// Dünger (monatlich, EU-Durchschnitt bzw. Mitgliedstaaten)
const jahr = heute.getFullYear(), fe = await hole("/fertiliser/prices", { years: `${jahr-2},${jahr-1},${jahr}` });
const MON = {Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12};
const DUE = { "CAN":"Kalkammonsalpeter (KAS)","Urea":"Harnstoff","DAP":"DAP","Ammonium nitrate":"Ammonnitrat","UAN":"AHL (UAN)","Potash":"Kali","MOP":"Kali (MOP)","TSP":"Triplesuperphosphat" };
for (const r of fe || []) { const ms = r.memberStateName||""; combos.set(`fert|${ms}|${r.product}|${r.unit}`, 1);
  if (!/germany|deutschland|european union|^eu/i.test(ms)) continue;
  const m = MON[String(r.month).slice(0,3)] || +r.month; if (!m) continue;
  add(`fert:${ms}:${r.product}`, { g:"Dünger", n: DUE[r.product]||r.product, ort: /germany/i.test(ms)?"Deutschland":"EU-Durchschnitt", e: r.unit||"€/t" }, `${r.year}-${String(m).padStart(2,"0")}-01`, zahl(r.price)); }

// zusammenstellen
const alt = existsSync("markt/preise.json") ? JSON.parse(readFileSync("markt/preise.json","utf8")) : null;
let liste = [...reihen.values()].map(r => { const p = [...new Map(r.p.sort((a,b)=>a[0].localeCompare(b[0]))).entries()]; return { ...r, p }; })
  .filter(r => r.p.length >= 2 && r.p[r.p.length-1][0] >= new Date(heute - 200*864e5).toISOString().slice(0,10));
const GR = ["Getreide","Ölsaaten","Schweine","Milch","Dünger"];
liste.sort((a,b) => GR.indexOf(a.g)-GR.indexOf(b.g) || a.n.localeCompare(b.n,"de") || a.ort.localeCompare(b.ort,"de"));
if (!liste.length && alt) { console.log("Keine neuen Daten – alter Stand bleibt."); liste = alt.reihen; }
const out = { stand: heute.toISOString(), quelle: "EU-Kommission, Agri-food Data Portal (DG AGRI)", quelleUrl: "https://agridata.ec.europa.eu/", reihen: liste };
writeFileSync("markt/preise.json", JSON.stringify(out));
writeFileSync("markt/abruf-log.txt", [...log, "", "Kombinationen:", ...[...combos].map(([k,v])=>`${v}\t${k}`).sort()].join("\n"));
console.log(log.join("\n")); console.log(`${liste.length} Reihen`);
