# App servido pelo Mac

O Expo Go baixa o app de um servidor do Expo. Com esse servidor no PC, o app não abre com o PC desligado, justo quando se precisa do "Ligar o PC". Aqui ele roda no Mac, sempre ligado, ao lado da [ponte](../mac-bridge/README.md), como LaunchAgent `br.switchmonitor.expo` (porta 8081).

O app só abre com o Mac ligado, com o usuário logado e na mesma rede do iPhone.

## 1. No Mac

Precisa do repositório (fora de Documentos, Mesa e Downloads: o macOS bloqueia serviços nessas pastas) e do Node.js 22.13+, 24.3+ ou 26+. Na raiz do repositório:

```bash
git pull
cd app && npm ci && npx expo login && cd ..
bash agent/mac-expo/instalar.sh
```

O `expo login` é só na primeira vez, com a **mesma conta** do Expo Go no iPhone. No fim, o script mostra o endereço do Mac (`<nome-do-mac>.local`). Se o macOS perguntar se o `node` pode aceitar conexões de rede, permita.

## 2. No PC

1. Recompile o launcher, se ele ainda não conhece o `expoHost` (com ele fechado): `dotnet build agent/windows`.
2. Com o launcher **fechado**, acrescente em `%USERPROFILE%\.switchmonitor\agent.json`: `"expoHost": "<nome-do-mac>.local"`.
3. Abra o launcher. A janela de pareamento mostra "app servido por <nome-do-mac>.local:8081", e o PC não sobe mais o Expo.

## 3. No iPhone (uma vez, com o PC ligado)

1. Aponte a câmera para o QR code do PC: o Expo Go abre o app a partir do Mac e pede para confirmar o pareamento com o PC.
2. Preencha de novo **Ajustes → Ponte no Mac**. O Expo Go separa os dados do app por servidor, então os do endereço antigo não vêm junto. O cadastro de monitores e modos não se perde, porque fica no PC.
3. Daí em diante, no Expo Go, abra o projeto do endereço do **Mac**. O do PC, se ainda aparecer, não abre mais.

## Atualizar o app

O Mac serve a versão que está no repositório **dele**. Depois de enviar uma versão nova pelo PC (`git push`), rode no Mac:

```bash
bash agent/mac-expo/instalar.sh --atualizar
```

## Problemas

- Log: `~/.switchmonitor/expo.log`. Estado: `launchctl print gui/$(id -u)/br.switchmonitor.expo`.
- Testar pela rede: abrir `http://<nome-do-mac>.local:8081/status` no Safari do iPhone deve mostrar `packager-status:running`.
- Trocou a versão do Node ou moveu o repositório: rode o `instalar.sh` de novo (o serviço guarda os caminhos).
- Voltar ao PC: `bash agent/mac-expo/desinstalar.sh` e apagar o `expoHost` do `agent.json`.
