// Liest die aktuellen VEZG-Vereinigungspreise (Schlachtschweine, Ferkel, Sauen) aus der Kopfzeile
// der öffentlichen Startseite vezg.de und speichert sie privat in Firestore (meta/markt) –
// nicht im öffentlichen Repo. Werte werden bewusst nicht ins (öffentliche) Action-Protokoll geschrieben.
import { start } from "./push-lib.mjs";
import { FieldValue } from "firebase-admin/firestore";

const r = await fetch("https://www.vezg.de/", { headers: { "User-Agent": "Mozilla/5.0 (Hof Teigeler, privater Abruf 1x taeglich)" }, signal: AbortSignal.timeout(60000) });
if (!r.ok) { console.error("vezg.de HTTP", r.status); process.exit(1); }
const html = await r.text();
const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&euro;/g, "€").replace(/&plusmn;/g, "±").replace(/&#\d+;/g, " ").replace(/\s+/g, " ");

const heute = new Date();
function datum(tt, mm, jjjj) {
  let y = jjjj ? +jjjj : heute.getFullYear();
  if (!jjjj && +mm > heute.getMonth() + 2) y--;            // Dezember-Notierung im Januar gelesen
  return `${y}-${String(+mm).padStart(2, "0")}-${String(+tt).padStart(2, "0")}`;
}
function lies(muster) {
  const m = muster.exec(text); if (!m) return null;
  const p = parseFloat(m[1].replace(",", ".")); if (!(p > 0)) return null;
  return { p: Math.round(p * 100) / 100, d: datum(m[2], m[3], null) };
}
const funde = {
  vezg:       lies(/Schweinepreis:\s*([\d,]+)\s*€\s*\/\s*(?:Indexpunkt|kg)[^()]*\([^)]*?\)\s*\((\d{1,2})\.(\d{1,2})\./i),
  vezgFerkel: lies(/Ferkelpreis:\s*([\d,]+)\s*€\s*\/\s*Stück[^()]*\([^)]*?\)\s*\((\d{1,2})\.(\d{1,2})\./i),
  vezgSauen:  lies(/Sauenbasispreis ab Hof:\s*([\d,]+)\s*€\s*\/\s*kg[^()]*\([^)]*?\)\s*\((\d{1,2})\.(\d{1,2})\./i),
};
console.log("Gefunden:", Object.entries(funde).map(([k, v]) => `${k}=${v ? "ja (" + v.d + ")" : "nein"}`).join(", "));
if (!funde.vezg) { console.error("Schweinepreis nicht gefunden – Seitenaufbau geändert?"); process.exit(1); }

const db = start(), ref = db.doc("meta/markt"), snap = await ref.get(), alt = snap.exists ? snap.data() : {};
const neu = {};
for (const [feld, f] of Object.entries(funde)) {
  if (!f) continue;
  const L = (alt[feld] || []).filter(x => x.d !== f.d);
  const vorher = (alt[feld] || []).find(x => x.d === f.d);
  if (vorher && vorher.p === f.p) continue;
  L.push({ d: f.d, p: f.p, von: "VEZG (automatisch)" });
  neu[feld] = L.sort((a, b) => a.d.localeCompare(b.d)).slice(-200);
}
if (Object.keys(neu).length) { await ref.set({ ...neu, vezgAbruf: FieldValue.serverTimestamp() }, { merge: true }); console.log("Gespeichert:", Object.keys(neu).join(", ")); }
else { await ref.set({ vezgAbruf: FieldValue.serverTimestamp() }, { merge: true }); console.log("Keine neuen Preise."); }
process.exit(0);
