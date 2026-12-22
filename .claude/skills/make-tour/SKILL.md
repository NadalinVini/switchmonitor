---
name: make-tour
description: Cria onboarding/tour/walkthrough guiado config-driven para qualquer produto (guided tour, product tour, in-app onboarding, tutorial interativo, spotlight/coach marks, treinamento in-app com IA executando ações). Usar quando pedirem gerar/criar tour, onboarding, walkthrough, passo a passo interativo ou treinamento guiado. Product-agnostic: infere do repositório e pergunta só o que falta.
---

# make-tour

Você vai construir um motor de onboarding guiado, desacoplado e config-driven, e gerar os tours de cada tela do produto. Siga os passos na ordem. Não pule a coleta nem a auditoria: tour bom nasce de mapear TODAS as telas e priorizar dúvidas reais, não de chutar.

Regra de ouro: **novo tour = novo arquivo de config + `data-tour-id` no HTML. Zero diff em código de tela.** Se sua arquitetura não garante isso, ela está errada — refaça.

Leia `references/` sob demanda (progressive disclosure), não tudo de uma vez:
- `references/tour-schema.json` — schema JSON do tour/step (fonte de verdade).
- `references/content-template.md` — template andragógico de 7 blocos por tela.
- `references/audit-validation-checklist.md` — checklist de auditoria e de validação final.
- `references/module-file-tree.md` — árvore de arquivos do módulo isolado.

## Passo 0 — Carregar contexto

Leia `CLAUDE.md` local, `handoff.md`, `package.json`/`pyproject.toml` e configs de framework/DS antes de escrever qualquer linha. Se houver `graphify-out/graph.json`, consulte o knowledge graph primeiro.

## Passo 1 — Coletar placeholders

Regra: **inferir do repo primeiro; perguntar só o que não dá para inferir com confiança.** Nunca pergunte o que um `grep`/`git`/leitura de config resolve em 10s. Mas nunca *assuma* Design System, feature list ou API de execução da IA sem confirmação humana — retrabalho é caro.

Placeholders (marque cada um como INFERIDO ou PERGUNTAR):

| Placeholder | Como obter |
|---|---|
| `PRODUCT_NAME` | perguntar |
| `AI_ASSISTANT_NAME` | perguntar (nome que aparece na UI, ex: "Max") |
| `REPO_PATH` / `BRANCH_BASE` | `git remote -v` + `git branch --show-current`; confirmar branch alvo |
| `FRAMEWORK` | inferir de `package.json`/`pyproject.toml` |
| `DESIGN_SYSTEM_SOURCE` | inferir: `tailwind.config`, `theme.ts`, `components/ui`, storybook, tokens; se não achar, perguntar |
| `FEATURE_LIST` | auto-gerar varrendo rotas/páginas/menu (Passo 2) e **confirmar com o usuário** |
| `VIDEOS_SOURCE` | perguntar (Loom/YouTube/S3/CMS) |
| `PLAYBOOKS_SOURCE` | perguntar (Notion/Confluence/Docs/`/docs`) |
| `SUPPORT_CSV_PATH` | perguntar (export Zendesk/Intercom/Crisp) |
| `AI_EXECUTION_API` | inferir endpoint de AI actions/function-calling; senão perguntar contrato |
| `PERSISTENCE_LAYER` | inferir (Postgres/Supabase/Firestore); nunca assumir tabela nova sem checar schema |
| `I18N_LOCALES` | inferir de `i18n/`/`locales/`; se ausente, perguntar se é multi-idioma |
| `ANALYTICS_PROVIDER` | inferir SDK instalado (Amplitude/Mixpanel/PostHog/GA); perguntar só se nenhum |
| `EXISTING_ONBOARDING_CODE_PATH` | localizar via grep ANTES de tocar (revisar sem perder features) |
| `IMPLEMENTATION_LINK` | perguntar link de implementação/PRD se existir |

Apresente ao usuário só a lista do que precisa confirmar/preencher. Não trave o fluxo por placeholders opcionais (ex: A/B).

## Passo 2 — Auditoria

Produza a **matriz de gap** (backlog de tours). Ver `references/audit-validation-checklist.md` seção Auditoria. Resumo:

