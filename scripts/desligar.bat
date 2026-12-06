@echo off
chcp 65001 >nul
title Desligando Acha-Tudo
set "RAIZ=%~dp0.."
for %%I in ("%RAIZ%") do set "RAIZ=%%~fI"
cd /d "%RAIZ%"

echo.
echo  Desligando o Acha-Tudo com seguranca...
schtasks /End /TN "AchaTudo" >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'node|cmd' -and $_.CommandLine -match 'tudo\.mjs|acha-tudo|pega-oferta|next' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1
echo  [OK] Acha-Tudo desligado!
timeout /t 2 >nul
