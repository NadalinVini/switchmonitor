# Launcher do PC (Windows)

Um único executável que fica na **bandeja do Windows** e faz três coisas:

1. roda o **agente HTTP** que troca a entrada dos monitores via DDC/CI (Dxva2). Contrato da API: [docs/arquitetura.md](../../docs/arquitetura.md);
2. mostra os **QR codes de pareamento** (nenhuma digitação no celular);
3. sobe o **servidor do Expo** quando roda de dentro do repositório, para o Expo Go abrir o app.

## Rodar

```powershell
dotnet build agent/windows
```

```powershell
& .\agent\windows\bin\Debug\net10.0-windows\SwitchMonitor.Agent.exe
```

Na primeira execução:
- cria `%USERPROFILE%\.switchmonitor\agent.json` com id, nome (o nome do computador), porta (7480) e um **token** aleatório;
- liga o **início automático com o Windows** (`HKCU\...\Run`, dá para desligar no menu da bandeja);
- abre a janela **Parear celular** com **um QR code**:
  - com o Expo rodando, ele leva o link do Expo Go (`exp://<ip>:8081/--/pair?...`): a câmera do iPhone abre o app, que pede para confirmar o pareamento, e o botão "Escanear QR code" do app também lê;
  - sem o Expo, ele leva `switchmonitor://pair?...`, que só o botão "Escanear QR code" do app lê (a janela avisa).
- O botão ↻ gera um token novo (pede um segundo clique, porque desconecta os celulares pareados).

Depois disso ele inicia só na bandeja. Para ver os QR codes de novo, clique duas vezes no ícone ou simplesmente abra o exe outra vez (a instância que já roda mostra a janela).

Visual: tema escuro monocromático desenhado à mão (`Theme.cs`, `Controls.cs`, `PairingForm.cs`), com barra de título escura no Windows 11 e menu da bandeja no mesmo tema. Menu da bandeja: Modos, Parear celular, Iniciar com o Windows, Abrir pasta de logs e Sair.

"Gerar novo token" (na janela de pareamento) derruba na hora os celulares já pareados; eles precisam escanear de novo.

Logs: `%USERPROFILE%\.switchmonitor\agent.log` (agente) e `expo.log` (servidor do Expo). A config fica fora de `%APPDATA%` de propósito (ver CLAUDE.md). Para usar outro arquivo de config, defina `SWITCHMONITOR_CONFIG`.

### Cadastro e histórico (v0.5.0)

Desde a v0.5.0 o agente guarda o cadastro e aplica os modos (API v2 em [docs/arquitetura.md](../../docs/arquitetura.md)). Os arquivos ficam na mesma pasta do `agent.json`:

| Arquivo | O que guarda |
|---|---|
| `setup.json` | O cadastro: computadores, monitores (com os códigos de entrada) e modos, com a revisão. |
| `setup.json.bak` | A cópia anterior. Se o `setup.json` estiver ilegível ao iniciar, o agente sobe com ela e guarda o arquivo ruim como `setup.json.bad-<data>`. |
| `setup.json.tmp` | Existe durante uma gravação (os dados vão para o disco antes da troca), ou depois de uma gravação interrompida. Se o PC desligar no meio da troca e sobrar o `.tmp` sem o `setup.json`, o agente o põe no lugar ao iniciar. |
| `history.json` | As 50 aplicações de modo mais recentes. |
| `importado-do-celular.json` | O que o celular mandou na migração do cadastro antigo, do jeito que veio. |

Para voltar o PC a "sem cadastro": feche o launcher, apague `setup.json`, `setup.json.bak` e `setup.json.tmp` (se existir) e abra de novo. Sem o `setup.json`, o `.bak` não é usado, mas um `.tmp` legível seria.

### Teclas de atalho, bandeja e comando (v0.6.0)

- **Teclas de atalho globais:** cada modo do cadastro pode ter uma tecla (`Ctrl+Alt+Shift+1`, `F13`…), registrada com `RegisterHotKey` numa janela escondida da thread da bandeja e refeita a cada gravação do cadastro. Se outro programa já usa a tecla, ela fica sem registro e o motivo aparece em `GET /status` (`hotkeys`) e no app (editor de modo). Aplicar por tecla grava a origem `hotkey` no histórico.
- **Menu da bandeja → Modos:** lista os modos, com ✓ no ativo; clicar aplica (origem `tray`) e a bandeja avisa o resultado num balão.
- **Comando `switchmonitor`:** `switchmonitor modos`, `switchmonitor modo "jogar na tv"` e `switchmonitor estado`, com código de saída 0/1/2 (docs/arquitetura.md). O `switchmonitor.exe` é compilado de `agent/cli` junto com o launcher; ligue-o ao Path com `--install-command`.

### Desligar e ligar o PC (v0.7.0)