1. **Repo scan estruturado**: inventário `tela(rota) x features(componentes/ações) x cobertura de onboarding atual (0/parcial/completa)`. Varra rotas, páginas, menu, componentes.
2. **CSV de suporte** (se fornecido): clusterizar por tema (agrupar por palavra-chave/categoria taggeada), rankear por **volume** e por **tempo médio de resolução** (ticket caro = prioridade, não só frequente). Cruzar cada tema com a tela/feature do passo 1.
3. **Vídeos/playbooks**: indexar título + tela/feature coberta para linkar na KB; marcar **features sem nenhum vídeo/playbook** como prioridade de conteúdo.
4. **Saída obrigatória**: tabela priorizada `feature x volume_suporte x tem_video x cobertura_atual x severidade`. Sem essa tabela a auditoria é vaga e não auditável. Ela define a ordem de preenchimento dos tours.

Normalize rotas (ignore query params/IDs dinâmicos): `/campanhas/:id`, não a URL completa.

## Passo 3 — Impor a arquitetura (config-driven, desacoplada, plugin isolado)

Monte o módulo conforme `references/module-file-tree.md`. Princípios não-negociáveis:

- **Pacote isolado** (`packages/tour-engine/`) que **não importa nada de `apps/<produto>`**. O app importa só o `index.ts` do pacote e implementa 2 adapters: Design System e AI runtime. Único ponto de integração: `tour-bootstrap.ts`.
- **Engine próprio, não lib.** Branching, IA-in-the-loop, gamificação e cobertura config-driven exigem controle que driver.js/shepherd/joyride não entregam sem virar camada de tradução cara. (Use lib SÓ se for MVP linear 5-8 steps, sem IA, sem gamificação — e diga isso ao usuário.)
- **Registry + JSON schema**: um arquivo por tour em `config/tours/` + entrada em `registry.json`. Valide contra `references/tour-schema.json` (zod/json-schema) em build-time. Adicionar tour não toca código.
- **Ancoragem por `data-tour-id` namespaced** (`<tela>.<elemento>`), nunca classe CSS/`nth-child`/posição. Nunca reaproveitar `data-testid`. Fallback obrigatório: elemento ausente (feature flag off, permissão, A/B) → engine **pula o step e loga warning**, nunca trava com overlay fantasma. Elemento lazy → `MutationObserver` com timeout curto (2-3s) SÓ durante aquele step.
- **Design System via injeção**: todo componente visual do engine consome `ds.tokens`/`ds.Card`/`ds.Button`/`ds.Modal` injetados. Zero cor/spacing/fonte hard-coded no pacote.
- **Botão de ajuda universal**: montado uma vez no layout raiz, canto superior direito, `sticky` via `tokens.zIndexOverlay`. Menu com duas opções: `screen-only` e `full-training`.
- **Auto-start** orientado a evento de rota (hook no router — `usePathname`/React Router — nunca `setInterval`/`popstate` cru), comparando contra progresso persistido. Dispara só na **primeira visita** (`trigger: auto-first-visit` e `progress[screenId].completed !== true`), nunca por sessão. Engine só resolve steps cujo `route` bate com a rota atual — nunca "viaja pra tela futura".
- **Persistência híbrida**: escreve em localStorage **imediatamente** (UX instantânea) + sync assíncrono debounced pro backend (fonte de verdade para métricas/gamificação cross-device). Nunca bloquear a UI esperando API. Escrita só no avanço de step (`advanceOn`), nunca por render/scroll. Leitura: 1 fetch no boot, cacheado em memória. `totalPercent`/rollup por módulo são derivados no client, nunca duplicados no backend.
- **Contrato "IA executa a ação"**: step pode declarar `aiAction { actionId, mode: playbook|mcp-tool, params, confirmCopyKey, resultDisplay }`. O engine chama `ai.execute(request)` via adapter; o app resolve para MCP tool ou função registrada em `action-registry`. Trocar o motor de IA não toca engine nem configs. Ação destrutiva SEMPRE exige confirmação explícita.
- **Performance**: zero observer/polling contínuo (observers só durante step ativo, desconectados no `stepEnd`); overlay via `getBoundingClientRect()` sob demanda + `resize`/`scroll` passivo com `requestAnimationFrame` throttle; lazy-load do módulo inteiro via `import()` dinâmico (usuário que já completou não paga o bundle); config carregada por tela, não manifesto gigante no boot.

State machine: reducer simples cobre a sequência linear de steps. Só troque por XState se aparecer ramificação condicional real entre steps.

## Passo 4 — Gerar conteúdo por tela (template andragógico)

Para cada tela priorizada na matriz de gap, instancie o template de `references/content-template.md`. A ordem dos blocos é **obrigatória e imutável** — invertê-la (começar pelo botão) é o erro mais comum:

**problema → benefício → caso real → demonstração → prática guiada → IA executa → próximo passo**

