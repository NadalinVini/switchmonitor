# Descobertas e testes no hardware real

Registro do que foi **medido** (não só pesquisado). Acrescente uma entrada a cada teste, com data, comando e resultado.

## Resumo do que já sabemos

| Pergunta | Resposta | Evidência |
|---|---|---|
| O AW2518HF responde DDC/CI pela DP da RTX 5070 Ti? | **Sim** | 2026-12-13, leitura de 0x60 e 0x10 |
| Quais entradas o AW2518HF anuncia em 0x60? | 0x0F (DP1), 0x11 (HDMI1), 0x12 (HDMI2) | capabilities string |
| O PC consegue mandar o AW2518HF para o Mac? | **Sim** (0x11, Mac está no HDMI1) | 2026-12-13, confirmado visualmente |
| O Windows "perde" o monitor quando ele mostra o HDMI? | **Não**: continua enumerado e respondendo DDC | 2026-12-13 |
| O PC consegue trazer o AW2518HF de volta estando na DP inativa? | **Sim** (0x0F) | 2026-12-13 |
| O AW2518HF volta sozinho para a DP (auto-select)? | Não em 10 s com o Mac ligado | 2026-12-13 |
| P2419H responde DDC pela DP? | **Sim**: lê 0x0F e aceita 1/15/17 (VGA1, DP1, HDMI1) | 2026-12-21 |
| O PC consegue mandar o P2419H para o Mac e trazer de volta pela DP inativa? | **Sim** (0x11 e depois 0x0F); voltou sozinho | 2026-12-21, confirmado visualmente |
| O PC aplica um modo inteiro pedido pelo iPhone (telas, entradas, som)? | **Sim** (v0.5.0), de 2 a 7 s por modo | 2026-12-21 |
| Quando um modo desliga a TV, o som volta para outra saída? | **Sim**: o Windows voltou sozinho para o headset G935 | 2026-12-21 |
| O Mac mini M4 passa DDC pelo HDMI? | **Não testado** | — |
| O Mac consegue puxar um monitor de volta estando no HDMI inativo? | **Não testado** | — |
| O IP do PC muda sozinho? | **Sim**: o roteador trocou de 192.168.1.27 para 192.168.1.4 (DHCP) | 2026-12-15 |
| O app reencontra o agente depois de o IP mudar? | **Sim, na versão web**: por varredura da /24 e por `<hostname>.local` | 2026-12-15 |
| O Windows 11 responde mDNS (`DESKTOP-J3M8925.local`) para outros aparelhos? | **Sim** (o iPhone resolveu; do próprio PC não dá para testar) | 2026-12-15 |
| O iPhone resolve `<hostname>.local` do PC? | **Sim**: Safari (`/health` do agente) e Expo Go (`exp://desktop-j3m8925.local:8081` abriu o app) | 2026-12-15 |
| O agente desliga o AW2518HF e deixa só a TV, e liga de volta? | **Sim**: mesma resolução, AW2518HF volta como principal e responde DDC ~5 s depois | 2026-12-15 |
| A saída de áudio da TV continua ativa com só a TV ligada? | **Sim** (ativa e padrão); trocar a padrão pelo agente funciona | 2026-12-15 |

## Peculiaridades observadas

- **AW2518HF**: a leitura de 0x60 devolve o código repetido em 2 bytes (`0x0F0F`, `0x0F11`) e o máximo `0x1212`. O byte baixo é a entrada real. A gravação aceita 1 byte (`0x11`).
- **AW2518HF**: o brilho (0x10) é guardado por entrada: 85 na DP, 75 no HDMI1. Útil como prova indireta de que a troca aconteceu.
- O PC também tem uma TV LG (`LG TV SSCR2`) na saída HDMI; ela não tem DDC (erro `0xC0262582`). O agente deve ignorar monitores sem DDC sem quebrar.

## Log de testes

