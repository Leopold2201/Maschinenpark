// Gemeinsame Helfer für alle Push-Skripte (GitHub Actions).
// Jedes Gerät (Sammlung "geraete", Dokument-ID = Push-Token) trägt:
//   uid  – wer dort angemeldet ist
//   push – welche Benachrichtigungen dieses Gerät möchte, z. B. { tuev:true, wetter:false }
// Gesendet wird nur, wenn das Gerät die Art eingeschaltet hat UND der Nutzer laut seinen Rechten
// (Sammlung "nutzer") den Bereich überhaupt sehen darf. So bekommt z. B. niemand ohne Wetter-Recht Wetter-Nachrichten.
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { getAuth } from "firebase-admin/auth";

export function start() {
  const roh = (process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!roh) { console.error("Secret FIREBASE_SERVICE_ACCOUNT fehlt."); process.exit(1); }
  let sa = JSON.parse(roh); if (typeof sa === "string") sa = JSON.parse(sa);
  initializeApp({ credential: cert(sa) });
  return getFirestore();
}

// Welche Arten es gibt, welches Recht sie brauchen und ob sie ohne eigene Wahl an sind.
// "nur": "voll" = nur Admins und Hof-Login.
export const ARTEN = {
  tuev:    { recht: "maschinen", standard: true },
  wartung: { recht: "maschinen", standard: false },
  fristen: { recht: "kalender",  standard: true },
  hof:     { recht: "hof",       standard: true },   // eigene Aufträge kommen auch ohne Hof-Recht
  kohl:    { recht: "kohl",      standard: true },
  wetter:  { recht: "wetter",    standard: false },  // nur auf ausdrücklichen Wunsch
};

const darf = (p, recht) => {
  if (p.voll) return true;
  if (recht === "voll") return false;
  return ((p.rechte || {})[recht] || "aus") !== "aus";
};

// Liefert alle Geräte mit ihrer Person: [{ token, uid, push, person:{voll,rechte,status,name} }]
export async function geraeteLaden(db) {
  const [gs, ns] = await Promise.all([db.collection("geraete").get(), db.collection("nutzer").get()]);
  const nutzer = Object.fromEntries(ns.docs.map(d => [d.id, d.data()]));
  const hofCache = {};
  const out = [];
  for (const d of gs.docs) {
    const g = d.data(), uid = g.uid || "";
    let person = null;
    if (uid && nutzer[uid]) {
      const n = nutzer[uid];
      if (n.status !== "aktiv") continue;                 // gesperrt oder noch nicht freigegeben: nichts senden
      person = { voll: !!n.admin, rechte: n.rechte || {}, name: n.name || "" };
    } else if (uid) {
      // Gemeinsamer Hof-Login (E-Mail/Passwort statt Google) darf alles
      if (!(uid in hofCache)) {
        try { const u = await getAuth().getUser(uid); hofCache[uid] = u.providerData.some(p => p.providerId === "password"); }
        catch (_) { hofCache[uid] = false; }
      }
      if (!hofCache[uid]) continue;
      person = { voll: true, hof: true, rechte: {}, name: "Hof" };   // wie in der App: Hof-Login sieht kein Wetter
    } else {
      person = null;                                      // altes Gerät ohne Anmeldedaten: nur TÜV und Kohl wie bisher
    }
    out.push({ token: d.id, uid, push: g.push || null, person });
  }
  return out;
}

// Soll dieses Gerät eine Nachricht der Art bekommen?
export function will(g, art) {
  const a = ARTEN[art]; if (!a) return false;
  if (!g.person) return art === "tuev" || art === "kohl";
  if (art === "wetter" && g.person.hof) return false;
  if (!darf(g.person, a.recht) && art !== "hof") return false;
  const wahl = g.push && art in g.push ? !!g.push[art] : a.standard;
  return wahl;
}
export const darfArt = (g, art) => g.person ? darf(g.person, ARTEN[art].recht) : false;

export async function senden(db, tokens, title, body, tag, link, badge) {
  tokens = [...new Set(tokens)];
  if (!tokens.length) { console.log(`[${tag}] niemand möchte diese Nachricht.`); return; }
  const APP_URL = process.env.APP_URL || "/";
  const res = await getMessaging().sendEachForMulticast({
    tokens, notification: { title, body },
    webpush: { fcmOptions: { link: link || APP_URL }, notification: { icon: APP_URL + "icon-v6-192.png", badge: APP_URL + (badge || "badge-t-96.png"), tag } },
  });
  console.log(`[${tag}] ${res.successCount} ok, ${res.failureCount} fehlgeschlagen.\n${title}\n${body}`);
  const tot = ["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"];
  await Promise.all(res.responses.map((r, i) => !r.success && tot.includes(r.error?.code) ? db.collection("geraete").doc(tokens[i]).delete() : null));
}

// Uhrzeit in Deutschland
export function jetzt() {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Berlin" }));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return { now, today };
}
export const isoTag = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// GitHub startet geplante Läufe oft stark verspätet (teils viele Stunden). Deshalb laufen die Skripte stündlich
// und senden nur innerhalb eines Zeitfensters – und pro Tag nur einmal (Merker in meta/push).
export async function einmalTaeglich(db, schluessel, vonStunde, bisStunde) {
  const { now } = jetzt();
  const h = now.getHours();
  if (h < vonStunde || h >= bisStunde) { console.log(`[${schluessel}] außerhalb ${vonStunde}–${bisStunde} Uhr (jetzt ${h} Uhr).`); return false; }
  const heute = isoTag(now), ref = db.doc("meta/push");
  const schon = await db.runTransaction(async tx => {
    const d = (await tx.get(ref)).data() || {};
    if (d[schluessel] === heute) return true;
    tx.set(ref, { [schluessel]: heute }, { merge: true });
    return false;
  });
  if (schon) console.log(`[${schluessel}] heute schon erledigt.`);
  return !schon;
}
