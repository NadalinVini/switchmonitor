# Modos por computador, gatilhos e ligar o PC: design

Data: 2026-12-20 (revisado em 2026-12-21 com as respostas do usuário) · Estado: aprovado pelo usuário em 2026-12-21 · Plano da fase 1: [2026-12-21-fase-1-modos-no-pc.md](../plans/2026-12-21-fase-1-modos-no-pc.md)

## 1. Por quê

Hoje o SwitchMonitor troca a entrada dos monitores entre o PC e o Mac. O usuário quer mais: **escolher como vai usar as telas agora, num passo só, de onde estiver.** Cada computador tem os seus modos (PC: "Mesa", "Jogar na TV"; Mac: "Trabalho"). Escolher um modo deixa tudo pronto. Se preciso, o PC é ligado. Depois, as telas ligam ou desligam, as entradas dos monitores trocam, o som muda e o Steam abre.

O que incomoda hoje:
- É preciso abrir o celular para trocar as telas.
- Quando o PC é desligado no modo da TV, o próximo boot mostra a tela de entrada do Windows na TV da sala. Aí é preciso levar teclado e mouse até a sala para digitar a senha.
- Jogar deveria ser apertar um botão e encontrar o PC pronto na TV. O botão fica numa caixinha de 3 botões na sala ou no celular. O mesmo vale para trabalhar.

O usuário também pediu sugestões de teclas de macro e de hardware físico.

O PC só tem contas de jogos. Por isso pode entrar no Windows sem senha. O usuário escolheu **só o plano B**: o PC desliga de verdade, liga pela rede e entra sozinho. Ele não quer o plano A (suspender). Configurar a BIOS e o Windows não é problema para ele.

## 2. Como fica o uso (alvo)

| Situação | O que o usuário faz | O que acontece |
|---|---|---|
| Jogar na sala, PC desligado | Aperta "Jogar na TV" na caixa da sala ou no iPhone | O PC liga pela rede e entra sozinho. Imagem e som vão para a TV, e o Steam abre no Big Picture. Leva cerca de 1 min (a medir). |
| Na mesa, PC ligado | Aperta uma tecla: teclado de macro, botão do mouse ou combinação de teclas | O PC troca entre Mesa, Mesa + TV, Trabalho etc. |
| Trabalhar no Mac | Escolhe "Trabalho", ou nada (ver "Desligar") | Os monitores da mesa passam a mostrar o Mac. |
| Desligar | Usa o botão da caixa, o iPhone, o app, a bandeja, uma tecla ou o comando | Os monitores da mesa que mostravam o PC passam para o Mac. Depois o PC desliga de verdade. |
| Ligar na mesa | Aperta o botão do gabinete e depois a tecla "Mesa" | O PC aparece na mesa. |

Ninguém precisa digitar senha nem levar teclado para a sala.

## 3. Objetivos, fora do escopo e antiobjetivos

**Objetivos**
1. Modos por computador aplicados em um passo, que funcionam igual em qualquer gatilho:
   - app;
   - teclas de atalho;
   - comando no terminal;
   - Atalhos do iPhone;
   - caixa da sala.
2. Ligar o PC de longe e encontrá-lo pronto, sem tela de senha.
3. Desligar de longe, deixando a mesa para o Mac.
4. Uma lista de hardware sugerido e o programa da caixa da sala.

**Fora do escopo agora**
- Suspender o PC (plano A).
- Agente do Mac (m1ddc). Sem ele, só o PC troca entradas. Por isso "Trabalho" só funciona com o PC ligado.
- Ligar a TV LG e trocar a entrada dela pela rede.
- App que abre com o PC desligado (build próprio ou hospedagem fora do PC).
- Uso fora de casa. Só a rede local.
- Placa USB que digita o PIN.

**Antiobjetivos** (seria um fracasso mesmo "funcionando")
- O PC trocar a entrada de um monitor sem ninguém pedir, por exemplo ao ligar. Isso roubaria a mesa de quem está usando o Mac.
- Decidir a troca lendo a entrada atual e alternando. A regra do projeto é mandar códigos explícitos para cada monitor.
- Desligar o PC sem querer, por uma tecla esbarrada ou um botão encostado.
- Voltar a pedir IP ou token digitado no app. O pareamento continua por QR code.
- Deixar a API abrir qualquer programa. Quem tem o token passaria a executar qualquer coisa no PC.

