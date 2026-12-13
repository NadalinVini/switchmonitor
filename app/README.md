# App SwitchMonitor (iPhone, Expo SDK 58)

App que troca os monitores entre os computadores com um toque. Ele não fala DDC: pede a troca ao agente de cada computador pela rede local (API e formato do QR code em [docs/arquitetura.md](../docs/arquitetura.md)). A configuração é por **QR code**: ninguém digita IP nem token.

## Rodar no iPhone (Expo Go)

1. Instale o **Expo Go** pela App Store. Desde o Expo Go 57, **a mesma conta Expo precisa estar logada no PC (`npx expo login`) e no Expo Go** (ícone de conta no canto superior direito); sem isso aparece "You need to be signed in to Expo Go and Expo CLI" ([docs](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/)).
2. No PC, abra o launcher (`agent/windows`, ver [README](../agent/windows/README.md)). Ele sobe o agente e o servidor do Expo e mostra a janela **Parear celular**.
3. Aponte a **câmera do iPhone** para o QR code. O Expo Go abre o app e já pareia o PC (cria também o "Mac" como destino e descobre os monitores). O iPhone e o PC precisam estar no mesmo Wi-Fi.
4. Na primeira vez, o iOS pergunta sobre **acesso à rede local**: permita.
5. Aba **Trocar** → toque no computador.

Para parear outro computador ou de novo (ex.: depois de "Gerar novo token"): aba **Computadores** → **Escanear QR code do computador** → o mesmo QR code da janela do launcher.

## Abas

| Aba | O que tem |
|---|---|
| Trocar | um botão por computador e o estado de cada monitor; só mostra aviso se uma troca falhar |
| Computadores | escanear QR code, computadores pareados (status, renomear, remover) e destinos sem launcher (+ Mac / + Windows) |
| Configurações | **Monitores** (entrada de cada monitor por computador), **Histórico** (últimas 50 trocas, com o resultado por monitor) e **Avançado** (restaurar o app) |

## Testar no Windows (versão web)

```powershell
.\scripts\app-web.cmd
```

Abre em `http://localhost:8081`. Use o modo de dispositivo do navegador em tamanho de iPhone. Sem câmera na web, pareie abrindo `http://localhost:8081/pair?...` com os parâmetros que `SwitchMonitor.Agent.exe --print-pairing` imprime.

## Estrutura

| Arquivo | Papel |
|---|---|
| `App.tsx` | Abas, scanner e deep link de pareamento |
| `src/store.tsx` | Estado, persistência, pareamento, descoberta de monitores, troca e histórico |
| `src/pairing.ts` | Lê os links de pareamento (`switchmonitor://pair?...`, `exp://.../--/pair?...`) |
| `src/components/QrScanner.tsx` | Câmera (expo-camera) que lê o QR code do launcher |
| `src/api.ts` | Cliente HTTP do agente (token no header `X-Switch-Token`) |
| `src/storage.ts` | AsyncStorage; cadastro inicial vazio |
| `src/inputs.ts` | Nomes dos códigos MCCS (0x0F = DP 1, 0x11 = HDMI 1...) |
| `src/screens/*` | Telas |

## Lógica da troca

Para cada monitor cadastrado, o app pega o código de entrada do computador escolhido e pede a troca ao **primeiro agente que enxerga aquele monitor**, na ordem da lista de computadores. Se um falhar, tenta o próximo. Cada troca vai para Configurações → Histórico.

## Build standalone (sem Expo Go)

Exige o Mac mini M4 com Xcode (`npx expo run:ios --device`) ou EAS Build com conta Apple Developer. Com Apple ID gratuito, o app instalado expira em 7 dias.
