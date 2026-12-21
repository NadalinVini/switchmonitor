// Caixa da sala (SwitchMonitor): liga a lógica pura (lib/caixa) ao hardware do ESP32.
#include <Arduino.h>
#include <ESPmDNS.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <WiFi.h>
#include <WiFiUdp.h>
#include <uri/UriBraces.h>

#include "Caixa.h"
#include "config.h"  // copie include/config.example.h para include/config.h

#ifndef CAIXA_VERSAO
#define CAIXA_VERSAO "0.1.0"
#endif

using namespace caixa;

namespace {

const ButtonConfig kButtons[3] = {
    {BOTAO1_ACAO, BOTAO1_LIGA_PC},
    {BOTAO2_ACAO, BOTAO2_LIGA_PC},
    {BOTAO3_ACAO, BOTAO3_LIGA_PC},
};
const int kButtonPins[3] = {PINO_BOTAO1, PINO_BOTAO2, PINO_BOTAO3};
const uint32_t kDebounceMs = 30;

// Codifica o id do modo para a URL (como o encodeURIComponent do app).
String urlEncode(const std::string& v) {
  String out;
  const char* hex = "0123456789ABCDEF";
  for (unsigned char c : v) {
    if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') {
      out += (char)c;
    } else {
      out += '%';
      out += hex[c >> 4];
      out += hex[c & 0x0F];
    }
  }
  return out;
}

String baseUrl() { return String("http://") + PC_HOST + ":" + String(PC_PORTA); }

// ---------- relógio ----------
struct ArduinoClock : IClock {
  uint32_t nowMs() override { return millis(); }
};

// ---------- LED RGB (catodo comum; LED_ANODO_COMUM inverte) ----------
struct RgbLed : ILed {
  LedState state = LedState::Off;
  void begin() {
    pinMode(PINO_LED_R, OUTPUT);
    pinMode(PINO_LED_G, OUTPUT);
    pinMode(PINO_LED_B, OUTPUT);
    write(false, false, false);
  }
  void write(bool r, bool g, bool b) {
    digitalWrite(PINO_LED_R, (r != LED_ANODO_COMUM) ? HIGH : LOW);
    digitalWrite(PINO_LED_G, (g != LED_ANODO_COMUM) ? HIGH : LOW);
    digitalWrite(PINO_LED_B, (b != LED_ANODO_COMUM) ? HIGH : LOW);
  }
  void show(LedState s) override {
    state = s;
    refresh();
  }
  void refresh() {
    switch (state) {
      case LedState::Off: write(false, false, false); break;
      case LedState::Working: write(false, false, (millis() / 250) % 2 == 0); break;  // pisca azul
      case LedState::Success: write(false, true, false); break;
      case LedState::Failure: write(true, false, false); break;
      case LedState::Warning: write(true, true, false); break;  // amarelo
    }
  }
};

// ---------- rede ----------
struct EspNet : INet {
  WiFiUDP udp;
  uint8_t mac[6] = {0};

  void begin() {
    sscanf(PC_MAC, "%hhx:%hhx:%hhx:%hhx:%hhx:%hhx", &mac[0], &mac[1], &mac[2], &mac[3], &mac[4],
           &mac[5]);
  }

  bool wifiConnected() override { return WiFi.status() == WL_CONNECTED; }

  void sendWol() override {
    uint8_t packet[102];
    memset(packet, 0xFF, 6);
    for (int i = 0; i < 16; ++i) memcpy(packet + 6 + i * 6, mac, 6);
    udp.beginPacket(IPAddress(255, 255, 255, 255), 9);
    udp.write(packet, sizeof(packet));
    udp.endPacket();
    Serial.println("WoL enviado");
    delay(100);
  }

  std::optional<std::string> health() override {
    HTTPClient http;
    http.setConnectTimeout(3000);
    http.setTimeout(3000);
    if (!http.begin(baseUrl() + "/health")) return std::nullopt;
    int code = http.GET();
    std::optional<std::string> id;
    if (code == 200) id = jsonString(http.getString(), "id");
    http.end();
    return id;
  }

  bool applyMode(const std::string& modeId) override {
    Serial.printf("Aplicando o modo %s\n", modeId.c_str());
    return post(String("/modes/") + urlEncode(modeId) + "/apply?origin=box", 90000);
  }

  bool shutdown() override {
    Serial.println("Desligando o PC");
    return post("/power/shutdown?origin=box", 60000);
  }

  bool post(const String& path, uint32_t timeoutMs) {
    HTTPClient http;
    http.setConnectTimeout(3000);
    http.setTimeout(timeoutMs);
    if (!http.begin(baseUrl() + path)) return false;
    http.addHeader("X-Switch-Token", PC_TOKEN);
    int code = http.POST("");
    bool ok = false;
    if (code == 200) {
      String body = http.getString();
      ok = body.indexOf("\"ok\":true") >= 0 || body.indexOf("\"ok\": true") >= 0;
    }
    Serial.printf("POST %s -> %d (ok=%d)\n", path.c_str(), code, ok);
    http.end();
    return ok;
  }

