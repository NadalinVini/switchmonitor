# App SwitchMonitor (iPhone, Expo SDK 58)

App que troca os monitores entre os computadores com um toque. Ele não fala DDC: pede a troca ao agente de cada computador pela rede local (API e formato do QR code em [docs/arquitetura.md](../docs/arquitetura.md)). A configuração é por **QR code**: ninguém digita IP nem token.

## Rodar no iPhone (Expo Go)

1. Instale o **Expo Go** pela App Store. Desde o Expo Go 57, **a mesma conta Expo precisa estar logada no PC (`npx expo login`) e no Expo Go** (ícone de conta no canto superior direito); sem isso aparece "You need to be signed in to Expo Go and Expo CLI" ([docs](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/)).
2. No PC, abra o launcher (`agent/windows`, ver [README](../agent/windows/README.md)). Ele sobe o agente e o servidor do Expo e mostra a janela **Parear celular**.
3. Aponte a **câmera do iPhone** para o QR code. O Expo Go abre o app, que pede para confirmar o pareamento com o PC. O cadastro (computadores, monitores e modos) vem do PC (`GET /setup`, com a migração única descrita abaixo). Destinos macOS entram em **Computadores** com **+ Mac**. O iPhone e o PC precisam estar no mesmo Wi-Fi.
4. Na primeira vez, o iOS pergunta sobre **acesso à rede local**: permita.
5. Aba **Telas** → toque no modo que quer aplicar. Na primeira conexão com o agente v0.5.0, o app migra sozinho para o PC o que o celular tinha (veja "Onde fica o cadastro").

**Com o PC desligado**, o app só abre se for servido pelo Mac: ver [agent/mac-expo](../agent/mac-expo/README.md).

Para parear outro computador ou de novo (ex.: depois de "Gerar novo token"): **Ajustes → Computadores e pareamento** → **Escanear QR code do computador** → o mesmo QR code da janela do launcher.

## Demonstração, ajuda e suporte (v0.17.0)

- **Demonstração:** "Experimentar sem o PC", na apresentação e na tela inicial, ou Ajustes → Demonstração. A pessoa escolhe computadores, monitores e TVs. Detalhes em [docs/arquitetura.md](../docs/arquitetura.md).
- **Excluir modos:** na aba Telas, em Ver todos → Selecionar (vários) ou no "i" de um modo; dá para desfazer por 8 s.
- **Perguntas frequentes:** `src/ajuda/perguntas.ts`. As imagens saem do app com `node scripts/imagens-ajuda.mjs`.
- **Suporte e relatórios de erro:** copie `env.exemplo` para `.env.local`, que fica fora do git, e preencha o e-mail que recebe os pedidos e o DSN do servidor de erros (o [instalador dele no Mac](../agent/mac-erros/README.md) já o grava). No Mac que serve o app, o arquivo também precisa existir. Quem tem o app consegue ver os dois. Vazios, o pedido abre a folha de compartilhar e nenhum erro sai do celular.

## Tutorial (v0.12.0)

Quem abre o app pela primeira vez vê uma **apresentação** de três páginas (o que o app faz, o que é um modo, como parear) e, quando o PC pareado responde, um **tour** que destaca as partes reais da aba Telas: modos, monitores, estado do PC e Ajustes. Na primeira vez que o PC não responde, uma dica aponta o "Ligar o PC". Cada parte aparece uma vez; **Ajustes → Como usar o app** mostra tudo de novo. Quem já tinha um PC pareado não é interrompido.

- Para mudar textos ou a ordem: `src/tutorial/textos.ts`. Para o tour apontar outro elemento, ponha `<Alvo id="...">` em volta dele e um passo em `PASSOS`; passo sem o alvo na tela é pulado.
- O destaque é da biblioteca `@wrack/react-native-tour-guide` (só JS, com `react-native-svg`). Ele fica num Modal: durante o tour, nenhum toque chega ao app. A rolagem é nossa (`rolagem.ts`): não passe `scrollRef` nem `scrollToTarget` à biblioteca, porque ela chama `measureLayout` com um número, que o React Native novo recusa sem responder.
- O que já foi visto fica no celular (AsyncStorage, `switchmonitor/tutorial/v1`). Para testar a primeira abertura na web: `localStorage.clear()` e recarregue (isso também apaga o pareamento daquele navegador).

## Abas (v0.11.0)

Navegação no padrão do iPhone (React Navigation: abas embaixo e telas empilhadas com "voltar"), cores que acompanham o claro e o escuro do iPhone, toque com mola e vibração (expo-haptics).

