# Template de conteudo por tela (andragogia)

Cada tela do produto instancia este YAML UMA vez. O motor renderiza os 7 blocos nesta ordem fixa, config-driven. Nenhuma tela nova exige alteracao de codigo, so um novo bloco.

## Por que a ordem e imutavel

Adulto so aprende o que resolve um problema que ja reconhece como seu (Knowles). Cada bloco cria o gancho pro proximo. Comecar pelo botao (inverter a ordem) e o erro mais comum: o usuario decora um clique sem entender o porque, esquece em 48h e nao generaliza.

1. **Problema** ativa relevancia pessoal (por que prestar atencao agora).
2. **Beneficio** converte relevancia em motivacao (o que eu ganho).
3. **Caso real** prova que e possivel e reduz ceticismo (funcionou pra alguem como eu).
4. **Demonstracao** transfere o modelo mental sem exigir esforco motor (vejo antes de fazer).
5. **Pratica guiada** consolida via acao com rede de seguranca (faco com apoio, erro e barato).
6. **IA executando** remove a friccao residual (ganho mesmo sem dominar).
7. **Proximo passo** fecha o loop e evita abandono (sei o que vem depois).

## Regras transversais

- Uma tela = um objetivo de aprendizagem. NUNCA ensine a tela seguinte, mesmo se perguntarem: responda "isso a gente ve quando voce chegar la".
- Chunk de 3-5 elementos por vez. Tela com 8 campos: agrupe em blocos logicos e ensine um bloco por vez na pratica guiada.
- Texto visivel > texto necessario. Cada card mostra so o que decide a proxima acao; detalhe extra em "saiba mais" expansivel, nunca inline.
- Repita o beneficio (nao a feature) a cada 2-3 telas: reforco espacado.
- IA nunca e a unica via: manual e IA sempre lado a lado.

## Como escrever cada bloco

**1. Proposta de valor** (resultado, nao feature). Formula: `[Resultado mensuravel] atraves de [acao nesta tela], porque [mecanismo]`. Teste: se a frase sobrevive sem citar botao/campo, esta no nivel certo. Errado: "Esta tela permite configurar X".

**2. Beneficios** (antes de qualquer botao). 2-3 bullets, cada um comeca com verbo de ganho (economiza, evita, aumenta, reduz), nunca verbo de acao (configure, clique). Ordene do tangivel (dinheiro/tempo) ao abstrato (organizacao/controle).

**3. Caso real**. Formato: `[perfil] tinha [problema] -> usou [feature] -> resultado em [metrica + prazo]`. Sem caso real: cenario hipotetico plausivel, MARCADO como exemplo. Nunca inventar metrica como dado verídico.

**4. Demonstracao**. Video 30-90s ou GIF/screenshots anotados, legendas (sem audio obrigatorio). Mostra o fluxo completo uma vez, do inicio ao resultado. E preview, nao tutorial. Video ausente: placeholder textual, nunca link quebrado.

**5. Pratica guiada**. Interacao real na propria tela, validando cada passo antes do proximo. Cada passo = 1 acao fisica (clicar, digitar, selecionar). Nunca "configure as opcoes acima" como um passo so. Erro nao bloqueia: dica contextual + nova tentativa.

**6. Handoff pra IA**. Frase fixa: "Voce pode fazer isso manualmente, ou posso fazer por voce agora." As duas vias lado a lado, nunca esconder a manual (acessibilidade + confianca + controle). Aceitou a IA: mostrar o RESULTADO da execucao, nao so "feito". Acao destrutiva exige confirmacao explicita.

**7. Proximo passo**. Uma frase + um CTA unico apontando pra proxima tela do fluxo natural (nao menu geral). Nunca beco sem saida ("Fim") nem lista de opcoes (isso e decisao, nao proximo passo).

## Erros a evitar

- Comecar pela UI ("Clique em Novo") sem contexto de porque.
- Sobrecarga: >5 elementos numa etapa.
- Caso real inventado apresentado como dado verídico.
- Beneficio copiado do marketing (generico, nao especifico a tela).
- IA como unica via, escondendo o manual.
- Ensinar telas futuras quando o usuario pula/pergunta adiantado.
- Proximo passo generico ("Explore o app") em vez de direcional.

## Template preenchivel

```yaml
tela_id: <slug-da-tela>
tela_nome: <nome exibido>
objetivo_aprendizagem: <uma frase: o que o usuario deve saber fazer ao sair>

bloco_1_proposta_de_valor:
  resultado: "<resultado mensuravel de negocio>"
  mecanismo: "<como esta tela entrega o resultado>"
  frase_final: "<Resultado> atraves de <acao>, porque <mecanismo>."

bloco_2_beneficios:
  - "<verbo de ganho> <beneficio tangivel 1>"
  - "<verbo de ganho> <beneficio tangivel 2>"
  - "<verbo de ganho> <beneficio organizacional>"

bloco_3_caso_real:
  tipo: "real" | "hipotetico_marcado"
  perfil: "<quem>"
  problema: "<situacao antes>"
  acao: "<o que fez usando a feature>"
  resultado: "<metrica + prazo>"

bloco_4_demonstracao:
  midia: "<url video/gif ou null>"
  duracao_seg: <n>
  legendas: true
  fallback_se_ausente: "<placeholder textual>"

bloco_5_pratica_guiada:
  passos:
    - acao: "<acao fisica unica>"
      validacao: "<como o sistema confirma>"
      dica_erro: "<mensagem se travar>"

bloco_6_handoff_ia:
  frase_transicao: "Voce pode fazer isso manualmente, ou posso fazer por voce agora."
  acao_manual: "<label do caminho manual>"
  acao_ia:
    label: "<label do botao 'quer que eu faca?'>"
    action_id: "<chave registrada no action-registry>"
    mode: "playbook" | "mcp-tool"
    destructive: false
    resultado_exibido: "<como o resultado e mostrado apos execucao>"

bloco_7_proximo_passo:
  frase: "<uma frase de transicao>"
  cta_label: "<texto do botao>"
  cta_destino: "<proxima tela do fluxo natural>"

metadata:
  gera_pontos_gamificacao: <n>
  video_vinculado: true|false
  faq_relacionadas: ["<pergunta 1>", "<pergunta 2>"]
  acoes_ia_disponiveis: ["<action_id 1>"]
  variant: null
```

A auditoria prioriza quais telas preencher primeiro pelas duvidas mais recorrentes (volume + custo de suporte).
