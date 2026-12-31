// Push-Erinnerungen für den Maschinenpark. Läuft über GitHub Actions (.github/workflows/erinnerungen.yml).
// Jeder stellt in der App unter „🔔 Benachrichtigungen“ selbst ein, was er bekommen möchte.
// Gesendet wird nur, was das Gerät eingeschaltet hat UND was der Nutzer laut seinen Rechten sehen darf.
//
// Morgens 7 Uhr:
//   - Montags: TÜV-Überblick (tuev) und fällige Wartungen (wartung)
//   - Gesetzliche Fristen in 7 Tagen, morgen oder heute, noch nicht abgehakt (fristen; nur Admins/Hof)
//   - Hofarbeiten: neue Aufträge und Aufträge mit Frist heute/morgen (hof)
//   - Wetter-Warnungen für heute: Sturm, Starkregen, Gewitter, Hitze (wetter)
// Abends 18 Uhr:
//   - Wetter: Frost in der kommenden Nacht, Warnungen für morgen (wetter)
//   - Neue Hofarbeiten seit dem Morgen (hof)
// TEST=1: schickt jedem Gerät sofort eine Testnachricht mit seinen Einstellungen.
import { readFileSync } from "node:fs";
import { start, geraeteLaden, will, senden, jetzt, isoTag, ARTEN, einmalTaeglich } from "./push-lib.mjs";

const db = start();
const TEST = process.env.TEST === "1";
const { now, today } = jetzt();

// Stündlich gestartet; gesendet wird morgens zwischen 7 und 11 Uhr und abends zwischen 18 und 22 Uhr, jeweils einmal.
let slot = "";
if (!TEST) {
  if (await einmalTaeglich(db, "morgen", 7, 11)) slot = "morgen";
  else if (await einmalTaeglich(db, "abend", 18, 22)) slot = "abend";
  if (!slot) process.exit(0);
}

const G = await geraeteLaden(db);
if (!G.length) { console.log("Keine Geräte mit Benachrichtigungen."); process.exit(0); }
const an = art => G.filter(g => will(g, art)).map(g => g.token);

const NAMEN = { tuev: "TÜV", wartung: "Wartung", fristen: "Fristen", hof: "Hofarbeiten", kohl: "Kohl", wetter: "Wetter" };
if (TEST) {
  for (const g of G) {
    if (process.env.NUR_ADMIN === "1" && !(g.person && g.person.voll && !g.person.hof)) continue;
    const arten = Object.keys(ARTEN).filter(a => will(g, a)).map(a => NAMEN[a]);
    await senden(db, [g.token], "Maschinenpark: Test", arten.length ? `Benachrichtigungen funktionieren. Eingeschaltet: ${arten.join(", ")}.` : "Benachrichtigungen funktionieren, aber gerade ist keine Art eingeschaltet.", "test");
    if (process.env.NUR_ADMIN === "1") await senden(db, [g.token], "Vergleich: Bautz-Symbol", "Schau oben in die Statusleiste: Das ist der Bautz als Symbol.", "test-bautz", undefined, "badge-bautz2-96.png");
  }
  process.exit(0);
}

const tage = d => Math.round((d - today) / 864e5);
const monatsEnde = s => { const [y, m] = String(s).slice(0, 7).split("-").map(Number); return new Date(y, m, 0); };
const mmyy = s => { const [y, m] = String(s).slice(0, 7).split("-"); return `${m}/${y.slice(2)}`; };
const datum = d => d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });

// ── TÜV und Wartung (montags früh) ──
if (slot === "morgen" && now.getDay() === 1) {
  const ms = (await db.collection("maschinen").get()).docs.map(d => d.data()).filter(m => !m.abgemeldet);
  const tuev = ms.filter(m => m.tuevBis && m.tuevPflicht !== false).map(m => ({ name: m.name, wann: mmyy(m.tuevBis), d: tage(monatsEnde(m.tuevBis)) }))
    .filter(i => i.d <= 30).sort((a, b) => a.d - b.d);
  const z = i => `${i.name}: ${i.d < 0 ? `überfällig (${i.wann})` : `bis ${i.wann}`}`;
  const ue = tuev.filter(i => i.d < 0).length;
  await senden(db, an("tuev"), tuev.length ? `TÜV-Überblick: ${tuev.length} Termin${tuev.length > 1 ? "e" : ""}${ue ? `, ${ue} überfällig` : ""}` : "TÜV-Überblick: alles in Ordnung",
    tuev.length ? tuev.slice(0, 6).map(z).join("\n") + (tuev.length > 6 ? `\n… und ${tuev.length - 6} weitere` : "") : "In den nächsten 30 Tagen läuft kein TÜV ab.", "tuev");

  const nurZuletzt = p => /abschmier|kühl|kuehl|frostschutz/i.test(p.name || "") || p.modus === "zuletzt";
  const wart = [];
  for (const m of ms) for (const p of (Array.isArray(m.wartung) ? m.wartung : [])) {
    if (!p.naechste || nurZuletzt(p)) continue;
    const d = tage(monatsEnde(p.naechste));
    if (d <= 30) wart.push({ name: m.name, was: p.name, wann: mmyy(p.naechste), d });
  }
  wart.sort((a, b) => a.d - b.d);
  if (wart.length) await senden(db, an("wartung"), `Wartung: ${wart.length} fällig`,
    wart.slice(0, 6).map(w => `${w.name}: ${w.was} ${w.d < 0 ? "überfällig" : "bis " + w.wann}`).join("\n") + (wart.length > 6 ? `\n… und ${wart.length - 6} weitere` : ""), "wartung");
}

// ── Gesetzliche Fristen und eigene Termine (morgens) ──
if (slot === "morgen") {
  let F = [];
  try { F = JSON.parse(readFileSync(new URL("./fristen.json", import.meta.url))).fristen || []; } catch (e) { console.log("fristen.json nicht lesbar", e.message); }
  const meta = (await db.doc("meta/fristen").get()).data() || {};
  const erl = meta.erledigt || {};
  for (const [id, e] of Object.entries(meta.eigene || {})) {
    if (!e || !e.datum) continue;
    const [y, m, d] = e.datum.split("-").map(Number);
    F.push({ id: "e_" + id, ...(e.jaehrlich ? {} : { y }), m, d, a: "aufgabe", t: e.titel });
  }
  const faellig = [];
  for (const f of F) {
    if (f.a !== "aufgabe") continue;
    for (const y of f.y ? [f.y] : [today.getFullYear(), today.getFullYear() + 1]) {
      const d = tage(new Date(y, f.m - 1, f.d));
      if ((d === 7 || d === 1 || d === 0) && !erl[`${f.id}_${y}`]) faellig.push({ ...f, d, dt: new Date(y, f.m - 1, f.d) });
    }
  }
  if (faellig.length) {
    faellig.sort((a, b) => a.d - b.d);
    const t = faellig[0].d === 0 ? "Frist heute" : faellig[0].d === 1 ? "Frist morgen" : "Frist in einer Woche";
    await senden(db, an("fristen"), faellig.length > 1 ? `${faellig.length} Fristen stehen an` : `${t}: ${faellig[0].t}`,
      faellig.map(f => `${f.d === 0 ? "Heute" : f.d === 1 ? "Morgen" : datum(f.dt)}: ${f.t}`).join("\n"), "fristen");
  }
}

// ── Hofarbeiten: neue Aufträge (morgens und abends) und Fristen (morgens) ──
{
  const hs = (await db.collection("hofarbeiten").get()).docs.map(d => ({ id: d.id, ref: d.ref, ...d.data() })).filter(h => h.status !== "erledigt");
  // „neu“ = zugewiesen, noch nicht gemeldet und in den letzten 3 Tagen angelegt oder umgeplant
  const neu = hs.filter(h => h.uid && !h.gemeldet && (h.angelegt || h.zugewiesen) && tage(new Date(String(h.zugewiesen || h.angelegt).slice(0, 10) + "T00:00")) >= -3);
  const proUid = {};
  for (const h of neu) (proUid[h.uid] = proUid[h.uid] || []).push(h);
  for (const [uid, liste] of Object.entries(proUid)) {
    const tokens = G.filter(g => g.uid === uid && will(g, "hof")).map(g => g.token);
    await senden(db, tokens, liste.length > 1 ? `${liste.length} neue Aufträge für dich` : "Neuer Auftrag für dich",
      liste.map(h => h.titel + (h.maschineName ? ` (${h.maschineName})` : "") + (h.bis ? ` – bis ${datum(new Date(h.bis + "T00:00"))}` : "")).join("\n"), "hof-neu");
  }
  await Promise.all(neu.map(h => h.ref.update({ gemeldet: true })));
  if (slot === "morgen") {
    const bald = hs.filter(h => h.bis && [0, 1].includes(tage(new Date(h.bis + "T00:00"))));
    for (const h of bald) {
      const d = tage(new Date(h.bis + "T00:00"));
      // Zugewiesen: an die Person. Ohne Zuweisung: an alle mit Hof-Recht.
      const tokens = G.filter(g => will(g, "hof") && (h.uid ? g.uid === h.uid : g.person && (g.person.voll || ((g.person.rechte || {}).hof || "aus") !== "aus"))).map(g => g.token);
      await senden(db, tokens, `Hofarbeit ${d === 0 ? "heute" : "morgen"} fällig`, h.titel + (h.stelle ? ` – ${h.stelle}` : ""), "hof-" + h.id);
    }
  }
}