| Aba | O que tem |
|---|---|
| Telas | uma tela só, sem rolar (v0.19.0): no alto, o estado do PC, que também abre desligar e reiniciar; os **monitores** desenhados, cada um com o logotipo do computador que mostra (tocar abre a janela de troca); e os **modos** em botões, com uma miniatura de como a mesa fica. Um toque aplica. O que é detalhe abre numa janela que sobe de baixo. Puxe para baixo para atualizar |
| Ajustes | lista agrupada: **Monitores**, **Modos** (com a tecla de atalho), **TV** (v0.15.0), **Ao desligar o PC**, **Ponte no Mac**, **Atalhos do iPhone** (endereço, MAC, URLs e o token oculto), **Computadores** (pareamento por QR code), **Histórico** e **Avançado**; cada linha abre uma tela com "voltar" |

**Aba Telas numa tela só (v0.19.0):**

- **Quanto cabe:** `src/painel.ts` calcula, pela altura do aparelho, a largura dos monitores, as linhas de descrição e quantos modos aparecem (até 8 num iPhone comum, 6 num pequeno). O que não cabe vai para o botão "Mais N", no último lugar, que abre a lista completa e diz qual está em uso. As medidas dos componentes têm de ser as de `MEDIDAS` e `alturaDoModo`.
- **Texto muito grande** (escala de 1,35 em diante): os modos viram uma coluna com tudo escrito, e a tela volta a rolar.
- **Ordem:** Ajustes → Modos → Ordem dos modos, arrastando pela alça (`src/components/ListaOrdenavel.tsx`). É a ordem dos modos no cadastro do PC, então vale também no menu do ícone no PC e no comando `switchmonitor modos`.
- **Janela:** `src/components/Folha.tsx`, uma só para a aba toda, com o conteúdo em `JanelaDasTelas.tsx`. O iPhone não abre um Modal enquanto outro está aberto ou fechando: um Modal novo na aba espera o `onSumiu` dela.
- **Falha num modo:** abre na janela com cada passo e "Tentar de novo"; o botão do modo fica com a borda vermelha. Se o que falhou foi o som, abre a escolha de outra saída.
- **Fora da tela:** os modos que só trocam os monitores (tocar num monitor faz o mesmo) e, no botão, a tecla do modo.
- **Mais de um PC pareado:** um seletor em cima mostra um por vez.
- "Mostrar o modo junto de" virou "Computador do modo": a aba não separa mais os modos por computador.

**Redesenho da v0.11.0** (componentes em `src/pickers.tsx`): escolhas em **blocos com ícone** (`ChoiceTiles`: logotipo do Windows ou da Apple, monitor, TV) no lugar de listas de texto; o **som do modo** é uma lista só, em que tocar numera as saídas na ordem de preferência (1, 2, 3…) e tocar de novo tira, sem setas; a **tecla de atalho** é uma grade de teclas (`KeyPicker`); **Monitores** tem um cartão por monitor e uma linha por computador com a entrada dele; em **Computadores**, cada computador aparece uma vez e abre a própria tela (nome, entradas, reiniciar, esquecer ou remover), e adicionar um pede o nome antes. Só as abas têm título grande.

**TV nos modos (v0.15.0):** Ajustes → TV procura a TV LG, espera a pessoa aceitar na tela dela e mostra em qual HDMI o PC está, com "Ligar agora" e "Desligar agora" para testar. No editor de modo, o item TV escolhe entre ligar no PC, desligar e não mexer. Com um agente anterior à 0.10.0, o app avisa para atualizar o PC.

**Som na hora (v0.14.0):** em Ajustes → Modos → (o modo) → Som, "Usar agora" ao lado de cada saída troca o som do PC na hora (`POST /mode` só com áudio, o mesmo da folha "Saída de som"). É uma troca avulsa: não grava nada no modo, e aplicar o modo de novo traz de volta a ordem dele. A saída atual mostra "Em uso"; com a lista aberta, o app relê `GET /audio` a cada 3 s, e uma saída desconectada fica sem botão. Se a saída escolhida não está na lista do modo em uso, ele deixa de aparecer como ativo.

**Lista de modos da v0.11.1:** cada modo tem um ícone e um resumo visual do que muda (`src/components/ModeFacts.tsx`), o ativo fica verde e as posições da Mesa vão para um grupo próprio.

