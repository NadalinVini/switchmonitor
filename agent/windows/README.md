# Agente do PC (Windows)

API HTTP que troca a entrada dos monitores via DDC/CI (Dxva2). O app do iPhone fala com ele. Contrato da API: [docs/arquitetura.md](../../docs/arquitetura.md).

## Rodar

```powershell
dotnet run --project agent/windows
```

Na primeira execução ele cria `%USERPROFILE%\.switchmonitor\agent.json` com nome, porta (7480) e um **token**. O console mostra a URL e o token para cadastrar no app. Para usar outro arquivo, defina a variável `SWITCHMONITOR_CONFIG`.

Para ver o token depois:

```powershell
(Get-Content "$env:USERPROFILE\.switchmonitor\agent.json" | ConvertFrom-Json).token
```

## Liberar no firewall (uma vez, PowerShell como administrador)

```powershell
New-NetFirewallRule -DisplayName "SwitchMonitor Agent" -Direction Inbound -Protocol TCP -LocalPort 7480 -Profile Private -Action Allow
```

A rede do PC precisa estar como **Privada** no Windows.

## Iniciar junto com o Windows

O agente precisa rodar **na sessão do usuário** (não como serviço), porque a API de monitores só enxerga a área de trabalho logada.

```powershell
dotnet publish agent/windows -c Release -o "$env:USERPROFILE\.switchmonitor\agent"
```

```powershell
$exe = "$env:USERPROFILE\.switchmonitor\agent\SwitchMonitor.Agent.exe"; Register-ScheduledTask -TaskName "SwitchMonitor Agent" -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME) -Action (New-ScheduledTaskAction -Execute $exe) -Settings (New-ScheduledTaskSettingsSet -ExecutionTimeLimit 0 -AllowStartIfOnBatteries) -RunLevel Limited
```

## Testar sem o app

```powershell
Invoke-RestMethod http://localhost:7480/health
```

```powershell
$t = (Get-Content "$env:USERPROFILE\.switchmonitor\agent.json" | ConvertFrom-Json).token; Invoke-RestMethod http://localhost:7480/monitors -Headers @{ "X-Switch-Token" = $t }
```
