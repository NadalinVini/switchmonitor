# Gera o programa do PC num arquivo só, que abre sem instalar o .NET: dist\SwitchMonitor.exe
# É o arquivo que vai nas versões publicadas (Releases) do GitHub. Não publica nada.
#
# Uso, na raiz do repositório:  powershell -ExecutionPolicy Bypass -File .\scripts\gerar-programa.ps1
# Compila numa pasta temporária: funciona com o SwitchMonitor aberto. A pasta dist/ fica fora do git.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$dist = Join-Path $raiz 'dist'
$temp = Join-Path ([IO.Path]::GetTempPath()) ('sm-programa-' + [Guid]::NewGuid().ToString('N'))
try {
    & dotnet publish (Join-Path $raiz 'agent\windows') -c Release -r win-x64 --self-contained `
        -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true `
        -p:DebugType=none --artifacts-path $temp -o (Join-Path $temp 'pronto') -v quiet -nologo
    if ($LASTEXITCODE -ne 0) { throw "dotnet publish falhou ($LASTEXITCODE)." }
    New-Item -ItemType Directory -Force $dist | Out-Null
    $exe = Join-Path $dist 'SwitchMonitor.exe'
    Copy-Item (Join-Path $temp 'pronto\SwitchMonitor.Agent.exe') $exe -Force
    $versao = (Get-Item $exe).VersionInfo.ProductVersion
    $hash = (Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  SwitchMonitor.exe" | Out-File (Join-Path $dist 'SwitchMonitor.exe.sha256') -Encoding ascii
    "SwitchMonitor $versao, $([math]::Round((Get-Item $exe).Length / 1MB)) MB"
    "SHA-256: $hash"
    $exe
} finally {
    if (Test-Path $temp) { Remove-Item $temp -Recurse -Force -Confirm:$false }
}
