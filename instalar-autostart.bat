@echo off
cd /d "%~dp0"
schtasks /Create /TN "AchaTudo" /TR "wscript.exe \"%~dp0iniciar-oculto.vbs\"" /SC ONLOGON /RL HIGHEST /F
if %ERRORLEVEL% EQU 0 (
  echo Auto-start configurado! O Acha-Tudo vai iniciar oculto automaticamente ao ligar o Windows.
  wscript.exe "%~dp0iniciar-oculto.vbs"
) else (
  echo Falha ao registrar tarefa. Execute como Administrador se necessario.
)
pause
