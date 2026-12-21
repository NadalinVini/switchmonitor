# Caixa da sala (v0.1.0)

Caixa com 3 botões e um LED, feita com um ESP32, que liga o PC, aplica modos e desliga o PC pela API do agente (`origin=box`).

| Botão (padrão) | O que faz |
|---|---|
| 1 | `jogar-na-tv`: liga o PC (Wake-on-LAN) se preciso e aplica o modo |
| 2 | `trabalhando`: liga o PC se preciso e aplica o modo |
| 3 | `desligar`: segure 2 s; `POST /power/shutdown?origin=box` |

Modo que não liga o PC (`LIGA_PC false`) com o PC desligado: não faz nada, LED amarelo 3 s.

LED: azul piscando = trabalhando; verde 3 s = deu certo; vermelho 5 s = falhou, não achou o PC em 180 s ou sem Wi-Fi. Botão apertado enquanto a caixa trabalha é ignorado.

## Lista de compras

- ESP32 DevKit (ou ESP32-C3; ajuste os pinos)
- 3 botões grandes de 16 mm (contato normalmente aberto)
- LED RGB de 5 mm (catodo comum) + 3 resistores de 220 Ω (ou um WS2812; exige trocar o `RgbLed` em `main.cpp`)
- Caixinha plástica, fonte USB 5 V e cabo, fios

## Ligação (padrão de `config.example.h`)

| ESP32 | Liga em |
|---|---|
| GPIO 25 | botão 1 (outro terminal no GND) |
| GPIO 26 | botão 2 (outro terminal no GND) |
| GPIO 27 | botão 3 (outro terminal no GND) |
| GPIO 16 | resistor 220 Ω → R do LED |
| GPIO 17 | resistor 220 Ω → G do LED |
| GPIO 18 | resistor 220 Ω → B do LED |
| GND | catodo comum do LED (anodo comum: 3V3 e `LED_ANODO_COMUM true`) |

Os botões usam `INPUT_PULLUP`: não precisa de resistor.

## Configurar e gravar

1. Copie `include/config.example.h` para `include/config.h` (fica fora do git) e preencha Wi-Fi, IP, token, MAC e id do agente (no app: Configurações > Atalhos).
2. `pio run -t upload` nesta pasta, com o ESP32 no USB.
3. `pio device monitor`: o log mostra `IP da caixa: ...`. Também dá para ver no roteador (nome `caixa-sala`). Reserve esse IP no roteador.

## Pelo iPhone

`POST http://<ip da caixa>/botao/<1|2|3>` com o header `X-Switch-Token` (o mesmo token do PC). Responde `202` na hora e trabalha em segundo plano; `409` se já estiver trabalhando. Pela rede o desligar vale sem segurar.

## Testes

`pio test -e native`: testa só a lógica (`lib/caixa`) com falsos; nunca manda WoL nem fala com o PC.
