/* Maschinenpark – Service Worker: Offline-Start + Push-Benachrichtigungen */
importScripts("firebase-config.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

const CACHE = "maschinenpark-v244";
const SHELL = ["./", "index.html", "firebase-config.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "icon-v6-192.png", "icon-v6-512.png", "icon-v7-maskable-192.png", "icon-v7-maskable-512.png", "apple-touch-icon-v6.png", "favicon-v6.png", "logo.png", "kartei.js", "kartei.css", "wetter.js", "wetter.css", "fristen.json", "hofbuch.js", "hofbuch.css", "hofbuch.json", "notizen.js", "maerkte.js"];

self.addEventListener("install", e => {
  // Einzeln cachen: fehlt eine Datei, klappt die Installation trotzdem.
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("maschinenpark-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Firebase-Bibliotheken und Schriften: einmal laden, dann aus dem Speicher (auch offline).
const EXTERN = ["www.gstatic.com", "fonts.googleapis.com", "fonts.gstatic.com", "cdnjs.cloudflare.com"];
const SDK = ["app", "auth", "firestore", "messaging"].map(n => `https://www.gstatic.com/firebasejs/10.12.2/firebase-${n}-compat.js`);
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SDK.map(u => c.add(new Request(u, { mode: "no-cors" }))))));
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (EXTERN.includes(url.hostname)) {
    e.respondWith(caches.match(e.request, { ignoreVary: true }).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res;
    })));
    return;
  }
  // Eigene Dateien: erst Netz (damit Updates sofort ankommen), ohne Netz aus dem Cache.
  if (url.origin !== location.origin) return;
  // no-cache: am Server nachfragen statt bis zu 10 Min. alte Kopie aus dem Browser-Cache zu nehmen
  // Funkloch mit „einem Balken“: nach 3,5 s die gespeicherte Version nehmen, das Netz lädt im Hintergrund weiter.
  const netz = fetch(e.request, { cache: "no-cache" }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  });
  const ausCache = () => caches.match(e.request, { ignoreSearch: e.request.mode === "navigate" }).then(r => r || (e.request.mode === "navigate" ? caches.match("index.html") : undefined));
  e.respondWith(new Promise(resolve => {
    let fertig = false;
    const t = setTimeout(() => ausCache().then(r => { if (r && !fertig) { fertig = true; resolve(r); } }), 3500);
    netz.then(res => { if (!fertig) { fertig = true; clearTimeout(t); resolve(res); } })
      .catch(() => ausCache().then(r => { if (!fertig) { fertig = true; clearTimeout(t); resolve(r || Response.error()); } }));
  }));
});

// Push: Firebase zeigt Nachrichten mit Titel/Text im Hintergrund selbst an.
const cfg = self.FIREBASE_CONFIG || {};
if (cfg.apiKey && !String(cfg.apiKey).includes("HIER")) {
  firebase.initializeApp(cfg);
  firebase.messaging();
}

// Tippen auf die Benachrichtigung öffnet die App (oder holt sie nach vorn).
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) if ("focus" in c) return c.focus();
    return self.clients.openWindow("./");
  }));
});
