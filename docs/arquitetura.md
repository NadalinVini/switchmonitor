# Arquitetura

```
 iPhone (app Expo)
   │  HTTP na LAN + token
   ├──────────────► Agente PC (Windows, .NET)  ──DDC/CI pela DP──►  Monitor1, Monitor2
   └──────────────► Agente Mac (futuro, m1ddc) ──DDC/CI pelo HDMI──► (mesmos monitores)
```

## Decisões

| Decisão | Por quê |
|---|---|
| O celular não fala DDC; ele pede a um **agente** em cada computador | DDC/CI só existe no cabo de vídeo entre computador e monitor. |
| O **app guarda o cadastro** (computadores, código de entrada de cada monitor por computador) e manda **comandos explícitos** | Ler a entrada atual não é confiável em todos os monitores; o agente fica genérico e burro. |
| **Agente do PC é o executor principal** | Testado: ele troca o Monitor1 nos dois sentidos, mesmo com a DP fora da tela. |
| Para cada monitor, o app tenta os agentes que enxergam aquele monitor, na ordem de prioridade cadastrada, e para no primeiro que responder OK | Cobre o caso de um monitor que só obedece pela entrada ativa (aí o agente da outra máquina assume). |
| Agente do PC roda **na sessão do usuário** (inicia no logon), não como serviço do Windows | A API Dxva2 precisa dos monitores da área de trabalho; um serviço na sessão 0 não os enxerga. |
| Identidade do monitor = **número de série do EDID** (fallback: fabricante+modelo+instância) | Estável entre reinícios e igual nas duas máquinas, para o app casar o mesmo monitor visto pelo PC e pelo Mac. |
| Autenticação por **token compartilhado** no header `X-Switch-Token` | Qualquer um na rede poderia apagar sua tela; o token é gerado na primeira execução. |
| App em **Expo (React Native, TypeScript)**, rodando no iPhone via Expo Go; versão web para testar no Windows | Não há Mac de desenvolvimento no fluxo principal; o Mac mini pode compilar um build standalone depois. |

## API do agente (v1)

Base: `http://<ip>:7480`. Todas as rotas exceto `/health` exigem `X-Switch-Token: <token>`. JSON em camelCase. CORS liberado (para a versão web do app).

### `GET /health`
```json
{ "name": "PC", "os": "windows", "hostname": "DESKTOP-XYZ", "version": "0.1.0" }
```

### `GET /monitors`
```json
[
  {
    "id": "SERIE-MONITOR-1",
    "manufacturer": "ACM",
    "model": "ACME Monitor1",
    "serial": "SERIE-MONITOR-1",
    "connection": "DisplayPort",
    "ddc": true,
    "currentInput": 15,
    "supportedInputs": [15, 17, 18]
  }
]
```
- `currentInput` já vem com o byte baixo (0x0F0F → 15). `null` se a leitura falhar.
- `supportedInputs` vem da capabilities string (`60(...)`); `[]` se não houver.
- Monitores sem DDC aparecem com `ddc: false`.

### `POST /monitors/{id}/input`
Corpo: `{ "input": 17 }` → troca a entrada daquele monitor.
```json
{ "monitorId": "SERIE-MONITOR-1", "input": 17, "ok": true, "attempts": 1, "verified": true, "error": null }
```
- Tenta até 3 vezes. `verified` = leitura posterior bateu com o pedido (`null` se o monitor não permite ler).
- `404` se o agente não enxerga aquele monitor.

### `POST /switch`
Corpo: `{ "inputs": [ { "monitorId": "...", "input": 17 }, ... ] }` → executa em sequência e devolve a lista de resultados acima.

## Códigos MCCS de entrada (0x60)

| Código | Entrada |
|---|---|
| 0x01 (1) | VGA 1 |
| 0x0F (15) | DisplayPort 1 |
| 0x10 (16) | DisplayPort 2 |
| 0x11 (17) | HDMI 1 |
| 0x12 (18) | HDMI 2 |
| 0x1B (27) | USB-C (varia por fabricante) |

## Pendências conhecidas

- Agente do Mac (m1ddc) — depende do teste no Mac mini.
- Firewall do Windows: liberar a porta 7480 na rede privada (comando no README do agente).
- Build standalone do app (sem Expo Go) exige Xcode no Mac mini e conta Apple; com conta gratuita o app expira em 7 dias.
