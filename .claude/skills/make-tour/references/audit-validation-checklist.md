# Checklist de auditoria e validacao final

## Parte A — Auditoria (gera o backlog de tours)

Saida obrigatoria: **matriz de gap** priorizada. Sem ela a auditoria e vaga.

### A.1 Repo scan estruturado
- [ ] Listar TODAS as rotas/telas (varrer router, paginas, menu de navegacao).
- [ ] Normalizar rotas (ignorar query params e IDs dinamicos): `/campanhas/:id`.
- [ ] Para cada tela: listar features/acoes (componentes, botoes de acao).
- [ ] Classificar cobertura de onboarding atual: `0 | parcial | completa`.
- [ ] Localizar `EXISTING_ONBOARDING_CODE_PATH` via grep e catalogar o que ja existe (nao perder features na migracao).

### A.2 CSV de suporte (se fornecido)
- [ ] Clusterizar tickets por tema (palavra-chave / categoria taggeada).
- [ ] Rankear por VOLUME e por TEMPO MEDIO DE RESOLUCAO (ticket caro = prioridade, nao so frequente).
- [ ] Cruzar cada tema com a tela/feature de A.1.

### A.3 Videos e playbooks
- [ ] Indexar titulo + tela/feature coberta (para linkar na KB).
- [ ] Marcar features SEM nenhum video/playbook como prioridade de conteudo.

### A.4 Saida
- [ ] Tabela priorizada: `feature x volume_suporte x tempo_resolucao x tem_video x cobertura_atual x severidade`.
- [ ] Confirmar FEATURE_LIST auto-gerada com o usuario (nunca aceitar sem validacao humana).
- [ ] Essa tabela define a ordem de preenchimento dos tours.

## Parte B — Validacao final (criterios objetivos)

### B.1 Desacoplamento
- [ ] PR de "adicionar tour" toca SO `config/` (novo `.tour` + entrada em `registry.json` + chaves i18n). Zero diff em `apps/<produto>/src` e em `tour-engine/src`.
- [ ] `tour-engine` nao importa nada de `apps/<produto>` (grep de imports cruzados = vazio).
- [ ] App integra so via `index.ts` + 2 adapters (DS, AI) em `tour-bootstrap.ts`.

### B.2 Aderencia ao Design System
- [ ] Grep no pacote nao acha cor/spacing/z-index/fonte hard-coded fora de `ds.tokens`.
- [ ] Todo componente visual consome `ds.Card`/`ds.Button`/`ds.Modal`/`ds.ProgressBar` injetados.
- [ ] Elementos-alvo marcados com `data-tour-id` namespaced, nunca seletor CSS fragil.

### B.3 Performance
- [ ] Lighthouse / perf budget antes vs depois sem regressao.
- [ ] Grep confirma zero `setInterval`/polling de rota e zero observer global permanente.
- [ ] Observers instanciados so no step ativo, desconectados no stepEnd.
- [ ] Modulo de tour lazy-loaded (import dinamico); config carregada por tela.
- [ ] Progresso: 1 fetch no boot, escrita debounced no avanco de step.

### B.4 Cobertura
- [ ] 100% das rotas do inventario A.1 tem tour OU justificativa de exclusao registrada.
- [ ] Cada tour respeita a ordem andragogica (context->benefit->real-case->demo->guided-practice->ai-offer->checkpoint).

### B.5 Tours-por-config
- [ ] Validacao do schema (`tour-schema.json` via zod/json-schema) passa em build-time.
- [ ] Fallback testado: `data-tour-id` ausente -> step pulado + warning, tela nunca trava.

### B.6 Acessibilidade (WCAG 2.1 AA, nao-negociavel)
- [ ] Trap de foco no modal do step; navegacao 100% por teclado.
- [ ] `aria-live` anuncia cada step ao screen reader.
- [ ] `Esc` fecha; tour sempre dismissable; nunca bloqueia o uso real do produto.
- [ ] Overlay/spotlight nao oculta conteudo do leitor de tela sem alternativa textual.

### B.7 i18n
- [ ] Todo texto e chave (`titleKey`/`bodyKey`/`confirmCopyKey`), nunca string inline no config.
- [ ] Fallback para locale padrao quando traducao ausente.

### B.8 Analytics / telemetria
- [ ] Funil por step: taxa de conclusao, drop-off point, tempo por step, pulou vs completou.
- [ ] Eventos emitidos via ANALYTICS_PROVIDER; dados retroalimentam a proxima auditoria.

### B.9 Versionamento e A/B
- [ ] `tour.version` presente; migracao de stepId ou reset SO do tour ao subir versao (nunca progresso geral).
- [ ] Seletor morto -> skip + telemetria, nunca quebra a tela.
- [ ] Hook `variant` presente no schema (A/B preparado, nao implementado ainda).

### B.10 Testes E2E (Playwright)
- [ ] Um teste por tour: abre tela -> auto-start -> avanca N steps -> valida cada `data-tour-id` existe -> fecha.

### B.11 Portao final
- [ ] Lint, type-check, build e testes Playwright verdes antes de declarar pronto.

## Parte C — Persistir na base de conhecimento
- [ ] Matriz de gap priorizada + telas sem cobertura.
- [ ] Registry de tours ativos + versoes.
- [ ] Mapa feature -> video/playbook e features sem conteudo.
- [ ] Contrato aiAction (actionIds registrados) + adapter de IA usado.
- [ ] Metricas base de conclusao/drop-off para a proxima rodada.
- [ ] Atualizar `handoff.md`.
