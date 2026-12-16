// Baut den Hof-Kalender als Kalender-Abo (.ics) und legt ihn in ein geheimes GitHub-Gist.
// Google-/Samsung-/iPhone-Kalender holen sich die Datei über den geheimen Link selbst.
// Läuft über GitHub Actions (.github/workflows/kalender.yml), alle 3 Stunden.
//
// Bewusst NICHT im Abo: Wetter, Namen von Kohl-Kunden, Feiertage (hat jeder Handy-Kalender selbst).
// Secret GIST_TOKEN: GitHub-Token mit dem Recht „Gists: Read and write“.
import { readFileSync } from "node:fs";
import { start, jetzt, isoTag } from "./push-lib.mjs";

const TOKEN = (process.env.GIST_TOKEN || "").trim();
if (!TOKEN) { console.error("Secret GIST_TOKEN fehlt – siehe Anleitung in der App (Kalender › Mit Handy-Kalender verbinden)."); process.exit(1); }
const db = start();
const { today } = jetzt();
const BESCHR = "Maschinenpark Hof-Kalender (automatisch, nicht bearbeiten)";
const DATEI = "hof-kalender.ics";

const E = [];   // {uid, start:Date, ende?:Date (inklusiv), titel, text}
const tag = (y, m, d) => new Date(y, m - 1, d);
const monatsEnde = s => { const [y, m] = String(s).slice(0, 7).split("-").map(Number); return new Date(y, m, 0); };
const von = new Date(today.getFullYear(), today.getMonth() - 2, 1), bis = new Date(today.getFullYear() + 2, today.getMonth(), 1);
const drin = d => d >= von && d < bis;

// Gesetzliche Fristen + eigene Termine
let F = [];
try { F = JSON.parse(readFileSync(new URL("./fristen.json", import.meta.url))).fristen || []; } catch (_) {}
const meta = (await db.doc("meta/fristen").get()).data() || {};
const erl = meta.erledigt || {};
for (const [id, e] of Object.entries(meta.eigene || {})) {
  if (!e || !e.datum) continue;
  const [y, m, d] = e.datum.split("-").map(Number);
  F.push({ id: "e_" + id, ...(e.jaehrlich ? {} : { y }), m, d, a: "aufgabe", t: e.titel, i: e.info || "", eigen: true });
}
for (const f of F) {
  const jahre = f.y ? [f.y] : [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1, today.getFullYear() + 2];
  for (const y of jahre) {
    const s = tag(y, f.m, f.d);
    if (!drin(s) || erl[`${f.id}_${y}`]) continue;
    const text = [f.i, f.u ? "Quelle: " + f.u : ""].filter(Boolean).join("\n");
    if (f.m2) {
      // Zeiträume (Sperrzeiten usw.) nicht als wochenlangen Balken, sondern nur Beginn und Ende als einzelne Tage
      const ende = tag(f.m2 < f.m ? y + 1 : y, f.m2, f.d2);
      E.push({ uid: `frist-${f.id}-${y}-beginn`, start: s, titel: `Beginn: ${f.t}`, text: `bis ${String(f.d2).padStart(2, "0")}.${String(f.m2).padStart(2, "0")}.\n` + text });
      if (drin(ende)) E.push({ uid: `frist-${f.id}-${y}-ende`, start: ende, titel: `Ende: ${f.t}`, text: `letzter Tag\n` + text });
      continue;
    }
    E.push({ uid: `frist-${f.id}-${y}`, start: s, titel: (f.eigen ? "" : f.a === "aufgabe" ? "Frist: " : "") + f.t, text, alarm: f.a === "aufgabe" });
  }
}

// TÜV und Wartung
for (const d of (await db.collection("maschinen").get()).docs) {
  const m = d.data(); if (m.abgemeldet) continue;
  if (m.tuevBis && m.tuevPflicht !== false) { const s = monatsEnde(m.tuevBis); if (drin(s)) E.push({ uid: `tuev-${d.id}-${m.tuevBis}`, start: s, titel: `TÜV läuft ab: ${m.name}`, text: `Plakette bis ${m.tuevBis.slice(5, 7)}/${m.tuevBis.slice(0, 4)}`, alarm: true }); }
  for (const p of Array.isArray(m.wartung) ? m.wartung : []) {
    if (!p.naechste || /abschmier|kühl|kuehl|frostschutz/i.test(p.name || "") || p.modus === "zuletzt") continue;
    const s = monatsEnde(p.naechste); if (drin(s)) E.push({ uid: `wart-${d.id}-${p.id || p.name}-${p.naechste}`, start: s, titel: `Wartung: ${p.name} – ${m.name}`, text: "fällig bis Monatsende" });
  }
}

