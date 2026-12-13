/* Wetterstation Hof Teigeler – ZIMMER-ESP32 (schwarzes Kabel), steht am Fenster
   Empfängt die Messungen der Garten-Station per ESP-NOW (Langstrecke), fasst sie alle 5 Minuten
   zusammen und schreibt sie per WLAN in die Firestore-Datenbank der Maschinenpark-App:
     wetter/{auto}          – eine Messung (zeit, t, rf, p, wind, boe, ri, regen)
     wetterTage/{JJJJ-MM-TT} – Tageswerte (regen, tMin, tMax, boeMax)
   Unten bei „Zugangsdaten“ WLAN und den Stations-Login eintragen. */

#include <WiFi.h>
#include <esp_wifi.h>
#include <esp_now.h>
#include <esp_arduino_version.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <time.h>

// ── Zugangsdaten (hier eintragen) ─────────────────────────
const char* WLAN_NAME     = "Teigeler-FB";
const char* WLAN_PASSWORT = "HIER-WLAN-PASSWORT";
const char* STATION_EMAIL = "wetterstation@teigeler.local";
const char* STATION_PASSW = "HIER-STATIONS-PASSWORT";
// aus firebase-config.js der App (darf öffentlich sein)
const char* API_KEY   = "AIzaSyAg0DpKZrrsxagcGKRLOjmQDSEOiYxksfs";
const char* PROJEKT   = "maschinenpark-7305c";

// ── Einstellungen ──────────────────────────────────────────
const float MM_PRO_KIPP = 0.3;               // Regenmesser: 0,3 mm pro Wippen-Kippung
const uint32_t INTERVALL = 5UL * 60 * 1000;  // alle 5 Minuten speichern
const uint32_t MAGIC_MESS = 0x57455431;
const uint32_t MAGIC_BAKE = 0x57454231;

