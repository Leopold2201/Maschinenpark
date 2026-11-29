// Holt die in Deutschland zugelassenen Pflanzenschutzmittel von der offenen BVL-Schnittstelle
// (https://psm-api.bvl.bund.de) und speichert sie als bvl/mittel.json für die Schlagkartei.
// Läuft monatlich über GitHub Actions (.github/workflows/bvl.yml). Kein Schlüssel nötig.
import { readFile, writeFile, mkdir } from "node:fs/promises";

const BASE = "https://psm-api.bvl.bund.de/ords/psm/api-v1/";

// Alle Seiten einer Tabelle holen (die Schnittstelle liefert seitenweise)
async function alle(tabelle) {
  const out = [];
  let url = `${BASE}${tabelle}/?limit=500&offset=0`, runden = 0;
  while (url && runden++ < 400) {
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
