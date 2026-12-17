@echo off
rem Sobe a versao web do app (Expo) para testar no navegador: porta 8081, ou a da variavel PORT
rem (o navegador embutido do Claude passa outra porta quando a 8081 esta ocupada pelo launcher).
set "PATH=C:\Program Files\nodejs;%PATH%"
if "%PORT%"=="" set "PORT=8081"
cd /d "%~dp0..\app"
npx expo start --web --port %PORT%
