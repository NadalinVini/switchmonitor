# Política de privacidade do SwitchMonitor

> **Rascunho, versão de 29/12/2026.** Precisa da revisão do responsável, que deve preencher o contato, antes da publicação na App Store.

O SwitchMonitor não tem conta, não tem anúncios e não rastreia você. O app fala direto com o seu computador, pela sua rede.

## O que fica com você

| Dado | Onde fica |
|---|---|
| Modos, monitores, computadores, TV e histórico | No seu PC |
| Endereço do PC e chave de acesso (token) | No seu celular. A chave fica no Keychain do iPhone e não vai para outro aparelho em backups. |
| Demonstração, se você a usar | No seu celular |
| Os 20 erros mais recentes do app | No seu celular, já sem nomes, endereços, números de série e chaves |

## O que pode sair do celular, só se você quiser

**Relatórios de erro.** Vêm desligados. Se você autorizar, o app avisa quando algo falha, para o problema ser corrigido. Vão o texto do erro, a parte do app em que ele aconteceu e a versão do app. Antes de sair, o app tira nomes de aparelhos, endereços, números de série e chaves. Não há nada que identifique você ou o seu celular entre um relatório e outro. O serviço que recebe é o Sentry (Functional Software, Inc.). Como em qualquer conexão com a internet, ele vê o endereço IP de quem envia; o app pede que esse endereço não seja guardado.

Você liga e desliga isso em **Ajustes → Privacidade**. O app funciona igual sem os relatórios.

**Pedidos ao suporte.** Só saem quando você toca em enviar, pelo app que você escolher. Antes, o app mostra o texto exato que vai ser enviado, e você pode deixar as informações do app de fora.

## O que o app pede ao celular

- **Rede local:** para falar com o seu PC. A busca de TVs e computadores só acontece quando você toca nela.
- **Câmera:** só para ler o QR code do seu PC. Nenhuma imagem é guardada nem enviada.

## Por quanto tempo

- Os erros guardados no celular são trocados pelos mais novos. Você apaga todos em Ajustes → Privacidade.
- Relatórios enviados: até 90 dias.
- Para apagar os pareamentos: Ajustes → Avançado → Restaurar app. Para apagar os dados do PC: desinstale o programa e apague a pasta `.switchmonitor` do seu usuário.

## Seus direitos

Você pode pedir informações, correção ou exclusão do que enviou ao suporte, conforme a LGPD. Os relatórios de erro são anônimos, então não dá para achar os de uma pessoa específica.

<!-- TODO(publicar): preencher o responsável e o contato (docs/antes-de-publicar.md). -->
**Responsável:** _a preencher_. **Contato:** _a preencher_.

Se esta política mudar, a data no topo muda junto, e o app pede a sua autorização de novo se passar a coletar algo a mais.
