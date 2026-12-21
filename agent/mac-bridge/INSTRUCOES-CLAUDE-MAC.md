# Instalar a ponte do SwitchMonitor neste Mac (instruções para o Claude)

Você está num **Mac mini M4** (Apple Silicon). O usuário quer instalar aqui a **ponte do SwitchMonitor**, um serviço pequeno que manda o pacote de Wake-on-LAN para ligar o PC Windows da mesma rede. O app do iPhone pede à ponte, pela rede local, e a ponte acorda o PC.

## O que o usuário traz

O arquivo `ponte-mac.zip`, compilado no PC Windows, com:
- `switchmonitor-ponte`: o executável (macOS arm64, .NET autocontido, cerca de 110 MB, ainda sem assinatura);
- `instalar.sh` e `desinstalar.sh`;
- `README.md`.

Se você não souber onde ele está, pergunte ao usuário (normalmente em `~/Downloads`, vindo por AirDrop).

## Passos

1. Descompacte numa pasta própria:
   ```bash
   mkdir -p ~/ponte-mac && cd ~/ponte-mac && unzip -o ~/Downloads/ponte-mac.zip
   ```
2. Leia `instalar.sh` antes de rodar e diga ao usuário, em poucas linhas, o que ele faz. Ele:
   - copia o binário para `~/.switchmonitor-ponte/`;
   - tira a quarentena (`xattr -dr com.apple.quarantine`) e assina sem certificado (`codesign --force -s -`), necessário porque o binário veio de outro computador;
   - cria o LaunchAgent `~/Library/LaunchAgents/br.switchmonitor.ponte.plist`, para iniciar sozinho com o Mac e se manter rodando;
   - grava a configuração em `~/.switchmonitor/ponte.json` (porta 7482 e um token novo) e o log em `~/.switchmonitor/ponte.log`.
3. Rode o instalador:
   ```bash
   bash instalar.sh
   ```
   Se o macOS perguntar sobre **Rede Local**, peça ao usuário para **Permitir**. Sem isso, os pacotes não saem para a rede. Se a janela não aparecer e o teste do passo 5 falhar, confira em Ajustes do Sistema → Privacidade e Segurança → Rede Local.
4. Confira se está rodando:
   ```bash
   launchctl print gui/$(id -u)/br.switchmonitor.ponte | head -20
   curl -s http://localhost:7482/health
   tail -20 ~/.switchmonitor/ponte.log
   ```
   O `/health` deve responder com `"name":"ponte-mac"` e `"version":"0.1.0"`.
5. Teste pela rede, do jeito que o iPhone vai chamar:
   ```bash
   curl -s http://$(scutil --get LocalHostName).local:7482/health
   ```

## O que entregar ao usuário

O instalador imprime no final:
- o **endereço**: `<nome-do-mac>.local:7482`. Informe também o IP do Mac (`ipconfig getifaddr en0`, ou `en1` no Wi-Fi), como alternativa caso o `.local` não funcione no iPhone;
- o **token**.

Mostre os dois ao usuário. Ele vai colar no iPhone, em SwitchMonitor → Configurações → Atalhos → **Ponte no Mac**, e tocar em "Testar a ponte". O token é dele, então pode mostrar; não o grave em nenhum outro arquivo.

## Regras

- **Não** chame `POST /wol` para testar sem o usuário pedir: ele liga o PC.
- Não instale outras ferramentas (Homebrew, .NET etc.): o binário já traz tudo.
- Se `codesign` ou o LaunchAgent falharem, mostre o erro exato ao usuário e o conteúdo de `~/.switchmonitor/ponte.log`.
- Para remover: `bash desinstalar.sh` (com `--tudo` apaga também a configuração e o log).
- Responda em português do Brasil.

## Depois (com o usuário)

1. Com o PC **ligado**, ele abre o app no iPhone uma vez: o app guarda o MAC do PC.
2. Ele desliga o PC pelo app.
3. Ele toca em **"Ligar o PC"**: o app chama `POST /wol` aqui, e o PC deve ligar em até 3 min.
4. Se o PC não ligar, olhe `~/.switchmonitor/ponte.log` para ver se o pacote saiu. Se saiu e o PC não acordou, a causa costuma estar no PC: o "Power On By PCI-E" na BIOS, ou a Inicialização Rápida do Windows.