## 4. Restrições conhecidas

- **O agente do PC só roda depois do login.** Ele fica na sessão do usuário porque o Dxva2 e o `SetDisplayConfig` precisam da área de trabalho. Na tela de bloqueio, mexer nas telas dá acesso negado (código 5). Por isso ligar de longe depende do login automático.
- **DDC só fala com tela ligada no Windows.** O agente já liga a tela, troca a entrada e desliga de novo (`InputSwitcher`, v0.4.0). Isso leva até 10 s por monitor.
- **O app do iPhone é carregado do próprio PC.** O Expo Go baixa o JavaScript do servidor do Expo que o launcher sobe. Com o PC desligado, o app nem abre. O Expo Go também não manda UDP, então não manda Wake-on-LAN.
- **Atalhos do iPhone:** pelo que encontrei, uma chamada de rede que falha para o atalho inteiro, e não há "tentar de novo". Também não achei app de Wake-on-LAN com a ação "esperar até ligar". Portanto o iPhone espera o boot por tempo fixo, ou passa a espera para um aparelho sempre ligado (a caixa da sala). A confirmar no teste 8.
- **O teclado do PC é ABNT2 (pt-BR).** Nele o AltGr vale Ctrl+Alt. Uma tecla de atalho Ctrl+Alt+tecla roubaria caracteres: AltGr+Q = `/`, AltGr+1 = `¹`.
- **P2419H:** o cabo DP ainda não chegou. Hoje o PC não troca a entrada dele.
- **Driver da NVIDIA:** já travou numa troca de telas (2026-12-15, LiveKernelEvent 141). A rota `POST /power/restart` existe para isso.
- **O PC, conferido em 2026-12-20:**
  - placa-mãe ASUS PRIME B460M-A, BIOS 1620;
  - placa de rede Realtek PCIe GbE, MAC `24:4B:FE:7C:6C:7D`, com Wake on Magic Packet e Shutdown Wake-On-Lan ligados;
  - Inicialização Rápida ligada;
  - na tomada, "Suspender após" e "Hibernar após" em Nunca;
  - uma conta só, `vinin` (conta Microsoft), com "só Windows Hello" ligado e sem login automático.
- **Bloqueio, conferido em 2026-12-21:** não há bloqueio automático configurado. Não há proteção de tela com senha, bloqueio dinâmico nem tempo de inatividade. O usuário também não bloqueia nem suspende o PC. Com o PC bloqueado, mexer nas telas dá código 5. Isso já aconteceu em 16/12, quando o PC voltou de uma hibernação.
- **Tipo de desligamento:** o registro do sistema do Windows anota cada desligamento no evento 1074, com o tipo: `restart`, `power off` ou `shutdown`. Neste PC há eventos assim vindos do menu Iniciar, do Windows Update e do winlogon.
- **Regras do projeto (CLAUDE.md):**
  - teste que troca entrada ou desliga telas só com autorização do usuário;
  - textos e docs em pt-BR.
- **Testes de desligar e ligar o PC:** derrubam a sessão do Claude, que roda nesse PC. Quem executa é o usuário.

## 5. Abordagens consideradas

**Onde ficam os modos**
- (a) No celular, como hoje. Sem o celular, as teclas, o comando e a caixa não teriam os modos.
- **(b) No agente do PC (escolhida).** Todo gatilho só pede "aplique o modo X". O PC já executa tudo: DDC, telas e áudio. O app vira editor e controle remoto.
- (c) Num terceiro aparelho sempre ligado (Home Assistant ou o Mac). Seria mais uma peça para manter, e o PC continuaria executando.

A (b) foi proposta minha, aceita com o desenho. Ela reverte a decisão "o app guarda o cadastro" de `docs/arquitetura.md`. A regra dos códigos explícitos continua.