struct __attribute__((packed)) Messung {
  uint32_t magic, boot, seq;
  float t, rf, p;
  float wind, boe, ri;
  uint32_t regenZaehler;
};
struct __attribute__((packed)) Bake { uint32_t magic; };
uint8_t ALLE[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

// Empfangspuffer (wird im Funk-Callback gefüllt, in loop() verarbeitet)
volatile bool neu = false;
Messung eingang;
portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;

#if ESP_ARDUINO_VERSION_MAJOR >= 3
void beimEmpfang(const esp_now_recv_info_t *info, const uint8_t *d, int n) {
#else
void beimEmpfang(const uint8_t *mac, const uint8_t *d, int n) {
#endif
  if (n != sizeof(Messung) || ((Messung*)d)->magic != MAGIC_MESS) return;
  portENTER_CRITICAL(&mux); memcpy(&eingang, d, sizeof(Messung)); neu = true; portEXIT_CRITICAL(&mux);
}

// ── Sammeln für die 5 Minuten ──
uint32_t letzteBoot = 0, letzteSeq = 0, letzterZaehler = 0;
bool zaehlerBekannt = false;
float regenOffen = 0;                // mm, die noch nicht gespeichert sind
int n = 0; float sT = 0, sRf = 0, sP = 0, sW = 0, bMax = 0, tMin = 999, tMax = -999, rx = 0, ry = 0;
int nT = 0, nRf = 0, nP = 0, nR = 0;
uint32_t letzteMessungMs = 0;

void verarbeite(const Messung& m) {
  if (m.boot == letzteBoot && m.seq == letzteSeq) return;     // doppelt gesendet
  // Regen: Zählerstand – auch wenn Pakete fehlen, geht kein Regen verloren
  if (m.boot != letzteBoot) { if (zaehlerBekannt) regenOffen += m.regenZaehler * MM_PRO_KIPP; zaehlerBekannt = true; }
  else if (m.regenZaehler >= letzterZaehler) regenOffen += (m.regenZaehler - letzterZaehler) * MM_PRO_KIPP;
  letzterZaehler = m.regenZaehler; letzteBoot = m.boot; letzteSeq = m.seq;
  n++; letzteMessungMs = millis();
  if (!isnan(m.t))  { sT += m.t; nT++; tMin = min(tMin, m.t); tMax = max(tMax, m.t); }
  if (!isnan(m.rf)) { sRf += m.rf; nRf++; }
  if (!isnan(m.p))  { sP += m.p; nP++; }
  sW += m.wind; bMax = max(bMax, m.boe);
  if (!isnan(m.ri) && m.wind > 0.5) { rx += sin(m.ri * DEG_TO_RAD); ry += cos(m.ri * DEG_TO_RAD); nR++; }
  Serial.printf("Empfangen #%u: %.1f°C Wind %.1f Böe %.1f Regen offen %.1f mm\n", m.seq, m.t, m.wind, m.boe, regenOffen);
}
void leere() { n = nT = nRf = nP = nR = 0; sT = sRf = sP = sW = bMax = rx = ry = 0; tMin = 999; tMax = -999; }

// ── Firebase-Login ──
String idToken; uint32_t tokenZeit = 0;
String jsonWert(const String& j, const String& k) {
  int i = j.indexOf("\"" + k + "\""); if (i < 0) return "";
  i = j.indexOf('"', j.indexOf(':', i) + 1); if (i < 0) return "";
  int e = j.indexOf('"', i + 1); return j.substring(i + 1, e);
}
bool anmelden() {
  WiFiClientSecure c; c.setInsecure();
  HTTPClient h;
  h.begin(c, String("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=") + API_KEY);
  h.addHeader("Content-Type", "application/json");
  int code = h.POST(String("{\"email\":\"") + STATION_EMAIL + "\",\"password\":\"" + STATION_PASSW + "\",\"returnSecureToken\":true}");
  String r = h.getString(); h.end();
  if (code != 200) { Serial.printf("Anmeldung fehlgeschlagen (%d): %s\n", code, r.c_str()); return false; }
  idToken = jsonWert(r, "idToken"); tokenZeit = millis();
  Serial.println("Bei Firebase angemeldet");
  return idToken.length() > 0;
}
bool tokenOk() { if (idToken.length() && millis() - tokenZeit < 50UL * 60 * 1000) return true; return anmelden(); }

String zahl(float v) { char b[24]; snprintf(b, sizeof(b), "%.2f", v); return String(b); }
String jetztIso() { time_t t = time(nullptr); struct tm u; gmtime_r(&t, &u); char b[32]; strftime(b, sizeof(b), "%Y-%m-%dT%H:%M:%SZ", &u); return String(b); }
String heuteLokal() { time_t t = time(nullptr); struct tm l; localtime_r(&t, &l); char b[16]; strftime(b, sizeof(b), "%Y-%m-%d", &l); return String(b); }

int sende(const String& url, const String& body) {
  WiFiClientSecure c; c.setInsecure();
  HTTPClient h;
  h.begin(c, url);
  h.addHeader("Content-Type", "application/json");
  h.addHeader("Authorization", "Bearer " + idToken);
  int code = h.POST(body);
  if (code != 200) Serial.printf("Fehler %d: %s\n", code, h.getString().c_str());
  h.end();
  if (code == 401 || code == 403) idToken = "";   // beim nächsten Mal neu anmelden
  return code;
}

void speichere() {
  if (n == 0) { Serial.println("Keine Messungen in den letzten 5 Minuten – Garten-Station prüfen"); return; }
  if (WiFi.status() != WL_CONNECTED || time(nullptr) < 1700000000 || !tokenOk()) { Serial.println("Kein WLAN/Uhrzeit/Login – nächster Versuch in 5 Minuten"); return; }
  String basis = String("https://firestore.googleapis.com/v1/projects/") + PROJEKT + "/databases/(default)/documents";
  String zeit = jetztIso();
  float wind = sW / n, regen = round(regenOffen * 10) / 10.0;

  String f = "\"zeit\":{\"timestampValue\":\"" + zeit + "\"}";
  if (nT)  f += ",\"t\":{\"doubleValue\":" + zahl(sT / nT) + "}";
  if (nRf) f += ",\"rf\":{\"doubleValue\":" + zahl(sRf / nRf) + "}";
  if (nP)  f += ",\"p\":{\"doubleValue\":" + zahl(sP / nP) + "}";
  f += ",\"wind\":{\"doubleValue\":" + zahl(wind) + "},\"boe\":{\"doubleValue\":" + zahl(bMax) + "}";
  if (nR)  f += ",\"ri\":{\"doubleValue\":" + zahl(fmod(atan2(rx, ry) * RAD_TO_DEG + 360.0, 360.0)) + "}";
  f += ",\"regen\":{\"doubleValue\":" + zahl(regen) + "}";
  if (sende(basis + "/wetter", "{\"fields\":{" + f + "}}") != 200) return;   // klappt nicht: Regen bleibt offen

  // Tageswerte: Regen aufaddieren, Tiefst/Höchst und stärkste Böe nachführen
  String doc = String("projects/") + PROJEKT + "/databases/(default)/documents/wetterTage/" + heuteLokal();
  String tr = "{\"fieldPath\":\"regen\",\"increment\":{\"doubleValue\":" + zahl(regen) + "}},"
              "{\"fieldPath\":\"boeMax\",\"maximum\":{\"doubleValue\":" + zahl(bMax) + "}}";
  if (nT) tr += ",{\"fieldPath\":\"tMin\",\"minimum\":{\"doubleValue\":" + zahl(tMin) + "}},"
                "{\"fieldPath\":\"tMax\",\"maximum\":{\"doubleValue\":" + zahl(tMax) + "}}";
  String body = "{\"writes\":[{\"update\":{\"name\":\"" + doc + "\",\"fields\":{\"aktualisiert\":{\"timestampValue\":\"" + zeit + "\"}}},"
                "\"updateMask\":{\"fieldPaths\":[\"aktualisiert\"]},\"updateTransforms\":[" + tr + "]}]}";
  sende(basis + ":commit", body);
  Serial.printf("Gespeichert: %d Messungen, Wind %.1f, Böe %.1f, Regen %.1f mm\n", n, wind, bMax, regen);
  regenOffen = 0;
  leere();
}

void verbindeWlan() {
  WiFi.begin(WLAN_NAME, WLAN_PASSWORT);
  Serial.print("Verbinde mit WLAN");
  for (int i = 0; i < 60 && WiFi.status() != WL_CONNECTED; i++) { delay(500); Serial.print("."); }
  Serial.println(WiFi.status() == WL_CONNECTED ? " verbunden, Kanal " + String(WiFi.channel()) : " FEHLGESCHLAGEN");
}

void setup() {
  Serial.begin(115200);
  delay(300);
  WiFi.mode(WIFI_STA);
  esp_wifi_set_protocol(WIFI_IF_STA, WIFI_PROTOCOL_11B | WIFI_PROTOCOL_11G | WIFI_PROTOCOL_11N | WIFI_PROTOCOL_LR);
  WiFi.setSleep(false);              // sonst verpasst der ESP32 Funkpakete aus dem Garten
  verbindeWlan();
  configTzTime("CET-1CEST,M3.5.0,M10.5.0/3", "pool.ntp.org", "time.google.com");

  if (esp_now_init() != ESP_OK) { Serial.println("ESP-NOW Fehler – Neustart"); delay(2000); ESP.restart(); }
  esp_wifi_config_espnow_rate(WIFI_IF_STA, WIFI_PHY_RATE_LORA_250K);
  esp_now_register_recv_cb(beimEmpfang);
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, ALLE, 6);
  peer.channel = 0;
  peer.encrypt = false;
  esp_now_add_peer(&peer);
  Serial.println("Warte auf die Garten-Station ...");
}

uint32_t letzteBake = 0, letztesSpeichern = 0, letzterWlanTest = 0;

void loop() {
  uint32_t jetzt = millis();
  if (neu) { Messung m; portENTER_CRITICAL(&mux); m = eingang; neu = false; portEXIT_CRITICAL(&mux); verarbeite(m); }

  // Lebenszeichen für die Garten-Station (damit sie den richtigen Kanal findet)
  if (jetzt - letzteBake > 5000) { Bake b = {MAGIC_BAKE}; esp_now_send(ALLE, (uint8_t*)&b, sizeof(b)); letzteBake = jetzt; }

  if (jetzt - letztesSpeichern > INTERVALL) { speichere(); letztesSpeichern = jetzt; }

  // WLAN weg? Neu verbinden (ESP-NOW läuft weiter)
  if (jetzt - letzterWlanTest > 30000) {
    letzterWlanTest = jetzt;
    if (WiFi.status() != WL_CONNECTED) { Serial.println("WLAN weg – verbinde neu"); WiFi.reconnect(); }
  }
  // Sicherheitsnetz: läuft nichts mehr, einmal täglich neu starten
  if (jetzt > 24UL * 3600 * 1000 && n == 0 && jetzt - letzteMessungMs > 30UL * 60 * 1000) ESP.restart();
  delay(10);
}
