# Acha-Tudo

Plataforma completa de automação de ofertas para afiliados no piloto automático: coleta promoções em tempo real, limpa textos, converte links com a sua tag de afiliado, bloqueia ofertas repetidas e dispara no WhatsApp (multi-instância e multiusuário), Telegram, Webhook e Vitrine Pública.

---

## Recursos principais

- **Fontes & Espelho** — Fontes gratuitas do Brasil (Promobit com resolução direta do link da loja, Canaltech, Adrenaline, TudoCelular, Tecnoblog) + feeds RSS + espelhamento de grupos do WhatsApp.
- **Esteira & Fila** — Kanban com movimentação em lote, limpeza com confirmação e 15s para desfazer, filtro **Só com afiliado**, travas anti-ban e **Piloto Automático**.
- **Troca de link de afiliado** — Amazon, Mercado Livre (`matt_word` + `matt_tool`), Shopee (Open API ou Affiliate ID), AliExpress e Awin, limpando rastreadores de terceiros.
- **Disparo multi-canal** — WhatsApp por QR Code (Baileys multi-instância com envio automático de foto do produto), Telegram, Evolution API, Z-API, Webhook e Vitrine Pública.
- **Radar de Cupons** — Arte personalizada com seu `@` fixo e aviso de expiração.
- **Monitor de Preço & Pedidos VIP** — Alertas automáticos quando um produto atinge o preço-alvo.
- **API v1** — Endpoints autenticados via token Bearer em `/api/v1` para automações externas (n8n, Make, agentes de IA).

---

## Requisitos e Instalação

Requer **Node.js 22.5+** (o banco de dados é SQLite nativo via `node:sqlite`, sem necessidade de instalar banco externo).

```bash
git clone https://github.com/PoxaRicky/acha-tudo.git
cd acha-tudo
npm install
cd servicos/whatsapp && npm install && cd ../..
npm run tudo
```

No Windows, você também pode executar `instalar.bat` na primeira vez.

Acesse **http://localhost:3000** (ou `/instalar` na primeira execução).

---

## Comandos

| Comando | Descrição |
| --- | --- |
| `npm run tudo` | Sobe painel web + serviço WhatsApp QR + coletor + piloto automático |
| `npm run dev` | Apenas o painel web em desenvolvimento |
| `npm run build && npm start` | Painel web em produção |
| `npm run typecheck` | Verificação de tipos TypeScript |

---

## Privacidade

- O banco SQLite fica localmente em `dados/` e as sessões do WhatsApp em `servicos/whatsapp/.sessao*` (ambos ignorados no `.gitignore`).
- Senhas protegidas com `scrypt` e sessão em cookie `HttpOnly` assinado.