### 2026-12-13 — AW2518HF, ida e volta pelo PC
- Ferramenta: `scripts/ddc-probe.ps1` (Dxva2 `SetVCPFeature`), RTX 5070 Ti, driver 32.0.16.1088.
- Sequência: ler (0x0F) → gravar 0x11 → ler em 2 s, 5 s, 10 s (0x11, monitor ainda enumerado) → gravar 0x0F → ler após 8 s (0x0F).
- Usuário confirmou: a tela do Mac apareceu durante a troca e o PC voltou depois.

### 2026-12-13 — Agente .NET + app (versão web)
- Agente (`agent/windows`) identificou o AW2518HF pela série do EDID (`ABC1234567XY`), conexão DisplayPort, entrada 15, entradas 15/17/18; a TV LG apareceu com `ddc: false`. Sem token → 401.
- App (Expo web, 393×852) conectou ao agente por `http://192.168.1.27:7480`, descobriu o monitor e sugeriu PC = DP 1, Mac = HDMI 1. Tela principal mostra "PC — Na tela agora".
- **Botão de troca pelo app (web) funcionou de ponta a ponta**: "Mac mini M4" → agente gravou 0x11 na 1ª tentativa → app mostrou "Mostrando Mac mini M4 (HDMI 1)", "ok via PC"; "PC" → 0x0F na 1ª tentativa → "Mostrando PC (DisplayPort 1)". Cerca de 10 s entre os dois comandos.
- **iPhone (Expo Go) funcionou**: trocou para o Mac e voltou para o PC pelo celular. Expo Go 57+ exige a mesma conta Expo logada no PC (`npx expo login`) e no app.
- Bug visto no iPhone: depois de voltar para o PC, o indicador do PC ficava apagado. Causa provável: a leitura feita ~1,5 s após trocar para a DP vinha vazia ou antiga, e o app sobrescrevia o estado. Correção: o app mostra o resultado da troca na hora e relê em 2,5 s e 6,5 s sem apagar o valor gravado; o agente mantém `ddc: true` para monitores que já responderam antes. **Confirmado no iPhone**: o indicador do PC acende ao voltar.
- Rede do PC está como **Pública**; o Windows já criou regras de entrada liberando `SwitchMonitor.Agent` e `Node.js` nesse perfil. Um executável publicado em outro caminho precisará de regra nova.

### 2026-12-13 — Launcher de bandeja + pareamento por QR code
- Launcher (`SwitchMonitor.Agent.exe` sem argumentos) subiu o agente na 7480 e o Expo na 8081 sozinho (Metro pronto em ~4 s), abriu a janela com os dois QR codes na primeira execução e gravou o início automático em `HKCU\...\Run`. O token antigo foi mantido; `id` do agente foi criado.
- Matar o launcher pelo processo encerrou o Expo junto (Job Object). Sem isso, o node ficava órfão segurando a 8081.
- App web: abrir `http://localhost:8081/pair?...` pareou sem digitar nada. Com o app zerado, um único link criou o PC, o destino "Mac" e o AW2518HF já com PC = DP 1 e Mac = HDMI 1. Com o PC já cadastrado, o pareamento só atualizou o existente (casou pela URL).
- Depois a janela passou a ter um QR code só (o scanner do app já lê o link `exp://`, então o segundo era redundante).
- **iPhone pareou** escaneando o QR code único do launcher (usuário confirmou). Ainda não confirmados: leitura pelo scanner dentro do app e o QR de reserva `switchmonitor://` (Expo fora do ar).

