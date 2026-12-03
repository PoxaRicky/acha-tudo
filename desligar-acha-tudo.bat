@echo off
cd /d "%~dp0"
schtasks /End /TN "AchaTudo" >nul 2>&1
taskkill /F /IM node.exe >nul 2>&1
echo Acha-Tudo desligado com sucesso!
timeout /t 2 >nul
