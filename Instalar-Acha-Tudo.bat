@echo off
chcp 65001 >nul
setlocal EnableExtensions EnableDelayedExpansion
title Acha-Tudo - Instalador Automatico
color 0E
cd /d "%~dp0"
set "RAIZ=%CD%"

:inicio
cls
echo.
echo  ================================================================
echo     ACHA-TUDO  ^|  Instalador Automatico (1 Clique)
echo     Ofertas e Achadinhos no Piloto Automatico
echo  ================================================================
echo.
echo   Este assistente vai preparar tudo sozinho no seu computador:
echo     1. Verificar seu Windows e o motor do sistema (Node.js)
echo     2. Instalar os componentes do painel e do WhatsApp
echo     3. Preparar o aplicativo e criar o atalho "Acha-Tudo"
echo     4. Ativar o inicio automatico e abrir o painel no navegador
echo.
echo   Tempo estimado: 3 a 8 minutos (na primeira vez).
echo   Nao feche esta janela ate aparecer a tela de conclusao.
echo.

:: ---------------------------------------------------------------
:: PASSO 1: Detectar Windows 10 / 11
:: ---------------------------------------------------------------
echo  [1/6] Verificando versao do Windows...
for /f "usebackq delims=" %%V in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "$v=[Environment]::OSVersion.Version; if ($v.Major -ge 10) { 'OK' } else { 'OLD' }"`) do set "WIN_OK=%%V"
if /i not "!WIN_OK!"=="OK" (
  set "ERRO_TITULO=Versao do Windows nao suportada"
  set "ERRO_MSG=O Acha-Tudo precisa do Windows 10 ou Windows 11."
  goto erro
)
echo        Windows 10/11 detectado com sucesso.
echo.

:: ---------------------------------------------------------------
:: PASSO 2: Verificar ou instalar Node.js 22+ LTS
:: ---------------------------------------------------------------
echo  [2/6] Verificando o motor Node.js (versao 22 ou superior)...
call :atualizar_path_node
call :checar_node
if "!NODE_OK!"=="1" (
  echo        Node.js v!NODE_VER! pronto para uso.
  goto passo3
)

echo        Node.js 22+ nao encontrado. Tentando instalar automaticamente...
echo        (Se o Windows pedir permissao, clique em "Sim".)
echo.

where winget >nul 2>nul
if %errorlevel% equ 0 (
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements --silent
  call :atualizar_path_node
  call :checar_node
  if "!NODE_OK!"=="1" (
    echo        Node.js v!NODE_VER! instalado automaticamente!
    goto passo3
  )
)

echo        Baixando instalador oficial do Node.js 22 LTS...
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $idx = Invoke-RestMethod 'https://nodejs.org/dist/index.json'; $lts = ($idx | Where-Object { $_.version -like 'v22.*' } | Select-Object -First 1).version; if (-not $lts) { $lts = 'v22.14.0' }; $arch = if ([Environment]::Is64BitOperatingSystem) { 'x64' } else { 'x86' }; $url = \"https://nodejs.org/dist/$lts/node-$lts-$arch.msi\"; $out = Join-Path $env:TEMP 'nodejs-22-lts.msi'; Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing; Start-Process msiexec.exe -ArgumentList \"/i `\"$out`\" /qn /norestart\" -Wait } catch { exit 1 }"
call :atualizar_path_node
call :checar_node
if "!NODE_OK!"=="1" (
  echo        Node.js v!NODE_VER! instalado automaticamente!
  goto passo3
)

:: Fallback amigavel se o sistema bloquear instalacao silenciosa
start "" "https://nodejs.org/pt"
set "ERRO_TITULO=Precisamos instalar o Node.js 22 LTS primeiro"
set "ERRO_MSG=Nao foi possivel concluir a instalacao automatica do Node.js. Abrimos o site oficial (nodejs.org) no seu navegador: clique no botao verde 'LTS', instale clicando em Avancar e depois clique em 'Tentar novamente' aqui."
goto erro

:: ---------------------------------------------------------------
:: PASSO 3: Instalar dependencias da raiz e do WhatsApp
:: ---------------------------------------------------------------
:passo3
echo.
echo  [3/6] Instalando componentes do painel (pode levar alguns minutos)...
if not exist "dados" mkdir "dados"
call npm.cmd install --no-audit --no-fund
if %errorlevel% neq 0 (
  set "ERRO_TITULO=Falha ao baixar componentes do painel"
  set "ERRO_MSG=Verifique sua conexao com a internet e clique em Tentar novamente."
  goto erro
)

echo.
echo  [4/6] Instalando motor do WhatsApp...
pushd "%RAIZ%\servicos\whatsapp"
call npm.cmd install --no-audit --no-fund
set "WA_ERR=%errorlevel%"
popd
if !WA_ERR! neq 0 (
  set "ERRO_TITULO=Falha ao instalar o motor do WhatsApp"
  set "ERRO_MSG=Verifique sua conexao com a internet e clique em Tentar novamente."
  goto erro
)

