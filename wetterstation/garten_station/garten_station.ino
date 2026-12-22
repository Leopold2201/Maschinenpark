/* Wetterstation Hof Teigeler – GARTEN-ESP32 (gelbes Kabel)
   Misst Temperatur/Luftfeuchte/Luftdruck (BME280), Wind, Windrichtung und Regen
   und funkt einmal pro Minute alles per ESP-NOW (Langstrecken-Modus) an den Zimmer-ESP32.

   Anschlüsse:
     BME280  VIN -> 3V3, GND -> GND, SDA -> GPIO 21, SCL -> GPIO 22
     Windmesser (2 Adern)        -> GPIO 27 und GND
     Regenmesser (2 Adern)       -> GPIO 26 und GND
     Windfahne (2 Adern)         -> GPIO 34 und GND, dazu 10-kOhm-Widerstand von GPIO 34 nach 3V3

   Bibliothek: „Adafruit BME280 Library“ (bringt „Adafruit Unified Sensor“ mit).
   Ohne angeschlossenen BME280 läuft das Programm trotzdem – dann fehlen nur Temperatur, Feuchte, Druck. */

#include <WiFi.h>
#include <esp_wifi.h>
#include <esp_now.h>
#include <esp_arduino_version.h>
#include <Wire.h>
#include <Adafruit_BME280.h>

// ── Einstellungen ──────────────────────────────────────────
const float KMH_PRO_HZ   = 2.4;   // Windmesser: 1 Impuls pro Sekunde = 2,4 km/h
const float NORD_KORREKTUR = -90;   // Grad: Test 22.12. – Fahne nach Norden zeigte 90°
const int PIN_WIND = 27, PIN_REGEN = 26, PIN_FAHNE = 34;
const uint32_t MAGIC_MESS = 0x57455431;   // "WET1"
const uint32_t MAGIC_BAKE = 0x57454231;   // "WEB1" – Lebenszeichen vom Zimmer-ESP32

// ── Funk-Pakete (müssen beim Zimmer-ESP32 genau gleich sein) ──
struct __attribute__((packed)) Messung {
  uint32_t magic, boot, seq;
  float t, rf, p;          // °C, %, hPa  (NAN = kein Sensor)
  float wind, boe, ri;     // km/h Mittel der Minute, km/h stärkste 3-Sek.-Böe, Grad
  uint32_t regenZaehler;   // Wippen-Kippungen seit dem Einschalten
};
struct __attribute__((packed)) Bake { uint32_t magic; };

