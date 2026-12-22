# Método de conteúdo

Um bom tour funciona por três razões: é feito sobre a interface real, cada item responde à pergunta que a pessoa faria naquele ponto, e o estado real (verificado) aparece no cartão. Este método repete isso. O resultado está em `exemplo/` (Malha, um app fictício de operação de entregas).

## 1. Inventário

Antes de escrever, junte e anote a fonte de cada fato.

- **Interface real.** Abra no navegador e percorra cada tela. Para cada uma, leia o texto da página (`get_page_text` / `read_page` são mais confiáveis que screenshot) e tire um screenshot para o visual. Em apps com rotas por hash, navegue por elas; em menus, clique.
- **Código.** Quando houver, procure os textos que a interface vazia não mostra (descrições de abas, mensagens de erro, rótulos de estados) e confirme o que um botão faz de fato. Procure também o que sai da máquina: chamadas de rede, envio para serviços, opções ligadas por padrão.
- **Documentação.** Manual, README, guia de instalação. Dela saem custos, limites, requisitos e passos de configuração.
- **Estado real.** O que você verificou na conversa ou por comando: instalado, conectado, versão, pendências. Só entra no `status` o que foi verificado.
- **Conversa.** Dúvidas que a pessoa já teve viram itens ou notas: se ela perguntou "com quem estou conversando?", o seletor de ferramenta merece um item caprichado.

## 2. Mapa de itens

Para cada tela, liste os elementos e pergunte: "se a pessoa clicar aqui sem saber o que é, o que ela precisa ouvir?". Entra:

- cada área ou tela (o item de menu explica a área inteira);
- cada controle que muda o resultado (seletores, interruptores, botões de ação);
- cada indicador que pede interpretação (porcentagens, estados, contadores);
- cada bloco vazio que ensina o primeiro passo ("Seu primeiro projeto…").

Fica de fora: decoração, repetição do mesmo controle em outra tela (explique na primeira e, nas outras, só o que muda), textos auto-explicativos.

O controle que aparece em quase toda tela (num painel de operação, a lista que comanda o mapa e o detalhe; num assistente, a caixa de mensagem com o seletor de modelo) merece o item mais cuidadoso: quem entende ele entende o produto.

## 3. Escrever um item

Formato em `roteiro.md`. Critérios:

- **Título** com o nome que está na tela.
- **Body** responde "o que é" em uma ou duas frases, do ponto de vista de quem usa. "Define quem responde a próxima mensagem", não "componente de seleção de provedor".
- **Steps** só quando há um jeito de usar que não é óbvio. Até cinco, cada um com uma ação.
- **Notes**, uma por fato que muda decisão:
  - `cost`: quanto gasta e de onde ("cerca de 4 créditos da sua conta").
  - `privacy`: o que sai e para onde ("envia cada imagem ao Codex, ou seja, à OpenAI"). Também o que *não* sai, quando isso tranquiliza.
  - `req`: o que precisa existir antes ("precisa de uma pasta wiki conectada").
  - `tip`: o atalho ou a boa prática que muda o uso.
- **Status** em uma linha, com a parte importante em `<strong>`: "<strong>Não instalado.</strong>".
- Nada de "este botão permite que você…". Comece pelo verbo ou pelo fato.

Exemplo do Malha, bom:

> **Reatribuir paradas** — Passa as paradas que faltam para outro motorista da mesma zona.
> Como usar: Marque as paradas. · Escolha quem recebe; o Malha mostra quem está mais perto. · Os dois motoristas são avisados no app.
> Dica: Reatribua antes das 15h: depois disso as janelas das 16h ficam difíceis de salvar.
> Neste turno: **3 motoristas livres** na zona Centro agora.

## 4. Ordenar o tour

O tour conta uma história de uso, não varre a tela da esquerda para a direita.

1. **Orientação** (2–3 paradas): o que é, onde está, o que falta ou o resumo.
2. **O controle universal** (1–2): o que aparece em tudo.
3. **Caminho principal** (a maior parte): na ordem em que alguém faria o primeiro trabalho real. Em cada área, entre pelo item de menu e pare só nos 1–3 itens que importam ali.
4. **Pendências e configuração** (fim): o que a pessoa precisa fazer agora, com o estado real.

Itens que não estão no tour continuam acessíveis no modo explorar. O tour é o caminho curto; o explorar é o mapa completo.

## 5. Modo apresentação: adaptar o método

Numa ideia, os "elementos" são conceitos. O inventário vem da conversa e dos documentos; o mapa é a estrutura do argumento (problema, proposta, peças, como se ligam, próximos passos). Cada bloco responde "o que é isso e por que importa"; `steps` vira "como funciona"; as notas viram riscos (`req`), custos (`cost`), dados sensíveis (`privacy`) e atalhos ou decisões (`tip`); `status` vira "onde estamos hoje". O tour segue a ordem do argumento.

## 6. Conferência final

- `montar.py` sem erros.
- No navegador: tour avança e troca de tela; clique no explorar abre o item certo; `#gt-id` abre direto; no celular o cartão vira gaveta.
- Releia três cartões aleatórios procurando afirmação sem fonte. Se achar, corte ou confirme.
