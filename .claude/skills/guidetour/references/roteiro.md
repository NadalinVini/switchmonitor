# Roteiro e marcação

O tutorial tem duas partes: a **página** (HTML com marcações) e o **roteiro** (JSON). O `montar.py` junta as duas com o motor.

## Marcação na página

| Atributo | Onde | Efeito |
|---|---|---|
| `data-gt="id"` | Qualquer elemento explicável | Liga o elemento ao item `id` do roteiro. Clicar nele (ou no ponto) abre o cartão. |
| `data-gt-view="id"` | Cada tela (seção) de uma réplica ou apresentação | O motor mostra uma tela por vez. As outras ficam com `hidden`. |
| `data-gt-label="Nome"` | Junto de `data-gt-view` | Nome da tela no seletor "Ir para…" (se o roteiro não tiver `views`). |
| `data-gt-nav="id"` | Botões de menu que trocam de tela | Recebem a classe `on` (ou `navActiveClass`) quando a tela está aberta e trocam de tela também no modo sem tutorial. |
| `data-gt-viewname` | Um elemento de texto (breadcrumb, título) | Recebe o nome da tela aberta. |

Regras práticas:
- Inclua `[hidden]{display:none!important}` no CSS da página: classes com `display:flex` anulam o atributo `hidden`.
- Prefira marcar o contêiner que o olho reconhece (o cartão inteiro, a barra inteira) a marcar um ícone de 16 px.
- Elementos aninhados podem ter itens próprios; o clique escolhe o mais interno.
- Não marque `<input>` e `<select>` direto; marque o rótulo ou o invólucro.

## Roteiro (JSON)

```json
{
  "meta": {"titulo": "Tour do Produto X", "modo": "replica"},
  "storageKey": "tour-produto-x",
  "statusLabel": "No seu Mac",
  "dockMount": "#gt-dock",
  "startView": "home",
  "areas": {"_": "Painel", "home": "Início"},
  "views": [{"id": "home", "label": "Início"}, {"id": "config", "label": "Configurações"}],
  "welcome": {
    "eyebrow": "Produto X 2.1",
    "title": "Conheça cada canto do <em>Produto X.</em>",
    "text": "Tudo fica apagado. Clique em qualquer parte para acender e ler o que ela faz.",
    "tourSub": "24 paradas, na ordem de uso. Cerca de 8 minutos."
  },
  "labels": {},
  "tips": {
    "salvar": {
      "view": "home",
      "kind": "Botão",
      "title": "Salvar",
      "body": "Grava o rascunho no seu computador.",
      "steps": ["Clique ou use ⌘S.", "O selo “Salvo” confirma."],
      "notes": [["tip", "Salvar não publica; para publicar use Enviar."]],
      "status": "<strong>Ativo.</strong> Último salvamento há 2 min."
    }
  },
  "tour": ["salvar"]
}
```

### Campos do roteiro

| Campo | Obrigatório | Uso |
|---|---|---|
| `tips` | sim | Os itens, por id. |
| `tour` | não | Ordem do tour guiado. Sem ele, só há explorar. |
| `views` | não | Lista de telas com nome. Sem ele, o motor lê `data-gt-view` e `data-gt-label`. |
| `areas` | não | Nome exibido no selo do cartão por tela; `_` é o padrão para itens globais. |
| `welcome` | não | Abertura. `false` desliga (o tutorial começa direto em explorar). |
| `dockMount` | não | Seletor de um elemento da página onde os controles entram. Sem ele, ficam flutuando no canto inferior esquerdo. |
| `statusLabel` | não | Rótulo do campo de estado real ("No seu Mac", "Neste projeto", "Hoje"). |
| `storageKey` | não | Chave do progresso salvo no navegador. Use uma por tutorial. |
| `startView` | não | Tela inicial. |
| `labels` | não | Troca os textos do motor (para outro idioma). Chaves em `guidetour.js`, objeto `LABELS`. |
| `navActiveClass` | não | Classe aplicada ao menu ativo (padrão `on`). |
| `stickyOffset` | não | Altura de cabeçalho fixo, para o celular rolar o item para baixo dele. |

### Campos de cada item

| Campo | Uso |
|---|---|
| `title` | Nome do elemento, como aparece na interface. Obrigatório. |
| `body` | O que é, em uma ou duas frases. Aceita HTML simples (`<code>`, `<b>`, `<em>`). |
| `kind` | Tipo curto: Botão, Área, Seletor, Indicador, Conceito… |
| `steps` | Passos de uso, curtos. Viram uma lista numerada "Como usar". |
| `notes` | Lista de `[tipo, texto]` com tipo `cost`, `privacy`, `req` ou `tip`. |
| `status` | Estado real verificado. Aparece no rodapé com `statusLabel`. |
| `view` | Tela onde o elemento vive. O motor abre essa tela antes de focar. Itens globais (menu, cabeçalho) não têm `view`. |
| `go` | Para itens de menu: tela que deve abrir ao escolher o item. |
| `area` | Força o texto do selo do cartão. |
| `target` | Seletor CSS, no lugar de `data-gt` (útil na sobreposição de páginas que você não quer editar). |
| `click: false` | O item não abre por clique na área (só pelo tour ou pelo ponto). Use em contêineres grandes, como o resumo geral. |
| `pin: false` | Sem ponto e fora da contagem de progresso. |

## API (opcional)

`GuideTour.init(roteiro)` devolve `{pick(id), setMode('tour'|'explore'|'off'), showView(id), next(), prev(), close(), refresh()}`, guardado em `window.guidetour` pelo `montar.py`. Útil para abrir um item a partir de um botão da própria página (`onclick="guidetour.pick('salvar')"`) ou chamar `refresh()` depois de mudar o layout por script.
