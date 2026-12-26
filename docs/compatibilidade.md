# Compatibilidade dos monitores

O SwitchMonitor troca a entrada pelo **DDC/CI**, um canal de controle que passa pelo próprio cabo de vídeo. O comando é padrão (VCP `0x60`), mas quem decide se obedece é o firmware do monitor. Teste o seu antes de configurar o resto.

## Teste o seu monitor em 5 minutos

No PC com Windows, com o cabo de vídeo ligado direto (sem dock nem hub):

1. No menu do próprio monitor, ative **DDC/CI**. Em alguns modelos ele vem desligado.
2. Na raiz do repositório, liste os monitores. Este comando só lê:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\ddc-probe.ps1
   ```

3. Deixe o outro computador ligado e com sinal. Mande o monitor para a entrada dele, usando o índice da lista e o código da tabela abaixo:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\ddc-probe.ps1 -Index 0 -SetInput 0x11
   ```

4. Traga de volta com o código da entrada do PC (por exemplo, `-SetInput 0x0F`). Se não voltar, use o botão do monitor.

| Resultado | O que significa |
|---|---|
| Foi e voltou | Compatível. |
| Foi, mas não voltou | O monitor só obedece à entrada que está na tela. O PC consegue mandá-lo embora, mas não trazê-lo. |
| Piscou e continuou igual | O firmware recebe o comando e não troca. Confira o código; alguns modelos usam um comando próprio, que o SwitchMonitor não envia. |
| Não aparece ou dá erro | Sem DDC/CI: opção desligada no menu, dock ou hub no caminho, ou uma TV. |

## Códigos de entrada

| Código | Entrada |
|---|---|
| `0x01` (1) | VGA 1 |
| `0x0F` (15) | DisplayPort 1 |
| `0x10` (16) | DisplayPort 2 |
| `0x11` (17) | HDMI 1 |
| `0x12` (18) | HDMI 2 |
| `0x1B` (27) | USB-C (varia por fabricante) |

É uma convenção, não uma garantia. O agente lê do monitor a lista de entradas aceitas e sugere os códigos; dá para corrigir em **Ajustes → Monitores**.

## O que aprendemos testando

- **Mande sempre o código da entrada desejada.** Ler a entrada atual e "alternar" não é confiável em todos os monitores.
- **A leitura de `0x60` pode vir com 2 bytes** (`0x0F0F`). A entrada é o byte baixo.
- **Um monitor desligado no Windows não responde ao DDC.** O agente liga a tela, espera ela responder, troca a entrada e a desliga de novo, se for o caso.
- **TVs costumam não ter DDC/CI.** Elas ainda entram nos modos: o Windows liga e desliga a tela e muda o som, só não troca a entrada da TV.
- **O IP do PC pode mudar.** O app procura o PC por `<nome-do-pc>.local` e depois pela rede. Reservar o IP no roteador evita a busca.
- **Saídas de som HDMI somem quando a tela desliga.** Por isso o agente liga as telas antes de trocar o som.

## Casos conhecidos

Relatos públicos de outros projetos, não testes nossos:

- Alguns monitores LG ignoram o `0x60` e usam um comando próprio ([wiki do ddcutil](https://github.com/rockowitz/ddcutil/wiki/Switching-input-source-on-LG-monitors)).
- Há monitores que só aceitam o comando vindo da entrada ativa ([discussão no ddcctl](https://github.com/kfix/ddcctl/issues/78)).
- Alguns Samsung têm códigos diferentes do padrão ([wiki do ddcutil](https://github.com/rockowitz/ddcutil/wiki/Samsung)).

## Para saber mais

- [Display Data Channel](https://en.wikipedia.org/wiki/Display_Data_Channel), na Wikipedia
- [`SetVCPFeature`](https://learn.microsoft.com/en-us/windows/win32/api/lowlevelmonitorconfigurationapi/nf-lowlevelmonitorconfigurationapi-setvcpfeature), a função do Windows que o agente usa
- [ControlMyMonitor](https://www.nirsoft.net/utils/control_my_monitor.html), para explorar os comandos do seu monitor no Windows
- [m1ddc](https://github.com/waydabber/m1ddc), a troca pelo lado do Mac

Testou um modelo? Abra uma issue com o modelo, o tipo de cabo e o resultado. Não inclua número de série.