### 2026-12-15 — Modos (telas + áudio): leitura
- Agente v0.3.0 numa segunda instância (porta 7481, `SWITCHMONITOR_CONFIG` apontando para uma cópia do `agent.json`).
- `GET /displays`: AW2518HF (`TXXVM9651ECU`, DisplayPort, principal) e a TV **LG C2**, que se apresenta como `LG TV SSCR2` (EDID GSM/0xC0C8, HDMI). A série do EDID da TV é `16843009` = 0x01010101 (vazia), então o id dela é `GSM-C0C8-UID4352`. O P2419H não aparece (sem cabo DP).
- `GET /audio`: saídas `LG TV SSCR2 (NVIDIA High Definition Audio)` (padrão hoje), `DELL AW2518HF (NVIDIA ...)`, `Realtek Digital Output` ativas; `Speakers (Realtek)` desconectada. O headset G935 não aparece quando o receptor está desligado (estado "não presente").
- App web (393×852): criou os modos "Só a TV" e "Normal" (AW2518HF + TV); "Normal" apareceu como ativo, batendo com o estado real.
- O Expo do launcher roda com `CI=1` (sem recarregar ao editar): para testar mudanças no app pela web, suba outro Metro (`npx expo start --web --port 8082`) ou reinicie o launcher.


### 2026-12-15 — Modos: "Só a TV" e volta para "Normal" (com autorização)
- App web (porta 8082) → agente de teste (7481), botão **Só a TV**: `SDC_TOPOLOGY_SUPPLIED` funcionou de primeira (código 0). Ficou só a TV ligada, como principal, em **3840×2160 a 60 Hz** (o Windows reaplicou o modo que lembrava para esse conjunto). O AW2518HF continuou em `/displays` com `active: false` e saiu de `/monitors`.
- Com só a TV ligada, a saída `LG TV SSCR2 (NVIDIA ...)` continuou ativa e padrão; a saída `DELL AW2518HF (NVIDIA ...)` sumiu da lista (não fica nem "desconectada").
- Botão **Normal**: de novo `SDC_TOPOLOGY_SUPPLIED` = 0. O AW2518HF voltou como principal em 1920×1080 em 0,0, com a TV à direita. Ele passou de `\\.\DISPLAY1` para `\\.\DISPLAY2`, mas os ids não mudam (não dependem do nome GDI).
- Logo após religar, a leitura DDC do AW2518HF veio vazia (app mostrou "Estado desconhecido"); ~5 s depois respondeu entrada 15. Correção: o app relê de novo 4 s depois de aplicar um modo.
- Áudio: `POST /mode` só com `audioDeviceId` trocou a saída padrão para `Realtek Digital Output` e de volta para a TV, as duas com `ok: true` (`IPolicyConfig.SetDefaultEndpoint` funciona). Ninguém conferiu de ouvido se o som saiu na TV.


### 2026-12-15 — Expo Go não carregava ("verifique a conectividade")
- Causa: o roteador (DHCP) trocou o IP do PC de 192.168.1.27 para **192.168.1.4**. O launcher aberto em 13/12 e o QR que o iPhone guardou ainda apontavam para o .27 (link do Expo Go e endereço do agente salvo no app).
- O Metro em si respondia no IP novo (o manifesto usa o host da requisição); o problema era só o endereço guardado no celular.
- Correção: fechar o launcher, recompilar (v0.3.0), abrir de novo e escanear o QR novo; o pareamento casa pelo `id` do agente e só atualiza endereço e token.
- Para não repetir: reservar um IP fixo para o PC no roteador (reserva de DHCP pelo MAC da placa Ethernet). Depois disso o app passou a reencontrar o PC sozinho (entrada seguinte).