  // Leitor mínimo de "campo":"valor" (evita dependência de biblioteca JSON).
  static std::optional<std::string> jsonString(const String& body, const char* field) {
    String key = String("\"") + field + "\"";
    int k = body.indexOf(key);
    if (k < 0) return std::nullopt;
    int colon = body.indexOf(':', k + key.length());
    int q1 = body.indexOf('"', colon + 1);
    int q2 = body.indexOf('"', q1 + 1);
    if (colon < 0 || q1 < 0 || q2 < 0) return std::nullopt;
    return std::string(body.substring(q1 + 1, q2).c_str());
  }
};

ArduinoClock gClock;
RgbLed gLed;
EspNet gNet;
Caixa gCaixa(gClock, gNet, gLed, kButtons, 3, PC_AGENT_ID);
WebServer gServer(80);

volatile int gPendingButton = 0;  // botão pedido pela rota /botao/{n}, tratado no loop

struct ButtonState {
  bool stable = false;     // true = apertado
  bool lastRead = false;
  uint32_t changedAt = 0;
  uint32_t pressedAt = 0;
  bool fired = false;
};
ButtonState gButtons[3];

uint32_t gLastWifiTry = 0;

void handleBotao() {
  if (!gServer.hasHeader("X-Switch-Token") || gServer.header("X-Switch-Token") != PC_TOKEN) {
    gServer.send(401, "application/json", "{\"error\":\"Token inválido.\"}");
    return;
  }
  int n = gServer.pathArg(0).toInt();
  if (n < 1 || n > 3) {
    gServer.send(404, "application/json", "{\"error\":\"Botão não existe.\"}");
    return;
  }
  if (gCaixa.busy() || gPendingButton != 0) {
    gServer.send(409, "application/json", "{\"error\":\"A caixa já está trabalhando.\"}");
    return;
  }
  gPendingButton = n;
  gServer.send(202, "application/json", "{\"ok\":true}");
}

void pollButtons() {
  const uint32_t now = millis();
  for (int i = 0; i < 3; ++i) {
    ButtonState& b = gButtons[i];
    bool read = digitalRead(kButtonPins[i]) == LOW;  // INPUT_PULLUP: apertado = LOW
    if (read != b.lastRead) {
      b.lastRead = read;
      b.changedAt = now;
    }
    if (now - b.changedAt >= kDebounceMs && read != b.stable) {
      b.stable = read;
      if (read) {
        b.pressedAt = now;
        b.fired = false;
      } else if (!b.fired) {
        gCaixa.press(i + 1, now - b.pressedAt);  // soltou
      }
    }
    // Segurou 2 s: dispara sem esperar soltar (desligar).
    if (b.stable && !b.fired && now - b.pressedAt >= Caixa::kHoldShutdownMs) {
      b.fired = true;
      gCaixa.press(i + 1, now - b.pressedAt);
    }
  }
}

void keepWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - gLastWifiTry < 10000) return;
  gLastWifiTry = millis();
  Serial.println("Wi-Fi caiu: reconectando");
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_SENHA);
}

}  // namespace

void setup() {
  Serial.begin(115200);
  Serial.printf("Caixa da sala SwitchMonitor %s\n", CAIXA_VERSAO);
  for (int i = 0; i < 3; ++i) pinMode(kButtonPins[i], INPUT_PULLUP);
  gLed.begin();
  gNet.begin();

  WiFi.mode(WIFI_STA);
  WiFi.setHostname("caixa-sala");
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_SENHA);
  gLastWifiTry = millis();
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; ++i) delay(250);
  if (WiFi.status() == WL_CONNECTED)
    Serial.printf("Wi-Fi conectado. IP da caixa: %s\n", WiFi.localIP().toString().c_str());
  else
    Serial.println("Sem Wi-Fi por enquanto; tentando de novo no loop");

  // mDNS: a caixa responde como caixa-sala.local e consegue resolver o <hostname>.local do PC.
  if (!MDNS.begin("caixa-sala")) Serial.println("mDNS não iniciou");

  const char* headers[] = {"X-Switch-Token"};
  gServer.collectHeaders(headers, 1);
  gServer.on(UriBraces("/botao/{}"), HTTP_POST, handleBotao);
  gServer.begin();
}

void loop() {
  keepWifi();
  gServer.handleClient();
  pollButtons();
  if (gPendingButton != 0) {
    int n = gPendingButton;
    gPendingButton = 0;
    // Pela rede não há "segurar": o desligar vale direto.
    gCaixa.press(n, Caixa::kHoldShutdownMs);
  }
  gCaixa.loop();
  gLed.refresh();
  delay(5);
}