**Revisão da v0.10.0:** confirmações no menu nativo do iPhone (`src/confirm.ts`; na web, `window.confirm`), inclusive em "Esquecer", que antes agia num toque; cores de texto com contraste no tema claro (`greenText`, `orangeText`, `redText` em `theme.ts`: use-as em letras, e as cores cheias só em pontos, bordas e fundos); uma escala de cantos (`RADIUS`: 8 ícones, 12 botões e campos, 16 cartões e listas), sempre com curva contínua; alvos de toque de 44 pt; a escolha da saída de som é uma folha que fecha arrastando; o Histórico atualiza ao puxar.

**Ajustes da v0.8.1:** sem faixa vazia no topo (o título grande aparece) nem sobra no fim da rolagem; nos editores, cada seção é uma linha com o valor atual ("Tecla de atalho — Nenhuma") que abre as opções ao tocar, uma por vez; em Telas, "Monitores" fica recolhido num resumo. O modo salva sozinho a cada mudança (o nome espera 600 ms parado), sem Salvar/Cancelar: "Salvo" ou o erro do PC aparece embaixo do nome e, se o PC recusar, o campo volta ao que estava guardado. "Novo modo" já cria o modo ("Novo modo", "Novo modo 2"…) e abre o editor. O som do modo é uma lista em ordem de preferência, com subir/descer, remover e "Adicionar saída…". O botão redondo de engrenagem que aparece por cima das telas no iPhone é do Expo Go (ferramentas de desenvolvimento), não do app.

Nas notas de versão abaixo, "Configurações → X" corresponde hoje a **Ajustes → X**.

**Desligar o PC (v0.5.0 do app):** o botão "Desligar o PC" (com confirmação) fica ao lado dos modos do PC, e Configurações → "Ao desligar o PC" liga/desliga a regra que passa a mesa para o Mac e define a tecla de desligar. O pedido espera até 90 s; sem resposta, o app diz que o pedido foi enviado. Como ligar o PC: [docs/ligar-o-pc.md](../docs/ligar-o-pc.md).

**Atalhos (v0.6.0 do app):** Configurações → Atalhos mostra o que os Atalhos do iPhone e a caixa da sala precisam, com botão "Copiar" em cada item. Receitas: [docs/atalhos-iphone.md](../docs/atalhos-iphone.md); caixa: [devices/caixa-sala/README.md](../devices/caixa-sala/README.md).

**Ligar o PC (v0.6.1 do app):** o Expo Go não manda Wake-on-LAN. Com o PC sem resposta, a tela inicial mostra "Ligar o PC", que abre o atalho do app Atalhos de mesmo nome (editável em Configurações → Atalhos, guardado só no celular) e espera o PC responder por até 3 min. Sem sinal de que foi configurado (nem ponte, nem outro nome de atalho, nem uma vez que deu certo), a tela explica o que falta e abre a pergunta com o passo a passo. Receita: [docs/atalhos-iphone.md](../docs/atalhos-iphone.md).

**Ponte no Mac (v0.7.0 do app):** com endereço e token preenchidos em Configurações → Atalhos → Ponte no Mac (guardados só no celular; o token, no Keychain), "Ligar o PC" pede o Wake-on-LAN ao Mac (`POST /wol` em `<nome-do-mac>.local:7482`) com o último MAC do PC visto em `/health`, sem precisar do app Atalhos. "Testar a ponte" faz `GET /health` e mostra o MAC que a ponte guardou. Instalação: [agent/mac-bridge/README.md](../agent/mac-bridge/README.md).

## Onde fica o cadastro

O cadastro (computadores, monitores e modos) fica **no PC**, no `setup.json` do agente. O app lê com `GET /setup` e grava com `PUT /setup`; o celular guarda só os pareamentos (URL e token de cada agente). Os modos são aplicados pelo PC (`POST /modes/{key}/apply`), e o estado vem de `GET /status`.

**Migração automática:** na primeira conexão com um agente v0.5.0 que ainda não tem cadastro, o app envia o que o celular tinha (computadores, monitores e modos, sem URL nem token). O agente cria o cadastro e um modo `Tudo no <nome>` para cada computador. Se dois celulares (ou duas aberturas do app) tentarem migrar, o segundo recebe 409 e o app apenas relê o cadastro do PC.