### 2026-12-15 — IP do PC mudou (DHCP) e o app reencontra o agente
- O roteador trocou o IP do PC de 192.168.1.27 para 192.168.1.4; o app e o Expo Go pararam até reabrir o launcher e escanear o QR de novo.
- mDNS no PC: regras de firewall `mDNS (UDP-In)` habilitadas também no perfil Público; `EnableMDNS` não definido (padrão ligado). Uma consulta mDNS crua (tipo A, `DESKTOP-J3M8925.local`) enviada **do próprio PC** não teve resposta, nem por multicast nem direto para 192.168.1.4:5353; o Windows não responde à própria consulta, então isso **não prova nada** sobre outros aparelhos. A rede tem multicast funcionando: `_services._dns-sd._udp.local` teve respostas de 192.168.1.5 e 192.168.1.3.
- Expo: pedir o manifesto com `Host: DESKTOP-J3M8925.local:8081` devolve `launchAsset.url` = `http://desktop-j3m8925.local:8081/index.ts.bundle?...`. O Expo segue o host pedido, então um link `exp://<hostname>.local:8081` funcionaria no Expo Go se o iPhone resolver `.local`.
- App web (porta 8082, código deste branch), com o agente real em 192.168.1.4:7480 (só `GET /health` e `GET /monitors`, nenhuma troca de entrada):
  - endereço salvo trocado para `http://192.168.1.27:7480` e sem hostname: achou por varredura e gravou `192.168.1.4:7480` + hostname em **6,8 s** (contando o recarregamento da página). Antes da conferência rápida por `/health`, levava 19 s (esperava o tempo esgotado de 15 s de `/monitors`).
  - mesmo endereço velho, com hostname: achou por `desktop-j3m8925.local` em **4,7 s** (no Windows, o próprio PC resolve o nome; não vale como teste de mDNS).
  - agente falso (Node, porta 7482, `/health` com `address`): achado por `.local` e gravado o IP informado (`192.168.1.4:7482`) em 2,8 s; achado por varredura com hostname inexistente em 6,8 s, e a tela relida sozinha depois.
  - agente que não existe (porta 7483): "Procurando na rede…" no computador; desistiu em **~17 s** ("não respondeu e não foi achado na rede"); o PC real apareceu na tela em 3,1 s, sem esperar a busca.
- **iPhone, Safari**: `http://desktop-j3m8925.local:7480/health` abriu no Wi-Fi de casa (usuário confirmou). Logo, o Windows 11 responde mDNS para outros aparelhos e o iOS resolve `.local`: a busca do app por `<hostname>.local` deve funcionar no iPhone, além da varredura.
- **iPhone, Expo Go**: um QR com `exp://desktop-j3m8925.local:8081`, lido pela câmera, abriu o app no Expo Go (usuário confirmou). Por isso o launcher passou a usar `<hostname>.local` no link do Expo Go por padrão (`expoUseHostname`).


### 2026-12-15 — Incidente: telas apagadas jogando na TV (análise dos logs)
- 22:33:27 modo "Jogar na TV" aplicado (só a TV ligada, `SDC_TOPOLOGY_SUPPLIED` = 0). Nenhuma ação do agente depois disso até o travamento.
- **23:10:11 o driver da NVIDIA travou**: Windows Error Reporting gravou `LiveKernelEvent 141` (tempo esgotado do motor de vídeo, dump em `C:\Windows\LiveKernelReports\WATCHDOG\WATCHDOG-20261215-2310.dmp`) e `1B8`. A partir de 23:10:21 toda chamada `QueryDisplayConfig` do agente voltou **50** (`ERROR_NOT_SUPPORTED`: sem driver de vídeo funcionando). O app mostrou "QueryDisplayConfig falhou" e, ao tentar "PC", "Monitor 'TXXVM9651ECU' não está visível" (o AW2518HF estava desligado pelo modo).
- O agente continuou respondendo HTTP o tempo todo (23:10–23:15): só o vídeo morreu.
- 23:16 boot depois de desligamento forçado (Kernel-Power 41). 23:54:24 **o driver travou de novo** (vários 141/1B8/1A8) e o jogo `tlou-ii.exe` (The Last of Us Part II) fechou com erro às 23:54:39; de novo erro 50 no agente; 23:56 outro desligamento forçado. Depois disso, 23:58–23:59 os modos funcionaram.
- Nos 60 dias anteriores não há nenhum `LiveKernelEvent` no PC; os de 15/12 são os primeiros. Driver NVIDIA 32.0.16.1088.
- 16/12 08:03: `SetDisplayConfig` voltou **5** (`ERROR_ACCESS_DENIED`) duas vezes logo após o PC voltar da hibernação (provavelmente na tela de bloqueio); às 08:07 funcionou.
- Conclusão: a causa foi o driver de vídeo travando durante o jogo, não o SwitchMonitor. Mas o app não ajudou a sair do problema: as mensagens não explicam o erro, e não há como reiniciar o PC de forma limpa pelo celular, mesmo com o agente no ar.


