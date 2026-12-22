# Tutorial dentro do app — design

Aprovado pelo usuário em 2026-12-22 ("Pode instalar", em resposta à proposta com este desenho). Substitui, como resposta ao pedido, a página HTML de `docs/tutorial` (2026-12-22-tutorial-guiado-design.md), que continua no repositório.

## Por quê

Quem abre o app pela primeira vez deve entender o que ele faz, parear e fazer a primeira troca sem alguém explicar.

## O que a pessoa vê

1. **Apresentação** (primeira abertura, sem PC pareado; "Pular" sempre à mão): três páginas. (1) O que o app faz, com um seletor PC/Mac de demonstração. (2) O que é um modo. (3) Como parear, terminando em "Parear com o PC". Se o QR code já abriu o app pareado, a página 3 vira "Tudo pronto" e leva ao tour.
2. **Tour nas telas reais** (primeira vez que a aba Telas mostra o PC ligado): Mesa → estado do PC → modos → desligar → Ajustes. O que não estiver na tela é pulado.
3. **Dica do "Ligar o PC"**: uma vez, na primeira vez que o PC não responde.
4. **Ajustes → Como usar o app**: mostra tudo de novo.

## Regras

- Durante o tour nenhum toque chega ao app: ninguém troca um monitor nem desliga o PC sem querer.
- Cada parte aparece uma vez (guardado no celular). Pular conta como visto.
- Quem já tinha um PC pareado ao atualizar não é interrompido.
- Falha ao ler o que já foi visto = não mostrar.
- Tema claro e escuro, "Reduzir movimento", tamanho de texto e VoiceOver em português.

## Não objetivos

Ensinar todos os Ajustes; IA executando ações; métricas; mudar o agente.

## Abordagens

| Abordagem | Troca |
|---|---|
| **Apresentação + tour com `@wrack/react-native-tour-guide` (escolhida)** | A biblioteca mede, rola e recorta o destaque, só com JS e `react-native-svg` (roda no Expo Go). O cartão é nosso: o dela tem acessibilidade em inglês. |
| `react-native-nitro-spotlight` | Código nativo: não roda no Expo Go. |
| Só a apresentação | A pessoa lê antes de ver a tela e esquece. |

## Skill make-tour em React Native

A skill (`.claude/skills/make-tour`, MIT) foi escrita para web. Aqui valem o método (auditar telas; problema → benefício → demonstração → prática → próximo passo; textos curtos; um passo por elemento; pular alvo ausente) e o checklist que couber. **Não** valem: `data-tour-id`/DOM (usamos `TourTarget` pelo componente `Alvo`), pacote separado com registry e JSON schema, "IA executa", gamificação, analytics, e o fluxo de entrega dela (issue e PR).

## Arquivos

| Arquivo | Papel |
|---|---|
| `app/src/tutorial/textos.ts` | textos e ordem: é aqui que se muda o tutorial |
| `app/src/tutorial/visto.ts` | o que já foi visto (AsyncStorage) |
| `app/src/tutorial/Apresentacao.tsx` | as três páginas |
| `app/src/tutorial/tutorial.tsx` | provedor, `Alvo`, cartão, início automático |

## Teste

Versão web com um agente falso (nenhum comando real): primeira abertura, pular, parear, tour completo, toque bloqueado, PC desligado, usuário antigo, rever por Ajustes, claro e escuro. No iPhone, teste final do usuário.
