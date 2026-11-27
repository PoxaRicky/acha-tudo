# 🔎 Acha-Tudo — Ofertas no Piloto Automático

Por **Henrique Campos** ([@rique.campos7](https://instagram.com/rique.campos7))

O Acha-Tudo capta ofertas (Promobit, RSS e grupos de WhatsApp), coloca **o seu link de afiliado** (Mercado Livre, Shopee, Amazon…) e dispara sozinho nos seus grupos de WhatsApp, com foto em alta qualidade.

> Este guia é para quem **nunca programou**. Siga os passos na ordem. Não precisa de IA nem de conhecimento técnico.

---

## ✅ O que você precisa

- Um computador com **Windows 10 ou 11** (que fique ligado enquanto você quer que as ofertas sejam enviadas).
- Internet.
- Seu celular com **WhatsApp** (para ler o QR Code, igual ao WhatsApp Web).

---

## 1️⃣ Instalar o Node.js (só uma vez)

1. Entre em **https://nodejs.org**
2. Clique no botão verde **"LTS"** (versão 22 ou mais nova) e baixe.
3. Abra o arquivo baixado e vá clicando em **Next / Avançar** até terminar. Não precisa mudar nada.
4. **Reinicie o computador** depois de instalar.

## 2️⃣ Baixar o Acha-Tudo

1. Entre em **https://github.com/PoxaRicky/acha-tudo**
2. Clique no botão verde **`<> Code`** → **Download ZIP**.
3. Vá na pasta **Downloads**, clique com o botão direito no arquivo `acha-tudo-main.zip` → **Extrair tudo…**
4. Mova a pasta extraída para um lugar fixo, por exemplo **Documentos** (não deixe na pasta Downloads, para não apagar sem querer).

## 3️⃣ Instalar (só uma vez)

1. Abra a pasta do Acha-Tudo.
2. Dê **dois cliques** em **`instalar.bat`**.
   - Se o Windows mostrar *"O Windows protegeu o computador"*, clique em **Mais informações** → **Executar assim mesmo**.
3. Espere (pode demorar de 2 a 10 minutos na primeira vez). Uma janela preta vai mostrar o progresso.
4. No final, o navegador abre sozinho em **http://localhost:3000**.

O instalador **já ativa o início automático**: a partir de agora, toda vez que você ligar o computador, o Acha-Tudo liga sozinho. 🎉

## 4️⃣ Primeira configuração no painel

1. **Crie sua conta** (nome, e-mail e senha — fica tudo salvo só no seu computador).
2. Vá em **Marcas** e cole seus códigos de afiliado:
   - **Mercado Livre:** sua etiqueta, no formato `seuusuario:12345678`
   - **Shopee:** seu ID de afiliado
   - **Amazon:** sua tag (ex.: `seunome-20`)
3. Vá em **Conexões** → **Conectar WhatsApp** e leia o QR Code com o celular
   (WhatsApp → ⋮ / Configurações → **Aparelhos conectados** → **Conectar um aparelho**).
4. Em **Fontes & Espelho**, ative as fontes de ofertas e marque os grupos que você quer **copiar** ofertas.
5. Em **Esteira & Fila**, escolha os **grupos de destino** e clique em **Ligar** o Piloto Automático.

Pronto! As ofertas vão chegar, receber o seu link e ser enviadas sozinhas. Ofertas **com o seu link de afiliado e mais novas sempre têm prioridade**.

---

## 🔁 Uso no dia a dia

| Quero… | Faça isso |
| --- | --- |
| Ligar manualmente | Dois cliques em **`iniciar.bat`** |
| Abrir o painel | Abra o navegador em **http://localhost:3000** |
| Desligar | Feche a janela preta *"Acha-Tudo - Rodando"* |
| Ligar sozinho com o Windows | Dois cliques em **`ativar-inicio-automatico.bat`** |
| Parar de ligar sozinho | Dois cliques em **`desativar-inicio-automatico.bat`** |

> ⚠️ **Não feche a janela preta** enquanto quiser que as ofertas sejam enviadas. Pode minimizá-la. Se o sistema travar, ele se reinicia sozinho em 10 segundos.

> 💡 Dica: nas configurações de energia do Windows, deixe o computador **sem suspender** ("Suspender: Nunca"), senão os envios param quando a tela apaga.

---

## 🆘 Problemas comuns

- **"Node.js não encontrado"** → faça o passo 1 e reinicie o computador.
- **A página não abre** → espere 30 segundos e atualize (F5). Confirme que a janela preta está aberta.
- **WhatsApp desconectou** → vá em **Conexões** e leia o QR Code de novo.
- **Ofertas sem meu link** → confira seus códigos em **Marcas** e clique em **Reprocessar tags** na Esteira.
- **Atualizar para a versão nova** → baixe o ZIP de novo, extraia por cima da pasta antiga (mantendo a pasta `dados` e `servicos/whatsapp/.sessao`) e rode o `instalar.bat`.

---

## 🔒 Seus dados

Tudo fica **no seu computador**: banco de dados em `dados/` e sessão do WhatsApp em `servicos/whatsapp/.sessao`. Nunca compartilhe essas pastas.

---

<details>
<summary>Para desenvolvedores</summary>

```bash
npm install
cd servicos/whatsapp && npm install && cd ../..
npm run tudo   # Painel (3000) + WhatsApp (4320) + Coletor + Piloto
```

</details>