### 2026-12-16 — Agente v0.4.0: correções do incidente (só leitura)
- Mensagens: os códigos 50 e 5 do Windows viram explicação em português (driver de vídeo travado → Win+Ctrl+Shift+B ou reiniciar pelo app; PC na tela de bloqueio → desbloquear). `/displays` devolve 503 com `reason`.
- `POST /monitors/{id}/input` liga a tela que um modo desligou antes de trocar a entrada (e desliga de novo com `restoreDisplay`). `POST /power/restart` reinicia o PC (`shutdown /r /f /t 5`); o usuário tem `SeShutdownPrivilege`.
- Testado numa segunda instância (porta 7481): `/health` responde v0.4.0, `/displays` lista o AW2518HF ligado e a TV desligada, e trocar a entrada de um monitor que não existe dá 404 "não está conectado a este PC" sem gravar nada. App: `npx tsc --noEmit` ok.
- **Não testado**: o reinício pelo app e as mensagens de erro 50/5 (precisam do driver travado ou do PC bloqueado).


### 2026-12-16 — v0.4.0: trocar a entrada com o AW2518HF desligado por um modo (com autorização)
- Pela API do launcher (7480). Estado inicial: só o AW2518HF ligado, entrada 0x0F, áudio na Realtek.
- Só a TV (`POST /mode`, 5,2 s) → `POST /monitors/TXXVM9651ECU/input` `{input: 15}`: o agente ligou o AW2518HF (`SDC_TOPOLOGY_SUPPLIED` = 0), gravou 0x0F na 1ª tentativa, `verified: true`, **3,6 s** no total. A TV continuou como principal e o AW2518HF ficou ligado.
- Só a TV de novo → `{input: 17, restoreDisplay: true}`: ligou, gravou 0x11 (Mac), `verified: true`, e desligou o AW2518HF no Windows de novo; **5,5 s**. No fim só a TV ligada.
- Volta: `{input: 15}` (4,9 s, ligou e voltou para a DP) e `POST /mode` só com o AW2518HF (2,3 s). Estado final igual ao inicial.
- O DDC do AW2518HF respondeu na 1ª tentativa logo depois de ligar (~1 s); a espera de até 10 s não foi necessária.

### 2026-12-17 — Jogo lista só o "AW2518HF" com só a TV ligada (só leitura)
- Situação: modo "só a TV" aplicado (log 14:24:25); `/displays` confirma só a TV LG ligada e principal, AW2518HF e P2419H desligados. O launcher do The Last of Us Part II listava um único monitor, chamado AW2518HF.
- Causa provável (`EnumDisplayDevices`): a TV está em `\\.\DISPLAY1`, mas o Windows/NVIDIA lista em `DISPLAY1` os três monitores, e o **primeiro (índice 0) é o AW2518HF** (`DELA103`, flags 0x2 = conectado, não ativo); a TV é o terceiro (flags 0x3 = ativo). Jogos que pegam o nome do monitor 0 de cada `\\.\DISPLAYn` mostram "AW2518HF", mas a saída é a TV. Não é falha do agente: o SwitchMonitor não ligou nada.
- O que fazer: escolher essa única opção no jogo (é a TV). Não há como mudar a ordem pelo `SetDisplayConfig`.

