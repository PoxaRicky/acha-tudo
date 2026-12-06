# Guia do Desenvolvedor — Acha-Tudo

Documentação técnica para manutenção, build, desenvolvimento local e empacotamento do ZIP de entrega.

## Requisitos
- Node.js **22.5+** (`npm` incluso)
- Windows 10/11 (para os scripts `.bat` e empacotamento `.zip`)

## Estrutura de pastas
```text
.
├── Instalar-Acha-Tudo.bat          # Instalador único de 1 clique para usuário final (Windows)
├── README.md                       # Guia simples em 3 passos para o comprador
├── scripts/
│   ├── tudo.mjs                    # Orquestrador (Painel Next.js + WhatsApp + Coletor + Piloto)
│   ├── iniciar.bat                 # Execução contínua em produção com auto-restart
│   ├── iniciar-oculto.vbs          # Executa iniciar.bat em segundo plano
│   ├── abrir-painel.vbs            # Usado pelo atalho da Área de Trabalho
│   ├── desligar.bat                # Encerra serviços locais com segurança
│   └── gerar-zip-venda.ps1         # Gera dist/Acha-Tudo-Entrega.zip limpo para venda
├── servicos/whatsapp/              # Microserviço Baileys (porta 4320)
├── src/
│   ├── app/(painel)/               # Páginas do painel web (Next.js App Router)
│   ├── app/api/                    # Rotas de API locais
│   ├── components/                 # Componentes de UI
│   └── lib/                        # Banco SQLite, coleta, parser, afiliados, disparador
├── extensao-chrome/                # Extensão auxiliar para Chrome
├── docs/                           # Documentação técnica e imagens
├── marca/                          # Assets da marca
├── public/                         # Arquivos estáticos públicos
└── dados/                          # Banco SQLite local (não versionado)
```

## Comandos de desenvolvimento

```bash
# Instalar dependências (raiz + serviço WhatsApp)
npm install
cd servicos/whatsapp && npm install && cd ../..

# Rodar em modo desenvolvimento (Next.js dev + WhatsApp + Coletor/Piloto)
npm run tudo

# Rodar em modo produção (baixo uso de CPU)
npm run build
npm run tudo:prod

# Checar tipagem TypeScript
npm run typecheck
cd servicos/whatsapp && npm run typecheck
```

## Gerar o ZIP de entrega (venda)

No PowerShell, na raiz do projeto:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\gerar-zip-venda.ps1
```

O arquivo final será criado em `dist/Acha-Tudo-Entrega.zip`, excluindo automaticamente:
- `node_modules/`, `.next/`, `out/`, `dist/`, `.git/`
- `dados/*.db*`, `dados/backups/`, `dados/midia/`, `dados/users/`, `*.log` (mantendo apenas `dados/` vazia)
- `servicos/whatsapp/.sessao*`, `.espelho.json`, `.instancias.json`
- `.env`, `.env.local`, `tsconfig.tsbuildinfo`