**Como o PC fica pronto sem senha**
- A) Suspender em vez de desligar. Acorda em segundos, mas para no PIN depois de reinícios.
- **B) Login automático, desligar de verdade e ligar pela rede (escolha do usuário).**
- A+B. Era a minha recomendação inicial.
- C) Manter o PIN. Da sala, ainda seria preciso digitar.
- D) Placa USB que digita o PIN. É mais uma peça, e o PIN fica guardado nela.

O usuário aceitou as consequências da B:
- leva cerca de 1 min até ficar pronto;
- jogos fecham ao desligar;
- desligado, o consumo é quase zero;
- o PC entra sozinho até depois de atualização ou falta de luz;
- quem ligar o PC entra na conta.

**Como ligar o PC de longe**
- **Wake-on-LAN (escolhida).** O Windows já está pronto. Falta ligar Power On By PCI-E na BIOS.
- Reserva, só se o WoL não ligar o PC desligado:
  - uma tomada inteligente com "Restore on AC Power Loss = Power On" na BIOS; ou
  - um ESP32 junto ao PC, ligado ao conector do botão de energia da placa-mãe.

**Como o iPhone dispara sem abrir o app**
- **Atalhos do iPhone (escolhida).** O atalho é disparado pela Siri, por um widget, por um adesivo NFC ou pelo Tocar Atrás.
  - Para ligar o PC, um app de Wake-on-LAN com ação nos Atalhos e uma espera fixa.
  - Quando a caixa da sala existir, o atalho passa a chamar a caixa.
- App próprio que manda o WoL sozinho: fica para depois, porque exige Xcode no Mac e conta Apple.

**Caixa da sala**
- **ESP32 com Wi-Fi, 3 botões e programa no repositório (sugestão minha).** A caixa manda o WoL, espera o PC responder e aplica o modo. Também serve de intermediária para o iPhone.
- Botões prontos, como Flic e Shelly, mandam HTTP. Mas esperar o boot e mandar o WoL exige hub ou Home Assistant.

## 6. Desenho

### Parte 1: modos guardados e aplicados pelo PC

**O que é um modo**
- **Nome e id.** Um nome, como "Jogar na TV", e um id legível criado a partir do nome (`jogar-na-tv`). O id não muda quando o modo é renomeado, porque os Atalhos do iPhone, a caixa e o comando dependem dele. Esses gatilhos aceitam o id ou o nome.
- **Computador.** De quem é o modo, PC ou Mac. Define em que grupo o modo aparece e se os gatilhos ligam o PC antes de aplicá-lo: modos do PC sim, modos do Mac não.
- **Monitores da mesa.** Para cada monitor, qual computador ele mostra, ou "não mexer". O código de entrada vem do cadastro do monitor; no AW2518HF, PC = 0x0F e Mac = 0x11. "Monitores da mesa" são os monitores com DDC no cadastro. A TV não entra, porque não tem DDC.
- **Telas do PC.** Quais telas ficam ligadas no Windows e qual é a principal, ou "não mexer". É o que hoje se chama "modo".
- **Som do PC.** Uma lista de saídas em ordem de preferência, ou "não mexer". O PC usa a primeira saída disponível. Exemplo: o headset G935 e, se o receptor estiver desligado, a saída do AW2518HF (com o receptor desligado, o G935 some do Windows). O caso comum é uma lista de uma saída só. Cada saída guarda o id e o nome, como hoje: se o id mudar, o agente acha a saída pelo nome.
- **Steam Big Picture.** Abrir, fechar ou não mexer. É uma lista fixa de propósito; ações novas entram como novas opções fixas.
- **Tecla de atalho.** Opcional; ver a Parte 2.

Exemplos (o usuário cria e edita os modos no app):

| Modo | Computador | Monitores da mesa | Telas do PC | Som | Steam |
|---|---|---|---|---|---|
| Mesa | PC | → PC | AW2518HF (principal) e P2419H | G935; se desligado, AW2518HF | não mexer |
| Jogar na TV | PC | → Mac | só a TV | TV | abrir |
| Mesa + TV | PC | → PC | AW2518HF, P2419H e TV | como na Mesa | não mexer |
| Trabalho | Mac | → Mac | não mexer | não mexer | não mexer |