// Hofarbeiten mit Frist
for (const d of (await db.collection("hofarbeiten").get()).docs) {
  const h = d.data(); if (h.status === "erledigt" || !h.bis) continue;
  const s = new Date(h.bis + "T00:00"); if (!drin(s)) continue;
  E.push({ uid: `hof-${d.id}`, start: s, titel: `Hofarbeit: ${h.titel}`, text: [h.wer ? "Für: " + h.wer : "", h.maschineName ? "Maschine: " + h.maschineName : "", h.stelle || ""].filter(Boolean).join("\n") });
}

// Kohl-Abholungen: nur Anzahl und Uhrzeiten, keine Kundennamen
{
  const tg = {};
  for (const d of (await db.collection("kohlBestellungen").get()).docs) { const b = d.data(); if (b.status === "abgeholt" || !b.abholung) continue; (tg[b.abholung] = tg[b.abholung] || []).push(b.uhrzeit || ""); }
  for (const [t, zeiten] of Object.entries(tg)) { const s = new Date(t + "T00:00"); if (drin(s)) E.push({ uid: `kohl-${t}`, start: s, titel: `Kohl: ${zeiten.length} Abholung${zeiten.length > 1 ? "en" : ""}`, text: zeiten.filter(Boolean).sort().join(", ") }); }
}

// ── ICS schreiben ──
const esc = s => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const d8 = d => isoTag(d).replace(/-/g, "");
const plus1 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
const falten = z => { const out = []; let s = z; while (Buffer.byteLength(s) > 74) { let n = 74; while (Buffer.byteLength(s.slice(0, n)) > 74) n--; out.push(s.slice(0, n)); s = " " + s.slice(n); } out.push(s); return out.join("\r\n"); };
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hof Teigeler//Maschinenpark//DE", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
  "X-WR-CALNAME:Hof Teigeler", "X-WR-TIMEZONE:Europe/Berlin", "X-WR-CALDESC:Fristen\\, TÜV\\, Wartung\\, Hofarbeiten und Kohl aus der Maschinenpark-App", "REFRESH-INTERVAL;VALUE=DURATION:PT3H", "X-PUBLISHED-TTL:PT3H"];
for (const e of E) {
  L.push("BEGIN:VEVENT", `UID:${e.uid.replace(/[^\w.-]/g, "_")}@maschinenpark-teigeler`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d8(e.start)}`, `DTEND;VALUE=DATE:${d8(plus1(e.ende || e.start))}`,
    `SUMMARY:${esc(e.titel)}`, "TRANSP:TRANSPARENT");
  if (e.text) L.push(`DESCRIPTION:${esc(e.text)}`);
  if (e.alarm) L.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.titel)}`, "TRIGGER:-PT16H", "END:VALARM");
  L.push("END:VEVENT");
}
L.push("END:VCALENDAR");
const ics = L.map(falten).join("\r\n") + "\r\n";
console.log(`${E.length} Termine im Kalender-Abo.`);

// ── In geheimes Gist hochladen ──
const H = { Authorization: `Bearer ${TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "maschinenpark" };
const api = async (pfad, opt = {}) => { const r = await fetch("https://api.github.com" + pfad, { ...opt, headers: { ...H, ...(opt.body ? { "Content-Type": "application/json" } : {}) } }); if (!r.ok) throw new Error(`${pfad}: ${r.status} ${await r.text()}`); return r.json(); };
let gist = null;
for (let page = 1; page <= 5 && !gist; page++) {
  const liste = await api(`/gists?per_page=100&page=${page}`);
  gist = liste.find(g => g.description === BESCHR) || null;
  if (liste.length < 100) break;
}
if (gist) gist = await api(`/gists/${gist.id}`, { method: "PATCH", body: JSON.stringify({ files: { [DATEI]: { content: ics } } }) });
else gist = await api("/gists", { method: "POST", body: JSON.stringify({ description: BESCHR, public: false, files: { [DATEI]: { content: ics } } }) });
const url = `https://gist.githubusercontent.com/${gist.owner.login}/${gist.id}/raw/${DATEI}`;
await db.doc("meta/kalender").set({ url, aktualisiert: new Date().toISOString(), termine: E.length }, { merge: true });
console.log("Abo-Link gespeichert (nur für Admins in der App sichtbar).");