- **Desligar:** menu da bandeja → "Desligar o PC…", tecla de desligar (dois toques em até 3 s), `switchmonitor desligar` ou o app. Todos passam por `POST /power/shutdown`: aplica a regra "Ao desligar o PC" (monitores ligados no Windows vão para o Mac), grava no histórico (`desligar`) e chama `shutdown /s /f /t 5`. Pedidos repetidos em 30 s são ignorados.
- **Desligar por fora** (menu Iniciar etc.): o launcher escuta `SessionEnding` e aplica a regra em até 2 s, exceto em reinício (evento 1074) ou quando o próprio agente pediu. Detalhes e limite em docs/arquitetura.md.
- **Ligar:** Wake-on-LAN; configuração única em [docs/ligar-o-pc.md](../../docs/ligar-o-pc.md).
- **Nunca chame `/power/shutdown` nem `shutdown.exe` em testes** sem o usuário pedir naquele momento.

### Modos de linha de comando

| Argumento | O que faz |
|---|---|
| (nenhum) | bandeja + agente + Expo |
| `--console` | só o agente, com log no terminal (desenvolvimento) |
| `--print-pairing` | imprime os dois links de pareamento e sai |
| `--create-shortcut` | cria o atalho "SwitchMonitor" na Área de Trabalho (ícone salvo em `%USERPROFILE%\.switchmonitor\SwitchMonitor.ico`) e sai |
| `--install-command` | põe a pasta do exe no Path do usuário (`HKCU\Environment`) para o comando `switchmonitor` funcionar em qualquer terminal novo, e sai. Rode no Terminal do usuário, não num shell do Claude (o HKCU é virtualizado lá). Se o Path do usuário não for um valor de texto, não muda nada e sai com erro |

Só uma instância roda por vez (mutex `Local\SwitchMonitor.Agent`). Ao fechar o launcher, o Expo é encerrado junto (Job Object), mesmo se o processo for morto.

### Servidor do Expo

O launcher procura a pasta `app/` subindo a partir do executável (ou usa `appDir` da config) e roda `npx expo start --port 8081`. Se a porta 8081 já estiver em uso, ele reaproveita o servidor existente. Precisa de Node.js instalado e `npm install` feito em `app/`. Para desligar: `"startExpo": false` no `agent.json`.

O QR code leva `exp://<hostname>.local:8081` (mDNS) em vez do IP, para o Expo Go reabrir o app mesmo depois de o roteador trocar o IP do PC. Numa rede em que `.local` não funcione, `"expoUseHostname": false` no `agent.json` volta ao IP.

Com `"expoHost": "<nome-do-mac>.local"` no `agent.json`, o app vem do Mac e abre com o PC desligado: o QR aponta para lá e o launcher não sobe o Expo aqui. Ver [agent/mac-expo](../mac-expo/README.md).

### IP do PC mudou

O agente continua no ar (escuta em todas as interfaces). O launcher atualiza a dica do ícone e avisa num balão; o app no iPhone reencontra o PC sozinho (`<hostname>.local` ou varredura da sub-rede, docs/arquitetura.md). Para evitar a troca, reserve o IP do PC no DHCP do roteador.

## Gerar o programa para baixar

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\gerar-programa.ps1
```

Sai `dist\SwitchMonitor.exe`: um arquivo só, com o .NET dentro, que abre em qualquer Windows 11 de 64 bits. É ele que vai nas versões publicadas (Releases) do GitHub, com esse nome, porque a ajuda do app o cita.

Fora do repositório não há app para servir: o launcher não sobe o Expo, e a janela **Parear celular** mostra um QR code que só o app lê. O início automático guarda o caminho do arquivo; se ele mudar de pasta, abra-o de novo, desligue e ligue **Iniciar com o Windows**.

## Liberar no firewall

Na primeira execução o Windows pergunta se libera o acesso do `SwitchMonitor.Agent` e do `Node.js`: permita. Se preferir criar a regra à mão (PowerShell como administrador):

```powershell
New-NetFirewallRule -DisplayName "SwitchMonitor Agent" -Direction Inbound -Protocol TCP -LocalPort 7480 -Profile Private -Action Allow
```

O agente precisa rodar **na sessão do usuário** (não como serviço), porque a API de monitores só enxerga a área de trabalho logada. Por isso o início automático é pelo `Run` do usuário.

## Testes

Testes de unidade (xUnit) da lógica que decide: cadastro, migração, ordem dos passos, escolha do som, modo ativo e o executor de modos, com o hardware simulado.

```powershell
dotnet test agent/tests/SwitchMonitor.Agent.Tests
```

## Testar sem o app

```powershell
Invoke-RestMethod http://localhost:7480/health
```

```powershell
$t = (Get-Content "$env:USERPROFILE\.switchmonitor\agent.json" | ConvertFrom-Json).token; (Invoke-WebRequest http://localhost:7480/monitors -Headers @{ "X-Switch-Token" = $t } -UseBasicParsing).Content
```