### 2026-12-17 — v0.4.1: saída de áudio de um modo que some
- Erro relatado ao trocar de modo: "saída de áudio não encontrada". Suspeita: o id da saída HDMI da NVIDIA muda quando as telas são religadas, e o modo guarda o id antigo. Não reproduzido (precisa trocar de telas).
- Agente: `POST /mode` aceita `audioDeviceName`; se o id não está ativo, usa uma saída ativa com o mesmo nome e devolve o id novo. Falha de enumeração COM logo depois de mudar as telas agora é repetida até o prazo (8 s) em vez de virar erro. `audio.reason` = `not-found`/`unavailable`.
- App: quando o áudio falha, abre a janela "Escolha a saída de áudio" com as saídas do PC (relidas a cada 3 s, mais o botão "Atualizar lista"); a escolhida vira a padrão e, com "Usar sempre no modo", a saída do modo.
- Testado na web (porta 8082, agente v0.4.0 do launcher): modo de teste só com a TV (já ligada, então as telas não mudaram) e um id de áudio falso → a janela abriu listando TV, Realtek Digital e Speakers (desconectada); escolher a TV (já era a padrão) fechou a janela, limpou o erro e gravou o id certo no modo. `npx tsc --noEmit` e `dotnet build` ok.
- **Não testado**: a busca pelo nome no agente v0.4.1 (precisa recompilar com o launcher fechado) e a janela no iPhone.
- O Expo do launcher não enxergou o arquivo novo `AudioPicker.tsx` (Metro sem watcher para arquivos criados): depois de mudar arquivos do app, reabrir o launcher.

### 2026-12-21 — P2419H na DisplayPort: o agente lê o DDC (só leitura)
- Com o cabo DP do P2419H ligado, o agente leu o DDC dele pelo PC: entrada atual 0x0F (DP 1), entradas aceitas 1/15/17 (VGA1, DP1, HDMI1) e id `DV9T1Y2`.
- **Não testado**: gravar (trocar) a entrada do P2419H. A ida e volta fica para o teste no hardware desta branch (fase 1).

### 2026-12-21 — Fase 1 (v0.5.0): modos guardados e aplicados pelo PC, pedidos pelo iPhone (com autorização)
- Montagem: launcher do branch da fase 1 (agente v0.5.0, API 2) com o `agent.json` de sempre. O Expo serviu o app 0.3.0 do branch ao Expo Go do iPhone.
- Migração: na primeira conexão, o app mandou o cadastro antigo, e às 09:12:33 o PC gravou `setup.json` (revisão 1) e `importado-do-celular.json`, os dois sem token nem endereço. Vieram:
  - os 4 modos do usuário ("Jogar na TV", "Trabalhando", "Debugger", "Mac + Windows"), mais "Tudo no PC" e "Tudo no Mac mini M4";
  - os dois monitores, com PC = 0x0F e Mac = 0x11.
- Nenhum modo veio com Steam, porque o app antigo não tinha essa opção. Só os dois "Tudo no…" trocam entradas.
- Edição pelo iPhone: o usuário pôs mesa → Mac nos dois monitores do "Jogar na TV" (revisão 2).
- Aplicações pelo iPhone, todas com origem "app" e resultado "ok". O tempo vai do primeiro passo no `agent.log` até o fim:

| Hora | Modo | O que o PC fez | Tempo |
|---|---|---|---|
| 09:12:41 | Tudo no PC | 0x0F nos dois monitores (já estavam na DP) | ~3 s |
| 09:15:00 | Mac + Windows | Deixou só o AW2518HF ligado no Windows | ~2 s |
| 09:15:11 | Jogar na TV | Ligou a TV junto do AW2518HF, deixou só a TV e pôs o som na TV | ~4 s |
| 09:15:37 | Jogar na TV, com mesa → Mac | Religou as telas da mesa, mandou 0x11 ao AW2518HF e ao P2419H e deixou só a TV | ~7 s |
| 09:16:25 | Trabalhando | Ligou AW2518HF + P2419H, com o AW2518HF como principal, e desligou a TV | ~5 s |
| 09:16:43 | Tudo no PC | 0x0F nos dois monitores, pela DP inativa | ~4 s |

- **P2419H:** foi a primeira gravação da entrada dele por DDC.
  - Foi para o Mac (0x11, 09:15:40) e voltou pela DP inativa (0x0F, 09:16:45).
  - Voltou sozinho, confirmado visualmente pelo usuário. A leitura seguinte deu 0x0F.
