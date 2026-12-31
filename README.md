<p align="center">
  <img src="docs/imagens/logo.svg" width="112" alt="Logo do SwitchMonitor: uma tela acesa, outra apagada e uma seta entre elas">
</p>

<h1 align="center">SwitchMonitor</h1>

<p align="center">
  <b>Troque seus monitores entre o PC e o Mac com um toque no iPhone, sem comprar um KVM.</b>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-2ea44f" alt="Licença MIT"></a>
  <img src="https://img.shields.io/badge/agente-Windows%2011-0078D4" alt="Agente para Windows 11">
  <img src="https://img.shields.io/badge/app-iPhone%20(Expo%20Go)-000000" alt="App para iPhone, no Expo Go">
  <img src="https://img.shields.io/badge/.NET-10-512BD4" alt=".NET 10">
  <img src="https://img.shields.io/badge/Expo%20SDK-58-000020" alt="Expo SDK 58">
</p>

<p align="center">
  <a href="#primeiros-passos">Primeiros passos</a> ·
  <a href="docs/compatibilidade.md">Meu monitor funciona?</a> ·
  <a href="#tutoriais">Tutoriais</a> ·
  <a href="#problemas-comuns">Problemas comuns</a> ·
  <a href="#como-contribuir">Contribuir</a>
</p>

<p align="center">
  <img src="docs/imagens/troca.gif" width="820" alt="No iPhone, um toque no modo Trabalhar passa os dois monitores do PC para o Mac">
</p>

Você tem dois computadores ligados aos mesmos monitores, cada um numa entrada. Para mudar de um para o outro, precisa caçar o botão atrás de cada monitor. O SwitchMonitor faz isso por você: o app pede, e um agente no PC manda cada monitor trocar de entrada pelo **DDC/CI**, um canal de controle que já existe no cabo de vídeo.

## O que ele faz

