@echo off
rem Sobe a versao web do app (Expo) na porta 8081, para testar no navegador.
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "%~dp0..\app"
npx expo start --web --port 8081
