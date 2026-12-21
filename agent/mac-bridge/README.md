# Ponte no Mac

O app do iPhone roda no Expo Go, que não manda pacotes UDP, então ele não consegue mandar o Wake-on-LAN
que liga o PC. A ponte é um serviço pequeno que fica rodando no Mac mini (sempre ligado, na mesma rede):
o app pede `POST /wol` e a ponte manda o pacote mágico para o PC. Assim não precisa de app extra no iPhone.

## Gerar no PC

Na raiz do repositório:

```powershell
dotnet publish agent/mac-bridge -c Release -r osx-arm64 --self-contained -p:PublishSingleFile=true
```

Sai um arquivo só (cerca de 110 MB, já com o .NET dentro):
`agent\mac-bridge\bin\Release\net10.0\osx-arm64\publish\switchmonitor-ponte`.

## Levar para o Mac

Copie para uma mesma pasta no Mac (AirDrop, pen drive ou pasta compartilhada):

- `switchmonitor-ponte` (o binário gerado acima)
- `agent/mac-bridge/instalar.sh` e `agent/mac-bridge/desinstalar.sh`

## Instalar

No Terminal do Mac, na pasta onde ficaram os arquivos:

```bash
bash instalar.sh
```

O script copia o binário para `~/.switchmonitor-ponte/`, tira a quarentena (`xattr`), assina ad hoc
(`codesign -s -`, porque o binário gerado no Windows vem sem assinatura), cria o LaunchAgent
`~/Library/LaunchAgents/br.switchmonitor.ponte.plist` (inicia no login e reinicia se cair) e mostra o
**endereço** (`<nome-do-mac>.local:7482`) e o **token**. Copie os dois para o app:
Configurações > Atalhos > Ponte no Mac, e toque em "Testar a ponte".

O macOS pode perguntar se a ponte pode acessar a **Rede Local**: permita. Sem isso o pacote não sai
(Ajustes do Sistema > Privacidade e Segurança > Rede Local).

Para atualizar, gere de novo, copie e rode `bash instalar.sh` outra vez (o token é mantido).
Para remover: `bash desinstalar.sh` (ou `bash desinstalar.sh --tudo` para apagar também a configuração).

## Configuração

`~/.switchmonitor/ponte.json`, criado na primeira execução:

```json
{ "port": 7482, "token": "<aleatório>", "pcMac": "AA:BB:CC:DD:EE:FF" }
```

`pcMac` é o último MAC usado; vale quando o app não manda nenhum. Log: `~/.switchmonitor/ponte.log`
(o token nunca vai para o log).

## Testar com curl

```bash
curl http://<nome-do-mac>.local:7482/health
curl -X POST http://<nome-do-mac>.local:7482/wol \
  -H "X-Switch-Token: <token>" -H "Content-Type: application/json" \
  -d '{"mac":"AA:BB:CC:DD:EE:FF"}'
```

O segundo comando **liga o PC** de verdade (se ele estiver desligado e com o Wake-on-LAN configurado,
ver docs/ligar-o-pc.md). A API completa está em docs/arquitetura.md.
