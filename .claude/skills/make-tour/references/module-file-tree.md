# Arvore de arquivos do modulo (config-driven, plugin isolado)

Principio: o app core nunca conhece um tour especifico. Ele expoe **slots** (`data-tour-id`) e um **action-registry** (funcoes que a IA pode chamar). O modulo `tour-engine` le o registry de config, resolve slots via DOM lookup e dispara acoes via contrato. Zero import de tour especifico em codigo de produto.

```
packages/tour-engine/                     # pacote isolado (workspace), zero dep do app
|-- package.json
|-- src/
|   |-- index.ts                          # UNICA API publica exportada
|   |-- core/
|   |   |-- TourProvider.tsx              # context + state machine (reducer simples)
|   |   |-- TourRunner.tsx                # motor: avanca step, resolve target, timing
|   |   |-- StepResolver.ts               # data-tour-id -> elemento, com fallback/retry curto
|   |   |-- registry-loader.ts            # fetch/parse/valida configs (zod contra json-schema) + migracao de versao
|   |   |-- action-registry.ts            # Map<actionId, handler> - app registra, engine chama
|   |   |-- progress-store.ts             # persistencia hibrida: localStorage sincrono + backend debounced
|   |   `-- types.ts                      # Tour, Step, AIAction, Progress (gerado do schema)
|   |-- components/                       # visual - 100% via ds.tokens, zero CSS hard-coded
|   |   |-- HelpButton.tsx                # botao universal, canto superior direito, sticky
|   |   |-- HelpMenu.tsx                  # 'ver so esta tela' (screen-only) / 'modo treinamento' (full-training)
|   |   |-- TourTooltip.tsx               # usa ds.Card/ds.Button do app host
|   |   |-- TourSpotlight.tsx             # overlay/highlight; getBoundingClientRect sob demanda + RAF throttle
|   |   |-- TourVideoPanel.tsx            # demo; mediaUrl null -> placeholder textual
|   |   |-- AIExecuteCTA.tsx              # 'quer que eu faca?' -> action-registry (confirma se destructive)
|   |   `-- ProgressBadge.tsx             # gamificacao (tela/modulo/total)
|   |-- slots.ts                          # contrato do atributo data-tour-id (formato, quem coloca e o app)
|   `-- adapters/
|       |-- design-system.contract.ts     # interface que o app host implementa (injecao de Card/Button/Modal/tokens)
|       `-- ai-runtime.contract.ts        # interface AIActionRuntime que o playbook/MCP runtime implementa
|-- config/
|   |-- tours.schema.json                 # JSON SCHEMA (fonte de verdade) = references/tour-schema.json
|   |-- tours/                            # UM ARQUIVO POR TOUR - adicionar tour = add arquivo aqui
|   |   |-- dashboard.tour.yaml
|   |   |-- campaigns-create.tour.yaml
|   |   `-- billing-invoices.tour.yaml
|   |-- registry.json                     # indice: tours ativos + versao + rota-alvo + status
|   `-- i18n/
|       |-- pt-BR/dashboard.tour.json      # textos reais (titleKey/bodyKey/confirmCopyKey)
|       `-- en-US/dashboard.tour.json
|-- migrations/
|   `-- v1-to-v2.ts                        # transform generico de schema versionado (mapa stepId antigo->novo)
`-- e2e/
    `-- tours.spec.ts                      # Playwright: 1 caso por tour (auto-start, avanca, valida data-tour-id, fecha)

apps/<produto>/
`-- src/app/tour-bootstrap.ts             # UNICO ponto de integracao:
                                          #   registra DS adapter + AI adapter + registerAction(...)
                                          #   monta <TourProvider ds={...} ai={...}><App/></TourProvider>
                                          #   monta <HelpButton/> uma vez no layout raiz
```

## registry.json (indice de tours)

```json
{
  "schemaVersion": 2,
  "defaultLocale": "pt-BR",
  "tours": [
    {
      "id": "campaigns-create",
      "route": "/campaigns/new",
      "configPath": "tours/campaigns-create.tour.yaml",
      "version": 3,
      "status": "active",
      "trigger": "auto-first-visit"
    }
  ]
}
```

## Adapter de Design System (injecao, sem hard-code visual)

```ts
// adapters/design-system.contract.ts
export interface TourDesignSystemAdapter {
  Card: React.ComponentType<{ children: React.ReactNode }>;
  Button: React.ComponentType<{ variant: 'primary' | 'ghost'; onClick(): void; children: React.ReactNode }>;
  Modal: React.ComponentType<{ open: boolean; onClose(): void; children: React.ReactNode }>;
  ProgressBar: React.ComponentType<{ value: number }>;
  tokens: {
    spacing: (n: number) => string;   // ex: t.spacing(2) -> 'var(--space-2)'
    color: (name: string) => string;  // ex: t.color('accent') -> 'var(--color-accent)'
    radius: string;
    zIndexOverlay: number;
  };
}
```

## Contrato 'IA executa a tarefa'

```ts
// adapters/ai-runtime.contract.ts
export interface AIActionRuntime {
  execute(request: AIActionRequest): Promise<AIActionResult>;
}

export interface AIActionRequest {
  actionId: string;               // bate com step.aiAction.actionId
  mode: 'playbook' | 'mcp-tool';
  params: Record<string, unknown>;
  context: { screenId: string; userId: string; tourId: string; stepId: string };
}

export interface AIActionResult {
  status: 'success' | 'error' | 'needs-confirmation';
  summary: string;                // exibido em resultDisplay (inline-summary/toast)
  navigateTo?: string;
  raw?: unknown;
}
```

Fluxo: step `kind: ai-offer` -> `AIExecuteCTA` mostra `confirmCopyKey` -> usuario confirma -> `ai.execute(request)` via adapter -> app resolve mcp-tool ou funcao registrada em `action-registry` -> resultado dispara `advanceOn: ai-action-completed` + grava pontos. Trocar o motor de IA (playbook interno -> MCP externo) nao toca engine nem configs, so o adapter.

## Modelo de progresso (progress-store.ts)

```ts
interface TourProgress {
  userId: string;
  screens: Record<string, {
    tourId: string;
    tourVersion: number;
    completedSteps: string[];
    completedAt: string | null;
    points: number;
  }>;
  totalPoints: number;      // derivado on-read
  totalPercent: number;     // derivado on-read a partir de screens + registry.json, nunca duplicado no backend
}
```

Escrita: debounced, so no avanco de step. Leitura: 1 fetch no boot, cacheado em memoria (sem polling). localStorage sincrono para UX instantanea; backend e fonte de verdade para metricas/gamificacao cross-device.

## Boundary (a regra que torna tudo isso valido)

**Adicionar tour = criar `config/tours/novo.tour.yaml` + entry em `registry.json` + chaves i18n. Nenhum PR toca `apps/<produto>/src` nem `tour-engine/src`.** Se um novo tour exige tocar codigo, a arquitetura falhou o teste de desacoplamento.
