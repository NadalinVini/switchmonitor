# SwitchMonitor

Esse projeto foi pensado para quem quer fazer switch de monitores sem precisar de uma peça física.

Troca a entrada dos monitores entre dois computadores **sem KVM físico**, usando **DDC/CI** (o canal de controle que já existe no cabo de vídeo). Um app de iPhone manda o pedido pela rede local para um agente no computador, e o agente troca a entrada do monitor (VCP `0x60`).

```
iPhone (app Expo) ──HTTP na LAN──► agente no PC (Windows/.NET) ──DDC/CI pela DisplayPort──► monitores
```

Setup de referência: PC Windows ligado aos monitores por DisplayPort, Mac mini M4 ligado por HDMI, monitores Dell P2419H e Alienware AW2518HF.

## Status

- ✅ Troca DP ⇄ HDMI do AW2518HF pelo PC, nos dois sentidos, inclusive com a DisplayPort fora da tela.
- ✅ Agente Windows com API HTTP e token, dentro de um launcher de bandeja que inicia com o Windows.
- ✅ Modos guardados e aplicados pelo PC (v0.5.0).
- ✅ App (Expo) com botão de troca, testado no iPhone (Expo Go).
- ✅ Pareamento por QR code, sem digitar IP nem token (testado na versão web).
- ⏳ Pareamento por QR no iPhone, P2419H, launcher do Mac (m1ddc).

Detalhes e evidências em [docs/descobertas.md](docs/descobertas.md).

## Como usar

1. **Launcher no PC** (.NET 10): fica na bandeja, roda o agente e mostra um QR code de pareamento — veja [agent/windows/README.md](agent/windows/README.md).
2. **App** (Node.js + Expo Go no iPhone): `cd app; npm install` uma vez; o launcher sobe o Expo e o QR code abre o app já pareado — veja [app/README.md](app/README.md).
3. **Teste manual de DDC** sem app: `powershell -ExecutionPolicy Bypass -File .\scripts\ddc-probe.ps1`.

Ative a opção **DDC/CI** no menu do monitor. Nem todo monitor aceita troca de entrada por DDC; a pesquisa de viabilidade está em [reports/](reports/Troca%20de%20entrada%20de%20monitores%20via%20DDC.md).

## Documentação

- [docs/tutorial](docs/tutorial/README.md): tutorial guiado do app, para quem vai usar (abra o `index.html` no navegador).
- [docs/arquitetura.md](docs/arquitetura.md): decisões e API do agente.
- [docs/descobertas.md](docs/descobertas.md): testes no hardware real.
- [CLAUDE.md](CLAUDE.md): contexto para sessões do Claude Code.
