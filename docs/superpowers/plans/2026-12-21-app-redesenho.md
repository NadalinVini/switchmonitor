# Redesenho do app no padrão do iPhone — plano

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** trocar a navegação feita à mão por abas e pilha nativas, e refazer as telas com um sistema visual de iPhone (claro/escuro, fonte do sistema, listas agrupadas, toque com mola e vibração), sem mudar a lógica.

**Arquitetura:** `App.tsx` passa a montar `NavigationContainer` → abas (`Telas`, `Ajustes`), cada aba com uma pilha nativa. `ui.tsx` vira o sistema visual (tema por `useColorScheme`, componentes de lista, botões, mola, vibração). As telas reaproveitam os hooks de `store.tsx` sem alterá-los.

**Tecnologia:** Expo SDK do projeto (Expo Go), `@react-navigation/native`, `@react-navigation/native-stack`, `@react-navigation/bottom-tabs`, `react-native-screens`, `expo-haptics`, `expo-blur`, `@expo/vector-icons` (já instalado).

**Spec:** [docs/superpowers/specs/2026-12-21-app-redesenho-design.md](../specs/2026-12-21-app-redesenho-design.md). Skill de referência: `.agents/skills/apple-design/SKILL.md` (princípios para web; aplicar o equivalente em React Native).

## Restrições globais

- Textos em português do Brasil; textos de regra (confirmações, avisos de desligar e ligar) mantidos como estão.
- Dependências **só** com `cd app; npx expo install <pacotes>` e só as listadas acima.
- **Não alterar** `store.tsx`, `api.ts`, `macBridge.ts`, `pairing.ts`, `discovery.ts`, `storage.ts`, `modes.ts`, `setupEdits.ts`, `shortcuts.ts`, `wakeShortcut.ts`, `types.ts` (exceto se um tipo de navegação precisar de arquivo novo).
- Nenhuma cor fixa nas telas: tudo vem de `useTheme()`.
- Área de toque mínima de 44 pt; `allowFontScaling` ligado.
- Molas sem pulinho (`Animated.spring` com `bounciness: 0` ou `damping` crítico, `useNativeDriver: true`); com "Reduzir movimento" (`AccessibilityInfo.isReduceMotionEnabled`), sem escala, só opacidade.
- Pareamento por link (`useURL` + `parsePairingLink`) e o leitor de QR continuam funcionando de qualquer tela.
- **Nunca** aplicar modo, desligar, mandar WoL ou chamar a porta 7480 ou a ponte em verificação; no navegador, só olhar e navegar.
- `cd app; npx tsc --noEmit` limpo ao fim de cada tarefa. Versão final do app: `0.8.0`.

## Pontos de atenção da revisão

1. Nenhum computador pareado: a aba Telas mostra o estado vazio com "Parear com o PC", e os Ajustes continuam acessíveis.
2. PC sem resposta e Mac pareado: "Ligar o PC" aparece, os modos do PC somem com a frase do spec, os do Mac continuam.
3. Texto grande do iPhone (Acessibilidade): botões dos modos quebram linha sem cortar e a grade vira uma coluna se não couber.
4. Modo claro: nenhum texto branco sobre fundo claro (tudo pelo tema).
5. Link de pareamento aberto com o app em qualquer aba: pareia e mostra o aviso no topo.

---

### Tarefa 1: sistema visual

**Arquivos:** `app/src/ui.tsx` (reescrito), `app/src/theme.ts` (novo), `app/src/feedback.ts` (novo).

**Interfaces:**
- `theme.ts`: `type Theme = { dark: boolean; colors: { groupedBg; cellBg; label; secondary; tertiary; separator; tint; green; orange; red; fill }; type: { largeTitle; title; headline; body; callout; footnote; caption } }`; `export function useTheme(): Theme` (por `useColorScheme`), valores próximos aos do iOS.
- `feedback.ts`: `tapLight()`, `success()`, `error()`, `warning()` (expo-haptics; sem efeito na web); `useReduceMotion(): boolean`.
- `ui.tsx` exporta: `Screen` (ScrollView com `contentInsetAdjustmentBehavior="automatic"`, `refreshControl` opcional, fundo `groupedBg`), `Group({ header?, footer?, children })`, `Row({ icon?, iconColor?, title, value?, onPress?, destructive?, accessory?: 'chevron' | 'none' })`, `PressableScale` (escala 0,97 por mola), `PrimaryButton`, `DestructiveButton`, `StatusPill({ state: 'online' | 'offline' | 'outdated' | 'checking' })`, `ProgressBar({ value: 0..1, tone })`, `Toast` (aviso no topo que some em 4 s), `Field`, `Chip` (mantendo as props atuais usadas pelas telas), `EmptyState({ icon, title, message, action })`.
- Os nomes antigos (`Card`, `SectionTitle`, `Muted`, `Button`, `Dot`, `colors`) podem ficar como adaptadores temporários até a Tarefa 4 removê-los.

