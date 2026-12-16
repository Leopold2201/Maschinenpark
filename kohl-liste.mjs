// Schickt jeden Abend nach 17 Uhr (Bestellschluss) die Schnittliste für morgen aufs Handy.
// Läuft über GitHub Actions (.github/workflows/kohl.yml). Ohne Bestellungen kommt keine Nachricht.
import { start, geraeteLaden, will, senden, einmalTaeglich } from "./push-lib.mjs";

const db = start();
const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Berlin" }));

// Datenschutz: Bestellungen 30 Tage nach dem Abholtag automatisch löschen
{
  const g = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
  const grenze = `${g.getFullYear()}-${String(g.getMonth() + 1).padStart(2, "0")}-${String(g.getDate()).padStart(2, "0")}`;
  const alt = await db.collection("kohlBestellungen").where("abholung", "<", grenze).get();
  for (let i = 0; i < alt.docs.length; i += 400) {
    const b = db.batch(); alt.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit();
  }
  if (alt.size) console.log(`${alt.size} alte Bestellungen gelöscht (Abholung vor ${grenze}).`);
}
// Stündlich gestartet; gesendet wird einmal am Tag zwischen 17 und 21 Uhr (GitHub startet oft verspätet).
if (!process.env.MANUELL && !(await einmalTaeglich(db, "kohl", 17, 21))) process.exit(0);

const m = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
const morgen = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-${String(m.getDate()).padStart(2, "0")}`;
const SORTEN = [["weisskohl", "Weißkohl"], ["rotkohl", "Rotkohl"], ["wirsing", "Wirsing"], ["rosenkohl", "Rosenkohl"]];

const snap = await db.collection("kohlBestellungen").where("abholung", "==", morgen).get();
const best = snap.docs.map(d => d.data()).filter(b => b.status !== "abgeholt");
if (!best.length) { console.log("Keine Kohl-Bestellungen für morgen."); process.exit(0); }

const summe = SORTEN.map(([id, n]) => [n, best.reduce((a, b) => a + (+(b.posten || {})[id] || 0), 0)]).filter(x => x[1]);
const title = `Kohl für morgen: ${best.length} Bestellung${best.length > 1 ? "en" : ""}`;
const body = summe.map(([n, z]) => `${z} × ${n}`).join("\n") + "\n" +
  best.sort((a, b) => (a.uhrzeit || "").localeCompare(b.uhrzeit || "")).map(b => `${b.uhrzeit || "?"} ${b.name}`).join(", ");

// Nur an Geräte, die Kohl-Nachrichten eingeschaltet haben und den Kohl-Bereich sehen dürfen
const G = await geraeteLaden(db);
await senden(db, G.filter(g => will(g, "kohl")).map(g => g.token), title, body, "kohl");