- Para trocar a entrada de um monitor que o modo deixa desligado no Windows, o agente religa as telas da mesa antes (09:15:37), troca as entradas e só depois deixa a TV sozinha (09:15:42). Os monitores podem mostrar o Windows por uns 2 s antes de ir para o Mac.
- Som: "Jogar na TV" pôs a saída padrão na TV. Quando "Trabalhando" desligou a TV, o Windows voltou sozinho para o headset G935 (esse modo não mexe no som).
- "Trabalhando" não troca entradas. Depois do "Jogar na TV" com mesa → Mac, a mesa só voltou ao PC com "Tudo no PC". Com mesa → PC no "Trabalhando", a volta seria num toque só.
- O usuário não relatou nada diferente do esperado nas outras aplicações, e o `expo.log` não teve erros.
- **Não testado:** Steam (nenhum modo tem), PC bloqueado (Win+L), TV em espera e iPhone bloqueado logo depois de tocar num modo.

### 2026-12-21 — Fases 3 e 4: desligar pelo app e ligar pela ponte no Mac (com autorização)

| Teste | Resultado |
|---|---|
| Desligar pelo app (12:53 e 13:21) | ✅ A regra "ao desligar" passou os 2 monitores para o Mac, e o PC desligou por completo. O aviso de fim de sessão reconheceu o pedido do próprio agente e não aplicou a regra de novo. |
| Ligar pelo botão "Ligar o PC", com a ponte no Mac (`POST /wol`) | ✅ O PC ligou pela rede. "Power On By PCI-E" está funcionando com a Inicialização Rápida ligada. O agente respondeu às 13:24:29, uns 3 min depois do desligamento das 13:21. |
| Entrar sozinho na conta | ❌ O Windows parou na tela de entrada e pediu a senha. O login automático ([ligar-o-pc.md](ligar-o-pc.md), item 3) ainda não estava configurado. O agente só subiu depois que o usuário entrou na conta. |
| Início automático depois de ligar | ⚠️ Na primeira vez, abriu a versão 0.4.1, porque `HKCU\...\Run` apontava para o exe da pasta principal. Corrigido apontando para a versão 0.7.0. |
| Ponte no Mac | ✅ O serviço foi instalado com o LaunchAgent, compilado no Mac a partir do repositório (o .NET já estava instalado lá). O botão "Testar a ponte" respondeu pelo `.local`. |

Correção do login automático, no mesmo dia:
- **Primeira tentativa:** o `netplwiz` gravou o nome interno `vinin` no lugar do e-mail da conta Microsoft. O Windows mostrou "We are unable to connect right now" e parou na senha.
- **Com o e-mail:** gravou certo, mas o usuário não sabia a senha da conta Microsoft. O PIN não serve para o login automático.
- **Conta Jogos:** uma conta local separada só para jogos foi descartada, porque os apps instalados só na conta antiga não aparecem nela.
- **Solução:** a conta foi convertida para **conta local sem senha** (`vinin`), e o login automático foi refeito com ela.
- **Resultado:** ✅ desligar pelo app, ligar pelo botão (ponte no Mac) e o Windows entra sozinho com o SwitchMonitor subindo.

Ainda não testado: as teclas, a bandeja e o comando (fase 2); o desligamento e o reinício pelo menu Iniciar; o "Jogar na TV" logo depois do login; a caixa da sala.

### 2026-12-21 — Mesa e modos do PC (agente 0.8.2, app 0.9.2), confirmado pelo usuário
- Com a mesa no Mac, o PC desliga as duas Dell no Windows e perde a leitura DDC. A última entrada mandada (`desk.json`) resolve: a Mesa marca o Mac e "Trabalhando" apaga.
- Um modo que só liga as telas da mesa no Windows **não** traz o monitor de volta: ele continua na entrada do Mac. Até a 0.8.1, "Trabalhando" depois de "Jogar na TV" deixava a mesa no Mac.
- Desde a 0.8.2, o modo do PC também manda a entrada das telas da mesa que ele liga. "Trabalhando" trouxe a mesa para o PC.

