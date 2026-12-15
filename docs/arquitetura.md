# Arquitetura

```
 iPhone (app Expo)
   │  HTTP na LAN + token
   ├──────────────► Agente PC (Windows, .NET)  ──DDC/CI pela DP──►  AW2518HF, P2419H
   └──────────────► Agente Mac (futuro, m1ddc) ──DDC/CI pelo HDMI──► (mesmos monitores)
```

## Decisões

| Decisão | Por quê |
|---|---|
| O celular não fala DDC; ele pede a um **agente** em cada computador | DDC/CI só existe no cabo de vídeo entre computador e monitor. |
| O **app guarda o cadastro** (computadores, código de entrada de cada monitor por computador) e manda **comandos explícitos** | Ler a entrada atual não é confiável em todos os monitores; o agente fica genérico e burro. |
| **Agente do PC é o executor principal** | Testado: ele troca o AW2518HF nos dois sentidos, mesmo com a DP fora da tela. |
| Para cada monitor, o app tenta os agentes que enxergam aquele monitor, na ordem de prioridade cadastrada, e para no primeiro que responder OK | Cobre o caso de um monitor que só obedece pela entrada ativa (aí o agente da outra máquina assume). |
| Agente do PC roda **na sessão do usuário** (inicia no logon), não como serviço do Windows | A API Dxva2 precisa dos monitores da área de trabalho; um serviço na sessão 0 não os enxerga. |
| Identidade do monitor = **número de série do EDID** (fallback: fabricante+modelo+instância) | Estável entre reinícios e igual nas duas máquinas, para o app casar o mesmo monitor visto pelo PC e pelo Mac. |
| Autenticação por **token compartilhado** no header `X-Switch-Token` | Qualquer um na rede poderia apagar sua tela; o token é gerado na primeira execução. |
| **Pareamento por QR code**: o launcher mostra endereço + token num QR; o app lê e se configura | Ninguém digita IP nem token. O token pode ser longo (24 caracteres) porque só a câmera o lê. |
| Quando o IP do PC muda (DHCP), **o app reencontra o agente sozinho**: `<hostname>.local` (mDNS) e, se não der, varredura da sub-rede /24 do IP antigo, aceitando só quem responde `GET /health` com o mesmo `id` | Em 2026-12-15 o roteador trocou o IP do PC (.27 → .4) e tudo parou até escanear o QR de novo. Reserva de DHCP no roteador continua recomendada, mas o app não pode depender dela. A varredura não depende de mDNS (que o PC não consegue provar sozinho que responde) e leva ~12 s no pior caso. |
| O PC roda um **launcher de bandeja** (agente + QR + servidor do Expo) que inicia com o Windows | Instalação sem configuração: abrir uma vez e escanear. |
| Ao parear o primeiro computador, o app cria sozinho o **"outro computador"** como destino sem launcher (PC → Mac, Mac → PC) | O caso comum (PC + Mac, só o PC com launcher) funciona com um único scan. |
| App em **Expo (React Native, TypeScript)**, rodando no iPhone via Expo Go; versão web para testar no Windows | Não há Mac de desenvolvimento no fluxo principal; o Mac mini M4 pode compilar um build standalone depois. |

## Pareamento (QR code)

A janela do launcher mostra **um QR code só**. Ele leva um de dois links, com os mesmos parâmetros:

| Link | Quando | Quem lê |
|---|---|---|
| `exp://<ip>:8081/--/pair?<params>` | servidor do Expo rodando | câmera do iPhone (abre o app no Expo Go e pareia) e o scanner do app |
| `switchmonitor://pair?<params>` | Expo fora do ar | só o scanner do app ("Escanear QR code") |

`<params>` = `v=1&id=<id do agente>&name=<nome>&os=windows&url=<http://ip:7480 codificado>&token=<token>&host=<hostname>`.

`host` é o nome do PC na rede (`Dns.GetHostName()`, o mesmo que o Windows anuncia por mDNS como `<hostname>.local`). QR codes antigos sem `host` continuam valendo: o app pega o nome em `GET /health`.

Com `"expoUseHostname": true` no `agent.json`, o link do Expo Go vira `exp://<hostname>.local:8081/--/pair?...`. O servidor do Expo monta a URL do bundle a partir do `Host` pedido (conferido: pedir o manifesto como `desktop-j3m8925.local:8081` devolve o bundle em `http://desktop-j3m8925.local:8081/...`), então o Expo Go reabriria o app mesmo depois de o IP mudar. Fica **desligado** até confirmar que o iPhone resolve `.local` (ver docs/descobertas.md).

