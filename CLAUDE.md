# SwitchMonitor

Troca a entrada de vídeo dos monitores entre um **PC Windows** e um **Mac** usando **DDC/CI** (VCP 0x60), sem KVM físico. Quem comanda é um **app de iPhone** (Expo/React Native) que fala, pela rede local, com um **agente** no PC.

Leia antes de mexer:
- [README.md](README.md): o que o projeto faz e como instalar.
- [docs/arquitetura.md](docs/arquitetura.md): componentes, decisões e a API HTTP do agente (contrato entre app e agente).
- [docs/compatibilidade.md](docs/compatibilidade.md): códigos de entrada, como testar um monitor e o que já se aprendeu. **Acrescente ali as lições gerais de cada teste novo.**
- [docs/ligar-o-pc.md](docs/ligar-o-pc.md): configuração única (BIOS, login automático) para ligar por Wake-on-LAN e desligar o PC, e os riscos aceitos.

## Estrutura

```
agent/windows/   agente .NET (Dxva2 + API HTTP) que roda no PC
agent/cli/       comando `switchmonitor` (switchmonitor.exe): modos/modo/estado pelo terminal, falando com o agente
app/             app Expo (iPhone): abas Telas (modos, ligar e desligar o PC) e Ajustes (monitores, modos, TV, energia, ponte no Mac, atalhos, computadores, histórico), com React Navigation e tema claro/escuro
devices/caixa-sala/   caixa da sala (ESP32, PlatformIO): 3 botões que ligam o PC por WoL e aplicam modos ou desligam
agent/mac-bridge/     ponte no Mac (.NET, osx-arm64, LaunchAgent): recebe POST /wol do app e manda o Wake-on-LAN para o PC
agent/mac-expo/       servidor do Expo no Mac (LaunchAgent): o Expo Go abre o app com o PC desligado (`expoHost` no agent.json do PC)
agent/mac-erros/      servidor de erros no Mac (Bugsink, LaunchAgent, porta 7483): recebe os relatórios de erro do app na rede de casa
scripts/         ddc-probe.ps1: lê/grava VCP 0x60 direto, para testes manuais; gerar-programa.ps1: gera o programa do PC para baixar; imagens-readme.py: gera docs/imagens; imagens-ajuda.mjs: tira do app as imagens das perguntas frequentes
.claude/skills/   skills de design para mexer no app (apple-design e appllama-app-design-skill), de tutorial (make-tour, para o tutorial dentro do app; guidetour, para a página HTML), de clareza (cognitive-walkthrough, para telas e tarefas; ux-writing, para textos) e de segurança (security-audit, da Cloudflare); MIT, origem em skills-lock.json
docs/            arquitetura, compatibilidade, guias e imagens do README
docs/tutorial/   tutorial guiado do app (réplica das telas); `index.html` é gerado, ver docs/tutorial/README.md
```

## Comandos