:: ---------------------------------------------------------------
:: PASSO 5: Build de producao
:: ---------------------------------------------------------------
echo.
echo  [5/6] Preparando aplicativo para rodar rapido (build de producao)...
call npm.cmd run build
if %errorlevel% neq 0 (
  set "ERRO_TITULO=Falha ao preparar o aplicativo"
  set "ERRO_MSG=Algo impediu a preparacao final dos arquivos. Clique em Tentar novamente."
  goto erro
)

:: ---------------------------------------------------------------
:: PASSO 6: Atalho na Area de Trabalho + Inicio automatico + Abrir painel
:: ---------------------------------------------------------------
echo.
echo  [6/6] Criando atalho na Area de Trabalho e ativando inicio automatico...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$desktop = [Environment]::GetFolderPath('Desktop'); " ^
  "$startup = [Environment]::GetFolderPath('Startup'); " ^
  "$vbs = Join-Path '%RAIZ%' 'scripts\iniciar-oculto.vbs'; " ^
  "$abrir = Join-Path '%RAIZ%' 'scripts\abrir-painel.vbs'; " ^
  "$s1 = $ws.CreateShortcut((Join-Path $desktop 'Acha-Tudo.lnk')); " ^
  "$s1.TargetPath = 'wscript.exe'; " ^
  "$s1.Arguments = '\"' + $abrir + '\"'; " ^
  "$s1.WorkingDirectory = '%RAIZ%'; " ^
  "$s1.Description = 'Abrir painel Acha-Tudo'; " ^
  "$s1.Save(); " ^
  "$s2 = $ws.CreateShortcut((Join-Path $startup 'Acha-Tudo.lnk')); " ^
  "$s2.TargetPath = 'wscript.exe'; " ^
  "$s2.Arguments = '\"' + $vbs + '\"'; " ^
  "$s2.WorkingDirectory = '%RAIZ%'; " ^
  "$s2.Description = 'Acha-Tudo - Inicio automatico'; " ^
  "$s2.Save()"

if %errorlevel% neq 0 (
  echo        [AVISO] Nao consegui criar o atalho automatico, mas o sistema vai abrir mesmo assim.
) else (
  echo        Atalho "Acha-Tudo" criado na Area de Trabalho e inicio automatico ativado!
)

echo.
echo  Ligando o Acha-Tudo em segundo plano e abrindo o painel...
wscript.exe "%RAIZ%\scripts\iniciar-oculto.vbs"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ok = $false; " ^
  "for ($i = 0; $i -lt 30; $i++) { " ^
  "  try { $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 3000); $c.Close(); $ok = $true; break } catch { Start-Sleep -Seconds 2 } " ^
  "}; " ^
  "Start-Process 'http://localhost:3000'"

color 0A
echo.
echo  ================================================================
echo     TUDO PRONTO! O Acha-Tudo foi instalado e ja esta aberto.
echo  ================================================================
echo.
echo   O painel abriu no seu navegador em: http://localhost:3000
echo   Proximos passos dentro do painel:
echo     1. Crie sua conta local
echo     2. Cole seus codigos de afiliado em "Contas de Afiliado"
echo     3. Leia o QR Code do WhatsApp em "Conexoes"
echo.
echo   O Acha-Tudo ligara sozinho toda vez que voce ligar o Windows.
echo   (Voce pode desativar isso a qualquer momento na aba "Conta".)
echo.
pause
exit /b 0

:: ---------------------------------------------------------------
:: Funcoes auxiliares
:: ---------------------------------------------------------------
:atualizar_path_node
set "PATH=%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%APPDATA%\npm;%PATH%"
exit /b 0

:checar_node
set "NODE_OK=0"
set "NODE_VER="
where node >nul 2>nul
if %errorlevel% neq 0 exit /b 0
for /f "tokens=1 delims=." %%v in ('node -v 2^>nul') do set "NODE_MAJ=%%v"
for /f "delims=" %%v in ('node -v 2^>nul') do set "NODE_VER=%%v"
set "NODE_MAJ=!NODE_MAJ:v=!"
set "NODE_VER=!NODE_VER:v=!"
if !NODE_MAJ! GEQ 22 set "NODE_OK=1"
exit /b 0

:erro
color 0C
echo.
echo  ================================================================
echo     OPS! A instalacao precisou parar
echo  ================================================================
echo.
echo   O que aconteceu:
echo   !ERRO_TITULO!
echo.
echo   Como resolver:
echo   !ERRO_MSG!
echo.
set /p "ESCOLHA=  Digite T para tentar novamente ou S para sair [T/S]: "
if /i "!ESCOLHA!"=="T" goto inicio
if /i "!ESCOLHA!"=="S" exit /b 1
goto inicio