O app (`app/src/pairing.ts`) aceita qualquer link que termine em `pair?...`, inclusive `http://localhost:8081/pair?...` na versão web. Ao parear:
1. testa `GET /monitors` com o token (se falhar, não salva nada);
2. reaproveita o computador com o mesmo `id` de agente ou a mesma URL (parear de novo só atualiza endereço e token);
3. cria o "outro computador" se ainda não houver destino sem agente;
4. busca os monitores e sugere a entrada de cada computador (a entrada atual para quem enxerga o monitor; HDMI para Mac e DP para Windows nos demais).

### Endereço do agente muda (DHCP)

O app guarda `agentUrl` (IP), `agentId` e `hostname` de cada computador. Antes de cada chamada a um agente (`app/src/store.tsx`, `callAgent`), faz um `GET /health` rápido (2,5 s) no endereço salvo e confere o `id`. Se não responder, ou responder outro `id` (outro aparelho ganhou aquele IP), procura o agente (`app/src/discovery.ts`):
1. o endereço salvo de novo e `http://<hostname>.local:<porta>`, em paralelo; segue com o primeiro que responder com o mesmo `id`;
2. se nada respondeu: todos os IPs da mesma /24 do IP antigo, na porta do agente, do mais perto ao mais longe do IP antigo, 32 por vez, 1,5 s cada; para no primeiro com o mesmo `id`.

Achou em outro endereço: grava o novo `agentUrl` (e o `hostname` do `/health`) e segue. Se achou por `.local`, grava o IP que o agente informa em `/health` (`address`), quando ele também responde: assim a próxima busca ainda tem uma sub-rede para varrer. O token só é enviado depois que o `id` bateu (`/health` é público).
- Leitura de estado (`refreshLive`): a busca roda em segundo plano; a tela mostra "Procurando na rede…" no computador e relê tudo quando ele for achado, sem segurar os outros computadores.
- Troca: espera a busca e manda o comando para o endereço novo.
- Busca sem sucesso: espera 60 s antes de varrer de novo o mesmo computador. Voltar ao app (AppState `active`) relê os agentes.
- Limite: com o **Expo Go**, o próprio app (JavaScript) vem do servidor do Expo pelo IP do QR. Se o Expo Go estiver com o app aberto ou em segundo plano, a busca resolve; se ele tiver sido fechado, o Expo Go tenta o IP antigo e mostra erro de conectividade: escaneie o QR de novo (o launcher já mostra o IP novo), ou use `expoUseHostname`, ou um build próprio do app.
- O launcher detecta a troca de IP (`NetworkChange.NetworkAddressChanged`): atualiza a dica do ícone (`SwitchMonitor — PC · <ip>`), registra no `agent.log` e avisa num balão. A janela de pareamento já refaz o QR code a cada segundo. O agente escuta em todas as interfaces (`0.0.0.0`), então continua no ar sem reiniciar.

## API do agente (v1)

Base: `http://<ip>:7480`. Todas as rotas exceto `/health` exigem `X-Switch-Token: <token>`. JSON em camelCase. CORS liberado (para a versão web do app).

### `GET /health`
```json
{ "id": "05a0e2c1d6a9", "name": "PC", "os": "windows", "hostname": "DESKTOP-XYZ", "address": "192.168.1.4", "version": "0.2.0" }
```
`id` é fixo por instalação (fica no `agent.json`). `hostname` = `Dns.GetHostName()` (vale `<hostname>.local` por mDNS). `address` = IPv4 atual na LAN (`null` sem rede; agentes antigos não mandam). O app usa `/health` sem token para reencontrar o agente quando o IP muda.

### `GET /monitors`
```json
[
  {
    "id": "ABC1234567XY",
    "manufacturer": "DEL",
    "model": "DELL AW2518HF",
    "serial": "ABC1234567XY",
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
{ "monitorId": "ABC1234567XY", "input": 17, "ok": true, "attempts": 1, "verified": true, "error": null }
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

- Agente do Mac (m1ddc) — depende do teste no Mac mini M4.
- Firewall do Windows: o Windows pergunta na primeira execução; regra manual no README do agente.
- Launcher no Mac (mesmo fluxo de QR code) e instalador do launcher do Windows (hoje roda do build do repositório).
- O link do Expo Go depende do servidor do Expo rodando no PC; com build próprio do app, o QR passa a levar sempre `switchmonitor://pair?...` (a câmera do iPhone abre o app instalado).
- Build standalone do app (sem Expo Go) exige Xcode no Mac mini e conta Apple; com conta gratuita o app expira em 7 dias.
