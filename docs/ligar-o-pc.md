# Ligar e desligar o PC

O SwitchMonitor desliga o PC (app, comando, tecla, bandeja) e o PC liga por **Wake-on-LAN** (WoL). O que for configuração de BIOS, senha e Windows é com você, uma vez só. Origem: Parte 3 do [spec de 2026-12-20](superpowers/specs/2026-12-20-modos-gatilhos-e-ligar-pc-design.md).

## Configuração única (feita por você)

1. **BIOS** (ASUS → Advanced → APM Configuration):
   - **Power On By PCI-E = Enabled**;
   - **ErP Ready = Disabled**.
2. **Windows Hello.** Configurações → Contas → Opções de entrada: desligue "permitir apenas a entrada do Windows Hello para contas Microsoft neste dispositivo".
3. **Login automático:**
   1. Win+R → `netplwiz`.
   2. Desmarque "Os usuários devem digitar um nome de usuário e uma senha para usar este computador".
   3. Informe o e-mail e a **senha da conta Microsoft** (não o PIN).

   Se a caixa não aparecer, use o Sysinternals Autologon.
4. **Telas de boas-vindas.** Configurações → Sistema → Notificações → Configurações adicionais: desmarque a experiência de boas-vindas após atualizações e as sugestões para "concluir a configuração". Elas aparecem no primeiro login depois de uma atualização grande e pedem teclado e mouse.
5. **Suspensão.** Mantenha "Suspender após" e "Hibernar após" em Nunca. Em Opções de entrada, ponha "Se você esteve ausente, quando o Windows deve exigir que você entre novamente?" em **Nunca**: até uma suspensão ou hibernação pelo menu Iniciar volta sem parar no PIN.
6. **IP.** Recomendado: reservar o IP do PC no roteador. `<hostname>.local` também funciona.
7. **Inicialização Rápida:** deixe ligada. Se o teste mostrar que o WoL não liga o PC depois de desligar pelo menu Iniciar, desligue-a. O "Desligar" do SwitchMonitor não depende dela: ele faz desligamento completo (`shutdown /s`, sem `/hybrid`).

## Como ligar

1. Alguém manda o pacote WoL (broadcast, porta 9) para o MAC do PC. O MAC vem em `GET /health` (campo `mac`). Pode ser o **app SwitchMonitor pela ponte no Mac** (botão "Ligar o PC"), um app de WoL nos Atalhos do iPhone ou a caixa da sala. O app não manda o WoL direto (o Expo Go não manda pacotes UDP): ele pede ao Mac mini, sempre ligado, pela ponte (`agent/mac-bridge`, porta 7482). Para isso, instale a ponte no Mac ([agent/mac-bridge/README.md](../agent/mac-bridge/README.md)) e preencha endereço e token em Configurações → Atalhos → Ponte no Mac. O app lembra o MAC do PC da última vez que o viu ligado; sem ponte configurada, o botão abre o Atalho "Ligar o PC".
2. O PC liga e o Windows entra sozinho; o launcher sobe pelo início automático e o agente passa a responder em `/health`.
3. O PC **não aplica modo nenhum sozinho** ao ligar: quem pediu o modo espera o agente responder e então o aplica.
4. Pelo botão do gabinete, o PC liga com as telas que o Windows lembrar. Se os monitores estiverem no Mac, a tecla "Mesa" resolve.

## Como desligar

- **Pelo SwitchMonitor** (app, comando `switchmonitor desligar`, tecla, bandeja): o agente aplica a regra "Ao desligar o PC" (os monitores ligados no Windows passam para a entrada do Mac), grava no histórico e chama `shutdown /s /f /t 5`. Programas abertos fecham sem salvar; o app confirma antes. Pedidos repetidos em 30 s são ignorados.
- **Por fora** (menu Iniciar, Steam, Windows Update): o launcher tenta aplicar a mesma regra, em até 2 s, sem travar o desligamento. Num **reinício** a regra não vale (o tipo vem do evento 1074). Se não der para distinguir, a regra vale.
- Se outro programa cancelar o desligamento (por exemplo, um documento sem salvar), a mesa pode já ter ido para o Mac. A tecla "Mesa" traz o PC de volta.
- Queda de energia ou travamento: nada acontece.

## Riscos aceitos

- Quem ligar o PC entra na conta.
- A senha da conta Microsoft fica guardada no Windows, criptografada.
- Se a senha mudar, o login automático para de funcionar: o PC fica na tela de entrada, e a caixa e os atalhos avisam que ele não respondeu.

## Conta local só para jogos (alternativa à conta Microsoft)

Quando a senha da conta Microsoft não é conhecida, ou para não guardá-la no Windows, use uma conta local de administrador **sem senha** e faça o login automático nela. O PIN do Windows Hello não serve para o login automático.

1. **Criar a conta:** num PowerShell **como administrador**:
   ```powershell
   New-LocalUser -Name Jogos -FullName Jogos -NoPassword
   Set-LocalUser -Name Jogos -PasswordNeverExpires $true
   Add-LocalGroupMember -SID S-1-5-32-544 -Member Jogos
   ```
2. **Primeiro login:** saia da conta atual e entre na conta **Jogos**. Responda às telas de privacidade do primeiro acesso, que só aparecem uma vez.
3. **Levar o SwitchMonitor:** com o SwitchMonitor fechado em todas as contas, rode na conta Jogos, num PowerShell **como administrador**:
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\Git\switchmonitor\scripts\migrar-para-conta.ps1 -De usuario
   ```
   O script copia token e cadastro (o iPhone continua pareado), cria o atalho, instala o comando `switchmonitor`, liga o início automático nesta conta e abre o SwitchMonitor.
4. **Login automático:** `netplwiz` → selecione **Jogos** → desmarque "Os usuários devem digitar um nome de usuário e uma senha…" → OK → nome de usuário `Jogos`, senha **em branco** nas duas caixas.
5. **Na conta antiga:** desligue "Iniciar com o Windows" na bandeja dela, para não haver dois SwitchMonitor disputando a porta 7480.
6. **Steam e jogos:** entre na Steam na conta Jogos; se a biblioteca estiver em outra pasta ou disco, adicione-a em Steam → Configurações → Armazenamento.

Riscos: a conta Jogos é administradora e não tem senha. Quem ligar o PC ou sentar nele tem acesso total, e o Windows pode avisar que a conta está sem senha. A conta antiga continua existindo e pode entrar pelo PIN quando precisar.