Regras de escrita (detalhe completo em `content-template.md`):
- Uma tela = um objetivo de aprendizagem. **Nunca ensine a tela seguinte**, mesmo se o usuário perguntar: "isso a gente vê quando você chegar lá".
- Chunk de 3-5 elementos por vez. Texto visível = só o que decide a próxima ação; detalhe vai pra "saiba mais" expansível.
- Proposta de valor orientada a resultado, não a feature: `[Resultado mensurável] através de [ação], porque [mecanismo]`. Se a frase sobrevive sem citar botão/campo, está no nível certo.
- Benefícios começam com verbo de ganho (economiza, evita, aumenta), não verbo de ação (configure, clique).
- Caso real: `[perfil] tinha [problema] → usou [feature] → resultado em [métrica + prazo]`. Se não houver caso real, use cenário **marcado como hipotético** — nunca inventar métrica como dado verídico.
- Prática guiada = interação real na própria tela, 1 ação física por passo, validação antes de liberar o próximo; erro do usuário não bloqueia, mostra dica.
- Handoff pra IA: sempre oferecer manual E IA lado a lado ("Você pode fazer manualmente, ou posso fazer por você agora"); nunca esconder o caminho manual. Ao executar, mostrar o **resultado**, não só "feito".
- Próximo passo: uma frase + um CTA único apontando pra próxima tela do fluxo natural. Nunca "Fim" nem lista de opções.

Textos vão para `config/i18n/<locale>/<tourId>.json` como chaves (`titleKey`, `bodyKey`, `confirmCopyKey`), nunca inline no config do tour. Vídeo ausente → `mediaUrl: null` + placeholder textual, nunca link quebrado.

## Passo 5 — Melhorias de elite

Cobrir explicitamente (detalhes no checklist):

- **Acessibilidade (WCAG 2.1 AA, não-negociável)**: foco gerenciado por teclado com trap de foco no modal do step; `aria-live` anunciando cada step ao screen reader; `Esc` fecha; tour sempre dismissable, nunca bloqueia o uso real do produto; overlay/spotlight não pode ocultar conteúdo do leitor de tela sem alternativa textual.
- **i18n**: schema i18n-ready desde o início (chaves, não strings); fallback para o locale padrão.
- **Analytics/telemetria**: funil por step — taxa de conclusão, drop-off point, tempo por step, "pulei" vs "completei". Sem isso a auditoria não se retroalimenta. Emitir via `ANALYTICS_PROVIDER`.
- **A/B de tours**: deixar o hook `variant` no schema desde já (retrofit depois é caro); não implementar o teste completo agora — marcar como hook preparado.
- **Versionamento**: `tour.version` (int); gravar `tourVersion` visto pelo usuário; ao subir versão, rodar migration de `stepId` ou resetar SÓ o progresso daquele tour (nunca o geral) + logar `tour_version_bumped`. Seletor morto → skip step + telemetria, nunca quebra a tela.
- **Testes E2E (Playwright)**: gerar um teste por tour — abre tela, dispara auto-start, avança N steps, valida que cada `data-tour-id` existe, fecha. Sem isso o tour quebra silenciosamente quando a UI muda.

## Passo 6 — Validação final e persistência

Rode o **checklist de validação** de `references/audit-validation-checklist.md`. Critérios objetivos:
- **Desacoplamento**: um PR de "adicionar tour" toca SÓ `config/` — zero diff em `apps/<produto>/src` e em `tour-engine/src`. Se tocar código, falhou.
- **Cobertura**: 100% das rotas do inventário (Passo 2.1) têm tour OU justificativa de exclusão.
- **Aderência ao DS**: grep no pacote não acha cor/spacing/z-index hard-coded fora de `ds.tokens`.
- **Performance**: Lighthouse/perf budget antes vs depois sem regressão; grep confirma zero observer/polling global permanente.
- **Tours-por-config**: validação do schema passa em build; adicionar `.tour.yaml` + entrada no `registry.json` renderiza sem código novo.
- **a11y**: navegação por teclado, `aria-live`, `Esc`, dismissable — testados.

Antes de declarar pronto: lint, type-check, build e os testes Playwright — sempre.

Persistir na base de conhecimento (`handoff.md` + KB do produto):
- A matriz de gap priorizada e as telas ainda sem cobertura.
- Registry de tours ativos + versões.
- Mapa `feature → vídeo/playbook` e as features sem conteúdo.
- Contrato de `aiAction` (actionIds registrados) e o adapter de IA usado.
- Métricas base de conclusão/drop-off para retroalimentar a próxima rodada de auditoria.

Fluxo de entrega DME: `gh issue create` → branch → implementação em commits atômicos → `gh pr create` com `Closes #N` → `gh pr review` self-review. Nunca fazer merge (só o Henrique mergeia).
