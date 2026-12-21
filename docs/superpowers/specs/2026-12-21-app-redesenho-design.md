# Redesenho do app no padrão do iPhone — design

Aprovado pelo usuário em 2026-12-21 ("Pode seguir com a navegação nova").

## Por quê

O uso real é rápido: pegar o celular, tocar num modo ou em "Ligar o PC", e guardar. Configurar monitores e modos é raro. O app hoje tem navegação feita à mão (sem "voltar"), uma barra de seis abas espremida em Configurações, cores só escuras e nenhum retorno tátil. Ele deve parecer um app nativo de iPhone, seguindo a skill `apple-design` (princípios da Apple: resposta imediata, molas, hierarquia por peso e tamanho, feedback de status, saber onde se está, simplicidade).

## Objetivos

- Navegação nativa: barra de abas embaixo e telas empilhadas com "voltar" e gesto de arrastar da borda.
- A tela principal mostra o essencial primeiro: estado dos computadores, modos em botões grandes, "Ligar o PC" quando o PC está desligado.
- Ajustes como os Ajustes do iOS: lista agrupada, linhas com ícone, valor e seta.
- Cores que acompanham o claro e o escuro do iPhone; fonte do sistema; texto que cresce com o tamanho de texto do iPhone.
- Toque com resposta imediata (encolher ao apertar), vibração leve no fim de um modo, e de sucesso ou erro ao ligar e desligar.
- Animações de mola sem pulinho; com "Reduzir movimento", só esmaecer.

## Não objetivos

- Não mudar a lógica: `store.tsx`, `api.ts`, `macBridge.ts`, pareamento, descoberta e contratos com o agente ficam iguais (só leitura dos mesmos hooks).
- Não sair do Expo Go: só dependências que o Expo Go já traz.
- Não mudar textos de regra (confirmações de desligar etc.), só onde aparecem.

## Antiobjetivos

- Tirar funções que existem hoje (todas continuam acessíveis, no máximo um nível mais fundo).
- Confirmar coisas não destrutivas (aplicar modo continua com um toque).
- Animação que atrasa o toque ou trava a tela.

## Abordagens consideradas

1. **React Navigation (bottom tabs + native stack) — escolhida.** Pilha nativa do iOS (título grande, "voltar", gesto de borda) e barra de abas; funciona no Expo Go. Custo: mexe no esqueleto e em todas as telas.
2. **Expo Router.** Mesma base, mas com rotas por arquivo; exigiria mudar o ponto de entrada e a estrutura de pastas e mexe no pareamento por link. Mais mudança sem ganho para um app de poucas telas.
3. **Manter a navegação e só refazer o visual.** Mais rápido, mas continua sem "voltar" e com Configurações apertada; não resolve o pedido.

## Estrutura

**Abas (embaixo, ícone e nome):**
1. **Telas** — uso diário.
2. **Ajustes** — tudo o que é configuração.

**Telas** (título grande "Telas", puxar para atualizar):
- Linha de estado por computador: ponto verde "Ligado", cinza "Sem resposta", amarelo "Desatualizado".
- PC ligado: modos do PC em botões grandes, dois por linha (nome + resumo de uma linha + tecla, se tiver). Ao tocar: encolhe na hora, indicador de progresso no próprio botão, visto + vibração de sucesso, ou x + vibração de erro com a mensagem logo abaixo.
- PC sem resposta: um botão grande "Ligar o PC" com a barra de progresso (o `WakePc` atual), no lugar dos modos do PC; os modos ficam ocultos com a frase "Os modos voltam quando o PC ligar."
- Modos do Mac num grupo próprio abaixo (mesmo componente).
- "Desligar o PC" no fim, estilo destrutivo discreto, com a confirmação atual.
- Sem nenhum computador pareado: estado vazio com "Parear com o PC" (abre o leitor de QR).
- O aviso de pareamento (hoje um banner) vira um aviso no topo que some sozinho.

**Ajustes** (lista agrupada, título grande "Ajustes"):
- **Telas e entradas:** Monitores ›, Modos › (com contagem à direita).
- **Energia:** Ao desligar o PC › (Energia atual).
- **Ligar e atalhos:** Ponte no Mac › (estado à direita: "Configurada"/"Não configurada"), Atalhos do iPhone ›.
- **Computadores:** Computadores e pareamento › (a tela Computadores atual, incluindo "Parear com o PC").
- **Registro:** Histórico ›.
- **Avançado ›.**
- Rodapé: versão do app.

Cada linha abre uma tela empilhada com título no topo e "voltar". As telas de detalhe reaproveitam o conteúdo das seções atuais (`MonitorsSection`, `ModesSection`, `PowerSection`, `ShortcutsSection`, histórico, avançado, `ComputersScreen`), refeitas com os novos componentes.

## Sistema visual

- **Cores semânticas** (claro/escuro pelo `useColorScheme`): fundo agrupado, fundo de célula, texto principal/secundário/terciário, separador, azul de destaque, verde, laranja, vermelho, em valores próximos aos do iOS. `ui.tsx` passa a expor um hook `useTheme()`; as telas não usam mais cores fixas.
- **Tipografia** (fonte do sistema, `allowFontScaling` ligado): título grande 34/41 negrito, título 22, título de seção 13 maiúsculo secundário, corpo 17, nota 15, legenda 13. Títulos com tracking levemente negativo, corpo em 0.
- **Componentes novos em `ui.tsx`:** `Screen` (rolagem + puxar para atualizar + margens), `Group`/`Row` (lista agrupada com ícone colorido, valor, seta e separador recuado), `ModeTile`, `PrimaryButton`/`DestructiveButton`, `StatusPill`, `ProgressBar`, `Toast`.
- **Toque:** `Pressable` com escala 0,97 por mola ao apertar (Animated com `useNativeDriver`), área mínima de 44 pt.
- **Vibração:** `expo-haptics` (já no Expo Go): leve ao tocar num modo, sucesso/erro no resultado, aviso ao confirmar desligar.
- **Movimento:** molas criticamente amortecidas (sem pulinho); `AccessibilityInfo.isReduceMotionEnabled` troca por esmaecer.
- **Barras:** cabeçalho e barra de abas translúcidos com desfoque (`expo-blur`, já no Expo Go) e o conteúdo rolando por baixo.

## Deixado para quem constrói

- Ícones exatos de cada linha e aba (Ionicons), desde que claros.
- Valores finos de espaçamento, desde que consistentes (múltiplos de 4).
- Divisão interna dos componentes.

## Verificação

- `npx tsc --noEmit` limpo.
- Cada tela conferida no navegador embutido (config `app-web`, tamanho de iPhone), em claro e escuro, sem aplicar modo nem desligar.
- Teste final no iPhone pelo usuário.
