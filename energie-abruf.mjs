// Energiepreise Deutschland aus dem Weekly Oil Bulletin der EU-Kommission (DG ENER).
// Schreibt markt/energie.json (öffentliche Durchschnittspreise, keine Hofdaten).
import { writeFileSync } from "node:fs";
import XLSX from "xlsx";
const URL = "https://energy.ec.europa.eu/document/download/906e60ca-8b6a-44e7-8589-652854d2fd3f_en?filename=Weekly_Oil_Bulletin_Prices_History_maticni_4web.xlsx";
const log = [];
let buf = null;
for (let i = 0; i < 4 && !buf; i++) {
  try { const r = await fetch(URL, { signal: AbortSignal.timeout(120000), headers: { "User-Agent": "Mozilla/5.0 Hof-Teigeler-Maschinenpark" } });
    log.push(`Abruf ${i+1}: HTTP ${r.status} ${r.headers.get("content-type")}`); if (r.ok) buf = Buffer.from(await r.arrayBuffer()); }
  catch (e) { log.push(`Abruf ${i+1}: ${e.message}`); }
  if (!buf) await new Promise(r => setTimeout(r, 20000));
}
if (!buf) { writeFileSync("markt/energie-log.txt", log.join("\n")); process.exit(1); }
const wb = XLSX.read(buf, { cellDates: true });
const PROD = [
  ["diesel", /diesel|gas ?oil autom|automotive/i, "Diesel", "€/l", 1000, 3],
  ["heizoel", /heizöl|heating/i, "Heizöl", "€/100 l", 10, 2],
  ["lpg", /lpg|gpl|autogas/i, "Autogas (LPG)", "€/l", 1000, 3],
];
const datum = v => { if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0,10);
  if (typeof v === "number" && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0,10);
  const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(String(v||"").trim()); if (m) return `${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`;
  const n = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(v||"")); return n ? n[0] : null; };
const zahl = v => typeof v === "number" ? v : parseFloat(String(v??"").replace(/\s/g,"").replace(/\.(?=\d{3}\b)/g,"").replace(",", "."));
const ser = Object.fromEntries(PROD.map(p => [p[0], new Map()]));
const grenze = new Date(Date.now() - 3*365*864e5).toISOString().slice(0,10);
for (const name of wb.SheetNames) {
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
  log.push(`Blatt „${name}“: ${rows.length} Zeilen`); rows.slice(0, 4).forEach((r, i) => log.push(`  ${i}: ${r.slice(0, 30).map(x => x instanceof Date ? x.toISOString().slice(0,10) : String(x ?? "")).join(" | ").slice(0, 600)}`));
  if (!/with tax|mit steuer|avec tax/i.test(name) && wb.SheetNames.some(n => /with tax/i.test(n))) continue;
  // Layout A: Spaltenköpfe wie "DE_price_with_tax_diesel"
  for (let h = 0; h < Math.min(rows.length, 8); h++) {
    const kopf = rows[h] || []; const spalten = [];
    kopf.forEach((c, j) => { const s = String(c ?? ""); if (/^DE[_ ]/i.test(s) || /germany|deutschland/i.test(s)) for (const p of PROD) if (p[1].test(s)) spalten.push([j, p]); });
    if (!spalten.length) continue;
    log.push(`  Layout A in Zeile ${h}: ${spalten.map(([j,p]) => `${p[0]}@${j}`).join(", ")}`);
    for (const r of rows.slice(h + 1)) { const d = datum(r[0]); if (!d || d < grenze) continue;
      for (const [j, p] of spalten) { const v = zahl(r[j]); if (v > 0) ser[p[0]].set(d, +(v / p[4]).toFixed(p[5])); } }
  }
  // Layout B: eine Spalte mit Ländercode, Produkte als Spalten
  for (let h = 0; h < Math.min(rows.length, 8); h++) {
    const kopf = (rows[h] || []).map(c => String(c ?? "")); const spalten = [];
    kopf.forEach((s, j) => { for (const p of PROD) if (p[1].test(s) && !/DE[_ ]/.test(s) && !spalten.some(x => x[1] === p)) spalten.push([j, p]); });
    if (!spalten.length) continue;
    let n = 0;
    for (const r of rows.slice(h + 1)) { if (!r.some(c => /^(DE|Germany|Allemagne|Deutschland)$/i.test(String(c ?? "").trim()))) continue;
      const d = r.map(datum).find(Boolean); if (!d || d < grenze) continue;
      for (const [j, p] of spalten) { const v = zahl(r[j]); if (v > 0) { ser[p[0]].set(d, +(v / p[4]).toFixed(p[5])); n++; } } }
    if (n) log.push(`  Layout B in Zeile ${h}: ${n} Werte (${spalten.map(([j,p]) => `${p[0]}@${j}`).join(", ")})`);
  }
}
// Erdgas für Haushalte (Eurostat nrg_pc_202, Halbjahre, Verbrauch 20–200 GJ ≈ 5.600–56.000 kWh, inkl. Steuern)
const gas = [];
try {
  const u = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nrg_pc_202?format=JSON&lang=de&geo=DE&nrg_cons=GJ20-199&unit=KWH&tax=I_TAX&currency=EUR&sinceTimePeriod=2018-S1";
  const r = await fetch(u, { signal: AbortSignal.timeout(90000) }); log.push("", `Eurostat Erdgas: HTTP ${r.status}`);
  const j = await r.json(), idx = j.dimension.time.category.index;
  for (const [t, i] of Object.entries(idx)) { const v = j.value[i] ?? j.value[String(i)]; const m = /^(\d{4})-S([12])$/.exec(t);
    if (m && v > 0) gas.push([`${m[1]}-${m[2] === "1" ? "01" : "07"}-01`, +(v * 100).toFixed(2)]); }
  gas.sort((a, b) => a[0].localeCompare(b[0])); log.push(`  ${gas.length} Halbjahre, letztes ${gas.at(-1)?.join(" = ")}`);
} catch (e) { log.push(`Eurostat Erdgas: ${e.message}`); }
const reihen = PROD.map(([k, , n, e]) => ({ id: "en:" + k, g: "Energie", n, ort: "Bundesschnitt · inkl. Steuern", e,
  p: [...ser[k].entries()].sort((a, b) => a[0].localeCompare(b[0])) })).filter(r => r.p.length >= 4);
if (gas.length >= 3) reihen.push({ id: "en:erdgas", g: "Energie", n: "Erdgas (Heizung)", ort: "Haushalte · inkl. Steuern", e: "ct/kWh", takt: "halbjahr", p: gas });
log.push("", ...reihen.map(r => `${r.n}: ${r.p.length} Werte, letzter ${r.p.at(-1).join(" = ")}`));
writeFileSync("markt/energie-log.txt", log.join("\n"));
if (!reihen.length) process.exit(1);
writeFileSync("markt/energie.json", JSON.stringify({ stand: new Date().toISOString(), quelle: "EU-Kommission, Weekly Oil Bulletin (DG ENER); Erdgas: Eurostat", quelleUrl: "https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en", reihen }));
