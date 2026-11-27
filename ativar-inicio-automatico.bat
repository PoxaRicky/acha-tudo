@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "ATALHO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Acha-Tudo.lnk"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%ATALHO%'); $s.TargetPath='%~dp0iniciar.bat'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.Description='Acha-Tudo - inicio automatico'; $s.Save()"
if exist "%ATALHO%" (
  echo  [OK] Pronto! O Acha-Tudo vai ligar sozinho sempre que o computador iniciar.
) else (
  echo  [ERRO] Nao consegui criar o inicio automatico.
)
if /i not "%~1"=="silencioso" pause
