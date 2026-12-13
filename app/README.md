# App SwitchMonitor (iPhone, Expo SDK 58)

App que cadastra os computadores e troca os monitores entre eles com um toque. Ele não fala DDC: pede a troca ao agente de cada computador pela rede local (API em [docs/arquitetura.md](../docs/arquitetura.md)).

## Rodar no iPhone (Expo Go)

1. Instale o **Expo Go** pela App Store. Desde o Expo Go 57, **a mesma conta Expo precisa estar logada no PC (`npx expo login`) e no Expo Go** (ícone de conta no canto superior direito); sem isso aparece "You need to be signed in to Expo Go and Expo CLI" ([docs](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/)).
2. No PC, com o agente rodando (`dotnet run --project agent/windows`):
   ```powershell
   cd app; npx expo start
   ```
3. Escaneie o QR code do terminal com a câmera do iPhone, ou no Expo Go use "Enter URL manually" com `exp://<ip-do-pc>:8081`. O iPhone e o PC precisam estar na mesma rede.
4. Na primeira vez, o iOS pergunta sobre **acesso à rede local**: permita.
5. Aba **Computadores** → PC → cole o token que o agente mostra no console → Testar conexão → Salvar.
6. Aba **Monitores** → Buscar monitores. Confira os códigos sugeridos (PC = DP 1, Mac = HDMI 1).
7. Aba **Trocar** → toque no computador.

## Testar no Windows (versão web)

```powershell
.\scripts\app-web.cmd
```

Abre em `http://localhost:8081`. Use o modo de dispositivo do navegador em tamanho de iPhone.

## Estrutura

| Arquivo | Papel |
|---|---|
| `App.tsx` | Abas (Trocar, Computadores, Monitores) |
| `src/store.tsx` | Estado, persistência, descoberta de monitores e lógica de troca |
| `src/api.ts` | Cliente HTTP do agente (token no header `X-Switch-Token`) |
| `src/storage.ts` | AsyncStorage + cadastro padrão (PC e Mac mini M4) |
| `src/inputs.ts` | Nomes dos códigos MCCS (0x0F = DP 1, 0x11 = HDMI 1...) |
| `src/screens/*` | Telas |

## Lógica da troca

Para cada monitor cadastrado, o app pega o código de entrada do computador escolhido e pede a troca ao **primeiro agente que enxerga aquele monitor**, na ordem da lista de computadores. Se um falhar, tenta o próximo. O resultado aparece em "Última troca".

## Build standalone (sem Expo Go)

Exige o Mac mini M4 com Xcode (`npx expo run:ios --device`) ou EAS Build com conta Apple Developer. Com Apple ID gratuito, o app instalado expira em 7 dias.