**Cópia de segurança:** o agente guarda o que o celular mandou em `importado-do-celular.json`, ao lado do `agent.json` (`%USERPROFILE%\.switchmonitor\`). Ele não é lido de novo; serve só para recuperar algo se a migração sair diferente do esperado.

## Testar no Windows (versão web)

```powershell
.\scripts\app-web.cmd
```

Abre em `http://localhost:8081`. Use o modo de dispositivo do navegador em tamanho de iPhone. Sem câmera na web, pareie abrindo `http://localhost:8081/pair?...` com os parâmetros que `SwitchMonitor.Agent.exe --print-pairing` imprime.

## Estrutura

| Arquivo | Papel |
|---|---|
| `App.tsx` | Carregamento, deep link de pareamento, scanner e aviso no topo |
| `src/navigation.tsx` | Abas (Telas, Ajustes) e pilhas nativas |
| `src/theme.ts`, `src/ui.tsx`, `src/feedback.ts` | Tema claro/escuro, componentes no padrão do iPhone, vibração e "Reduzir movimento" |
| `src/store.tsx` | Estado, persistência, pareamento, cadastro do PC, migração, aplicação de modos e histórico |
| `src/pairing.ts` | Lê os links de pareamento (`switchmonitor://pair?...`, `exp://.../--/pair?...`) |
| `src/components/QrScanner.tsx` | Câmera (expo-camera) que lê o QR code do launcher |
| `src/api.ts` | Cliente HTTP do agente: confere quem responde e assina cada pedido |
| `src/auth.ts`, `src/identity.ts` | Prova do PC e assinatura dos pedidos ([Autenticação](../docs/arquitetura.md#autenticação-v0110)) |
| `src/secrets.ts` | Tokens no Keychain (`expo-secure-store`) |
| `src/shortcuts.ts` | Monta os dados da tela Atalhos (endereço `.local`, IP, MAC e URLs com `origin=iphone`), sem o token |
| `src/useTv.ts` | A TV conectada ao PC (`GET /tv`), relida quando a tela aparece |
| `src/macBridge.ts` | Ponte no Mac: endereço e token, `GET /health`, `POST /wol` e o último MAC do PC visto |
| `src/storage.ts` | Pareamentos no AsyncStorage, sem os tokens |
| `tests/` | `npm test`: Node, com agentes falsos e módulos nativos em memória |
| `src/painel.ts` | Regras da aba Telas, sem tela: quanto cabe, dono de cada monitor, miniatura e ordem |
| `src/inputs.ts` | Nomes dos códigos MCCS (0x0F = DP 1, 0x11 = HDMI 1...) |
| `src/screens/*` | Telas |
| `src/tutorial/*` | Tutorial: textos, apresentação, tour e o que já foi visto |

## Teclas de atalho (v0.4.0)

No editor de modo, "Tecla no PC" escolhe entre chips fixos (Ctrl+Alt+Shift+1 a 9 e F13 a F24) ou nenhuma. Quem registra a tecla é o PC (agente v0.6.0), e o app só grava o campo `hotkey` do modo. Se o Windows recusar a tecla (outro programa já a usa), o aviso vem do `GET /status`. Modo novo ganha a próxima tecla livre Ctrl+Alt+Shift+N; os modos que já existiam ficam sem tecla até você escolher. Um app mais velho que não conhece `hotkey` apaga as teclas ao salvar o cadastro: use o v0.4.0.

## Lógica da troca

Quem aplica o modo é o agente do PC: ele liga as telas necessárias, envia a cada monitor o código de entrada explícito do cadastro (nunca lê a entrada atual para alternar), ajusta o som e abre ou fecha o Big Picture do Steam e do Hydra, e devolve o resultado de cada passo. Cada aplicação vai para Configurações → Histórico.

Se a resposta não chega (60 s sem resposta, iPhone bloqueado ou app em segundo plano no meio do pedido), o PC termina o modo mesmo assim. O app então procura o resultado no histórico do PC (`GET /history`) e o mostra como se tivesse vindo na resposta; sem ele, mostra um aviso neutro, não uma falha. Se o PC responde com erro (modo que não existe mais, token trocado…), aparece a falha com a mensagem.

## Build standalone (sem Expo Go)

Exige um Mac com Xcode (`npx expo run:ios --device`) ou EAS Build com conta Apple Developer. Com Apple ID gratuito, o app instalado expira em 7 dias. Para evitar a conta paga, o app passa a ser servido pelo Mac.

## v0.7.1

Início: o botão "Tentar de novo" saiu; para atualizar, puxe a tela para baixo. Configurações: as abas viraram ícones (o nome da aba aberta aparece abaixo). "Ligar o PC": barra de progresso com a estimativa do último boot medido (guardado neste celular) mais 20 s, ou 120 s sem medição.