### 2026-12-22 — O app não abria com o PC desligado
- Sintoma: PC desligado e Expo Go fechado. Ao abrir de novo: "Opening project…" (09:03) e "The request timed out" (09:05).
- Causa: o app vem do servidor do Expo, que rodava no PC. O PC ligou às 09:03:02, o Expo só ficou pronto às 09:04:03, e às 09:05:17 o app já aplicou um modo.
- App instalado pelo Xcode: descartado pelo custo da conta paga (US$ 99/ano); com a gratuita, expira em 7 dias.
- Solução: servir o app pelo Mac ([agent/mac-expo](../agent/mac-expo/README.md)) e `expoHost` no PC.
- ✅ Instalado no Mac (`Viniciuss-Mac-mini.local:8081`); o iPhone abriu o app pelo QR novo. Com o PC desligado (09:38) e o Expo Go reaberto, o app abriu (print das 09:39).
- ❌ Nesse print faltou o botão "Ligar o PC": o app só o mostrava depois de ler o cadastro do PC, que fica só na memória. Além disso, cada nova busca na rede ("Procurando…") tirava o botão e perdia a espera. Corrigido no app 0.11.2, testado na versão web com um PC e uma ponte falsos. **Falta confirmar no iPhone, com o PC desligado.**

### 2026-12-22 — Tutorial no iPhone (0.12.0): passos 1 e 3 sem destaque nem cartão
- Sintoma: tela escura e o aviso "ref.measureLayout must be called with a ref to a native component" (print das 10:44).
- Causa: para rolar até o alvo, a `@wrack/react-native-tour-guide` 2.0.0 passa um número (`findNodeHandle`) a `measureLayout`. Na arquitetura nova o React Native só mostra o aviso e não chama a resposta. Na web a chamada funciona, por isso o teste não pegou.
- Corrigido no app 0.12.1: a rolagem do tour é do app (`app/src/tutorial/rolagem.ts`). Testado na web em três alturas. **Falta confirmar no iPhone.**

## Próximos testes (em ordem)

0. **Tutorial no iPhone** (0.12.1, testado só na versão web com um agente falso): atualizar o app no Mac, abrir **Ajustes → Como usar o app** e percorrer tudo. Conferir se o destaque cai no lugar certo com o título grande da aba Telas, se nenhum toque troca as telas durante o tour, e o VoiceOver. Depois, "Restaurar app" e parear de novo pelo QR.

0. **"Ligar o PC" com o app aberto do zero** (0.11.2, servido pelo Mac): desligar o PC, fechar o Expo Go, abrir o app e tocar em "Ligar o PC".

0. **Modos pelo iPhone** depois de recompilar e reabrir o launcher: criar "Só a TV" e "Normal" no app, aplicar os dois e confirmar de ouvido que o som sai na TV.
0. **Troca de IP de ponta a ponta no iPhone**: com o launcher novo, escanear o QR novo (link `.local`) uma vez. Depois, numa troca de IP (ou forçando: renovar o DHCP do PC), fechar e reabrir o Expo Go e conferir que ele abre o app e que o app reencontra o PC sem novo QR.

0. **Scanner do app** (Computadores → Escanear QR code) no mesmo QR, e uma troca ida e volta depois do pareamento novo.

1. **Mac mini M4 pelo HDMI** com `m1ddc` (`brew install m1ddc`): `display list`, `get input`, depois `set input 15` no AW2518HF e, com ele mostrando o PC, `set input 17`.
2. **O que ficou de fora do teste da fase 1** (v0.5.0):
   - Steam: pôr "Abrir" num modo e "Fechar" em outro, e conferir que o Big Picture abre e fecha.
   - PC bloqueado: Win+L e um modo pelo iPhone. O esperado é o cartão "PC bloqueado" e nada mudar.
   - TV em espera: desligar a TV pelo controle e aplicar "Jogar na TV".
   - iPhone bloqueado logo depois de tocar num modo. O app deve mostrar o resultado ou "Sem resposta do PC…", nunca "Não deu tudo certo".
3. Efeitos no Windows com jogo em tela cheia/HDR durante a troca.
