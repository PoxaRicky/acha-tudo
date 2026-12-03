@echo off
chcp 65001 >nul
title Acha-Tudo - Rodando (NAO FECHE ESTA JANELA)
cd /d "%~dp0"
if not exist "node_modules" (
  echo Primeira vez? Rode o instalar.bat antes.
  pause
  exit /b 1
)
:loop
echo [%date% %time%] Iniciando Acha-Tudo...
start "" cmd /c "timeout /t 10 /nobreak >nul && start http://localhost:3000"
call npm run tudo:prod
echo [%date% %time%] O Acha-Tudo parou. Reiniciando em 10 segundos (feche a janela para desligar)...
timeout /t 10 /nobreak >nul
goto loop
