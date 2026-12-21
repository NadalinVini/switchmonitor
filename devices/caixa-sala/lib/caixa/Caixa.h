// Lógica pura da caixa da sala: sem Arduino, testável no PC (ambiente native).
// O hardware (Wi-Fi, HTTP, UDP, LED) entra pelas interfaces abaixo.
#pragma once

#include <cstdint>
#include <optional>
#include <string>

namespace caixa {

// O que um botão faz: id do modo no PC ou "desligar".
struct ButtonConfig {
  const char* action;  // id do modo ou "desligar"
  bool wakePc;         // true: liga o PC (WoL) antes de aplicar o modo
};

class IClock {
 public:
  virtual ~IClock() = default;
  virtual uint32_t nowMs() = 0;
};

class INet {
 public:
  virtual ~INet() = default;
  virtual bool wifiConnected() = 0;
  virtual void sendWol() = 0;                         // um pacote mágico
  virtual std::optional<std::string> health() = 0;    // id do agente ou nada (timeout ~3 s)
  virtual bool applyMode(const std::string& id) = 0;  // true se a resposta veio com ok: true
  virtual bool shutdown() = 0;                        // true se a resposta veio com ok: true
};

enum class LedState { Off, Working, Success, Failure, Warning };

class ILed {
 public:
  virtual ~ILed() = default;
  // Working = pisca azul; Success = verde; Failure = vermelho; Warning = amarelo.
  virtual void show(LedState state) = 0;
};

class Caixa {
 public:
  static constexpr int kWolCount = 3;
  static constexpr uint32_t kPollIntervalMs = 2000;
  static constexpr uint32_t kWakeTimeoutMs = 180000;
  static constexpr uint32_t kHoldShutdownMs = 2000;
  static constexpr uint32_t kSuccessMs = 3000;
  static constexpr uint32_t kWarningMs = 3000;
  static constexpr uint32_t kFailureMs = 5000;

  Caixa(IClock& clock, INet& net, ILed& led, const ButtonConfig* buttons, int buttonCount,
        const char* agentId);

  // Botão de 1 a buttonCount. heldMs: quanto tempo ficou apertado.
  // Devolve false se foi ignorado (caixa trabalhando, botão inválido ou desligar solto cedo).
  bool press(int button, uint32_t heldMs);
  // Chamar sempre no loop(): faz a espera do PC e apaga o LED no fim.
  void loop();
  bool busy() const { return phase_ != Phase::Idle && phase_ != Phase::Showing; }

 private:
  enum class Phase { Idle, Waking, Showing };

  void finish(LedState state, uint32_t durationMs);
  bool healthMatches();
  void apply();

  IClock& clock_;
  INet& net_;
  ILed& led_;
  const ButtonConfig* buttons_;
  int buttonCount_;
  std::string agentId_;

  Phase phase_ = Phase::Idle;
  std::string modeId_;
  uint32_t wakeStartMs_ = 0;
  uint32_t lastPollMs_ = 0;
  uint32_t showUntilMs_ = 0;
};

}  // namespace caixa
