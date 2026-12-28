@echo off
cd /d "%~dp0"
set NODE_OPTIONS=--dns-result-order=ipv4first
set PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%
if not exist dados mkdir dados
echo [%date% %time%] Iniciando Acha-Tudo em modo producao... >> dados\acha-tudo.log
node scripts\tudo.mjs --prod >> dados\acha-tudo.log 2>&1
