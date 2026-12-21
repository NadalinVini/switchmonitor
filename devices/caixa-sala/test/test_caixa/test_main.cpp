// Testes da lógica da caixa (pio test -e native). Só falsos: nada de rede de verdade.
#include <unity.h>

#include <string>
#include <vector>

#include "Caixa.h"

using namespace caixa;

struct FakeClock : IClock {
  uint32_t t = 1000;
  uint32_t nowMs() override { return t; }
};

struct FakeNet : INet {
  bool wifi = true;
  int wol = 0, healthCalls = 0, shutdowns = 0;
  std::vector<std::string> applied;
  std::optional<std::string> healthId;   // resposta atual de /health
  int wakeAfterPolls = -1;               // depois de N chamadas, health passa a responder wakeId
  std::string wakeId = "pc-1";
  bool applyOk = true, shutdownOk = true;

  bool wifiConnected() override { return wifi; }
  void sendWol() override { ++wol; }
  std::optional<std::string> health() override {
    ++healthCalls;
    if (wakeAfterPolls >= 0 && healthCalls > wakeAfterPolls) return wakeId;
    return healthId;
  }
  bool applyMode(const std::string& id) override { applied.push_back(id); return applyOk; }
  bool shutdown() override { ++shutdowns; return shutdownOk; }
};

struct FakeLed : ILed {
  LedState last = LedState::Off;
  std::vector<LedState> history;
  void show(LedState s) override { last = s; history.push_back(s); }
};

static const ButtonConfig kButtons[] = {
    {"jogar-na-tv", true},
    {"trabalhando", false},
    {"desligar", false},
};

struct Rig {
  FakeClock clock;
  FakeNet net;
  FakeLed led;
  Caixa caixa{clock, net, led, kButtons, 3, "pc-1"};
  void run(uint32_t ms, uint32_t step = 100) {
    for (uint32_t e = 0; e < ms; e += step) { clock.t += step; caixa.loop(); }
  }
};

void setUp() {}
void tearDown() {}

void test_modo_pc_desligado_liga_e_aplica() {
  Rig r;
  r.net.wakeAfterPolls = 4;  // responde no 5º /health
  TEST_ASSERT_TRUE(r.caixa.press(1, 100));
  TEST_ASSERT_EQUAL(3, r.net.wol);
  TEST_ASSERT_TRUE(r.led.last == LedState::Working);
  r.run(20000);
  TEST_ASSERT_EQUAL(1, (int)r.net.applied.size());
  TEST_ASSERT_EQUAL_STRING("jogar-na-tv", r.net.applied[0].c_str());
  TEST_ASSERT_TRUE(r.led.history.back() == LedState::Off || r.led.last == LedState::Success);
  bool sawGreen = false;
  for (auto s : r.led.history) sawGreen |= s == LedState::Success;
  TEST_ASSERT_TRUE(sawGreen);
}

void test_pc_ligado_aplica_sem_wol() {
  Rig r;
  r.net.healthId = "pc-1";
  TEST_ASSERT_TRUE(r.caixa.press(1, 100));
  TEST_ASSERT_EQUAL(0, r.net.wol);
  TEST_ASSERT_EQUAL(1, (int)r.net.applied.size());
  TEST_ASSERT_TRUE(r.led.last == LedState::Success);
  r.run(3000);
  TEST_ASSERT_TRUE(r.led.last == LedState::Off);
  TEST_ASSERT_FALSE(r.caixa.busy());
}

void test_id_errado_ate_180s_vermelho() {
  Rig r;
  r.net.healthId = "outro-aparelho";
  r.caixa.press(1, 100);
  r.run(179000);
  TEST_ASSERT_TRUE(r.caixa.busy());
  r.run(2000);
  TEST_ASSERT_TRUE(r.led.last == LedState::Failure);
  TEST_ASSERT_EQUAL(0, (int)r.net.applied.size());
  r.run(5000);
  TEST_ASSERT_TRUE(r.led.last == LedState::Off);
}

void test_modo_mac_sem_pc_amarelo() {
  Rig r;
  TEST_ASSERT_TRUE(r.caixa.press(2, 100));
  TEST_ASSERT_TRUE(r.led.last == LedState::Warning);
  TEST_ASSERT_EQUAL(0, r.net.wol);
  TEST_ASSERT_EQUAL(0, (int)r.net.applied.size());
  TEST_ASSERT_EQUAL(0, r.net.shutdowns);
  r.run(3000);
  TEST_ASSERT_TRUE(r.led.last == LedState::Off);
}

void test_desligar_solto_cedo_nada() {
  Rig r;
  TEST_ASSERT_FALSE(r.caixa.press(3, 1999));
  TEST_ASSERT_EQUAL(0, r.net.shutdowns);
  TEST_ASSERT_EQUAL(0, (int)r.led.history.size());
}

void test_desligar_segurado_2s() {
  Rig r;
  TEST_ASSERT_TRUE(r.caixa.press(3, 2000));
  TEST_ASSERT_EQUAL(1, r.net.shutdowns);
  TEST_ASSERT_TRUE(r.led.last == LedState::Success);
}

void test_botao_durante_trabalho_ignorado() {
  Rig r;
  r.caixa.press(1, 100);  // PC desligado: fica esperando
  TEST_ASSERT_TRUE(r.caixa.busy());
  TEST_ASSERT_FALSE(r.caixa.press(3, 5000));
  TEST_ASSERT_FALSE(r.caixa.press(2, 100));
  TEST_ASSERT_EQUAL(0, r.net.shutdowns);
  TEST_ASSERT_EQUAL(3, r.net.wol);
}

void test_sem_wifi_vermelho() {
  Rig r;
  r.net.wifi = false;
  TEST_ASSERT_TRUE(r.caixa.press(1, 100));
  TEST_ASSERT_TRUE(r.led.last == LedState::Failure);
  TEST_ASSERT_EQUAL(0, r.net.wol);
  TEST_ASSERT_EQUAL(0, r.net.healthCalls);
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_modo_pc_desligado_liga_e_aplica);
  RUN_TEST(test_pc_ligado_aplica_sem_wol);
  RUN_TEST(test_id_errado_ate_180s_vermelho);
  RUN_TEST(test_modo_mac_sem_pc_amarelo);
  RUN_TEST(test_desligar_solto_cedo_nada);
  RUN_TEST(test_desligar_segurado_2s);
  RUN_TEST(test_botao_durante_trabalho_ignorado);
  RUN_TEST(test_sem_wifi_vermelho);
  return UNITY_END();
}