// ── Wetter-Warnungen (Vorhersage Open-Meteo / DWD-Modell ICON für den Hof) ──
{
  const LAT = 50.9967, LON = 9.2106;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&models=icon_seamless&timezone=Europe%2FBerlin&forecast_days=2` +
    `&hourly=temperature_2m,precipitation,wind_gusts_10m,weather_code&daily=temperature_2m_min,temperature_2m_max,precipitation_sum,wind_gusts_10m_max`;
  let w = null;
  try { const r = await fetch(url); if (r.ok) w = await r.json(); } catch (e) { console.log("Wetter nicht abrufbar", e.message); }
  if (w && w.hourly) {
    const H = w.hourly.time.map((t, i) => ({ t: new Date(t), temp: w.hourly.temperature_2m[i], rr: w.hourly.precipitation[i], boe: w.hourly.wind_gusts_10m[i], code: w.hourly.weather_code[i] }));
    // Zeitraum: morgens 6–22 Uhr heute, abends 18 Uhr bis morgen 22 Uhr
    const von = slot === "morgen" ? new Date(today.getTime() + 6 * 36e5) : new Date(today.getTime() + 18 * 36e5);
    const bis = slot === "morgen" ? new Date(today.getTime() + 22 * 36e5) : new Date(today.getTime() + 46 * 36e5);
    const Z = H.filter(h => h.t >= von && h.t <= bis);
    const nacht = H.filter(h => h.t >= new Date(today.getTime() + 18 * 36e5) && h.t <= new Date(today.getTime() + 33 * 36e5));
    const uhr = d => d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const tag = d => d.getDate() === today.getDate() ? (slot === "abend" ? "heute Abend" : "heute") : "morgen";
    const meld = [];
    const boe = Z.reduce((a, h) => h.boe > (a?.boe || 0) ? h : a, null);
    if (boe && boe.boe >= 60) meld.push(`Sturmböen bis ${Math.round(boe.boe)} km/h ${tag(boe.t)} gegen ${uhr(boe.t)}`);
    const rr = Z.reduce((s, h) => s + (h.rr || 0), 0), rrMax = Z.reduce((a, h) => h.rr > (a?.rr || 0) ? h : a, null);
    if (rr >= 20 || (rrMax && rrMax.rr >= 10)) meld.push(`Starkregen: ${Math.round(rr)} mm${rrMax && rrMax.rr >= 10 ? `, bis ${Math.round(rrMax.rr)} mm in einer Stunde (${tag(rrMax.t)} ${uhr(rrMax.t)})` : ""}`);
    const gew = Z.find(h => h.code >= 95);
    if (gew) meld.push(`Gewitter möglich ${tag(gew.t)} ab ${uhr(gew.t)}`);
    const heiss = Z.reduce((a, h) => h.temp > (a?.temp || -99) ? h : a, null);
    if (heiss && heiss.temp >= 32) meld.push(`Hitze bis ${Math.round(heiss.temp)} °C`);
    if (slot === "abend") {
      const kalt = nacht.reduce((a, h) => h.temp < (a?.temp ?? 99) ? h : a, null);
      if (kalt && kalt.temp <= 0) meld.unshift(`Frost heute Nacht: bis ${kalt.temp.toFixed(0).replace("-0", "0")} °C gegen ${uhr(kalt.t)} Uhr`);
    }
    if (meld.length) await senden(db, an("wetter"), slot === "abend" ? "Wetter: Achtung heute Nacht / morgen" : "Wetter: Warnung für heute", meld.join("\n"), "wetter-" + slot);
    else console.log("[wetter] keine Warnung.");
  }
}
