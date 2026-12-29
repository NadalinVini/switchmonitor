# Arquitetura

```
 iPhone (app Expo)
   │  HTTP na LAN + token
   ├──────────────► Agente PC (Windows, .NET)  ──DDC/CI pela DP──►  Monitor1, Monitor2
   ├──────────────► Agente Mac (futuro, m1ddc) ──DDC/CI pelo HDMI──► (mesmos monitores)
   └──────────────► Ponte no Mac (porta 7482) ──Wake-on-LAN (UDP)──► PC desligado
```

## Decisões

| Decisão | Por quê |
|---|---|
| O celular não fala DDC; ele pede a um **agente** em cada computador | DDC/CI só existe no cabo de vídeo entre computador e monitor. |
| O **PC guarda o cadastro** (`setup.json`: computadores, códigos de entrada de cada monitor e modos) e aplica **códigos explícitos** | Ler a entrada atual não é confiável em todos os monitores. E as teclas de atalho, o comando e a caixa da sala precisam dos modos sem o celular. |
| **Agente do PC é o executor principal** | Pela DisplayPort ele consegue trocar a entrada nos dois sentidos, mesmo quando o monitor mostra outra entrada (depende do modelo: [compatibilidade.md](compatibilidade.md)). |
| Quem aplica o modo é o **agente do PC**: o app só pede o modo (`POST /modes/{chave}/apply`), e o PC manda a cada monitor o código explícito do cadastro | O mesmo caminho serve às teclas, ao comando e à caixa da sala. Sem o agente do Mac (fora do escopo por ora), só o PC troca entradas, e os modos do Mac ("Trabalho") precisam do PC ligado. |
| Agente do PC roda **na sessão do usuário** (inicia no logon), não como serviço do Windows | A API Dxva2 precisa dos monitores da área de trabalho; um serviço na sessão 0 não os enxerga. |
| Identidade do monitor = **número de série do EDID** (fallback: fabricante + produto + UID da porta, ex.: `ACM-0001-UID4352`) | Estável entre reinícios e igual nas duas máquinas, para o app casar o mesmo monitor visto pelo PC e pelo Mac. O UID não muda quando a tela é desligada no Windows (o `\\.\DISPLAYn` muda). |
| **Modos** (monitores da mesa, telas do PC, som, Steam e Hydra) ficam no cadastro do PC, que os aplica num pedido só com `POST /modes/{id}/apply` (até a v0.4, ficavam no app e usavam `POST /mode`) | Telas e som não são DDC: são a configuração de vídeo do Windows (`SetDisplayConfig`, o mesmo que Win+P) e o áudio padrão (`IPolicyConfig`). Serve para a TV, que não tem DDC. |
| Ao aplicar um modo, o agente liga as telas **antes** de trocar o áudio | A saída de áudio HDMI de uma tela só fica ativa com a tela ligada; o agente espera até 8 s ela aparecer. |
| Para religar telas, o agente tenta primeiro `SDC_TOPOLOGY_SUPPLIED` | O Windows lembra resolução, posição e tela principal de cada conjunto de telas que já viu e reaplica. Conjunto inédito: monta a configuração na mão e o Windows escolhe o modo das telas que ligaram. |
| A **TV LG** (webOS) é ligada, posta na entrada do PC e desligada pelo **agente do PC, direto pela rede local** (WebSocket SSAP e Wake-on-LAN) | TV não tem DDC, e placas de vídeo de PC em geral não mandam CEC. Pelo agente, serve a todas as origens (app, teclas, comando, caixa) sem nuvem nem programa extra. Fica atrás de interfaces (`ITvLink`, `ITvFinder`), para outra marca entrar depois. |
| Autenticação por **token compartilhado**, que o app **nunca manda pela rede** (desde a v0.11.0): o PC prova que conhece o token, e o app assina cada pedido ([Autenticação](#autenticação-v0110)) | Qualquer um na rede poderia apagar sua tela. E mandar o token a quem respondesse com o `id` do PC, que é público, o entregaria a um aparelho que se passasse por ele. |
| **Pareamento por QR code**: o launcher mostra endereço + token num QR; o app lê e se configura | Ninguém digita IP nem token. O token pode ser longo (24 caracteres) porque só a câmera o lê. |
| O **link do Expo Go usa `<hostname>.local`**, não o IP | O Expo Go reabre o app mesmo depois de o IP mudar; o iPhone resolveu `.local` (Safari e Expo Go). |
| Quando o IP do PC muda (DHCP), **o app reencontra o agente sozinho**: `<hostname>.local` (mDNS) e, se não der, varredura da sub-rede /24 do IP antigo, aceitando só quem prova que conhece o token (`GET /health` com desafio) | Sem isso, uma troca de IP pelo roteador pararia tudo até escanear o QR de novo. Reserva de DHCP no roteador continua recomendada, mas o app não pode depender dela. A varredura não depende de mDNS e leva ~12 s no pior caso. |
| O PC roda um **launcher de bandeja** (agente + QR + servidor do Expo) que inicia com o Windows | Instalação sem configuração: abrir uma vez e escanear. |
| Na primeira conexão com um PC sem cadastro (migração), o **PC acrescenta sozinho o "Mac"** como destino sem launcher, se o celular não tinha outro computador | O caso comum (PC + Mac, só o PC com launcher) funciona com um único scan. |
| App em **Expo (React Native, TypeScript)**, rodando no iPhone via Expo Go; versão web para testar no Windows | Não há Mac de desenvolvimento no fluxo principal; o Mac pode compilar um build standalone depois. |

## Pareamento (QR code)

A janela do launcher mostra **um QR code só**. Ele leva um de dois links, com os mesmos parâmetros:

| Link | Quando | Quem lê |
|---|---|---|
| `exp://<hostname>.local:8081/--/pair?<params>` | servidor do Expo rodando | câmera do iPhone (abre o app no Expo Go, que pede para confirmar) e o scanner do app |
| `switchmonitor://pair?<params>` | Expo fora do ar | só o scanner do app ("Escanear QR code") |

`<params>` = `v=1&id=<id do agente>&name=<nome>&os=windows&url=<http://ip:7480 codificado>&token=<token>&host=<hostname>`.

`host` é o nome do PC na rede (`Dns.GetHostName()`, o mesmo que o Windows anuncia por mDNS como `<hostname>.local`). QR codes antigos sem `host` continuam valendo: o app pega o nome em `GET /info`.

O link do Expo Go usa `<hostname>.local` (mDNS), não o IP. O servidor do Expo monta a URL do bundle a partir do `Host` pedido (pedir o manifesto como `meu-pc.local:8081` devolve o bundle em `http://meu-pc.local:8081/...`), então o Expo Go guarda o projeto pelo nome e reabre o app mesmo depois de o IP mudar. `"expoUseHostname": false` no `agent.json` volta ao IP, para redes em que mDNS não funcione. O parâmetro `url` (endereço do agente) continua com o IP; o app usa `.local` só na busca.

O Expo Go repete o link do QR code a cada abertura do app, com o IP daquele dia. Por isso, quando o PC do link já está pareado com o mesmo token, o app (v0.13.2) não pareia de novo nem avisa: só tenta o endereço do link em silêncio e, se ele não responder, continua no que já usa.

O app (`app/src/pairing.ts`) aceita qualquer link que termine em `pair?...`, inclusive `http://localhost:8081/pair?...` na versão web. Ao parear:
1. testa `GET /audio` com o token (uma rota v1 rápida; se falhar, não salva nada);
2. reaproveita o computador com o mesmo `id` de agente ou a mesma URL (parear de novo só atualiza endereço e token);
3. carrega o PC: `GET /info`, o cadastro (`GET /setup`; se o PC ainda não tem cadastro, a migração única com `POST /setup/import`, em que o PC acrescenta o "Mac" se o celular não tinha outro computador) e o estado (`GET /status`).

O app não descobre monitores nem sugere códigos: em `GET /setup`, o PC acrescenta ao cadastro os monitores com DDC que vê e sugere a entrada de cada computador (a entrada atual para ele mesmo, HDMI para o Mac e DP para o Windows).

### Endereço do agente muda (DHCP)

O app guarda `agentUrl` (IP), `agentId` e `hostname` de cada computador. Antes de cada chamada a um agente (`app/src/store.tsx`, `callAgent`), pergunta no endereço salvo se ali está mesmo o PC (`identify`, em `app/src/identity.ts`: `GET /health` com um desafio, 2,5 s). Quem diz ser o PC e não prova não recebe nada: o app pede para ler o QR code de novo. Se ninguém responder, ou se for outro PC, procura o agente (`app/src/discovery.ts`):
1. o endereço salvo de novo e `http://<hostname>.local:<porta>`, em paralelo; segue com o primeiro que provar que é o PC;
2. se nada respondeu: todos os IPs da mesma /24 do IP antigo, na porta do agente, do mais perto ao mais longe do IP antigo, 32 por vez, 1,5 s cada; para no primeiro que provar.

Achou em outro endereço: grava o novo `agentUrl` (e o `hostname` do `/info`) e segue. Se achou por `.local`, grava o IP que o agente informa em `/info` (`address`), quando ele também responde: assim a próxima busca ainda tem uma sub-rede para varrer. Só vale quem prova que conhece o token: copiar o `id` não basta.
- Leituras (`loadAgent` e `readStatus` em `store.tsx`: `/info`, cadastro e estado; e o histórico): a busca roda em segundo plano; o computador aparece como "procurando…" e é relido inteiro quando for achado, sem segurar os outros computadores.
- Aplicar um modo e gravar o cadastro: esperam a busca e mandam o pedido para o endereço novo.
- Busca sem sucesso: espera 60 s antes de varrer de novo o mesmo computador. Voltar ao app (AppState `active`) relê os agentes.
- **App servido pelo Mac** (`expoHost`): com o servidor do Expo no PC, o Expo Go fechado não abre o app com o PC desligado. Com `"expoHost": "<nome-do-mac>.local"` no `agent.json`, o QR leva `exp://<nome-do-mac>.local:8081/--/pair?...` (o agente pareado continua sendo o PC) e o launcher não sobe o Expo. O servidor roda no Mac ([agent/mac-expo](../agent/mac-expo/README.md)). O Expo Go separa os dados do app por servidor: na mudança, é preciso parear e configurar a ponte uma vez.
- **Expo Go**: o próprio app (JavaScript) vem do servidor do Expo pelo endereço do QR. Com o link por `<hostname>.local` (padrão), o Expo Go reabre o app depois de uma troca de IP. Quem pareou com um QR antigo (por IP) precisa escanear o QR novo **uma vez**. Com `expoUseHostname: false`, um Expo Go fechado tenta o IP antigo e pede novo QR.
- O launcher detecta a troca de IP (`NetworkChange.NetworkAddressChanged`): atualiza a dica do ícone (`SwitchMonitor — PC · <ip>`), registra no `agent.log` e avisa num balão. A janela de pareamento já refaz o QR code a cada segundo. O agente escuta em todas as interfaces (`0.0.0.0`), então continua no ar sem reiniciar.

## Autenticação (v0.11.0)

O token sai do PC só pelo QR code. Depois disso, o app não o manda pela rede: PC e app mostram um ao outro que o conhecem. HMAC-SHA256 com o token como chave, partes separadas por `\n`, resultado em hexadecimal minúsculo.

1. **O PC prova quem é.** O app manda `GET /health?c=<desafio>` (aleatório, 16 a 64 letras, números, `-` ou `_`). O PC responde com um `nonce` e `proof = HMAC(token, "switchmonitor/pc/1", id, desafio, nonce)`. Prova errada ou ausente: o app não manda mais nada àquele endereço.
2. **O app assina o pedido.** `X-Switch-Auth: <nonce> <assinatura>`, com `assinatura = HMAC(token, "switchmonitor/pedido/1", método, caminho com a query, nonce, SHA-256 do corpo em hexadecimal)`. Cada nonce vale para um pedido, por 60 s, e some se o agente reiniciar.

- Código: `agent/windows/RequestAuth.cs` e `AgentAccess.cs`; no app, `app/src/auth.ts` e `identity.ts`. Os testes dos dois lados leem os mesmos valores em `agent/tests/autenticacao.json`.
- **`X-Switch-Token: <token>` continua aceito** para quem não assina: o comando `switchmonitor` (que só fala com `127.0.0.1`), os Atalhos do iPhone e a caixa da sala. Nesses dois últimos, o token passa pela rede. Um pedido com `X-Switch-Auth` é julgado só pela assinatura.
- **Limites:** o conteúdo dos pedidos e das respostas continua sem criptografia na rede local, e a resposta não é assinada. A ponte no Mac usa o próprio token no cabeçalho, e ele só serve para ligar o PC.
- **Atualize o PC antes do app.** Com um agente anterior à v0.11.0, o app novo mostra "desatualizado" e não manda o token. O app anterior continua funcionando com o agente novo.
- **No celular**, os tokens ficam no Keychain, só naquele aparelho (`app/src/secrets.ts`); ao trocar de iPhone é preciso ler o QR code de novo. Na versão web ficam no armazenamento do navegador.
- **Pareamento por link:** qualquer site ou app pode abrir um link `pair?...`. O app só aceita endereços da rede local e pergunta antes de parear ou de trocar um PC já pareado. O QR code lido por dentro do app não pergunta.

## API do agente (v2, desde a v0.5.0)

Desde a v0.5.0 o PC guarda o cadastro (computadores, monitores e modos) e aplica um modo inteiro num pedido só: telas, entradas, som, Steam e Hydra. **As rotas v1 (seção seguinte) continuam no ar, sem mudança de contrato.** Mesma base e mesmo token: toda rota exige `X-Switch-Token`, menos `/health`. JSON em camelCase.

| Rota | O que faz |
|---|---|
| `GET /health` | Pública. `{ "id", "os", "version", "api" }`; com `?c=<desafio>`, mais `nonce` e `proof` ([Autenticação](#autenticação-v0110)). `api: 3` desde a v0.11.0. |
| `GET /info` | (v0.11.0) `{ "id", "name", "os", "hostname", "address", "mac", "version", "api" }`. `address` = IPv4 atual na LAN; `mac` = MAC da mesma placa, para o Wake-on-LAN; os dois `null` sem rede. |
| `GET /setup` | Com cadastro: acrescenta os monitores com DDC que o PC vê, atualiza modelo e entradas aceitas dos que já estavam e completa os códigos de entrada que faltam (só grava se algo mudou); devolve `{ "initialized": true, "setup": <Setup> }`. Sem cadastro: `{ "initialized": false, "setup": <prévia> }`, o que a importação de um celular vazio criaria (este PC, o Mac e os modos "Tudo no …"), sem gravar nada. |
| `PUT /setup` | Corpo: o `Setup` inteiro, com a `revision` que o app leu. Grava com a revisão seguinte e devolve `{ "initialized": true, "setup" }`. Cadastro inválido: `400 { "error" }`. Revisão diferente da do PC: `409 { "error": "O cadastro mudou no PC. Recarregue e tente de novo.", "setup": <o do PC> }`, com `setup: null` se o PC ficou sem cadastro. |
| `POST /setup/import` | Migração do cadastro do app antigo (corpo abaixo). Se o PC já tem cadastro: `409 { "error": "O PC já tem cadastro.", "setup" }`. Senão guarda o corpo em `importado-do-celular.json`, monta o cadastro, grava e devolve `{ "initialized": true, "setup" }`. Se o cadastro montado não passa nas regras do `PUT`: `400 { "error" }`, sem gravar o cadastro (o corpo fica em `importado-do-celular.json`). |
| `GET /modes` | Lista curta para o comando, a caixa e os Atalhos: `[{ "id", "name", "computerId", "computerName", "active" }]`. Sem cadastro: `[]`. |
| `GET /status` | `{ "locked", "activeModes", "displays", "displaysError", "audio", "monitors", "desk" }` (abaixo). `desk` (desde a v0.8.0): `[{ "monitorId", "input", "at" }]`, a última entrada que o PC mandou com sucesso a cada monitor (troca avulsa, `/switch`, modo ou regra ao desligar), guardada em `desk.json` ao lado do `agent.json`. O app usa quando o DDC não lê o monitor (o PC desliga no Windows a tela que foi para o Mac). |
| `POST /modes/{chave}/apply?origin=<origem>` | Aplica o modo e responde no fim, com um `ModeRunResult`. Sem cadastro: `409 { "error": "O PC ainda não tem cadastro: abra o app SwitchMonitor no celular uma vez." }`. Modo que não existe: `404 { "error": "Modo \"<chave>\" não existe." }`. |
| `GET /tv` | TV conectada: `{ "paired", "name", "input", "detectedInput", "reachable", "needsPairing" }` (v0.10.0, abaixo). |
| `POST /tv/search` | Procura TVs LG na rede (uns 4 s): `[{ "id", "name" }]`. |
| `POST /tv/pair` | `{ "id" }` de uma TV da última busca. Espera até 60 s a pessoa aceitar na TV e devolve o mesmo que `GET /tv`; `400 { "error" }` se ela recusou ou ninguém aceitou. |
| `PUT /tv/input` | `{ "input": 1 a 4 }` escolhe o HDMI do PC; `null` volta ao detectado. |
| `POST /tv/power` | `{ "action": "on" \| "off" }`, na fila dos modos. Devolve `{ "status", "message" }`, como um passo de modo. |
| `DELETE /tv` | Esquece a TV. |
| `GET /tvs` | (v0.12.0) Todas as TVs conectadas: lista de `GET /tv`, que desde então também traz `id` e `displayId`. |
| `PUT /tvs/{id}/input`, `POST /tvs/{id}/power`, `DELETE /tvs/{id}` | (v0.12.0) O mesmo que as rotas `/tv`, para a TV `id`. O `DELETE` devolve a lista que sobrou. |
| `GET /history` | As 50 aplicações mais recentes (`ModeRunResult`), da mais nova para a mais antiga. |

### Cadastro (`Setup`)
```json
{
  "version": 1,
  "revision": 7,
  "computers": [
    { "id": "a1b2c3d4e5f6", "name": "PC", "kind": "windows" },
    { "id": "mac", "name": "Mac", "kind": "mac" }
  ],
  "monitors": [
    { "id": "SERIE-MONITOR-1", "model": "ACME Monitor1", "supportedInputs": [15, 17, 18], "inputs": { "a1b2c3d4e5f6": 15, "mac": 17 } },
    { "id": "SERIE-MONITOR-2", "model": "ACME Monitor2", "supportedInputs": [1, 15, 17], "inputs": { "a1b2c3d4e5f6": 15, "mac": 17 } }
  ],
  "modes": [
    {
      "id": "mesa", "name": "Mesa", "computerId": "a1b2c3d4e5f6",
      "desk": { "SERIE-MONITOR-1": "a1b2c3d4e5f6", "SERIE-MONITOR-2": "a1b2c3d4e5f6" },
      "screens": { "on": [ { "id": "SERIE-MONITOR-1", "name": "ACME Monitor1" }, { "id": "SERIE-MONITOR-2", "name": "ACME Monitor2" } ], "primary": "SERIE-MONITOR-1" },
      "audio": [
        { "id": "{0.0.0.00000000}.{1baf...}", "name": "Speakers (Headset)" },
        { "id": "{0.0.0.00000000}.{3d05...}", "name": "ACME Monitor1 (NVIDIA High Definition Audio)" }
      ],
      "steam": null,
      "hotkey": "Ctrl+Alt+Shift+1"
    },
    {
      "id": "jogar-na-tv", "name": "Jogar na TV", "computerId": "a1b2c3d4e5f6",
      "desk": { "SERIE-MONITOR-1": "mac", "SERIE-MONITOR-2": "mac" },
      "screens": { "on": [ { "id": "ACM-0001-UID4352", "name": "ACME TV" } ], "primary": "ACM-0001-UID4352" },
      "audio": [ { "id": "{0.0.0.00000000}.{5bbf...}", "name": "ACME TV (NVIDIA High Definition Audio)" } ],
      "steam": "open"
    },
    { "id": "trabalho", "name": "Trabalho", "computerId": "mac", "desk": { "SERIE-MONITOR-1": "mac", "SERIE-MONITOR-2": "mac" }, "screens": null, "audio": null, "steam": null }
  ],
  "power": { "deskToMacOnShutdown": true, "shutdownHotkey": null }
}
```
- `revision` sobe a cada gravação (0 = nunca gravado). O `PUT` só grava se a `revision` enviada for a do PC: quem editou uma cópia velha recebe 409, relê e refaz a mudança.
- `power` (v0.7.0, opcional): `deskToMacOnShutdown` (regra "Ao desligar o PC", padrão `true`) e `shutdownHotkey` (tecla de desligar, mesmo formato das dos modos, ou `null`; não pode repetir a de um modo). Ausente = padrão.
- `computers`: este PC (o `id` é o do agente, o mesmo de `/health`) e os destinos sem agente, como o Mac. `kind`: `windows` ou `mac`.
- `monitors[].inputs`: id do computador → código MCCS da entrada, em decimal (tabela no fim). Chave ausente = ainda sem sugestão (o PC sugere a entrada atual para ele mesmo, HDMI para o Mac e DP para o Windows); `null` = o usuário escolheu "nenhuma".
- Cada modo:
  - `computerId`: de quem é o modo (em que grupo ele aparece);
  - `desk`: monitor → computador que ele deve mostrar; monitor ausente = não mexer, a não ser que um modo deste PC ligue a tela dele (em `screens.on`): aí o PC também manda a entrada para si mesmo (v0.8.2);
  - `screens`: telas que ficam ligadas no Windows e a principal (`primary`); as demais desligam. `null` = não mexer;
  - `audio`: saídas em ordem de preferência; o PC usa a primeira disponível. Se o id de uma saída mudou, o PC a acha pelo nome e grava o id novo. `null` = não mexer;
  - `steam`: `open` (abre o Big Picture), `close` (fecha o Big Picture) ou `null` (não mexer);
  - `hydra` (desde a v0.9.0): o mesmo que `steam`, para o Big Picture do Hydra Launcher. O agente abre com `--big-picture` o executável que o Hydra registrou no Windows para os links `hydralauncher://`, e fecha só a janela "Hydra Big Picture" (o Hydra volta para a janela normal). Um agente mais antigo ignora o campo, e o app avisa para atualizar.
  - `tv` (desde a v0.10.0): `on` (liga a TV e a põe na entrada do PC), `off` (desliga) ou `null` (não mexer). Um agente mais antigo ignora o campo;
  - `tvs` (desde a v0.12.0): com mais de uma TV, `{ "<id da TV>": "on" | "off" }`. Preenchido, vale no lugar de `tv`. Com uma TV só, o app continua gravando `tv`;
  - Em `steam` e `hydra`, só essas ações fixas: nenhuma rota recebe caminho ou comando de programa;
  - `hotkey`: tecla de atalho global que aplica o modo (v0.6.0), ou `null`/ausente. Formato canônico `Ctrl+Alt+Shift+1`: Ctrl/Alt/Shift/Win mais 0–9, A–Z ou F1–F24; sem modificador, só F13 a F24; Ctrl+Alt sem Shift é recusado (no teclado ABNT2 é o AltGr). O `PUT` normaliza o texto e recusa com 400 tecla inválida ou repetida em dois modos. O PC registra as teclas (`RegisterHotKey`) na bandeja e as registra de novo a cada gravação do cadastro; no `--console` não há bandeja, então não há teclas.
- O `PUT` recusa com 400, e a mensagem em `error`: cadastro sem o computador deste PC; computador sem nome ou de tipo desconhecido; dois computadores, ou dois monitores, com o mesmo id; código de entrada fora de 0 a 65535; modo sem nome, com nome repetido, de um computador fora do cadastro ou que não muda nada; `screens` sem nenhuma tela; `steam`, `hydra` ou `tv` fora da lista.

### Id legível do modo

- O PC cria o id a partir do nome: minúsculas, sem acentos, tudo fora de `a-z0-9` vira `-`, no máximo 40 caracteres. "Jogar na TV" → `jogar-na-tv`; "Mesa + TV" → `mesa-tv`. Nome sem letras nem números → `modo`. Id já usado → `-2`, `-3`…
- O app manda `"id": ""` num modo novo. Um id válido (`^[a-z0-9]+(-[a-z0-9]+)*$`) e ainda livre é mantido: renomear o modo não muda o id, porque os Atalhos do iPhone, a caixa e o comando dependem dele.
- A `{chave}` de `POST /modes/{chave}/apply` pode ser o id (sem diferenciar maiúsculas), o nome (sem diferenciar maiúsculas, acentos e espaços repetidos) ou um texto cujo id seria o do modo ("Jogar na TV!" → `jogar-na-tv`). Uma chave sem letras nem números (em branco, ou só símbolos como `!!!`) não usa essa última regra: só acha o modo pelo id ou pelo nome; senão, 404.

### Resultado (`ModeRunResult`)

Resposta de `POST /modes/{chave}/apply` e cada item de `GET /history`. Exemplo: "Jogar na TV" pedido com a mesa ligada e o Monitor2 sem o cabo DP:
```json
{
  "at": "2026-12-21T21:30:12.4181234-03:00",
  "origin": "app",
  "modeId": "jogar-na-tv",
  "modeName": "Jogar na TV",
  "ok": true,
  "locked": false,
  "error": null,
  "steps": [
    { "kind": "screens", "label": "Telas", "status": "ok", "message": null, "reason": null },
    { "kind": "input", "label": "ACME Monitor1 → Mac", "status": "ok", "message": null, "reason": null },
    { "kind": "input", "label": "ACME Monitor2 → Mac", "status": "skip", "message": "não está ligado a este PC", "reason": null },
    { "kind": "audio", "label": "Som", "status": "ok", "message": "ACME TV (NVIDIA High Definition Audio)", "reason": null },
    { "kind": "steam", "label": "Steam Big Picture", "status": "ok", "message": "abrindo", "reason": null }
  ]
}
```
- A entrada de `POST /power/shutdown` aparece no histórico com `modeId: "desligar"` e `modeName: "Desligar o PC"`.
- `origin`: de onde veio o pedido: `app`, `hotkey` (tecla de atalho), `cli` (comando), `box` (caixa da sala), `iphone` (Atalhos do iPhone) ou `tray` (bandeja). Outro valor, ou nenhum, vira `other`.
- `ok`: nenhum passo falhou e o PC não estava bloqueado. `error`: motivo geral (PC bloqueado ou falha inesperada); senão `null`.
- `locked: true`: o Windows estava na tela de bloqueio. Nada mudou, e `error` sugere entrar no Windows ou reiniciar o PC pelo app.
- `steps`, nesta ordem: `tv` (TV, quando o modo a liga), `screens` (Telas), um `input` por monitor da mesa (`<monitor> → <computador>`), `audio` (Som), `steam` (Steam Big Picture), `hydra` (Hydra Big Picture) e `tv` (quando o modo a desliga). Só aparecem os passos que o modo usa, e um passo que falha não impede os outros.
- `status`: `ok`, `fail` ou `skip` (pulado: monitor que não está ligado a este PC, ou sem código de entrada para aquele computador; `message` diz o motivo).
- `message`: explicação em pt-BR. No Som que deu certo, o nome da saída usada; no Steam e no Hydra, `abrindo`, `fechado` ou `já estava fechado`; nas Telas que deram certo, as telas do modo que não estão ligadas a este PC.
- `reason`: nas Telas, `locked` ou `video-driver` (como em `/displays`); no Som, `not-found` (a saída não existe mais) ou `unavailable` (existe, mas está desconectada); senão `null`.

### Como o PC aplica um modo

- Um pedido de modo de cada vez: os que chegam no meio esperam a vez, em ordem, e os passos não se misturam. Aplicar o mesmo modo duas vezes não estraga nada. A fila é só de `POST /modes/{chave}/apply`: as rotas v1 que mexem em telas, entradas e som (`POST /switch`, `POST /monitors/{id}/input` e `POST /mode`) não passam por ela.
- A resposta vem no fim: alguns segundos; no pior caso, uns 40 s, ou uns 75 s se o modo também ligar uma TV que demora (sem a TV: dois monitores lentos para responder DDC, uns 12 s cada, duas rodadas de `SetDisplayConfig` e até 8 s de espera pelo som), mais a espera na fila. Se o celular desistir no meio (bloqueou, app em segundo plano, ou passaram os 60 s que o app espera), o PC termina o modo inteiro mesmo assim e o grava no histórico. O app então procura o resultado em `GET /history`: a aplicação mais recente do mesmo modo, terminada a partir de 30 s antes do toque. Sem ela, mostra um aviso neutro (não uma falha) e procura de novo uma vez, depois de reler o estado.
- Se o PC responde com erro (400, 401, 404, 409, 500), o app mostra a falha com a mensagem e relê o PC inteiro (cadastro e estado).
- Ordem: liga a TV, se o modo pedir (até 20 s, mais até 10 s para a tela dela aparecer no Windows); liga as telas que o modo usa (e as dos monitores que vão trocar de entrada), troca as entradas, desliga as telas que sobram, muda o som, abre ou fecha o Steam e o Hydra e, por último, desliga a TV, se o modo pedir. No som, espera até 8 s por uma saída mais preferida que ainda está desconectada, como a HDMI de uma tela que acabou de ligar.
- Cada monitor recebe o código explícito do cadastro; o PC nunca lê a entrada atual para alternar.
- O PC nunca aplica um modo sozinho, nem ao iniciar: só um pedido aplica.

### TV (v0.10.0)

- **Conexão:** `wss://<tv>:3001` ou, nas mais antigas, `ws://<tv>:3000`. O certificado é da própria TV, então o agente o aceita só nessa conexão. A chave que a TV entrega fica em `tv.json`, ao lado do `agent.json`, e não sai em rota nem em log.
- **Ligar:** manda o Wake-on-LAN (cabo e Wi-Fi) a cada 3 s até a TV responder que está ativa, manda a entrada explícita e confere o que ficou na tela; sem confirmação, manda mais uma vez.
- **Desligar:** só se a TV estiver mostrando a entrada do PC. Em outra entrada ou aplicativo, ou sem conseguir saber, o passo é pulado (`skip`). Também é pulado se o passo das telas falhou, porque a TV pode ser a única tela que sobrou.
- **Entrada do PC:** vem do endereço físico HDMI no EDID da TV (`2.0.0.0` = HDMI 2; `hdmiPort` em `GET /displays`). Com duas TVs LG no PC, o agente não adivinha: a pessoa escolhe no app.
- **Chave recusada:** se a TV deixa de aceitar a chave, o agente guarda isso (`needsPairing`) e não tenta mais, para não abrir pedidos na tela dela; o app oferece conectar de novo.
- **IP trocado:** o agente procura de novo por SSDP e reconhece a TV pelo `UDN`.
- A TV não conta para o modo ativo.
- **Mais de uma (v0.12.0):** as rotas `/tv` e o campo `tv` valem para a primeira, que continua em `tv.json`; as outras ficam em `tvs.json`. O agente reserva a tela de cada TV já conhecida e só palpita quando sobra uma. No modo, ligam todas no começo, em ordem, e as que desligam ficam para o fim; o passo leva o nome da TV.

### Modo ativo e `GET /status`

`active` (em `/modes`) e `activeModes` (em `/status`) comparam cada modo com o estado real: telas ligadas e a principal, saída de som padrão e entradas lidas por DDC, quando a leitura dá certo. Campos em "não mexer" não contam, telas que não estão ligadas ao PC são ignoradas e mais de um modo pode estar ativo. Não é "o último aplicado", porque o usuário também muda as coisas por fora (Win+P, botão do monitor). Quem está em cada monitor da mesa é a leitura DDC (byte baixo) ou, sem leitura, a última entrada que o PC mandou (`desk`). Um modo não está ativo se algum monitor da mesa de que ele depende (os do `desk` dele, ou os que ele quer ligados em `screens.on`, que precisam estar com o computador do modo) está com outro computador; sem leitura nem memória, o monitor não bloqueia. Um modo em que nada pôde ser comparado também não está ativo.

Em `GET /status`:
- `locked`: o Windows está na tela de bloqueio (um modo falharia com "PC bloqueado");
- `activeModes`: ids dos modos ativos, na ordem do cadastro (`[]` sem cadastro);
- `displays`, `audio` e `monitors`: o mesmo que `GET /displays`, `GET /audio` e `GET /monitors`. `displays` e `audio` vêm `null` se não deu para ler; `displaysError` traz a explicação das telas;
- `hotkeys`: `[{ "modeId", "hotkey", "registered", "error" }]`, uma entrada por modo com tecla. `registered: false` traz em `error` o motivo em português (por exemplo, "Outro programa já usa Ctrl+Alt+Shift+1."). `[]` sem bandeja (`--console`) ou sem teclas.

### Comando `switchmonitor` (v0.6.0)

Executável separado (`agent/cli`, `switchmonitor.exe`, ao lado do launcher), porque um exe de janela não devolve código de saída nem espera no PowerShell. Ele lê a porta e o token do mesmo `agent.json` do launcher (ou do `SWITCHMONITOR_CONFIG`) e fala com `127.0.0.1`:

| Comando | Rota | O que faz |
|---|---|---|
| `switchmonitor modos` | `GET /modes` | lista os modos (`*` = ativo) |
| `switchmonitor modo <id ou nome>` | `POST /modes/{chave}/apply?origin=cli` | aplica o modo e espera o resultado |
| `switchmonitor estado` | `GET /status` | modos ativos e telas ligadas |
| `switchmonitor desligar` | `POST /power/shutdown?origin=cli` | passa a mesa para o Mac (regra) e desliga o PC em 5 s, sem confirmação |

Códigos de saída: **0** = tudo certo; **1** = o modo voltou com falha ou com o PC bloqueado; **2** = uso errado, o agente não está rodando ou não respondeu, recusou o pedido, ou respondeu algo inesperado. `launcher --install-command` põe a pasta do exe no Path do usuário (`HKCU\Environment`).

### Atalhos do iPhone e caixa da sala

Dois gatilhos de fora do app usam a mesma API v2, com o mesmo token no header `X-Switch-Token`:

- **Atalhos do iPhone** (`origin=iphone`): um `POST /modes/{chave}/apply?origin=iphone` ou `POST /power/shutdown?origin=iphone` no PC (`<hostname>.local:7480`). "Ligar e <modo>" manda o Wake-on-LAN pelo próprio Atalhos, espera e aplica; com o PC já ligado a espera só atrasa. Receitas em [atalhos-iphone.md](atalhos-iphone.md); os dados (endereço, MAC, URLs, token oculto até "Mostrar o token") ficam no app em Configurações → Atalhos.
- **Caixa da sala** (`origin=box`, ESP32 em `devices/caixa-sala`, versão 0.1.0): 3 botões. Modo do PC: WoL 3 vezes, `GET /health` a cada 2 s por até 180 s aceitando só o `id` configurado, depois `POST /modes/{chave}/apply?origin=box`. Modo do Mac com o PC desligado (sem `/health` em 3 s): não faz nada, LED amarelo 3 s. Desligar: só segurando 2 s, `POST /power/shutdown?origin=box`. LED: azul piscando trabalhando, verde 3 s se `ok: true`, vermelho 5 s se falhou, não achou o PC ou está sem Wi-Fi. Enquanto trabalha, outro botão é ignorado (sem fila).

Rota da caixa (para o iPhone acionar os botões): `POST http://<ip da caixa ou caixa-sala.local>/botao/{1|2|3}` com `X-Switch-Token` (o token do PC). Responde `202 { "ok": true }` na hora e trabalha em segundo plano (um atalho que espera 2 min pode ser cortado pelo iOS); `409` se já estiver trabalhando; `401` token errado; `404` botão que não existe. Enquanto a caixa espera a resposta do PC ao aplicar um modo, ela não atende a rede: o pedido pode ficar sem resposta em vez de `409`.

### Ponte no Mac (v0.1.0, app v0.7.0)

O Expo Go não manda UDP, então o app não manda Wake-on-LAN. A **ponte no Mac** (`agent/mac-bridge`, .NET, binário único osx-arm64, LaunchAgent `br.switchmonitor.ponte`) roda no Mac, sempre ligado, e manda o pacote por ele. Instalação: [agent/mac-bridge/README.md](../agent/mac-bridge/README.md).

- Config: `~/.switchmonitor/ponte.json` = `{ "port": 7482, "token": "<aleatório>", "pcMac": "AA:BB:..." }`, criado com token novo se faltar. O token nunca vai para o log (`~/.switchmonitor/ponte.log`). `SWITCHMONITOR_PONTE_CONFIG` troca o caminho (testes).
- `GET /health` (sem token) → `{ "name": "ponte-mac", "version": "0.1.0", "hostname": "...", "pcMac": "AA:BB:..." | null }`.
- `POST /wol` (header `X-Switch-Token`), corpo `{ "mac"?: "AA-BB-.. | aa:bb:.. | aabbcc.." }`; sem `mac`, usa o `pcMac` guardado. Manda o pacote mágico 3 vezes para `255.255.255.255:9` e para o broadcast de cada interface IPv4 ativa, e guarda o MAC usado em `pcMac`. Responde `{ "ok": true, "error": null }`; `401` token errado; `400` MAC inválido ou nenhum MAC; `500` nenhum envio deu certo.
- App: Configurações → Atalhos → "Ponte no Mac" guarda endereço (`<nome-do-mac>.local:7482`) e token só no celular (o token, no Keychain). Com os dois preenchidos, o botão "Ligar o PC" faz `POST /wol` com o último MAC do PC visto em `/info` (guardado no celular a cada carga do agente) e espera o `/health` do PC por até 3 min; sem a ponte, abre o Atalho do iPhone como antes.

### Limite conhecido: app antigo apaga as teclas

Um app mais velho que o v0.4.0 não conhece o campo `hotkey`: ao gravar o cadastro com `PUT /setup`, ele devolve os modos sem a tecla, e o PC as apaga. Atualize o app antes de editar modos por ele.

### Migração (`POST /setup/import`)

Na primeira conexão com um PC sem cadastro, o app manda o que guardava até a v0.2, sem endereços nem tokens:
```json
{
  "selfLocalId": "a1",
  "computers": [ { "id": "a1", "name": "PC", "kind": "windows" }, { "id": "b2", "name": "Mac", "kind": "mac" } ],
  "monitors": [ { "id": "SERIE-MONITOR-1", "model": "ACME Monitor1", "supportedInputs": [15, 17, 18], "inputs": { "a1": 15, "b2": 17 } } ],
  "modes": [ { "id": "m1", "name": "Só a TV", "computerId": "a1", "displays": [ { "id": "ACM-0001-UID4352", "name": "ACME TV" } ], "primaryId": "ACM-0001-UID4352", "audio": { "id": "{0.0.0.00000000}.{5bbf...}", "name": "ACME TV (NVIDIA High Definition Audio)" } } ]
}
```
- `selfLocalId`: o id que o celular dava a este PC (`""` se o celular não tem cadastro); ele vira o id do agente. Se o celular não tem outro computador, o PC acrescenta o "Mac".
- Os modos antigos (telas e som) entram com o mesmo computador. Os monitores que o PC vê entram com os códigos sugeridos. Cada computador com código em algum monitor ganha um modo `Tudo no <nome>`, que manda esses monitores para ele (o que os botões grandes do app faziam).
- Duas importações (o app reabriu antes da resposta, ou dois celulares): a segunda recebe 409 e o app relê `GET /setup`.

### Arquivos do agente

Ficam em `%USERPROFILE%\.switchmonitor\` (ou na pasta do `SWITCHMONITOR_CONFIG`), ao lado do `agent.json`:

| Arquivo | O que guarda |
|---|---|
| `setup.json` | O cadastro, com a revisão. Cada gravação escreve `setup.json.tmp`, manda os dados para o disco e só então troca: o `setup.json` anterior vira `setup.json.bak` e o `.tmp` vira `setup.json`. |
| `setup.json.bak` | A cópia anterior. Se o `setup.json` estiver ilegível ao iniciar, o agente sobe com a cópia anterior e guarda o arquivo ruim como `setup.json.bad-<data>`. Sem o `setup.json`, o `.bak` não é usado. |
| `setup.json.tmp` | Existe durante uma gravação, ou depois de uma gravação interrompida. A troca não é atômica: se o PC desligar no meio dela e sobrar o `.tmp` sem o `setup.json`, o agente usa o `.tmp` ao iniciar (se estiver legível) e o põe no lugar. Com o `setup.json` presente, um `.tmp` que sobrou é ignorado. |
| `history.json` | As 50 aplicações de modo mais recentes (gravado do mesmo jeito, sem o `.bak`). |
| `importado-do-celular.json` | O que o celular mandou na migração, do jeito que veio. |

Para voltar o PC a "sem cadastro": feche o launcher, apague `setup.json`, `setup.json.bak` e `setup.json.tmp` (se existir) e abra de novo.

## API do agente (v1)

Continua no ar desde a v0.5.0, sem mudança de contrato, ao lado da v2 (seção anterior).

Base: `http://<ip>:7480`. Todas as rotas exceto `/health` exigem autorização ([Autenticação](#autenticação-v0110)). JSON em camelCase, corpo de até 1 MB. CORS só para páginas em `localhost` (a versão web do app, usada em testes).

### `GET /health`
```json
{ "id": "a1b2c3d4e5f6", "os": "windows", "version": "0.11.0", "api": 3 }
```
`id` é fixo por instalação (fica no `agent.json`). A rota é pública, então não conta nada do ambiente: até a v0.10.0 ela também trazia `name`, `hostname`, `address` e `mac`, que passaram para `GET /info`. Com `?c=<desafio>`, também traz `nonce` e `proof`.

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
Corpo: `{ "input": 17, "restoreDisplay": false }` → troca a entrada daquele monitor.
```json
{ "monitorId": "SERIE-MONITOR-1", "input": 17, "ok": true, "attempts": 1, "verified": true, "error": null }
```
- Tenta até 3 vezes. `verified` = leitura posterior bateu com o pedido (`null` se o monitor não permite ler).
- **Monitor desligado por um modo** (v0.4.0): se o monitor está conectado mas desligado no Windows, o agente liga a tela, espera até 10 s ela responder DDC e troca a entrada. Com `restoreDisplay: true` (o app manda quando a entrada leva a **outro** computador), desliga a tela de novo depois, para o PC não ficar com um pedaço de área de trabalho invisível.
- `404` se o monitor não está conectado a este PC.
- Se o Windows não deixa mexer nas telas, `ok: false` com a explicação em `error` (veja `/displays`).

### `POST /switch`
Corpo: `{ "inputs": [ { "monitorId": "...", "input": 17 }, ... ] }` → executa em sequência e devolve a lista de resultados acima.

### `GET /displays` (v0.3.0)
Telas conectadas ao PC, **ligadas ou não** na área de trabalho (`/monitors` só mostra as ligadas).
```json
[
  { "id": "SERIE-MONITOR-1", "name": "ACME Monitor1", "manufacturer": "ACM", "connection": "DisplayPort", "active": true, "primary": true },
  { "id": "ACM-0001-UID4352", "name": "ACME TV", "manufacturer": "ACM", "connection": "HDMI", "active": true, "primary": false }
]
```
O `id` é o mesmo de `/monitors`. Se o Windows não deixa ler as telas, `503` com `{ "error": "<explicação>", "reason": "video-driver" | "locked" | null }`: `video-driver` = código 50 (driver de vídeo travado), `locked` = código 5 (PC na tela de bloqueio). `POST /mode` devolve as mesmas explicações em `displays.error` e o motivo em `displays.reason`.

### `GET /audio` (v0.3.0)
Saídas de áudio do Windows (ativas e desconectadas).
```json
[ { "id": "{0.0.0.00000000}.{5bbf4c1f-...}", "name": "ACME TV (NVIDIA High Definition Audio)", "state": "active", "isDefault": true } ]
```
`state`: `active` ou `unplugged` (ex.: saída HDMI de uma tela desligada).

### `POST /mode` (v0.3.0; nome da saída e `reason` desde a v0.4.1)
Corpo: `{ "displays": ["ACM-0001-UID4352"], "primary": null, "audioDeviceId": "{0.0.0.00000000}.{5bbf...}", "audioDeviceName": "ACME TV (NVIDIA High Definition Audio)" }`
- `displays`: as telas que ficam ligadas; **as demais desligam**. `null` = não mexe nas telas; lista vazia = 400.
- `primary`: tela principal (padrão: a primeira da lista).
- `audioDeviceId`: saída padrão (console, multimídia e comunicação). `null` = não mexe no áudio.
- `audioDeviceName` (opcional): nome salvo da saída. Se o id não estiver ativo, o agente usa uma saída ativa com esse nome e devolve o id novo em `audio.deviceId` (o app grava o id novo no modo).
```json
{
  "ok": true,
  "displays": { "ok": true, "error": null, "active": ["ACM-0001-UID4352"], "primary": "ACM-0001-UID4352" },
  "audio": { "ok": true, "error": null, "deviceId": "{0.0.0.00000000}.{5bbf...}", "name": "ACME TV (NVIDIA High Definition Audio)" }
}
```
Se o áudio falhar, `audio.reason` diz por quê: `not-found` (a saída não existe mais no PC) ou `unavailable` (existe, mas está desconectada). Nesses casos o app abre uma janela com as saídas de `GET /audio` (relida a cada 3 s); a escolhida é aplicada com `POST /mode` sem `displays` (só áudio) e, por padrão, passa a ser a saída do modo.

Uma tela desligada continua conectada, mas o Windows para de falar DDC com ela. Desde a v0.4.0, `POST /monitors/{id}/input` liga a tela sozinho antes de trocar a entrada (antes dava 404).

### `POST /power/restart` (v0.4.0)
Reinicia o PC em 5 s (`shutdown /r /f`): programas abertos são fechados sem salvar. Para quando o vídeo trava e as telas não voltam mas o agente continua no ar. Resposta `{ "ok": true, "error": null }`. O app pede confirmação antes.

### `POST /power/shutdown` (v0.7.0)

Desliga o PC pelo SwitchMonitor. Parâmetro `origin` como em `/modes/{chave}/apply`. O agente espera a vez na fila dos modos, aplica a regra "Ao desligar o PC" (se ligada), grava no histórico e responde com um `ModeRunResult` (`modeId: "desligar"`, `modeName: "Desligar o PC"`, um passo `input` por monitor que foi para o Mac). Só depois da resposta o `shutdown.exe /s /f /t 5` roda (nunca `/hybrid`); o PC some da rede em uns 5 s.

- **Regra "Ao desligar o PC"** (`power.deskToMacOnShutdown` no `Setup`, ligada por padrão): os monitores da mesa que estão ligados no Windows passam para a entrada do "Mac" (o primeiro computador do tipo `mac`). Só mexe em telas ligadas e nunca liga tela.
- **Tecla de desligar** (`power.shutdownHotkey`, sem padrão): o primeiro toque só avisa; um segundo em até 3 s desliga. O menu da bandeja tem "Desligar o PC…".
- **Idempotência:** se um desligamento começou há menos de 30 s, o pedido volta na hora com `ok: true` e sem passos, sem rodar a regra nem o `shutdown.exe`. Se o `shutdown.exe` falhar (exceção ou código diferente de 0), o carimbo é apagado e o log registra o erro; dá para pedir de novo.
- **Id reservado:** `desligar` é o id da entrada de histórico; um modo com esse id é recusado no `PUT /setup` (400 `O id "desligar" é reservado.`) e o nome "Desligar" gera `desligar-2`.
- O app espera até 90 s (como o comando). Sem resposta, mostra "O pedido foi enviado; o PC pode desligar em instantes."

### Desligar por fora e o evento 1074

Quando o Windows avisa o fim da sessão por desligamento (`SessionEnding`, motivo `SystemShutdown`) e o pedido não veio do agente (`PowerService.StartedAt` com mais de 30 s), o launcher aplica a regra, com limite de 2 s, e nunca cancela o desligamento. Para não agir num reinício, lê o evento **1074** mais recente do log System (dos últimos 2 min): o tipo vem em inglês mesmo no Windows em pt-BR (`restart`, `power off`, `shutdown`); `restart` não aplica. Sem evento legível, aplica. Um segundo aviso em até 60 s é ignorado.

**Limite:** o aviso vem antes de o desligamento ser confirmado. Se outro programa o cancelar (um documento sem salvar, por exemplo), a mesa pode já ter passado para o Mac; a tecla "Mesa" traz o PC de volta. Em queda de energia ou travamento, nada acontece. Passo a passo da configuração: [ligar-o-pc.md](ligar-o-pc.md).

## No app: demonstração, modos trazidos e erros (v0.17.0)

- **Demonstração** (`app/src/demo`): o endereço `demo:pc` é atendido dentro do app por um PC de mentira (`pc.ts`), no ponto por onde passam todos os pedidos (`request` em `api.ts` e `identify` em `identity.ts`). As telas são as mesmas. Ao entrar e sair, o `StoreProvider` é trocado inteiro, então os pareamentos não são lidos nem gravados. Ela fica no AsyncStorage.
- **Trazer modos** (`trazer.ts`): converte os modos do exemplo para os aparelhos que o PC informa e os acrescenta num `PUT /setup`. Não muda o que já existe nem aplica nada. "Modos prontos" usa o mesmo caminho, com um exemplo montado a partir do próprio PC.
- **Busca na rede** (`procurar.ts`): só quando a pessoa pede, `GET /health` na 7480 e `GET /` na 3000 da /24 do celular. Acha PCs com o SwitchMonitor e TVs LG; monitores e outros computadores não se identificam.
- **Erros** (`app/src/suporte`): ficam no celular, os 20 últimos, já limpos (`limpar.ts`). Só saem com autorização **e** com um DSN em `app/.env.local` (`EXPO_PUBLIC_ERROS_DSN`), do [servidor de erros no Mac](../agent/mac-erros/README.md) (Bugsink, porta 7483) ou de outro serviço que aceite o formato do Sentry. Sem HTTPS, o app só aceita nome `.local` ou IP privado.
- **Pedido ao suporte:** abre um e-mail para `EXPO_PUBLIC_SUPORTE_EMAIL` ou, sem ele, a folha de compartilhar. Não há servidor nosso.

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

- Agente do Mac (m1ddc) — depende de teste no hardware.
- Firewall do Windows: o Windows pergunta na primeira execução; regra manual no README do agente.
- Launcher no Mac (mesmo fluxo de QR code) e instalador do launcher do Windows (hoje roda do build do repositório).
- O link do Expo Go depende do servidor do Expo rodando no PC ou, com `expoHost`, no Mac; com build próprio do app, o QR passa a levar sempre `switchmonitor://pair?...` (a câmera do iPhone abre o app instalado).
- Build standalone do app (sem Expo Go) exige Xcode no Mac e conta Apple; com conta gratuita o app expira em 7 dias.
