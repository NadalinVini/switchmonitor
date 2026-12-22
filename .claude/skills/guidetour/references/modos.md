# Modos de montagem

## Réplica

Reconstrói a interface de um app em HTML para ensiná-lo sem tocar nele.

- **Fidelidade.** Copie a estrutura (menu, cabeçalho, telas) e os textos visíveis da interface real. O visual pode ser aproximado: cores, fontes e espaçamentos parecidos bastam para a pessoa reconhecer. Use tokens próprios no `:root`.
- **Uma seção por tela** com `data-gt-view`. Menu com `data-gt-nav`. Breadcrumb com `data-gt-viewname`.
- **Estados vazios** como no app real. Quando um estado cheio ensina mais (uma conversa com pedido de aprovação, uma lista com itens), mostre e marque como exemplo.
- **Controles** num cabeçalho próprio do tutorial (`dockMount`), fora da réplica, para não confundir com a interface ensinada.
- **Altura.** No desktop, a réplica pode ocupar a altura da janela com rolagem interna na área principal; o motor acompanha qualquer rolagem. No celular, deixe a página rolar inteira e transforme o menu lateral numa faixa horizontal.
- **Exemplo completo:** `exemplo/malha.pagina.html` + `exemplo/malha.roteiro.json`.

Produto de terceiros: a réplica é para uso de quem pediu. Publique como Artifact privado e avise antes de compartilhar.

## Sobreposição

Injeta o tour numa página que já existe.

### Artefato ou HTML seu

1. Marque os elementos com `data-gt="id"` (e as telas com `data-gt-view`, se houver várias). Se preferir não mexer na marcação, use `target` com seletores no roteiro.
2. `python3 -I scripts/montar.py pagina.html roteiro.json -o pagina-com-tour.html`.
3. Para um Artifact já publicado: leia a versão atual, aplique as marcações, monte e publique na mesma URL.

### Web-app em desenvolvimento (React, Vue, Next…)

1. `python3 -I scripts/montar.py --snippet roteiro.json -o guidetour.html`.
2. Inclua o bloco só no ambiente de desenvolvimento (por exemplo, no `index.html` de dev, ou num componente que injeta o HTML quando `NODE_ENV !== "production"`).
3. Marque os componentes com `data-gt` (passa direto como atributo em JSX) ou use seletores estáveis (`target`). Evite seletores com classes geradas (`.css-1x2y3z`).
4. Se a rota muda sem recarregar, as telas do app não usam `data-gt-view`: itens de outras rotas simplesmente não aparecem até a rota abrir. Para o tour atravessar rotas, ponha no roteiro um item de menu por rota e, no app, chame `guidetour.refresh()` depois de cada navegação.

Cuidados: no modo explorar o motor intercepta cliques em elementos marcados (para explicar em vez de executar). O modo "Sem tutorial" devolve o app ao uso normal.

## Apresentação

Uma tela de conceitos que se explicam um a um. Parte de `assets/templates/apresentacao.html`.

- **Desenhe o conceito como um mapa**, não como slides: blocos dispostos de forma que a posição já diga algo (camadas, fluxo, núcleo e peças, antes e depois). A pessoa vê o todo apagado e acende parte por parte.
- **Capítulos viram telas** (`data-gt-view`) quando o assunto não cabe numa tela só; use 1 a 5.
- **Identidade.** Dê ao conceito tipografia e paleta próprias, coerentes com o assunto ou a marca. Sobrescreva `--gt-*` para o cartão combinar.
- **Tour = argumento.** A ordem do tour é a ordem em que você contaria a ideia em voz alta. Para apresentar ao vivo, as setas do teclado avançam.
- **Campos com outro sentido:** `steps` como "como funciona", `status` como "onde estamos" (com `statusLabel` adequado, ex. "Hoje"), notas para riscos, custos, dados e decisões.