Em "Jogar na TV", os monitores da mesa vão para o Mac. Como o PC desliga essas telas, a mesa fica livre para o Mac, em vez de parada na entrada do PC sem imagem. Às vezes um modo desliga uma tela da mesa e deixa o monitor em "não mexer". Nesse caso o editor sugere mandar aquele monitor para o Mac.

**Cadastro no PC.** O agente passa a guardar um arquivo de cadastro em `%USERPROFILE%\.switchmonitor\`, separado do `agent.json`, que tem o token. O cadastro tem:
- os computadores: o próprio PC e os destinos sem agente, como o Mac;
- os monitores, com o código de entrada de cada computador;
- os modos;
- a regra "ao desligar".

O celular guarda só o pareamento: endereço, token e id do agente.

**Princípios para aplicar um modo**
1. **Um de cada vez.** Pedidos que chegam no meio de uma aplicação esperam a vez, em ordem. Aplicar o mesmo modo duas vezes não estraga nada.
2. **Ordem das telas.** As telas que o modo usa ligam antes das trocas de entrada. As telas que o modo desliga só desligam depois das trocas, porque DDC não fala com tela desligada. Um monitor que já estava desligado no Windows e precisa trocar de entrada usa o caminho de hoje: liga, troca e desliga.
3. **Som depois das telas.** A saída HDMI só aparece com a tela ligada, e a espera de até 8 s continua. O PC usa a primeira saída da lista que estiver disponível. Se nenhuma estiver, o som fica onde está e o resultado diz isso:
   - pelo app, abre a janela de escolha de saída, como hoje;
   - pela tecla, o aviso da bandeja diz que o som não mudou;
   - pela caixa, o LED avisa;
   - pelo comando, a mensagem avisa.
4. **Steam por último.**
5. **Resultado por passo.** Cada passo diz ok ou erro, com a explicação em pt-BR. Um passo que falha não impede os outros. O resultado geral diz o que deu certo.
6. **Monitor ausente.** Um monitor que não está ligado a este PC (o P2419H sem o cabo DP) aparece como "pulado", com o motivo.
7. **Histórico.** O agente guarda um histórico curto, e o pedido diz de onde vem. Cada entrada registra:
   - quando;
   - qual modo;
   - de onde veio: app, tecla, comando, caixa ou iPhone;
   - o resultado.

   Em Configurações → Histórico, o app mostra o histórico do agente no lugar do histórico local.
8. **PC bloqueado.** Se o Windows estiver na tela de bloqueio, o modo falha com "PC bloqueado" e sugere reiniciar:
   - no app, aparece o cartão de reinício que já existe;
   - na caixa, o LED fica vermelho;
   - no comando, aparece a mensagem.

   O PC não reinicia sozinho por causa disso. O usuário não bloqueia o PC, e a configuração única da Parte 3 tira o PIN ao acordar.

**Modo ativo.** O agente diz quais modos batem com o estado real. Ele compara:
- as telas ligadas e a tela principal;
- o som padrão;
- as entradas lidas por DDC, quando a leitura é possível.

Campos em "não mexer" não contam, e mais de um modo pode estar aceso. O agente não usa só "o último aplicado", porque o usuário também mexe por fora (Win+P, botão do monitor).

**API (sugestão).** Quem construir pode ajustar, desde que atualize `docs/arquitetura.md` e mantenha as rotas v1 enquanto o app ainda as usar.

| Rota | O que faz |
|---|---|
| `GET /setup` | Devolve o cadastro. O app grava com um `PUT` do cadastro inteiro ou com rotas por item. |
| `GET /modes` | Lista curta para o comando, a caixa e os Atalhos: id, nome, computador e se está ativo. |
| `POST /modes/{id ou nome}/apply` | Aplica o modo e responde no fim, com o resultado de cada passo. Leva alguns segundos; no pior caso, uns 25 s. |
| `GET /status` | Modos ativos e o estado ao vivo. |
| `POST /power/shutdown` | Ver a Parte 3. |
| `GET /health` | Passa a trazer o MAC da placa de rede (para configurar o WoL) e a versão da API. |

O token `X-Switch-Token` continua: toda rota o exige, menos `/health`.

**App**
- **Tela de modos.** A aba "Trocar" vira a tela de modos:
  - cada computador aparece com os seus modos em botões grandes;
  - o modo ativo fica aceso;
  - o estado do PC aparece ao lado do nome (ligado, procurando, desligado);
  - tocar num modo o aplica;
  - os botões grandes "Trocar para o PC/Mac" viram modos.
  ```
  PC · Windows                          ● ligado
  [ Mesa ✓ ]  [ Jogar na TV ]  [ Mesa + TV ]
                                  [ Desligar o PC ]
  Mac mini · macOS
  [ Trabalho ]
  ```
- **Desligar o PC.** O botão pede confirmação e avisa que jogos e programas abertos fecham.
- **Editor de modo.** Ganha os campos computador, monitores da mesa (PC / Mac / não mexer), Steam e tecla de atalho. O som vira uma lista em ordem de preferência. O editor grava tudo no PC.
- **Configurações.** Ganha duas seções: "Ao desligar o PC" (Parte 3) e "Atalhos do iPhone e botões" (Parte 4).
- **PC desligado.** Se o PC desligar com o app aberto, a tela mostra "PC desligado" e como ligá-lo. Com o PC já desligado, o app nem abre (restrição do Expo Go).

**Migração.** Na primeira conexão com o agente novo, se o PC ainda não tem cadastro, o app envia o que tem: computadores, monitores e modos. Para cada computador, cria também um modo "Tudo no <nome>". Esse modo faz o que o botão grande faz hoje: manda todos os monitores para aquele computador. Daí em diante, o PC é a fonte de tudo.

### Parte 2: teclas de atalho e comando

**Teclas de atalho no PC**
- **Combinação global.** Cada modo pode ter uma, registrada pelo agente (`RegisterHotKey`). Ela vale também dentro de jogos (a testar em tela cheia).
- **Padrão.** Ao criar um modo, a tecla padrão é Ctrl+Alt+Shift+1, 2, 3…, na ordem dos modos. Dá para editar e apagar no app. Ctrl+Alt+tecla fica de fora por causa do AltGr. As teclas F13 a F24 são boas para teclado de macro, porque não existem no teclado comum.
- **Conflito.** Se outro programa já usa a combinação, o app mostra que ela não pôde ser registrada.
- **Desligar.** "Desligar o PC" pode ter tecla, mas não tem padrão. Para não desligar sem querer, é preciso apertar duas vezes em até 3 s; o primeiro toque mostra um aviso.
- **Aviso.** Ao aplicar um modo por tecla, o agente mostra um aviso discreto no balão da bandeja. Se algo falhar, o aviso traz o erro.
- **Bandeja.** O menu ganha "Modos" (aplicar com o mouse) e "Desligar o PC".
- **Teclado de macro e mouse.** O teclado de macro e os botões extras do mouse são programados, no software deles, para mandar essas combinações. Assim, nada precisa rodar no PC além do agente.

**Comando `switchmonitor`.** Funciona no PowerShell e no cmd, e também em AutoHotkey, Stream Deck e software de mouse que abre programas.
```
switchmonitor modos                  # lista, com o ativo marcado
switchmonitor modo "Jogar na TV"     # nome (sem diferenciar maiúsculas e acentos) ou id
switchmonitor estado
switchmonitor desligar               # sem confirmação: quem chama já decidiu
```
- Fala com o agente local por HTTP, usando o token do `agent.json` (mesmo usuário do Windows).
- Responde em pt-BR. Devolve código de saída 0 se tudo deu certo e diferente de 0 se não.
- É instalado no PATH do usuário por uma opção do launcher, parecida com `--create-shortcut`.
- De outro aparelho, como o Mac, a mesma ação é um `curl` com o token para `POST /modes/{id}/apply`.

### Parte 3: ligar e desligar (plano B)

**Configuração que o usuário faz uma vez.** É ele quem faz, porque envolve senha e BIOS.
1. Na BIOS (ASUS → Advanced → APM Configuration):
   - **Power On By PCI-E = Enabled**;
   - **ErP Ready = Disabled**.
2. Em Configurações → Contas → Opções de entrada, desligar "permitir apenas a entrada do Windows Hello para contas Microsoft neste dispositivo".
3. Configurar o login automático:
   1. Abrir Win+R → `netplwiz`.
   2. Desmarcar "Os usuários devem digitar um nome de usuário e uma senha para usar este computador".
   3. Informar o e-mail e a **senha da conta Microsoft** (não o PIN).

   Se a caixa não aparecer, usar o Sysinternals Autologon.
4. Em Configurações → Sistema → Notificações → Configurações adicionais, desmarcar duas opções:
   - a experiência de boas-vindas após atualizações;
   - as sugestões para "concluir a configuração".

   Essas telas aparecem no primeiro login depois de uma atualização grande e pedem teclado e mouse.
5. Manter "Suspender após" e "Hibernar após" em Nunca, como já está. E, em Opções de entrada, pôr "Se você esteve ausente, quando o Windows deve exigir que você entre novamente?" em **Nunca**. Assim, até uma suspensão ou hibernação pelo menu Iniciar volta sem parar no PIN.
6. Recomendado: reservar o IP do PC no roteador. IP fixo simplifica a caixa e os atalhos, mas `<hostname>.local` também funciona.
7. Deixar a Inicialização Rápida ligada. Se o teste mostrar que o WoL não liga o PC depois de desligar pelo menu Iniciar, desligá-la. O "Desligar" do SwitchMonitor não depende dela: ele faz desligamento completo (`shutdown /s`, sem `/hybrid`).

Riscos que o usuário aceitou:
- quem ligar o PC entra na conta;
- a senha da conta Microsoft fica guardada no Windows, criptografada;
- se a senha mudar, o login automático para de funcionar. O PC fica na tela de entrada, e a caixa e os atalhos avisam que ele não respondeu.

**Desligar pelo SwitchMonitor** (pelo app, caixa, iPhone, tecla, comando ou bandeja)
1. **Regra "Ao desligar o PC".** É uma opção no app, ligada por padrão. Os monitores da mesa ligados no Windows, ou seja, mostrando o PC, passam para a entrada do Mac. Os que um modo já desligou ficam como o modo deixou.
   - Por quê: sem agente no Mac, só o PC troca entradas. Se a mesa ficasse na entrada do PC desligado, de manhã seria preciso usar o botão do monitor para ver o Mac.
   - Como só mexe em telas ligadas, a regra é rápida: não precisa ligar tela nenhuma.
2. **Desligamento.** O agente responde ao pedido e, segundos depois, desliga por completo. Programas abertos fecham, e o app avisa antes.

**Desligar por fora** (menu Iniciar, Steam ou Windows Update). Quando o Windows começa a desligar, o agente tenta aplicar a mesma regra.
- Limite de uns 2 s, sem travar o desligamento.
- Num reinício a regra não se aplica, porque o PC volta em seguida. Para distinguir, o agente lê o evento 1074 mais recente do registro do sistema, que traz o tipo (`restart`, `power off`, `shutdown`). O teste 6 confirma se o evento já está lá nesse momento.
- Se não der para distinguir, a regra vale sempre (decisão minha). Depois de um reinício, a tecla "Mesa" traz o PC de volta. A alternativa seria não mexer em desligamentos de fora. Só que aí o Mac ficaria sem imagem depois de todo desligamento pelo menu Iniciar.
- Em queda de energia ou travamento, nada acontece.

**Ligar**
1. Alguém manda Wake-on-LAN para o MAC do PC (broadcast na rede, porta 9). Pode ser a caixa da sala, um app de WoL nos Atalhos do iPhone ou, opcionalmente, o Mac.
2. O PC liga e o Windows entra sozinho.
3. O launcher sobe pelo início automático, que já existe.
4. O agente começa a responder em `/health`.

- **O PC não aplica modo nenhum sozinho ao ligar.** Quem pediu o modo espera o agente responder e então o aplica.
- Pelo botão do gabinete, o PC liga com as telas que o Windows lembrar. Se os monitores estiverem no Mac, a tecla "Mesa" resolve.
- Medir o tempo até o agente responder. Se o início automático do Windows atrasar o launcher, quem construir avalia como iniciá-lo mais cedo.

### Parte 4: Atalhos do iPhone e caixa da sala

**Atalhos do iPhone.**
- As receitas ficam em `docs/atalhos-iphone.md`.
- No app, a tela "Atalhos do iPhone e botões" mostra e copia o que for preciso: endereço do PC, token, MAC e o id de cada modo.

| Atalho | Como funciona |
|---|---|
| "<Modo>" | Uma ação "Obter Conteúdo do URL" (POST com o header do token). Funciona com o PC ligado. |
| "Ligar e <modo>" | A ação de WoL do app escolhido, depois "Esperar" pelo tempo medido no teste, depois o POST. |
| "Desligar o PC" | Pede confirmação no próprio atalho. |

- Os atalhos são disparados pela Siri, por um widget, por uma automação com adesivo NFC ("Executar Imediatamente") ou pelo Tocar Atrás.
- Com a caixa pronta, os atalhos passam a chamar a caixa. Fica uma chamada só, sem espera fixa e sem app de WoL.

**Caixa da sala** (ESP32; programa em `devices/caixa-sala/`)
- 3 botões, LED de estado, alimentação USB e Wi-Fi.
- Cada botão aponta para um modo, ou "desligar", e diz se liga o PC antes. Padrão sugerido: Jogar na TV, Mesa e Desligar (segurar 2 s).
- Num modo do PC, a caixa:
  1. manda o WoL algumas vezes;
  2. consulta `/health` a cada ~2 s, por até 3 min, conferindo o `id` do agente;
  3. aplica o modo.
- O LED pisca enquanto trabalha, fica verde quando está pronto e vermelho quando falha.
- Num modo do Mac com o PC desligado, a caixa não faz nada e avisa pelo LED: a mesa já deve estar no Mac.
- A caixa também é intermediária do iPhone. Uma rota HTTP nela, protegida pelo mesmo token, faz o mesmo que um botão.
- Wi-Fi, endereço do PC, token, MAC e botões ficam num arquivo de configuração. Ele é gravado junto com o programa, pela USB.

**No Mac (opcional).** O app Atalhos do macOS aceita tecla de atalho. Um atalho que chama o PC, e manda o WoL por um script, cria teclas de atalho também no teclado do Mac, sem agente no Mac.

### Hardware sugerido

| Onde | Peça | Para quê |
|---|---|---|
| Sala | ESP32 (DevKit ou ESP32-C3), 3 botões grandes, LED, caixinha e fonte USB | A caixa de 3 botões |
| Mesa | Teclado de macro USB de 3 teclas, programável, que guarde a programação nele | Trocar de modo com uma tecla. Fica ligado no PC, então só funciona com o PC ligado. |
| Mesa | Botões extras do mouse (alternativa) | O mesmo |
| Casa | Adesivos NFC (NTAG215) | Atalhos do iPhone por aproximação |
| Sala (opcional) | Teclado mini com touchpad | Usar o Windows na TV quando precisar |

## 7. Ordem de construção

1. **Modos no PC, tela nova do app e migração.** Sozinha, essa fase já melhora o uso pelo celular.
2. **Teclas de atalho, menu da bandeja e comando `switchmonitor`.**
3. **Desligar pelo SwitchMonitor, regra "ao desligar" e testes de ligar.** O usuário pode configurar a BIOS e o login automático a qualquer momento, até antes da fase 1.
4. **Atalhos do iPhone e caixa da sala.** Inclui a doc e a tela dos atalhos, o programa da caixa e a lista de compras.

Cada fase termina com docs atualizados (`docs/arquitetura.md`, `docs/descobertas.md`, READMEs) e com a versão do agente e do app subindo.

## 8. Testes no hardware (com o usuário)

1. WoL com o PC desligado pelo SwitchMonitor (desligamento completo): ele liga? Quanto tempo até `/health`?
2. WoL depois de desligar pelo menu Iniciar, com a Inicialização Rápida ligada. Se não ligar, desligar a Inicialização Rápida e repetir.
3. Login automático depois de ligar, de reiniciar e de uma atualização do Windows.
4. "Jogar na TV" logo depois do login: telas, som e Steam funcionam já no primeiro minuto?
5. "Jogar na TV" com a TV em espera: o Windows ainda enxerga a TV? O que o modo devolve?
6. Regra "ao desligar": ao desligar, os monitores vão para o Mac; ao reiniciar, não. O evento 1074 já está no registro quando o agente recebe o aviso de desligamento?
7. Teclas de atalho dentro de um jogo em tela cheia.
8. Qual app de WoL funciona nos Atalhos do iPhone, e qual espera é a certa.

Cada resultado vai para `docs/descobertas.md`.

## 9. Decisões

**Respondidas pelo usuário (2026-12-20 e 2026-12-21)**
- Só o plano B: login automático, desligar de verdade e ligar pela rede.
- **Ao desligar, os monitores da mesa que mostram o PC passam para o Mac.** A opção vem ligada por padrão, e "Jogar na TV" também manda a mesa para o Mac. Quem liga o PC pelo botão do gabinete aperta "Mesa" para trazê-lo de volta. Isso substitui o que eu disse antes, que o PC já apareceria na mesa.
- O usuário não bloqueia nem suspende o PC. Com o PC bloqueado, o modo só avisa e sugere reiniciar. Não há reinício automático.

**Minhas (para o usuário conferir)**
1. Os modos e o cadastro de monitores saem do celular e vão para o PC.
2. O PC nunca troca entradas sozinho ao ligar.
3. As teclas padrão são Ctrl+Alt+Shift+número, por causa do AltGr do ABNT2.
4. Desligar por tecla pede dois toques; na caixa, é preciso segurar o botão por 2 s.
5. "Abrir ao aplicar" é uma lista fixa (Steam Big Picture), não um programa qualquer.
6. Até a caixa existir, os atalhos do iPhone usam espera fixa.
7. A caixa da sala é um ESP32 com programa próprio no repositório.
8. O histórico de trocas passa a vir do PC, para incluir o que foi feito por tecla, caixa e comando.
9. O som de um modo é uma lista em ordem de preferência, por causa do G935, que some quando o receptor está desligado.
10. Se não der para distinguir reinício de desligamento vindo de fora, a regra "ao desligar" vale sempre.

## 10. O que fica para quem construir

- O formato do arquivo de cadastro e das rotas novas, seguindo os princípios acima.
- Como o comando vira executável de console: projeto separado ou o mesmo exe.
- A tela de escolher tecla de atalho no celular.
- A sequência exata de mudanças de tela ao aplicar um modo, dentro dos princípios da Parte 1.
- Como combinar a lista de saídas de som com a espera de até 8 s pela saída HDMI.
- Tempos limite e novas tentativas da caixa e dos atalhos.
- No programa do ESP32: o framework (Arduino/PlatformIO ou ESPHome), os pinos e a montagem.
- Testes automatizados. Hoje não há projeto de testes. Vale criar um para a lógica pura: ids, resolução de entradas, ordem dos passos e migração.
- Seguir o CLAUDE.md:
  - `npx tsc --noEmit` no app;
  - `npx expo install` para dependências;
  - fechar o launcher antes de recompilar;
  - versão web do app (`scripts\app-web.cmd`) para conferir as telas;
  - testes que trocam entrada ou desligam telas só com autorização do usuário.

## 11. Depois (fora deste projeto)

- Ligar a TV LG pela rede e escolher a entrada dela (webOS), para "Jogar na TV" ligar a TV também.
- Agente do Mac (m1ddc), para "Trabalho" funcionar com o PC desligado.
- App próprio, sem Expo Go: abre com o PC desligado e manda o WoL sozinho.
