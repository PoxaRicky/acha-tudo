@echo off
chcp 65001 >nul
title Acha-Tudo - Servico em Execucao
set "RAIZ=%~dp0.."
for %%I in ("%RAIZ%") do set "RAIZ=%%~fI"
cd /d "%RAIZ%"

set "PATH=%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%PATH%"
set "NODE_OPTIONS=--dns-result-order=ipv4first"

if not exist "dados" mkdir "dados"
if not exist "node_modules" (
  echo [%date% %time%] Dependencias nao encontradas. Execute Instalar-Acha-Tudo.bat primeiro. >> "dados\acha-tudo.log"
  exit /b 1
)

if not exist ".next\BUILD_ID" (
  echo [%date% %time%] Gerando build de producao inicial... >> "dados\acha-tudo.log"
  call npm.cmd run build >> "dados\acha-tudo.log" 2>&1
)

:loop
echo [%date% %time%] Iniciando Acha-Tudo em modo producao... >> "dados\acha-tudo.log"
call node.exe "scripts\tudo.mjs" --prod >> "dados\acha-tudo.log" 2>&1
echo [%date% %time%] Acha-Tudo encerrado. Reiniciando em 10 segundos... >> "dados\acha-tudo.log"
timeout /t 10 /nobreak >nul
goto loop
