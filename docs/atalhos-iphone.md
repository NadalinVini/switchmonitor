# Atalhos do iPhone

Receitas para aplicar um modo, ligar ou desligar o PC sem abrir o app SwitchMonitor, pelo app **Atalhos** do iPhone (Siri, widget, adesivo NFC, Tocar Atrás).

Os atalhos usam a mesma API que o app (ver [arquitetura.md](arquitetura.md)): um `POST` no agente do PC, com o token no cabeçalho `X-Switch-Token`.

> **Aviso:** o token dá acesso ao PC. Nunca o coloque em prints, no repositório ou em atalhos compartilhados (o iCloud permite compartilhar um atalho com o token dentro).

## O que você precisa

No app SwitchMonitor, abra **Configurações → Atalhos**. Ali estão, com botão "Copiar":

- o endereço do PC: `<hostname>.local` (vale mesmo que o IP mude) e o IP atual;
- a porta (`7480`);
- o MAC do PC (para ligar por Wake-on-LAN);
- a URL pronta de cada modo e a de desligar;
- o token (toque em "Mostrar o token" ou direto em "Copiar").

Nas receitas abaixo: `<hostname>` é o nome do PC, `<id>` é o id do modo e `<token>` é o token.

## 1. Atalho "<Modo>" (aplicar um modo)

1. Abra o app **Atalhos**, toque em **+** e dê ao atalho o nome do modo (por exemplo "Jogar na TV").
2. Adicione a ação **Obter Conteúdo do URL**.
3. URL: `http://<hostname>.local:7480/modes/<id>/apply?origin=iphone`
4. Toque em **Mostrar Mais** e ajuste:
   - **Método:** POST
   - **Cabeçalhos:** adicione `X-Switch-Token` com o valor `<token>`
   - **Corpo da Solicitação:** deixe vazio (ou JSON vazio)
5. Adicione **Obter Valor do Dicionário** em **Conteúdo do URL**, com a chave `ok`.
6. Adicione **Mostrar Notificação** e use o valor `ok` no texto: `true` = deu certo, `false` = algum passo falhou. Se preferir, mostre o dicionário inteiro (traz os passos de cada tela).

A resposta chega quando o modo termina de aplicar, então o atalho demora alguns segundos. A tela do monitor muda no meio: é o esperado.

O `origin=iphone` faz o histórico do app mostrar "Atalhos do iPhone" como origem.

## 1b. Atalho "Ligar o PC" (usado pelo botão do app)

O app no Expo Go não manda Wake-on-LAN. Por isso, quando o PC não responde, a tela inicial mostra o botão **Ligar o PC**, que abre o app Atalhos e roda um atalho **pelo nome**.

1. Crie um atalho chamado exatamente **Ligar o PC** (ou outro nome, e então ajuste o mesmo nome em Configurações → Atalhos → "Nome do atalho").
2. Coloque nele **só** a ação de Wake-on-LAN do app escolhido, com o MAC `<mac>` que aparece em Configurações → Atalhos. Sem Esperar e sem chamadas ao agente.
3. Depois de tocar no botão, o app volta a perguntar ao PC a cada 3 segundos, por até 3 minutos, e avisa "O PC ligou." quando ele responder.

## 2. Atalho "Ligar e <modo>" (PC desligado)

Para quando o PC está desligado e você quer ligar e já aplicar o modo.

1. Ação de **Wake-on-LAN** de um app que funcione nos Atalhos, mandando o pacote para o MAC do PC. O app que funciona será escolhido no teste 8 da spec e anotado em [descobertas.md](descobertas.md).
2. Ação **Esperar**, com o tempo que o PC leva para ligar e o agente responder (medido no teste 8; ainda a definir).
3. Depois, as ações da receita 1 (Obter Conteúdo do URL com POST no modo).

Se o PC já estiver ligado, a espera só atrasa: o modo é aplicado do mesmo jeito.

O WoL só funciona com o PC na rede por cabo (ou Wi-Fi com WoL ligado na BIOS e no Windows) e o iPhone na mesma rede.

## 3. Atalho "Desligar o PC"

1. Ação **Pedir Confirmação** (por exemplo, "Desligar o PC?"). Sem isso, um toque sem querer desliga o PC.
2. Ação **Obter Conteúdo do URL**:
   - URL: `http://<hostname>.local:7480/power/shutdown?origin=iphone`
   - Método: POST
   - Cabeçalho `X-Switch-Token` com o valor `<token>`
3. Opcional: **Mostrar Notificação** com o `ok` da resposta.

Se a regra "Ao desligar o PC" estiver ligada (Configurações → Energia), a mesa passa para o Mac antes de o PC desligar. O PC some da rede uns 5 segundos depois da resposta.

## Como disparar o atalho

- **Siri:** diga o nome do atalho ("E aí, Siri, Jogar na TV"). Use nomes curtos e distintos.
- **Widget:** adicione o widget do app Atalhos na Tela de Início ou no Centro de Controle e escolha o atalho.
- **Adesivo NFC:** em Atalhos → **Automação** → **+** → **NFC**, escaneie o adesivo, escolha o atalho e marque **Executar Imediatamente** (sem isso o iPhone pergunta antes de rodar).
- **Tocar Atrás:** em Ajustes → Acessibilidade → Toque → **Tocar Atrás**, associe um atalho a dois ou três toques.

## Com a caixa da sala pronta

Quando a caixa de 3 botões estiver montada, os atalhos ficam mais simples: ela liga o PC, espera e aplica o modo sozinha. Troque a ação do atalho por:

- URL: `http://<ip da caixa>/botao/<n>` (`<n>` = 1, 2 ou 3)
- Método: POST
- Cabeçalho `X-Switch-Token` com o mesmo `<token>` do PC

A caixa responde `202` na hora e trabalha em segundo plano (o atalho não precisa esperar). Responde `409` se já estiver trabalhando. Com isso não é preciso WoL nem "Esperar" no atalho.

## Atalho no Mac (opcional)

No Mac, o app **Atalhos** do macOS também faz tudo isso:

1. Crie o atalho com as mesmas ações das receitas acima.
2. Em Detalhes do atalho (ícone de informações), escolha **Adicionar Tecla de Atalho** e aperte a combinação desejada.
3. Para rodar de qualquer app, deixe o atalho disponível em **Usar como Serviço** ou na barra de menus.

Modos do Mac funcionam se o PC estiver ligado: quem troca as entradas é o PC.

## Se der erro

| Resposta | Significado |
|---|---|
| `401` | Token errado. Copie de novo em Configurações → Atalhos. |
| `404` | O modo `<id>` não existe. Confira o id na tela Atalhos. |
| `409` | O PC ainda não tem cadastro: abra o app uma vez. |
| Sem resposta | PC desligado, fora da rede, ou o iPhone não resolve `<hostname>.local`: use o IP atual no lugar. |