- [ ] **Passo 1:** `npx expo install @react-navigation/native @react-navigation/native-stack @react-navigation/bottom-tabs react-native-screens expo-haptics expo-blur`.
- [ ] **Passo 2:** implementar `theme.ts`, `feedback.ts`, `ui.tsx`.
- [ ] **Passo 3:** `npx tsc --noEmit` limpo. Commit `App: sistema visual no padrão do iPhone`.

### Tarefa 2: navegação

**Arquivos:** `app/App.tsx`, `app/src/navigation.tsx` (novo).

**Interfaces:** `navigation.tsx` exporta `RootNavigator`; tipos `TelasStack = { Telas: undefined }` e `AjustesStack = { Ajustes; Monitores; Modos; Energia; PonteMac; Atalhos; Computadores; Historico; Avancado }`. Abas com ícones Ionicons (`tv-outline`/`tv`, `settings-outline`/`settings`), barra com `BlurView`. Pilhas com `headerLargeTitle: true`, `headerTransparent` + `headerBlurEffect: 'systemChromeMaterial'` no iOS, título "voltar" nativo.

- [ ] **Passo 1:** `App.tsx` mantém `SafeAreaProvider`, `StoreProvider`, o carregamento inicial, o pareamento por link, o `QrScanner` e o aviso (`Toast`); troca o conteúdo pelas abas. Uma função `openScanner()` disponível às telas (contexto simples em `navigation.tsx`).
- [ ] **Passo 2:** `StatusBar` acompanha o tema. As telas de destino podem, nesta tarefa, renderizar as seções atuais dentro de `Screen` (a Tarefa 4 as refaz).
- [ ] **Passo 3:** `tsc` limpo. Commit `App: navegação com abas e pilhas nativas`.

### Tarefa 3: tela Telas

**Arquivos:** `app/src/screens/TelasScreen.tsx` (novo, substitui `HomeScreen.tsx`), `app/src/components/ModeTile.tsx` (novo), `WakePc.tsx` e `ShutdownPc.tsx` (só visual, com a nova UI e a vibração).

- [ ] **Passo 1:** layout do spec ("Telas"): estado por computador, grade de `ModeTile` (2 colunas; 1 coluna com fonte de acessibilidade, ponto 3), "Ligar o PC" no lugar dos modos do PC quando sem resposta (ponto 2), grupo do Mac, "Desligar o PC" no fim, estado vazio sem pareamento (ponto 1), puxar para atualizar.
- [ ] **Passo 2:** `ModeTile`: `PressableScale`, `tapLight()` ao tocar, progresso no próprio botão, visto + `success()` ou x + `error()` com a mensagem abaixo; usa a mesma função do store que o `HomeScreen` usa hoje para aplicar.
- [ ] **Passo 3:** remover `HomeScreen.tsx`. `tsc` limpo. Commit `App: tela Telas`.

### Tarefa 4: Ajustes e telas de detalhe

**Arquivos:** `app/src/screens/AjustesScreen.tsx` (novo, substitui `SettingsScreen.tsx`), `MonitorsScreen.tsx`, `ModesScreen.tsx`, `PowerSection.tsx`, `ShortcutsSection.tsx` (divida em `PonteMacScreen.tsx` e `AtalhosScreen.tsx`), `ComputersScreen.tsx`, `HistoricoScreen.tsx` e `AvancadoScreen.tsx` (extraídos do `SettingsScreen`), `AudioPicker.tsx`, `RestartPc.tsx`.

- [ ] **Passo 1:** `AjustesScreen` com os grupos e linhas do spec (valores à direita: contagem de modos e monitores, "Configurada"/"Não configurada" da ponte, versão no rodapé).
- [ ] **Passo 2:** refazer cada tela de detalhe com `Group`/`Row`/`Field`/`Chip`/botões do tema, sem cor fixa; editores de modo e monitor continuam completos.
- [ ] **Passo 3:** apagar `SettingsScreen.tsx` e os adaptadores antigos de `ui.tsx`; `grep -rn "colors\.\|#[0-9A-Fa-f]\{6\}" app/src/screens app/src/components` sem cores fixas. `tsc` limpo. Commit `App: Ajustes em lista agrupada`.

### Tarefa 5: conferência, docs e versão

- [ ] **Passo 1:** conferir no navegador embutido (config `app-web`, iPhone), em claro e escuro: as duas abas, cada tela de Ajustes e o "voltar", sem aplicar modo nem desligar. Corrigir o que estiver quebrado.
- [ ] **Passo 2:** `app/app.json` `0.8.0`; `app/README.md` (estrutura nova de telas e arquivos); `CLAUDE.md` (linha do `app/`). Commit `App 0.8.0: docs e versão`.
- [ ] **Passo 3:** revisão do branch inteiro e entrega ao usuário para testar no iPhone.