- **Troca todos os monitores de uma vez**, ou um por um.
- **Aplica modos:** um toque ajusta as entradas, as telas ligadas no Windows, a saída de som e o Big Picture do Steam ou do Hydra. Tudo cabe numa tela só, e você escolhe quais modos vêm primeiro.
- **Liga a TV junto** (LG com webOS, uma ou mais): o modo acende a TV pela rede e a põe na entrada do PC; outro modo a desliga. [Como conectar](docs/compatibilidade.md#tv-lg-webos).
- **Liga e desliga o PC** pelo iPhone. Para ligar, usa Wake-on-LAN.
- **Pareia por QR code.** Você não digita IP nem senha.
- **Demonstração sem o PC:** você diz o que tem e testa o app inteiro antes de instalar. Depois, os modos vão para o seu PC.
- **Ajuda no app:** perguntas frequentes com busca e imagens, e pedido ao suporte.
- **Funciona sem o celular:** teclas de atalho globais, menu na bandeja do Windows e linha de comando.
- **Fica na sua rede.** O app fala direto com o seu PC, protegido por um token, sem servidor na nuvem para as trocas. Relatórios de erro só com a sua autorização ([privacidade](docs/privacidade.md)).

> [!NOTE]
> Ele troca só o vídeo (e o som do PC). Para compartilhar teclado e mouse, use junto algo como o [Deskflow](https://github.com/deskflow/deskflow).

<p align="center">
  <img src="docs/imagens/telas-escuro.png" width="200" alt="Aba Telas no tema escuro, com os monitores e os modos">
  <img src="docs/imagens/modos.png" width="200" alt="Lista de modos com o resumo do que cada um muda">
  <img src="docs/imagens/editor-de-modo.png" width="200" alt="Editor de um modo que joga na TV">
  <img src="docs/imagens/pc-desligado.png" width="200" alt="PC desligado, com o botão Ligar o PC">
</p>
<p align="center"><sub>Telas com dados de exemplo.</sub></p>

## Como funciona

```mermaid
flowchart LR
    app["App no iPhone"] -- "HTTP na rede local" --> agente["Agente no PC (Windows)"]
    atalhos["Teclas, bandeja e comando"] --> agente
    agente -- "DDC/CI pelo cabo de vídeo" --> monitores["Monitores"]
    app -. "para ligar o PC" .-> ponte["Ponte no Mac (opcional)"]
    ponte -. "Wake-on-LAN" .-> agente
```

O PC guarda os monitores e os modos, e é ele que executa a troca. No Mac, nada precisa ser instalado para trocar as telas. Os detalhes estão em [docs/arquitetura.md](docs/arquitetura.md).

## Requisitos

| | Você precisa de |
|---|---|
| **PC** | Windows 11, [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) e [Node.js](https://nodejs.org) 22.13+, 24.3+ ou 26+ |
| **Outro computador** | Um Mac, ligado a outra entrada dos mesmos monitores |
| **Monitores** | Com DDC/CI e troca de entrada por comando: [teste o seu em 5 minutos](docs/compatibilidade.md) |
| **iPhone** | [Expo Go](https://expo.dev/go) e uma conta gratuita da Expo, na mesma rede do PC |

> [!IMPORTANT]
> Nem todo monitor aceita a troca por DDC/CI. Faça o [teste](docs/compatibilidade.md) antes de instalar.

## Primeiros passos

**1. Baixe o projeto e as dependências do app**, no PC:

```powershell
git clone https://github.com/NadalinVini/switchmonitor.git
cd switchmonitor
cd app; npm install; npx expo login; cd ..
```

Use no `expo login` a mesma conta do Expo Go no iPhone.

**2. Compile e abra o agente:**

```powershell
dotnet build agent/windows
.\agent\windows\bin\Debug\net10.0-windows\SwitchMonitor.Agent.exe
```

O ícone aparece na bandeja do Windows, e uma janela mostra o QR code. Se o Windows perguntar sobre a rede, permita. O agente passa a iniciar com o Windows; dá para desligar isso na mesma janela.

**3. Aponte a câmera do iPhone para o QR code.** O Expo Go abre o app: toque em **Parear**. Quando o iPhone perguntar sobre a rede local, permita.

**4. Confira as entradas** em **Ajustes → Monitores**: em qual entrada está o cabo de cada computador. O PC já sugere.

**5. Troque.** Na aba **Telas**, toque em **Mac**. Para voltar, toque em **PC**.

## Tutoriais

| Quero… | Onde |
|---|---|
| Tirar uma dúvida sobre o app | No app: Ajustes → Perguntas frequentes |
| Conhecer o app por dentro, clicando | [Tutorial guiado](docs/tutorial/README.md): baixe o projeto e abra `docs/tutorial/index.html` no navegador |
| Saber se o meu monitor funciona | [Compatibilidade](docs/compatibilidade.md) |
| Ligar e desligar o PC pelo iPhone | [Ligar e desligar o PC](docs/ligar-o-pc.md) e [Ponte no Mac](agent/mac-bridge/README.md) |
| Abrir o app mesmo com o PC desligado | [App servido pelo Mac](agent/mac-expo/README.md) |
| Usar a Siri, um widget ou um adesivo NFC | [Atalhos do iPhone](docs/atalhos-iphone.md) |
| Configurar o agente, as teclas e o comando | [Agente do Windows](agent/windows/README.md) |
| Montar uma caixa com botões físicos (ESP32) | [Caixa da sala](devices/caixa-sala/README.md) |
| Ver o que falta para a App Store | [Antes de publicar](docs/antes-de-publicar.md) |
| Integrar outro programa | [API HTTP do agente](docs/arquitetura.md) |

### Pelo terminal

Rode uma vez `SwitchMonitor.Agent.exe --install-command` e abra um terminal novo:

```powershell
switchmonitor modos                 # lista os modos
switchmonitor modo "jogar na tv"    # aplica um modo
switchmonitor estado                # mostra o que está ativo
```

## Problemas comuns

| O que acontece | O que fazer |
|---|---|
| O monitor não troca | Ative o DDC/CI no menu dele, tire docks e hubs do caminho e faça o [teste](docs/compatibilidade.md). |
| O monitor vai para a entrada errada | Corrija a entrada em **Ajustes → Monitores**. |
| O monitor troca e volta sozinho | O outro computador pode estar dormindo, sem sinal. Se não for isso, desligue a busca automática de entrada no menu do monitor. |
| O Expo Go pede login | Entre com a mesma conta no Expo Go e no `npx expo login` do PC ([ajuda da Expo](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/)). |
| O app não acha o PC | Confira se os dois estão na mesma rede e se o [firewall](agent/windows/README.md#liberar-no-firewall) libera o agente. |
| O app não abre com o PC desligado | O Expo Go baixa o app do PC. [Sirva o app pelo Mac](agent/mac-expo/README.md). |

## Estado do projeto

O projeto está em desenvolvimento. A troca já foi testada com dois monitores, nos dois sentidos, pedida pelo iPhone. Ainda não há:

- **instalador:** o programa do PC é um arquivo só, `SwitchMonitor.exe`, sem instalador nem assinatura digital. As versões publicadas ficam em [Releases](https://github.com/NadalinVini/switchmonitor/releases);
- **app na App Store:** ele roda no Expo Go;
- **agente para Mac:** quem troca as entradas é sempre o PC, que precisa estar ligado;
- **teste no Android**.

<details>
<summary><b>Estrutura do repositório</b></summary>

```
agent/windows/       agente e ícone na bandeja (.NET)
agent/cli/           comando switchmonitor
agent/mac-bridge/    ponte no Mac: liga o PC por Wake-on-LAN
agent/mac-expo/      serve o app pelo Mac
agent/mac-erros/     recebe no Mac os relatórios de erro do app
agent/tests/         testes do agente e da ponte
app/                 app do iPhone (Expo, React Native)
devices/caixa-sala/  caixa com botões (ESP32)
docs/                arquitetura, guias, tutorial e imagens
scripts/             teste de DDC, programa do PC para baixar, app na web e imagens
```

</details>

## Como contribuir

Relatos de monitores ajudam muito: abra uma [issue](https://github.com/NadalinVini/switchmonitor/issues) com o modelo, o tipo de cabo e o resultado do [teste](docs/compatibilidade.md).

Para mudar o código, crie um branch, rode as verificações e abra um pull request:

```powershell
dotnet test agent/tests/SwitchMonitor.Agent.Tests
dotnet test agent/tests/SwitchMonitor.MacBridge.Tests
cd app; npm test; npx tsc --noEmit
```

Nunca envie o seu token, endereço MAC ou número de série em issues, imagens ou commits.

## Licença

[MIT](LICENSE). As skills em `.claude/skills` são de terceiros e têm as próprias licenças.
