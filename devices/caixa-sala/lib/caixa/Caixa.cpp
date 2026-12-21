#include "Caixa.h"

#include <cstring>

namespace caixa {

Caixa::Caixa(IClock& clock, INet& net, ILed& led, const ButtonConfig* buttons, int buttonCount,
             const char* agentId)
    : clock_(clock), net_(net), led_(led), buttons_(buttons), buttonCount_(buttonCount),
      agentId_(agentId ? agentId : "") {}

bool Caixa::healthMatches() {
  auto id = net_.health();
  return id.has_value() && *id == agentId_;
}

void Caixa::finish(LedState state, uint32_t durationMs) {
  led_.show(state);
  phase_ = Phase::Showing;
  showUntilMs_ = clock_.nowMs() + durationMs;
}

void Caixa::apply() {
  bool ok = net_.applyMode(modeId_);
  if (ok) finish(LedState::Success, kSuccessMs);
  else finish(LedState::Failure, kFailureMs);
}

bool Caixa::press(int button, uint32_t heldMs) {
  if (busy()) return false;  // sem fila: o segundo botão é ignorado
  if (button < 1 || button > buttonCount_) return false;
  const ButtonConfig& cfg = buttons_[button - 1];
  if (cfg.action == nullptr) return false;
  const bool isShutdown = std::strcmp(cfg.action, "desligar") == 0;
  if (isShutdown && heldMs < kHoldShutdownMs) return false;

  if (!net_.wifiConnected()) {
    finish(LedState::Failure, kFailureMs);
    return true;
  }

  led_.show(LedState::Working);

  if (isShutdown) {
    if (net_.shutdown()) finish(LedState::Success, kSuccessMs);
    else finish(LedState::Failure, kFailureMs);
    return true;
  }

  modeId_ = cfg.action;
  if (healthMatches()) {  // PC já ligado: aplica direto
    apply();
    return true;
  }
  if (!cfg.wakePc) {  // modo do Mac com o PC desligado: não faz nada
    finish(LedState::Warning, kWarningMs);
    return true;
  }
  for (int i = 0; i < kWolCount; ++i) net_.sendWol();
  phase_ = Phase::Waking;
  wakeStartMs_ = clock_.nowMs();
  lastPollMs_ = wakeStartMs_;
  return true;
}

void Caixa::loop() {
  const uint32_t now = clock_.nowMs();
  if (phase_ == Phase::Showing) {
    if (static_cast<int32_t>(now - showUntilMs_) >= 0) {
      led_.show(LedState::Off);
      phase_ = Phase::Idle;
    }
    return;
  }
  if (phase_ != Phase::Waking) return;
  if (now - lastPollMs_ < kPollIntervalMs) return;
  lastPollMs_ = now;
  if (healthMatches()) {
    apply();
    return;
  }
  // id diferente ou sem resposta: continua até o tempo acabar
  if (clock_.nowMs() - wakeStartMs_ >= kWakeTimeoutMs) finish(LedState::Failure, kFailureMs);
}

}  // namespace caixa
