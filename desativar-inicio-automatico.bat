@echo off
chcp 65001 >nul
set "ATALHO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Acha-Tudo.lnk"
if exist "%ATALHO%" del "%ATALHO%"
echo  [OK] Inicio automatico desativado. Para ligar manualmente, use o iniciar.bat
pause
