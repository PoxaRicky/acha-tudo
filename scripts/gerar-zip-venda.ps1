param(
  [string]$Saida = "dist\Acha-Tudo-Entrega.zip"
)

$ErrorActionPreference = "Stop"
$raiz = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$destinoZip = if ([System.IO.Path]::IsPathRooted($Saida)) { $Saida } else { Join-Path $raiz $Saida }
$dirDestino = Split-Path -Parent $destinoZip

if (-not (Test-Path $dirDestino)) {
  New-Item -ItemType Directory -Path $dirDestino -Force | Out-Null
}
if (Test-Path $destinoZip) {
  Remove-Item $destinoZip -Force
}

$staging = Join-Path ([System.IO.Path]::GetTempPath()) ("acha-tudo-zip-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
$pastaInterna = Join-Path $staging "Acha-Tudo"
New-Item -ItemType Directory -Path $pastaInterna -Force | Out-Null

Write-Host "Preparando arquivos limpos para o ZIP de venda..." -ForegroundColor Cyan

# Copia tudo exceto pastas/arquivos privados, pesados ou de dev/demo
$excluirDirs = @(
  "node_modules", ".next", "out", "dist", ".git",
  "dados", ".sessao", "backups", "midia", "users"
)

$robocopyArgs = @(
  $raiz,
  $pastaInterna,
  "/E",
  "/NFL", "/NDL", "/NJH", "/NJS", "/NP",
  "/XD"
) + $excluirDirs + @(
  "/XF", "*.db", "*.db-wal", "*.db-shm", "*.log", "*.old", "*.tsbuildinfo",
  ".env", ".env.local", ".espelho.json", ".instancias.json", ".DS_Store"
)

& robocopy @robocopyArgs | Out-Null
if ($LASTEXITCODE -gt 7) {
  throw "Falha ao copiar arquivos para o staging (robocopy exit $LASTEXITCODE)."
}

# Remove qualquer pasta .sessao-* dentro de servicos/whatsapp caso exista
Get-ChildItem -Path (Join-Path $pastaInterna "servicos\whatsapp") -Directory -Filter ".sessao*" -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force

# Garante estrutura vazia de dados/
$dadosVazia = Join-Path $pastaInterna "dados"
New-Item -ItemType Directory -Path $dadosVazia -Force | Out-Null
New-Item -ItemType File -Path (Join-Path $dadosVazia ".gitkeep") -Force | Out-Null

# Compacta
Compress-Archive -Path $pastaInterna -DestinationPath $destinoZip -CompressionLevel Optimal
Remove-Item $staging -Recurse -Force

$tamanhoMb = [Math]::Round((Get-Item $destinoZip).Length / 1MB, 2)
Write-Host "[OK] ZIP de entrega criado em: $destinoZip ($tamanhoMb MB)" -ForegroundColor Green
