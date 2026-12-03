import {
  getConfigOperacao,
  getDb,
  gerarId,
  type Conexao,
  type Marca,
  type Oferta,
} from "./db";
import { isMenorPrecoHistorico } from "./db-v3";
import { getConfigAutomacao, getDbV4, ofertaCombinaComNicho, type GrupoConfig } from "./db-v4";
import { formatarMensagemOferta } from "./parser";
import { extrairMetadadosUrl, otimizarImagemProduto } from "./scraper-og";

export interface ResultadoDisparo {
  ok: boolean;
  status: "enviado" | "simulado" | "erro" | "bloqueado";
  detalhe: string;
  mensagem: string;
  enviosCriados: number;
}

function dentroDaJanela(inicio: string, fim: string): boolean {
  const agora = new Date();
  const minAtual = agora.getHours() * 60 + agora.getMinutes();
  const [hi, mi] = inicio.split(":").map(Number);
  const [hf, mf] = fim.split(":").map(Number);
  const minInicio = (hi || 0) * 60 + (mi || 0);
  const minFim = (hf || 23) * 60 + (mf || 59);
  if (minInicio <= minFim) {
    return minAtual >= minInicio && minAtual <= minFim;
  }
  // Janela que cruza a meia-noite (ex.: 23:00 ate 07:00)
  return minAtual >= minInicio || minAtual <= minFim;
}

export async function enviarAlertaSistema(mensagem: string): Promise<number> {
  const db = getDb();
  const conexoes = db
    .prepare("SELECT * FROM conexoes WHERE ativa = 1 AND tipo IN ('telegram', 'webhook')")
    .all() as unknown as Conexao[];
  let enviados = 0;
  for (const c of conexoes) {
    const r = await enviarParaConexao(c, mensagem, "");
    if (r.ok) enviados++;
  }
  return enviados;
}

function contarEnviosHoje(): number {
  const db = getDb();
  const inicioHoje = new Date();
  inicioHoje.setHours(0, 0, 0, 0);
  const row = db
    .prepare(
      "SELECT COUNT(*) as total FROM envios WHERE status IN ('enviado', 'simulado') AND criado_em >= ?"
    )
    .get(inicioHoje.toISOString()) as { total: number };
  return row.total;
}