- Testar DDC à mão no PC: `powershell -ExecutionPolicy Bypass -File .\scripts\ddc-probe.ps1` (só leitura); `-Index 0 -SetInput 0x11` grava.
- Launcher do PC (bandeja + agente na porta 7480 + QR de pareamento + servidor do Expo): `dotnet build agent/windows` e rode `agent\windows\bin\Debug\net10.0-windows\SwitchMonitor.Agent.exe`. Config e token em `%USERPROFILE%\.switchmonitor\agent.json`; logs `agent.log`/`expo.log` na mesma pasta. `--console` = só o agente no terminal; `--print-pairing` = imprime os links de pareamento; `--create-shortcut` = cria o atalho "SwitchMonitor" na Área de Trabalho, com o ícone do app salvo em `%USERPROFILE%\.switchmonitor\SwitchMonitor.ico` (rode de novo se o exe mudar de lugar). Rode no Terminal do usuário (`run_in_terminal`), não num shell do Claude: o app desktop do Claude virtualiza `%APPDATA%`/`%LOCALAPPDATA%` e o HKCU (o início automático grava em `HKCU\...\Run`). Antes de recompilar, feche o launcher (o exe fica travado); matar o processo também encerra o Expo filho (Job Object).
- Programa do PC para baixar: `powershell -ExecutionPolicy Bypass -File .\scripts\gerar-programa.ps1` gera `dist\SwitchMonitor.exe` (um arquivo só, com o .NET dentro; funciona com o launcher aberto) e o SHA-256. O app manda a pessoa para `releases/latest` do GitHub (`app/src/baixar.ts`): publique o arquivo com esse mesmo nome. Fora do repositório o programa não sobe o Expo, e o QR code só é lido pelo app.
- Comando `switchmonitor modos | modo <id ou nome> | estado` (código de saída 0 = certo, 1 = o modo falhou, 2 = agente fora do ar, recusa ou resposta inesperada). Para ele valer em qualquer terminal, rode **no Terminal do usuário** (`run_in_terminal`) `SwitchMonitor.Agent.exe --install-command`: ele põe a pasta do exe no Path do usuário (`HKCU\Environment`), e por isso não funciona num shell do Claude (o HKCU é virtualizado). Depois abra um terminal novo. Teclas de atalho dos modos são registradas pelo launcher (bandeja); nos testes automatizados, nunca chame `RegisterHotKey`.
- Testes do agente: `dotnet test agent/tests/SwitchMonitor.Agent.Tests` (xUnit), a partir da raiz do repositório. Com o launcher aberto o exe fica travado: acrescente `--artifacts-path <pasta temporária>`.
- Testes da caixa da sala: `pio test -e native` em `devices/caixa-sala` (só a lógica pura, com falsos). Precisa do PlatformIO; a configuração da caixa fica em `devices/caixa-sala/include/config.h`, fora do git (copie de `config.example.h`).
- Ponte no Mac: gere no PC com `dotnet publish agent/mac-bridge -c Release -r osx-arm64 --self-contained -p:PublishSingleFile=true`, leve o binário e `agent/mac-bridge/instalar.sh` para o Mac e rode `bash instalar.sh` (detalhes em agent/mac-bridge/README.md). Testes: `dotnet test agent/tests/SwitchMonitor.MacBridge.Tests` (só a parte pura; nunca mande WoL de verdade em teste).
- App servido pelo Mac: no Mac, `bash agent/mac-expo/instalar.sh` (e `--atualizar` depois de cada `git push` de versão nova do app: o Mac serve o repositório dele). No PC, `"expoHost": "<nome-do-mac>.local"` no `agent.json` faz o QR apontar para o Mac e o launcher não subir o Expo. Detalhes em agent/mac-expo/README.md.
- Servidor de erros: no Mac, `bash agent/mac-erros/instalar.sh` (grava o DSN em `app/.env.local`) e depois `bash agent/mac-expo/instalar.sh`. O Bugsink não roda no Windows. Detalhes em agent/mac-erros/README.md.
- Arquivos do agente ao lado do `agent.json` (em `%USERPROFILE%\.switchmonitor\`, ou na pasta do arquivo de `SWITCHMONITOR_CONFIG`): `setup.json` (o cadastro de computadores, monitores e modos, com a cópia anterior `setup.json.bak`), `tv.json` e `tvs.json` (a primeira TV LG e as outras, com a chave de acesso de cada uma: nunca copie para código, log ou commit), `history.json` (as 50 aplicações de modo mais recentes) e `importado-do-celular.json` (cópia do que o celular mandou na migração única da primeira conexão). Para voltar o PC a "sem cadastro": com o launcher fechado, apague `setup.json`, `setup.json.bak` e `setup.json.tmp`.
- Agente de teste, sem mexer no launcher real: `SWITCHMONITOR_CONFIG` guarda o **caminho completo de um arquivo `agent.json`**, e a pasta dele recebe `setup.json`, `history.json` e `agent.log`. Use por exemplo `$HOME\.switchmonitor-teste\agent.json` com `"port": 7481` e `"startExpo": false`, e rode `SwitchMonitor.Agent.exe --console`. Há uma instância por arquivo de config, então ele roda ao lado do launcher na 7480. É só para testes: não deixe rodando e apague a pasta depois.
- Autenticação: o app nunca manda o token pela rede (docs/arquitetura.md, "Autenticação"). O contrato é testado dos dois lados com `agent/tests/autenticacao.json`: mudou a conta, mude os três.
- Pareamento: o app nunca pede IP/token; tudo vem do QR code (formato em docs/arquitetura.md). Na web, teste abrindo `http://localhost:8081/pair?...`.
- Build do agente: o repositório é **SHA-256**, por isso o SourceLink está desligado no `.csproj` (ele só aceita hashes SHA-1).
- App: `cd app; npx expo start` (iPhone: Expo Go na mesma rede). Versão web para testar aqui: `scripts\app-web.cmd` (porta 8081; também é a config `app-web` em `.claude/launch.json` para o navegador embutido, em tamanho de iPhone). Detalhes em [app/README.md](app/README.md).
- Antes de concluir mudanças no app: `cd app; npm test; npx tsc --noEmit` (os testes rodam no Node, com agentes falsos em `127.0.0.x`). Use `npx expo install` para dependências (ver `app/AGENTS.md`); o plugin oficial do Expo para o Claude está habilitado em `app/.claude/settings.json`.
- Aba Telas: cabe numa tela só. Mudou a altura de algo nela, mude `MEDIDAS`/`alturaDoModo` em `app/src/painel.ts`. Um Modal por vez no iPhone: conteúdo novo entra na `Folha` da aba, não num Modal à parte.
- Tutorial dentro do app: mudou a aba Telas, confira `app/src/tutorial/textos.ts` e os `<Alvo>`. A skill make-tour foi escrita para web: adapte-a ao React Native (ver "Tutorial" em app/README.md) e ignore o fluxo de entrega dela (issue, PR). Dependência nova no app exige `npm install` no Mac que serve o app (`agent/mac-expo/instalar.sh --atualizar`).
- Ajuda do app: opção nova em Ajustes ou no editor de modo exige uma pergunta em `app/src/ajuda/perguntas.ts` (o `npm test` cobra). Mudou uma tela, rode `node scripts/imagens-ajuda.mjs` (precisa do Chrome; usa a demonstração, só com nomes de exemplo).
- Demonstração: `app/src/demo/pc.ts` imita as rotas do agente. Rota ou campo novo no agente entra lá também. Nada dela pode usar a rede (`app/tests/demo.test.ts` proíbe `fetch`).
- Suporte e erros: `app/src/suporte`. Nenhum dado da pessoa sai: dado novo no cadastro ou no `/status` entra em `segredosDe` (limpar.ts). E-mail e DSN ficam em `app/.env.local`, fora do git: nunca os ponha em arquivo versionado.
- Antes de publicar na App Store: pendências em docs/antes-de-publicar.md e nos `TODO(publicar)` do código.
- Página HTML do tutorial: mudou uma tela ou um texto do app, atualize `docs/tutorial/pagina.html` e `roteiro.json` e rode `python -I .claude/skills/guidetour/scripts/montar.py docs/tutorial/pagina.html docs/tutorial/roteiro.json -o docs/tutorial/index.html`. Depois refaça as imagens do README: `python scripts/imagens-readme.py` (precisa do Pillow e do Chrome).
- Se `node`/`dotnet`/`python` não forem achados no shell do Windows, recarregue o PATH (`$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`).

## Regras do projeto

- Nunca decida a lógica por "ler a entrada atual e alternar": envie códigos explícitos por monitor. Em alguns monitores a leitura de 0x60 volta em 2 bytes (0x0F0F); use o byte baixo.
- Trocar a entrada de um monitor, ou aplicar um modo (`POST /modes/{chave}/apply`, ou o antigo `POST /mode`), tira a tela do usuário: só faça isso em teste com autorização dele.
- O mesmo vale para a TV: ligar, desligar ou trocar a entrada dela (`POST /tv/power`, modo com `tv`, "Ligar agora" no app) só com autorização. Testes usam falsos (`ITvLink`, `IWakeOnLan`).
- O PC é o executor das trocas. Um agente no Mac seria secundário e ainda não existe.
- **Nunca** chame `POST /power/shutdown`, `switchmonitor desligar` ou `shutdown.exe` em testes ou agentes (nem na porta 7480, nem no launcher real) sem o usuário pedir naquele momento: o PC desliga e a sessão cai. Testes usam fakes (`IShutdown`).
- **Nunca registre dados do ambiente de quem usa** (número de série, MAC, IP, nome do computador ou da conta, modelos dos aparelhos, tokens) em código, testes, docs, imagens ou commits. Use os exemplos do projeto: `Monitor1`, `SERIE-MONITOR-1`, `AA:BB:CC:DD:EE:FF`, `192.168.1.10`, `meu-pc.local`.
- Documentação e textos do app em português do Brasil.
