<p align="center"><a href="#bugs-e-prs"><img src="https://img.shields.io/badge/%F0%9F%90%9E%20Bugs%20e%20PRs-leia%20antes%20de%20abrir-ef4444?style=for-the-badge" alt="Bugs e PRs: leia antes de abrir"></a></p>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/imagens/logo-escuro.png">
  <img src=".github/imagens/logo.png" alt="pega-oferta" width="380">
</picture>

**Garimpa a oferta, confere na loja, troca o link pela sua tag e manda.**

WhatsApp, Telegram, redes e vitrine num painel só. Grátis, aberto e com as suas próprias contas.

[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-22c55e?style=flat-square)](./LICENSE)
[![Node 22.5+](https://img.shields.io/badge/node-22.5%2B-3b82f6?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Next.js 15](https://img.shields.io/badge/next.js-15-111111?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![SQLite](https://img.shields.io/badge/banco-SQLite%20local-0f766e?style=flat-square&logo=sqlite&logoColor=white)](#privacidade)
[![MCP](https://img.shields.io/badge/agentes-MCP%20%2B%20API-d4531a?style=flat-square)](#agentes-e-api)

<br />

<a href="#começar-em-3-comandos"><img src="https://img.shields.io/badge/%E2%AC%87%20Como%20instalar-1b1f26?style=for-the-badge" alt="Como instalar" height="44" /></a>
&nbsp;
<a href="https://chat.whatsapp.com/GBKvnYBUEaaBqsJtzibh4r?s=cl&p=i&iam=2"><img src="https://img.shields.io/badge/Comunidade%20no%20WhatsApp-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="Comunidade no WhatsApp" height="44" /></a>
&nbsp;
<a href="https://deidegraca.com.br/pega-oferta"><img src="https://img.shields.io/badge/Ver%20o%20site-ee6a2c?style=for-the-badge" alt="Ver o site" height="44" /></a>

<br /><br />

<img src=".github/imagens/capa.jpg" alt="Seu grupo de ofertas no piloto automático: o robô põe o preço nas caixas da esteira, que seguem para WhatsApp, Telegram e redes" width="100%" />

</div>

## Quem fez

[X @mongarde](https://x.com/mongarde) · [Instagram @mongarde_](https://instagram.com/mongarde_) · [YouTube @mongarde](https://www.youtube.com/@mongarde)

Quer aprender como eu faço? Entra no [YouTube](https://www.youtube.com/@mongarde). Quer o seu projeto nos primeiros lugares? [Coloca no ranking](https://mamaevireidev.com.br), que também aparece dentro do Pega Oferta.

## Começar em 3 comandos

Precisa do [Node.js 22.5+](https://nodejs.org) (Mac, Windows ou Linux). O banco é SQLite nativo do Node, não precisa instalar nada além disso.

```bash
git clone https://github.com/matheusmongarde/pega-oferta.git
cd pega-oferta
./instalar.sh        # no Windows: instalar.bat (ou dois cliques nele)
```

O instalador baixa as dependências do painel e do WhatsApp, sobe tudo e abre **http://localhost:3000/instalar**. Lá você cria a sua conta e segue, um passo por vez: **WhatsApp** (QR Code), **Afiliado** (suas tags) e **Fontes** (de onde vêm as ofertas). Dá para **deixar para depois** qualquer um dos três.

> Prefere na mão? `npm install`, depois `cd servicos/whatsapp && npm install && cd ../..` e `npm run tudo`.

Da próxima vez, é só `npm run tudo` dentro da pasta.

**Já tem o Pega Oferta?** O banco não é apagado: veja [como atualizar sem perder nada](#como-atualizar-sem-perder-nada).

## Telas

<img src=".github/imagens/confere.jpg" alt="Desconto de mentira não passa: o preço anunciado é comparado com o da loja, e a oferta falsa fica de fora" width="100%" />

<img src=".github/imagens/link.jpg" alt="Entra qualquer link, sai com a sua tag: Amazon, Mercado Livre, Shopee e AliExpress" width="100%" />

<img src=".github/imagens/canais.jpg" alt="Uma oferta, três caminhos: WhatsApp, Telegram e redes" width="100%" />

| Início | Ofertas |
| --- | --- |
| <img src=".github/imagens/tela-inicio.jpg" alt="Início: a semana inteira, com a comissão" /> | <img src=".github/imagens/tela-ofertas.jpg" alt="Ofertas: cada uma com nota, comissão e o lugar por onde sai" /> |
| **Sala de quebra** | **Funil do WhatsApp** |
| <img src=".github/imagens/tela-quebra.jpg" alt="Sala de quebra: preço da mensagem ao lado do preço da loja" /> | <img src=".github/imagens/tela-funil.jpg" alt="Funil: chegou, na fila, saiu e vendeu" /> |
| **Conversas** | **Vendas** |
| <img src=".github/imagens/tela-conversas.jpg" alt="Conversas do WhatsApp dentro do painel" /> | <img src=".github/imagens/tela-vendas.jpg" alt="Vendas: a comissão dia por dia" /> |
| **Sua IA** | **Vitrine** |
| <img src=".github/imagens/tela-ia.jpg" alt="Sua IA: as melhores ofertas do dia, com nota" /> | <img src=".github/imagens/tela-vitrine.jpg" alt="Vitrine pública com cupons e ofertas" /> |

A loja, as pessoas e os números das imagens são inventados.

## O que tem dentro

**A oferta**

- **Fontes:** canais públicos do Telegram, grupos do WhatsApp em que você está, sites de ofertas por nicho, qualquer feed RSS e a API oficial da Shopee. As de sites de terceiros vêm desligadas.
- **Sala de quebra:** abre o link, compara o preço da mensagem com o da loja e mostra o caminho que o link fez. Desconto que não existe não sai.
- **Troca de link:** Amazon, Mercado Livre, Shopee, AliExpress e Awin, sempre com a sua tag. Link de outro afiliado vira o produto com o seu.
- **Nota:** cada oferta ganha de 0 a 100 por fatos: preço no tempo, avaliação do produto, comissão e procura.
- **Cupons e preços:** guarda os cupons que aparecem e avisa quando o produto chega no preço que você quer.

**Os canais**

- **WhatsApp:** QR Code e quantos números quiser, ou Evolution, Z-API e webhook. Manda em grupo e em canal, cada um com nicho, desconto, preço, lojas e ritmo próprios. Os canais em que você é admin aparecem sozinhos.
- **Conversas:** o seu WhatsApp dentro do painel, com foto, áudio e envio de oferta já com a sua tag. Vem desligado.
- **Pedidos:** quem pede "air fryer até 300" é avisado quando a oferta aparece.
- **Telegram:** quantos canais quiser, cada um com horário e texto próprios.
- **Redes:** Instagram, X, Threads, Bluesky, Facebook e LinkedIn pela API oficial do Buffer.
- **Vitrine:** a sua página pública, com busca, filtro e cupons.

**O comando**

- **Sua IA:** Claude, OpenAI, Gemini, Grok, DeepSeek, OpenRouter ou uma no seu computador. Escolhe, escreve e resume, com teto de gasto por dia.
- **No seu WhatsApp:** escreva para o seu próprio número `resumo`, `segura a Shopee hoje` ou `pega, procura air fryer até 300`.
- **Resposta automática:** a IA responde quem chama no privado e convida para o grupo certo, o que ainda tem vaga.
- **Segurar tudo:** um toque e nada mais sai sozinho, até você soltar.
- **Acabou:** quando a oferta termina, o grupo é avisado.
- **Vendas:** quanto cada grupo, canal e rede rendeu.

Nada de tag minha aqui dentro: cada pessoa cola as dela no painel, e tudo fica no seu banco local.

## Como a oferta anda

```
fonte / grupo espelhado  →  limpa o texto  →  troca o link pela sua tag  →  barra repetida
        →  confere o preço  →  Ofertas  →  funil do WhatsApp · funil do Telegram · funil das Redes
```

- A busca roda sozinha, uma página de cada site por vez. De quanto em quanto tempo, você escolhe em **Ofertas → Fontes**. Para puxar na hora: **Ofertas → Buscar novas**. Se um site barrar a leitura, a tela Fontes diz qual, por quê e quando tenta de novo.
- A oferta é uma só, e cada canal tem a fila dele, com grupos, horário e texto próprios. Abrindo uma oferta você vê os três lado a lado.
- Preço que a loja não deixou conferir espera o seu ok em **Ofertas → Esperando você**.
- O **envio automático** é ligado em cada grupo ou canal e vem desligado.
- Comece em **modo teste**: nada sai de verdade, o envio fica registrado como simulado. Desligue em **WhatsApp → Funil → Horário e limites** quando estiver pronto.

## Telegram

1. No Telegram, abra o **@BotFather**, mande `/newbot` e copie o token.
2. No pega-oferta, abra **Telegram** e cole o token.
3. No seu canal, ponha o bot como administrador, com permissão de postar.
4. Em **Adicionar canal**, cole o `@` do canal. Canal privado aparece em **Procurar** se o bot entrou nas últimas 24 horas.

## Tags de afiliado

| Loja | O que colar | Como o link sai |
| --- | --- | --- |
| Amazon | sua tag (`seunome-20`) | `amazon.com.br/dp/ID?tag=seunome-20` |
| Mercado Livre | `matt_word:matt_tool` (ou o link longo do Gerador de Links) | `?matt_word=seuusuario&matt_tool=12345678` |
| Shopee | AppID + Secret da Open API (recomendado) ou o Affiliate ID | link curto oficial `s.shopee.com.br/...` (sem API: `utm_source=an_<ID>`) |
| AliExpress | sua `aff_short_key` do Portals | deep link oficial `s.click.aliexpress.com/deep_link.htm` |
| Awin | seu Publisher ID | troca o `awinaffid` mantendo a loja (`awinmid`). Serve na troca de link; ofertas Awin não vão para os grupos |

Cole em **Afiliado**. Não sabe qual é a sua? Gere um link no portal da loja e cole no **extrator**: ele acha a tag sozinho.

> **Mercado Livre precisa dos dois:** `matt_word` (seu usuário) **e** `matt_tool` (o ID). Só o `matt_tool` não identifica a sua conta e a venda não cai pra você.

## Agentes e API

O Pega Oferta conversa com Claude, ChatGPT, Codex, Grok e qualquer programa que aceite MCP por HTTP. Em **WhatsApp → Números**, crie uma chave e copie o comando pronto. No Claude Code fica assim:

```bash
claude mcp add --transport http pega-oferta http://localhost:3000/api/mcp --header "Authorization: Bearer po_live_..."
```

Cada chave tem um limite, e você escolhe na hora de criar:

| Chave | O agente pode |
| --- | --- |
| **Só ver** | ver o resumo, procurar ofertas, consultar vendas e o diário |
| **Mexer na fila** | o de cima, mais colar oferta, pôr e tirar da fila, segurar e desfazer |
| **Enviar** | o de cima, mais enviar na hora |

Prefere chamar direto (n8n, Make, script)? É a mesma chave, no header `Authorization: Bearer po_live_...`:

| Método | Rota | Faz | Chave |
| --- | --- | --- | --- |
| `GET` | `/api/v1/status` | saúde da operação, WhatsApp conectados e contadores | Só ver |
| `GET` | `/api/v1/grupos` | grupos do WhatsApp conectados | Só ver |
| `GET` / `POST` | `/api/v1/ofertas` | lista ou manda ofertas novas para o catálogo | Só ver / Mexer na fila |
| `GET` / `POST` | `/api/v1/cupons` | lista ou cadastra cupons | Só ver / Mexer na fila |
| `POST` | `/api/v1/disparar` | envia uma oferta nos grupos escolhidos | Enviar |

## Subir em produção

### VPS (Ubuntu/Debian)

O painel escuta só em `127.0.0.1:3000`: ninguém de fora acessa direto. Para abrir no navegador, use um proxy com HTTPS na frente.

```bash
./instalar.sh                    # instala tudo
cp .env.example .env             # e coloque o seu domínio em NEXT_PUBLIC_APP_URL
npm i -g pm2 && pm2 start "npm run producao" --name pega-oferta && pm2 save
```

Proxy com HTTPS automático usando o [Caddy](https://caddyserver.com) (`/etc/caddy/Caddyfile`):

```
ofertas.seudominio.com.br {
  reverse_proxy 127.0.0.1:3000
}
```

Só quer usar sem domínio? Acesse por túnel SSH, sem abrir porta nenhuma: `ssh -L 3000:127.0.0.1:3000 usuario@ip-da-vps` e abra `http://localhost:3000`.

> **Não** abra a porta 3000 no firewall e **não** rode `npm run dev` / `npm run tudo` na VPS: são para o seu computador.

### Docker

```bash
docker compose up -d --build
```

A porta é publicada só em `127.0.0.1:3000`. Para acessar de fora, use o mesmo proxy com HTTPS.

O WhatsApp por QR precisa de uma máquina ligada o tempo todo: seu computador ou uma VPS.

## Comandos

| Comando | Faz |
| --- | --- |
| `./instalar.sh` / `instalar.bat` | instala tudo e abre a instalação no navegador |
| `npm run tudo` | painel (com a busca e os envios) + WhatsApp, no seu computador |
| `npm run producao` | o mesmo, com build de produção (VPS) |
| `npm run dev` | só o painel, em desenvolvimento |
| `npm run build && npm start` | só o painel, em produção |
| `npm run resetar-conta` | esqueceu a senha: apaga só o login (tags, ofertas e WhatsApp ficam) |
| `npm run typecheck` | confere os tipos |

## Problemas comuns

- **WhatsApp não gera QR (npm 11 bloqueando scripts):** dentro de `servicos/whatsapp`, rode `npm approve-scripts --allow-scripts-pending` e `npm install` de novo.
- **`node:sqlite` não encontrado:** o Node está velho. Precisa ser 22.5 ou mais novo (`node -v`).
- **Nenhuma oferta chegando:** veja em **Ofertas → Fontes** se tem fonte ligada e se algum site parou de responder.
- **"O link dessa oferta não tem a SUA tag":** a tag daquela loja está vazia ou incompleta em **Afiliado** (no Mercado Livre precisa do `matt_word` e do `matt_tool`).
- **"Endereço não permitido":** você abriu o painel por um domínio ou IP que não está em `NEXT_PUBLIC_APP_URL` / `PEGA_HOSTS_PERMITIDOS` no `.env`.
- **Esqueci a senha:** `npm run resetar-conta` na pasta do pega-oferta e crie a conta de novo em `/instalar`.
- **Começar do zero:** pare o sistema e apague a pasta `dados/`. Para desconectar o WhatsApp, apague `servicos/whatsapp/.sessao*`.

## Como atualizar sem perder nada

O seu banco fica na pasta `dados/`, que o Git **não mexe**. Na primeira vez que a versão nova sobe, ela só **acrescenta** tabelas e fontes novas: nada é apagado nem renomeado. Mesmo assim, faça a cópia de segurança.

**Mac / Linux**

```bash
cd pega-oferta
# 1) pare o sistema (Ctrl+C no terminal onde ele roda)
# 2) cópia de segurança do banco
cp -r dados "dados-backup-$(date +%Y%m%d-%H%M)"
# 3) baixe a atualização
git stash            # guarda alguma mudança sua, se tiver
git pull
npm install
cd servicos/whatsapp && npm install && cd ../..
# 4) suba de novo
npm run tudo
```

**Windows (PowerShell)**

```powershell
cd pega-oferta
Copy-Item -Recurse dados "dados-backup-$(Get-Date -Format yyyyMMdd-HHmm)"
git stash
git pull
npm install
cd servicos/whatsapp; npm install; cd ../..
npm run tudo
```

Deu problema? Pare o sistema e volte a cópia: `rm -rf dados && mv dados-backup-AAAAMMDD-HHMM dados` (no Windows, apague a pasta `dados` e renomeie a cópia para `dados`).

## Atualizações

- **26/12/2026 · v2.0: o galpão inteiro de cara nova.**
  - Início com a semana num olhar só e a comissão em cima.
  - Um funil para cada canal: WhatsApp, Telegram e redes, com a oferta no centro.
  - Sala de quebra: cada oferta é conferida na loja antes de sair.
  - Seu WhatsApp dentro do painel, com envio de oferta com foto e a sua tag.
  - Canal do WhatsApp recebe oferta igual a grupo.
  - Sua IA, com teto de gasto por dia, resumo e comandos no seu WhatsApp.
  - Resposta automática para quem chama, com convite para o grupo que tem vaga.
  - Aviso no grupo quando a oferta acaba, e tudo segurado com um toque.
  - Agentes pelo MCP, com chave que limita o que cada um pode fazer.
  - Vitrine nova, com busca e filtro. Telegram com horário e texto próprios.
  - Mais seguro: nenhuma tela do painel responde sem login, e a sessão do WhatsApp só abre para o seu usuário do computador. **Quem usa numa VPS com domínio deve atualizar.**
- **v1.4: foto, vitrine do Mercado Livre e redes.** Oferta com a foto do produto, link de vitrine que vira o produto certo, cashback e frete fora do preço, publicação nas redes pelo Buffer, de onde vem cada comissão e WhatsApp que reconecta sozinho. Segurança relatada pelo [@garciarsdiego](https://github.com/garciarsdiego). Usa Evolution ou Z-API na rede local? Coloque `PEGA_PERMITIR_ENDPOINT_LOCAL=1` no `.env`.
- **v1.3: canais do Telegram como fonte, sem login.** Ideia que veio dos testes do Vittor ([Ofertaço](https://x.com/ofertacodagaler)).
- **v1.2: modo teste em todo envio, travas e grupos espelhados.** Intervalo, horário de Brasília e limite diário valendo de verdade, preço certo, só loja oficial com a sua tag e [Termos de uso](TERMOS.md). Relatos do [@robsonrogerio](https://x.com/robsonrogerio) e do [@ottomktdigital](https://x.com/ottomktdigital).
- **Antes da v1.2, atualize já.** A API do painel respondia sem login. Se o seu ficou aberto na internet, troque a senha, o token do bot do Telegram, o da Awin e a Secret da Shopee, e revogue as chaves de API. Relato do [@robsonrogerio](https://x.com/robsonrogerio). A troca de links também foi corrigida, com um toque do [@eduardomrigo](https://x.com/eduardomrigo).

## Privacidade

- Tudo fica na pasta `dados/` (SQLite) e as sessões do WhatsApp em `servicos/whatsapp/.sessao*`. As duas estão no `.gitignore`.
- Senha com `scrypt` e sessão em cookie `HttpOnly` assinado. Toda a API exige login ou token.
- Painel, coletor e WhatsApp conversam com um segredo local (`dados/segredo-interno`), que nunca sai da sua máquina.
- O autor do projeto não recebe nada seu. WhatsApp, Telegram, Buffer e a IA que você ligar recebem só o que precisam para fazer o que você pediu.

## 💛 Amigos do projeto

**Vittor ([Ofertaço](https://x.com/ofertacodagaler))**, amigo e apaixonado pelo pega-oferta desde o começo. Testou espelhamento, publicação em outras redes e o Telegram na prática, e muita ideia das próximas versões saiu dos testes dele. Tmj, Ofertaço!

## Termos de uso

Ao usar o pega-oferta você aceita os **[Termos de uso](TERMOS.md)**. O resumo: o software roda na **sua** máquina e o autor não tem acesso a ela. **Cada um é responsável pelo próprio grupo**: o que divulga, as regras dos programas de afiliados e das plataformas (inclusive o risco de banimento no WhatsApp), a LGPD e os termos dos sites de terceiros que ligar como fonte. O painel pede o aceite na criação da conta e de novo a cada versão nova dos termos.

O pega-oferta não tem parceria com nenhuma loja, agregador ou plataforma citada. Se você é dono de um site usado como fonte e não quer que ele apareça, abra uma issue ou fale com o [@mongarde](https://x.com/mongarde) que a fonte sai do projeto.

MIT. Use, mude, venda o seu grupo com ele. Só não esquece de seguir o [@mongarde](https://x.com/mongarde).

## Bugs e PRs

**Este projeto é de vocês.** O código está inteiro aqui, de graça. Baixe, modifique, adapte para o seu cliente, venda, monte sua empresa em cima dele e vá ganhar dinheiro. Sério, fique à vontade: foi para isso que ele foi aberto.

**Não aceitamos Pull Requests.** 🙏 Não é falta de humildade: PR foge do escopo do projeto e atrapalha o desenvolvimento local. Quer algo diferente? Faça um fork e deixe do seu jeito. Os Pull Requests estão desligados neste repositório.

**Achou um bug ou um problema?** Abra uma [issue](../../issues) contando o que aconteceu e como reproduzir. A gente vai ter o maior prazer do mundo em corrigir. 💚

**Não colocamos empresas comerciais nos nossos projetos.** Todas as funções são grátis, 0800, para todo mundo. Integração, patrocínio ou serviço pago de terceiro não entra, nem por PR nem por issue.

**Bots abrindo PR e issue automática:** economizem seus tokens. Vão ser fechados sem leitura. 😄
