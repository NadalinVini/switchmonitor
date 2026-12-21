<#
.SYNOPSIS
  Leva o SwitchMonitor de uma conta do Windows para a conta em que este script roda.

.DESCRIPTION
  Rode logado na conta NOVA (por exemplo, a conta de jogos), num PowerShell aberto como administrador.
  O script:
    1. copia a pasta .switchmonitor da conta antiga (token, cadastro, histórico e ícone), para o
       iPhone continuar pareado sem ler o QR de novo;
    2. cria o atalho na Área de Trabalho e instala o comando `switchmonitor` nesta conta;
    3. liga o "Iniciar com o Windows" nesta conta;
    4. abre o SwitchMonitor.
  Não mexe na conta antiga. Feche o SwitchMonitor da conta antiga antes, se ela estiver aberta.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\migrar-para-conta.ps1 -De vinin
#>
param(
    [Parameter(Mandatory)] [string] $De,
    [string] $Exe = (Join-Path $PSScriptRoot '..\agent\windows\bin\Debug\net10.0-windows\SwitchMonitor.Agent.exe')
)
$ErrorActionPreference = 'Stop'

if ($env:USERNAME -eq $De) { throw "Rode este script logado na conta nova, não na conta '$De'." }
$Exe = (Resolve-Path $Exe).Path
$origem = Join-Path (Split-Path $env:USERPROFILE -Parent) "$De\.switchmonitor"
$destino = Join-Path $env:USERPROFILE '.switchmonitor'

if (Get-Process SwitchMonitor.Agent -ErrorAction SilentlyContinue) {
    throw 'O SwitchMonitor está aberto. Feche pela bandeja (Sair) em todas as contas e rode de novo.'
}
if (-not (Test-Path $origem)) {
    throw "Não achei $origem. Abra este PowerShell como administrador para ler a pasta da outra conta."
}

if (Test-Path (Join-Path $destino 'agent.json')) {
    Write-Host "Esta conta já tem $destino\agent.json; mantive o que estava."
} else {
    New-Item -ItemType Directory -Force $destino | Out-Null
    foreach ($f in 'agent.json', 'setup.json', 'setup.json.bak', 'history.json', 'importado-do-celular.json', 'SwitchMonitor.ico') {
        $p = Join-Path $origem $f
        if (Test-Path $p) { Copy-Item $p $destino }
    }
    # Só esta conta (e o sistema) lê a pasta com o token.
    icacls $destino /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
    Write-Host "Copiei token, cadastro e histórico de '$De' para $destino."
}

& $Exe --create-shortcut
& $Exe --install-command
New-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'SwitchMonitor' `
    -Value "`"$Exe`"" -PropertyType String -Force | Out-Null
Write-Host 'Iniciar com o Windows: ligado nesta conta.'

Start-Process $Exe
Write-Host 'SwitchMonitor aberto. No iPhone, feche e reabra o app: ele continua pareado.'
