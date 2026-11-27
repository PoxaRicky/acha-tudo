@echo off
chcp 65001 >nul
title Acha-Tudo - Instalador
color 0E
cd /d "%~dp0"
echo.
echo  =========================================================
echo     ACHA-TUDO  ^|  Ofertas no Piloto Automatico
echo     por Henrique Campos (@rique.campos7)
echo  =========================================================
echo.
where node >nul 2>nul
if %errorlevel% neq 0 (
  color 0C
  echo  [ERRO] Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e rode este arquivo de novo.
  start https://nodejs.org
  pause
  exit /b 1
)
for /f "tokens=1 delims=." %%v in ('node -v') do set NODE_MAJOR=%%v
set NODE_MAJOR=%NODE_MAJOR:v=%
if %NODE_MAJOR% LSS 22 (
  color 0C
  echo  [ERRO] Seu Node.js e antigo. Instale o Node.js 22 ou mais novo em https://nodejs.org
  start https://nodejs.org
  pause
  exit /b 1
)
echo  [1/4] Instalando o painel...
call npm install
if %errorlevel% neq 0 ( color 0C & echo  [ERRO] Falha ao instalar o painel. & pause & exit /b 1 )
echo.
echo  [2/4] Instalando o motor do WhatsApp...
pushd servicos\whatsapp
call npm install
popd
echo.
echo  [3/4] Ativando inicio automatico com o Windows...
call "%~dp0ativar-inicio-automatico.bat" silencioso
echo.
echo  [4/4] Ligando o Acha-Tudo...
start "" cmd /c "timeout /t 8 /nobreak >nul && start http://localhost:3000"
call npm run tudo