uint8_t ALLE[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
Adafruit_BME280 bme;
bool bmeOk = false;

volatile uint32_t windImpulse = 0, regenKipp = 0;
volatile uint32_t windLetzt = 0, regenLetzt = 0;
volatile uint32_t bakeZeit = 0;
volatile bool bakeNeu = false;
volatile int  bakeAnz = 0;          // Lebenszeichen gezählt (bei der Kanalsuche)
volatile int  bakeMax = -127;       // stärkstes Signal bei der Kanalsuche (dBm)
volatile int  bakeRssi = 0;         // Signal des letzten Lebenszeichens (dBm)

void IRAM_ATTR beiWind()  { uint32_t t = millis(); if (t - windLetzt > 8)   { windImpulse++; windLetzt = t; } }
void IRAM_ATTR beiRegen() { uint32_t t = millis(); if (t - regenLetzt > 250) { regenKipp++;  regenLetzt = t; } }

#if ESP_ARDUINO_VERSION_MAJOR >= 3
void beimEmpfang(const esp_now_recv_info_t *info, const uint8_t *d, int n) {
#else
void beimEmpfang(const uint8_t *mac, const uint8_t *d, int n) {
#endif
  if (n == sizeof(Bake) && ((Bake*)d)->magic == MAGIC_BAKE) {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
    int r = info->rx_ctrl->rssi;
#else
    int r = 0;
#endif
    bakeZeit = millis(); bakeNeu = true; bakeAnz++; bakeRssi = r;
    if (r > bakeMax) bakeMax = r;
  }
}

// Windfahne: 16 Richtungen, Widerstand je Richtung (Fine-Offset-/WH1080-/SparkFun-Fahne)
const float FAHNE_OHM[16]  = {33000, 6570, 8200, 891, 1000, 688, 2200, 1410, 3900, 3140, 16000, 14120, 120000, 42120, 64900, 21880};
const float FAHNE_GRAD[16] = {0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180, 202.5, 225, 247.5, 270, 292.5, 315, 337.5};
float leseFahne() {
  float mv = analogReadMilliVolts(PIN_FAHNE);
  if (mv > 3200 || mv < 20) return NAN;                 // nichts angeschlossen
  float best = 1e9, grad = NAN;
  for (int i = 0; i < 16; i++) {
    float soll = 3300.0 * FAHNE_OHM[i] / (FAHNE_OHM[i] + 10000.0);
    if (fabs(soll - mv) < best) { best = fabs(soll - mv); grad = FAHNE_GRAD[i]; }
  }
  grad += NORD_KORREKTUR;
  while (grad >= 360) grad -= 360;
  while (grad < 0) grad += 360;
  return grad;
}

int kanal = 1;
uint32_t bootId, seq = 0;

void setzeKanal(int k) { kanal = k; esp_wifi_set_channel(k, WIFI_SECOND_CHAN_NONE); }

// Sucht den Funkkanal des Zimmer-ESP32 (der folgt dem Kanal der FRITZ!Box).
// Auf Nachbarkanälen kommt das Signal oft auch noch schwach an – deshalb alle Kanäle
// durchhören und den mit dem STÄRKSTEN Signal nehmen, nicht den ersten.
void sucheZimmer() {
  Serial.println("Suche Zimmer-ESP32 ...");
  while (true) {
    int besterK = 0, besteR = -127, besteAnz = 0;
    for (int k = 1; k <= 13; k++) {
      setzeKanal(k);
      bakeAnz = 0; bakeMax = -127;
      uint32_t t0 = millis();
      while (millis() - t0 < 5500) delay(10);           // Lebenszeichen kommt alle 5 s
      if (bakeAnz > 0) {
        Serial.printf("  Kanal %d: %d Signal(e), %d dBm\n", k, (int)bakeAnz, (int)bakeMax);
        if (bakeMax > besteR || (bakeMax == besteR && bakeAnz > besteAnz)) { besterK = k; besteR = bakeMax; besteAnz = bakeAnz; }
      }
    }
    if (besterK) {
      setzeKanal(besterK);
      bakeZeit = millis();
      Serial.printf("Zimmer-ESP32 gefunden auf Kanal %d (%d dBm)\n", besterK, besteR);
      return;
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);
  bootId = esp_random();

  pinMode(PIN_WIND, INPUT_PULLUP);
  pinMode(PIN_REGEN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_WIND), beiWind, FALLING);
  attachInterrupt(digitalPinToInterrupt(PIN_REGEN), beiRegen, FALLING);
  analogReadResolution(12);

  Wire.begin(21, 22);
  bmeOk = bme.begin(0x76) || bme.begin(0x77);
  Serial.println(bmeOk ? "BME280 gefunden" : "BME280 NICHT gefunden (Kabel/Löten prüfen)");

  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  esp_wifi_set_protocol(WIFI_IF_STA, WIFI_PROTOCOL_11B | WIFI_PROTOCOL_11G | WIFI_PROTOCOL_11N | WIFI_PROTOCOL_LR);
  setzeKanal(1);
  if (esp_now_init() != ESP_OK) { Serial.println("ESP-NOW Fehler – Neustart"); delay(2000); ESP.restart(); }
  esp_wifi_config_espnow_rate(WIFI_IF_STA, WIFI_PHY_RATE_LORA_250K);   // Langstrecke
  esp_now_register_recv_cb(beimEmpfang);
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, ALLE, 6);
  peer.channel = 0;        // 0 = jeweils aktueller Kanal
  peer.encrypt = false;
  esp_now_add_peer(&peer);

  sucheZimmer();
}

// Werte der laufenden Minute
uint32_t minStart = 0, fensterStart = 0, fensterImp = 0, minImp = 0;
float boeMax = 0, sx = 0, sy = 0;
int nRicht = 0;

void loop() {
  uint32_t jetzt = millis();
  if (minStart == 0) { minStart = fensterStart = jetzt; noInterrupts(); fensterImp = minImp = windImpulse; interrupts(); }

  // alle 3 Sekunden: Böe und Windrichtung
  if (jetzt - fensterStart >= 3000) {
    noInterrupts(); uint32_t imp = windImpulse; interrupts();
    float kmh = (imp - fensterImp) * KMH_PRO_HZ * 1000.0 / (jetzt - fensterStart);
    if (kmh > boeMax) boeMax = kmh;
    fensterImp = imp; fensterStart = jetzt;
    float r = leseFahne();
    if (!isnan(r)) { sx += sin(r * DEG_TO_RAD); sy += cos(r * DEG_TO_RAD); nRicht++; }
  }

  // jede Minute: senden
  if (jetzt - minStart >= 60000) {
    noInterrupts(); uint32_t imp = windImpulse, regen = regenKipp; interrupts();
    Messung m;
    m.magic = MAGIC_MESS; m.boot = bootId; m.seq = ++seq;
    m.wind = (imp - minImp) * KMH_PRO_HZ * 1000.0 / (jetzt - minStart);
    m.boe = max(boeMax, m.wind);
    m.ri = nRicht ? fmod(atan2(sx, sy) * RAD_TO_DEG + 360.0, 360.0) : NAN;
    m.regenZaehler = regen;
    if (bmeOk) { m.t = bme.readTemperature(); m.rf = bme.readHumidity(); m.p = bme.readPressure() / 100.0; }
    else { m.t = m.rf = m.p = NAN; }
    // zweimal senden – geht eins verloren, kommt das andere an (der Zimmer-ESP32 erkennt Doppelte)
    esp_now_send(ALLE, (uint8_t*)&m, sizeof(m));
    delay(150);
    esp_now_send(ALLE, (uint8_t*)&m, sizeof(m));
    Serial.printf("Paket %u: %.1f°C %.0f%% %.0fhPa Wind %.1f Böe %.1f km/h Richtung %.0f° Regen-Zähler %u  Funk %d dBm (Kanal %d)\n",
                  m.seq, m.t, m.rf, m.p, m.wind, m.boe, m.ri, m.regenZaehler, (int)bakeRssi, kanal);
    minStart = jetzt; minImp = imp; boeMax = 0; sx = sy = 0; nRicht = 0;
  }

  // Zimmer-ESP32 seit 3 Minuten nicht gehört? Dann Kanal neu suchen (z. B. FRITZ!Box hat Kanal gewechselt)
  if (jetzt - bakeZeit > 180000) { sucheZimmer(); minStart = 0; }
  delay(20);
}
