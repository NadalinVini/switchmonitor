// Copie para include/config.h (fora do git) e preencha. Os dados do PC estão no app:
// Configurações > Atalhos.
#pragma once

// Wi-Fi de casa (2,4 GHz)
#define WIFI_SSID "<nome-da-rede>"
#define WIFI_SENHA "<senha-da-rede>"

// PC: IP (de preferência reservado no roteador) ou <hostname>.local
#define PC_HOST "192.168.1.X"
#define PC_PORTA 7480
#define PC_TOKEN "<token-do-pc>"
#define PC_MAC "00:00:00:00:00:00"
#define PC_AGENT_ID "<id-do-agente>"  // o "id" de GET /health

// Botões: id do modo (ou "desligar") e se liga o PC antes
#define BOTAO1_ACAO "jogar-na-tv"
#define BOTAO1_LIGA_PC true
#define BOTAO2_ACAO "trabalhando"
#define BOTAO2_LIGA_PC true
#define BOTAO3_ACAO "desligar"
#define BOTAO3_LIGA_PC false

// Pinos (ESP32 DevKit). Botões ligam o pino ao GND.
#define PINO_BOTAO1 25
#define PINO_BOTAO2 26
#define PINO_BOTAO3 27
#define PINO_LED_R 16
#define PINO_LED_G 17
#define PINO_LED_B 18
#define LED_ANODO_COMUM false  // true se o LED RGB for de anodo comum