async function enviarParaConexao(
  conexao: Conexao,
  mensagem: string,
  imagemUrl: string
): Promise<{ ok: boolean; detalhe: string }> {
  try {
    if (conexao.tipo === "telegram") {
      if (!conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Token ou Chat ID do Telegram nao configurado." };
      }
      const endpoint = imagemUrl
        ? `https://api.telegram.org/bot${conexao.token}/sendPhoto`
        : `https://api.telegram.org/bot${conexao.token}/sendMessage`;

      const body = imagemUrl
        ? {
            chat_id: conexao.destino,
            photo: imagemUrl,
            caption: mensagem,
            parse_mode: "Markdown",
          }
        : {
            chat_id: conexao.destino,
            text: mensagem,
            parse_mode: "Markdown",
            disable_web_page_preview: false,
          };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { ok?: boolean; description?: string };
      if (!res.ok || !data.ok) {
        return { ok: false, detalhe: data.description || `Telegram HTTP ${res.status}` };
      }
      return { ok: true, detalhe: "Enviado via Telegram Bot API." };
    }

    if (conexao.tipo === "whatsapp_evolution") {
      if (!conexao.endpoint || !conexao.instancia || !conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Configure URL, instancia, apikey e grupo na Evolution API." };
      }
      const base = conexao.endpoint.replace(/\/+$/, "");
      const url = imagemUrl ? `${base}/message/sendMedia/${encodeURIComponent(conexao.instancia)}` : `${base}/message/sendText/${encodeURIComponent(conexao.instancia)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: conexao.token,
        },
        body: JSON.stringify(imagemUrl ? { number: conexao.destino, mediatype: "image", media: imagemUrl, caption: mensagem } : { number: conexao.destino, text: mensagem }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Evolution API retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via Evolution API." };
    }

    if (conexao.tipo === "whatsapp_zapi") {
      if (!conexao.endpoint || !conexao.destino) {
        return { ok: false, detalhe: "Configure a URL da Z-API e o destino." };
      }
      const res = await fetch(conexao.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(conexao.token ? { "Client-Token": conexao.token } : {}),
        },
        body: JSON.stringify({
          phone: conexao.destino,
          message: mensagem,
        }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Z-API retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via Z-API." };
    }

    if (conexao.tipo === "whatsapp_baileys") {
      const base = (conexao.endpoint || process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
      if (!conexao.destino) {
        return { ok: false, detalhe: "Informe o JID do grupo ou numero destino." };
      }
      const res = await fetch(`${base}/enviar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(conexao.token ? { "x-whatsapp-token": conexao.token } : {}),
        },
        body: JSON.stringify({
          destino: conexao.destino,
          texto: mensagem,
          imagem_url: imagemUrl,
          ...(conexao.instancia ? { instancia: conexao.instancia } : {}),
        }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Servico Baileys retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via WhatsApp QR (Baileys)." };
    }

    if (conexao.tipo === "webhook") {
      if (!conexao.endpoint) {
        return { ok: false, detalhe: "URL do webhook nao configurada." };
      }
      const res = await fetch(conexao.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(conexao.token ? { Authorization: `Bearer ${conexao.token}` } : {}),
        },
        body: JSON.stringify({
          destino: conexao.destino,
          mensagem,
          imagem_url: imagemUrl,
        }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Webhook retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via Webhook." };
    }

    return { ok: false, detalhe: "Tipo de conexao desconhecido." };
  } catch (err) {
    return {
      ok: false,
      detalhe: err instanceof Error ? err.message : "Falha na comunicacao externa.",
    };
  }
}

export async function dispararOferta(
  ofertaId: string,
  ignorarTravas = false
): Promise<ResultadoDisparo> {
  const db = getDb();
  const oferta = db
    .prepare("SELECT * FROM ofertas WHERE id = ?")
    .get(ofertaId) as Oferta | undefined;
  if (!oferta) {
    return {
      ok: false,
      status: "erro",
      detalhe: "Oferta nao encontrada.",
      mensagem: "",
      enviosCriados: 0,
    };
  }

  const marca = db
    .prepare("SELECT * FROM marcas WHERE id = ?")
    .get(oferta.marca_id) as Marca | undefined;
  if (!marca) {
    return {
      ok: false,
      status: "erro",
      detalhe: "Marca nao encontrada.",
      mensagem: "",
      enviosCriados: 0,
    };
  }

  const urlParaFoto = oferta.url_original || oferta.url_afiliado || "";
  const imagemBaixaRes =
    !oferta.imagem_url ||
    /i\.promobit\.com\.br|\/thumbs?\/|_\d{2,3}x\d{2,3}\b|-I\.jpg|-V\.jpg|-S\.jpg/i.test(oferta.imagem_url);
  if (imagemBaixaRes && /^https?:\/\//i.test(urlParaFoto) && !/promobit\.com\.br/i.test(urlParaFoto)) {
    try {
      const meta = await extrairMetadadosUrl(urlParaFoto);
      if (meta.imagemUrl) {
        oferta.imagem_url = meta.imagemUrl;
        db.prepare("UPDATE ofertas SET imagem_url = ? WHERE id = ?").run(meta.imagemUrl, oferta.id);
      }
    } catch {
      /* segue com foto atual se falhar */
    }
  }

  if (oferta.imagem_url) {
    oferta.imagem_url = otimizarImagemProduto(oferta.imagem_url);
  }

  const cfg = getConfigOperacao();
  const autoCfg = getConfigAutomacao();
  const menorHist = oferta.preco > 0 && isMenorPrecoHistorico(oferta.hash_dedup, oferta.preco);
  const mensagem = formatarMensagemOferta(oferta, marca.template_mensagem, {
    marca: marca.nome,
    variarCopy: autoCfg.variar_copy,
    menorPrecoHistorico: menorHist,
  });

  // Travas de seguranca (anti-ban)
  if (!ignorarTravas && !cfg.modo_teste) {
    if (
      autoCfg.respeitar_silencio &&
      dentroDaJanela(autoCfg.janela_silencio_inicio, autoCfg.janela_silencio_fim)
    ) {
      return {
        ok: false,
        status: "bloqueado",
        detalhe: `Janela de silencio ativa (${autoCfg.janela_silencio_inicio}–${autoCfg.janela_silencio_fim}).`,
        mensagem,
        enviosCriados: 0,
      };
    }

    const hoje = contarEnviosHoje();
    if (hoje >= cfg.limite_diario) {
      db.prepare(
        "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'sistema', 'limite', 'bloqueado', ?, ?, ?)"
      ).run(
        gerarId("env"),
        oferta.id,
        `Limite diario de ${cfg.limite_diario} envios atingido.`,
        mensagem,
        new Date().toISOString()
      );
      return {
        ok: false,
        status: "bloqueado",
        detalhe: `Limite diario (${cfg.limite_diario}) atingido.`,
        mensagem,
        enviosCriados: 1,
      };
    }

    if (!dentroDaJanela(cfg.horario_inicio, cfg.horario_fim)) {
      db.prepare(
        "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'sistema', 'horario', 'bloqueado', ?, ?, ?)"
      ).run(
        gerarId("env"),
        oferta.id,
        `Fora da janela permitida (${cfg.horario_inicio} - ${cfg.horario_fim}).`,
        mensagem,
        new Date().toISOString()
      );
      return {
        ok: false,
        status: "bloqueado",
        detalhe: `Fora da janela de envio (${cfg.horario_inicio}–${cfg.horario_fim}).`,
        mensagem,
        enviosCriados: 1,
      };
    }
  }

  let conexoes = db
    .prepare("SELECT * FROM conexoes WHERE marca_id = ? AND ativa = 1")
    .all(marca.id) as unknown as Conexao[];

  if (conexoes.length === 0) {
    conexoes = db
      .prepare("SELECT * FROM conexoes WHERE ativa = 1")
      .all() as unknown as Conexao[];
  }

  const gruposEscolhidos = (autoCfg.destinos_grupos || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (gruposEscolhidos.length > 0) {
    const outrosCanais = conexoes.filter((c) => c.tipo !== "whatsapp_baileys");
    const virtuaisWa: Conexao[] = gruposEscolhidos.map((jid, i) => ({
      id: `cnx_auto_wa_${i}`,
      tipo: "whatsapp_baileys",
      nome: `Grupo WA (${jid.slice(0, 10)})`,
      marca_id: marca.id,
      destino: jid,
      endpoint: "",
      token: "",
      instancia: autoCfg.instancia_wa || "principal",
      ativa: 1,
      ultimo_status: "ok",
      criado_em: "",
    }));
    conexoes = [...virtuaisWa, ...outrosCanais];
  }

  if (cfg.modo_teste || conexoes.length === 0) {
    const destino = conexoes[0]?.destino || "simulacao-local";
    const canal = conexoes[0]?.tipo || "simulacao";
    const detalhe = cfg.modo_teste
      ? "Modo teste ativo — mensagem gerada e registrada sem disparar para grupos."
      : "Nenhuma conexao ativa vinculada a esta marca.";

    db.prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, ?, ?, ?, 'simulado', ?, ?, ?)"
    ).run(
      gerarId("env"),
      oferta.id,
      conexoes[0]?.id || null,
      canal,
      destino,
      detalhe,
      mensagem,
      new Date().toISOString()
    );

    db.prepare("UPDATE ofertas SET status = 'enviada', enviada_em = ? WHERE id = ?").run(
      new Date().toISOString(),
      oferta.id
    );

    return {
      ok: true,
      status: "simulado",
      detalhe,
      mensagem,
      enviosCriados: 1,
    };
  }

  let sucessos = 0;
  let ultimoDetalhe = "";

  const dbV4 = getDbV4();
  const configsGrupos = dbV4
    .prepare("SELECT * FROM grupos_config WHERE ativo = 1")
    .all() as unknown as GrupoConfig[];
  const mapaNichoGrupo = new Map(configsGrupos.map((g) => [g.jid, g]));

  for (const cnx of conexoes) {
    if (cnx.tipo === "whatsapp_baileys" && cnx.destino) {
      const gCfg = mapaNichoGrupo.get(cnx.destino);
      if (gCfg && !ofertaCombinaComNicho(oferta.titulo, gCfg.nicho, gCfg.palavras_nicho)) {
        continue;
      }
    }
    const r = await enviarParaConexao(cnx, mensagem, oferta.imagem_url);
    db.prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      gerarId("env"),
      oferta.id,
      cnx.id,
      cnx.tipo,
      cnx.destino || cnx.nome,
      r.ok ? "enviado" : "erro",
      r.detalhe,
      mensagem,
      new Date().toISOString()
    );
    if (r.ok) sucessos++;
    ultimoDetalhe = r.detalhe;
  }

  if (sucessos > 0) {
    db.prepare("UPDATE ofertas SET status = 'enviada', enviada_em = ? WHERE id = ?").run(
      new Date().toISOString(),
      oferta.id
    );
  }

  return {
    ok: sucessos > 0,
    status: sucessos > 0 ? "enviado" : "erro",
    detalhe:
      sucessos > 0
        ? `Enviada para ${sucessos} de ${conexoes.length} conexao(oes).`
        : ultimoDetalhe || "Falha ao enviar para as conexoes.",
    mensagem,
    enviosCriados: conexoes.length,
  };
}
