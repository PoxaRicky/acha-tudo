@echo off
set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
set "NODE_OPTIONS=--dns-result-order=ipv4first"
cd /d "%USERPROFILE%\Documents\Acha-tudo"
if not exist "dados" mkdir "dados"
if not exist ".next\BUILD_ID" (
  echo [%date% %time%] Gerando build de producao inicial... >> "dados\acha-tudo.log"
  call npm.cmd run build >> "dados\acha-tudo.log" 2>&1
)
echo [%date% %time%] Iniciando Acha-Tudo em modo producao... >> "dados\acha-tudo.log"
"%LOCALAPPDATA%\Programs\nodejs\node.exe" scripts\tudo.mjs --prod >> "dados\acha-tudo.log" 2>&1
