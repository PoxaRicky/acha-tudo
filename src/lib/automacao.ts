import { gerarId, getConfigOperacao, type Fonte, type Marca } from "./db";
import { getDbV4, getConfigAutomacao, registrarLogAutomacao, salvarConfigAutomacao, type MonitorPreco } from "./db-v4";
import { registrarPrecoHistorico } from "./db-v3";
import { coletarFonteRss } from "./coletor";
import { dispararOferta, dispararOfertaEmGrupos, enviarAlertaSistema } from "./disparador";
import { passaFiltroQualidade } from "./parser";
import { extrairMetadadosUrl } from "./scraper-og";
import { converterLinkAfiliado, detectarLoja, extrairHashDedup } from "./afiliado";
import { finalizarLinkAfiliado, credenciaisShopee } from "./shopee-api";

export interface ResultadoMonitor {
  monitor_id: string;
  titulo: string;
  preco_anterior: number;
  preco_atual: number;
  alvo_atingido: boolean;
  oferta_criada_id: string | null;
}

export async function checarMonitor(monitorId: string): Promise<ResultadoMonitor | null> {
  const db = getDbV4();
  const monitor = db
    .prepare("SELECT * FROM monitores_preco WHERE id = ?")
    .get(monitorId) as unknown as MonitorPreco | undefined;
  if (!monitor) return null;

  const agora = new Date().toISOString();
  const meta = await extrairMetadadosUrl(monitor.url);

  const precoDetectado = meta.precoAtual > 0 ? meta.precoAtual : monitor.preco_atual;
  const menorPreco =
    precoDetectado > 0
      ? monitor.menor_preco > 0
        ? Math.min(monitor.menor_preco, precoDetectado)
        : precoDetectado
      : monitor.menor_preco;

  const imagem = meta.imagemUrl || monitor.imagem_url;
  const titulo = monitor.titulo || meta.tituloPagina || "Produto monitorado";
  const alvoAtingido = precoDetectado > 0 && monitor.preco_alvo > 0 && precoDetectado <= monitor.preco_alvo;
  const status = alvoAtingido ? "alvo_atingido" : "monitorando";

  db.prepare(`
    UPDATE monitores_preco
    SET titulo = ?, imagem_url = ?, preco_atual = ?, menor_preco = ?, status = ?, ultimo_check = ?
    WHERE id = ?
  `).run(titulo, imagem, precoDetectado, menorPreco, status, agora, monitor.id);

  let ofertaCriadaId: string | null = null;

  if (alvoAtingido) {
    const loja = detectarLoja(monitor.url);
    const hash = extrairHashDedup(monitor.url, titulo);
    registrarPrecoHistorico(hash, precoDetectado);

    const jaExiste = db
      .prepare("SELECT id FROM ofertas WHERE hash_dedup = ? AND criado_em >= ? LIMIT 1")
      .get(hash, new Date(Date.now() - 24 * 3600_000).toISOString()) as { id: string } | undefined;

    if (!jaExiste) {
      const marca = db.prepare("SELECT * FROM marcas LIMIT 1").get() as unknown as Marca | undefined;
      if (marca) {
        const conv = await finalizarLinkAfiliado(
          converterLinkAfiliado(monitor.url, {
            amazon_tag: marca.amazon_tag,
            shopee_id: marca.shopee_id,
            mercadolivre_tag: marca.mercadolivre_tag,
            aliexpress_id: marca.aliexpress_id,
            awin_id: marca.awin_id,
          }),
          monitor.url
        );
        const precoAntigo =
          meta.precoAntigo > precoDetectado
            ? meta.precoAntigo
            : monitor.preco_atual > precoDetectado
            ? monitor.preco_atual
            : 0;
        const desconto =
          precoAntigo > precoDetectado ? Math.round(((precoAntigo - precoDetectado) / precoAntigo) * 100) : 0;

        ofertaCriadaId = gerarId("ofr");
        db.prepare(`
          INSERT INTO ofertas
            (id, marca_id, titulo, loja, url_original, url_afiliado, hash_dedup, preco_antigo, preco, desconto_pct, cupom, imagem_url, texto_original, status, cliques, exemplo, criado_em)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 'aprovada', 0, 0, ?)
        `).run(
          ofertaCriadaId,
          marca.id,
          titulo,
          loja,
          monitor.url,
          conv.urlAfiliado,
          hash,
          precoAntigo,
          precoDetectado,
          desconto,
          imagem,
          `[Monitor de Preco] ${titulo} atingiu R$ ${precoDetectado.toFixed(2)} (alvo R$ ${monitor.preco_alvo.toFixed(2)})`,
          agora
        );
        // Notifica contatos VIP no CRM interessados neste produto
        try {
          const vips = db
            .prepare("SELECT id, nome, desejo_produto, desejo_preco_max FROM crm_contatos WHERE status = 'ativo' AND desejo_produto != ''")
            .all() as unknown as Array<{ id: string; nome: string; desejo_produto: string; desejo_preco_max: number }>;
          const tituloLower = titulo.toLowerCase();
          for (const v of vips) {
            const termo = v.desejo_produto.trim().toLowerCase();
            if (!termo || !tituloLower.includes(termo)) continue;
            if (v.desejo_preco_max > 0 && precoDetectado > v.desejo_preco_max) continue;
            db.prepare("UPDATE crm_contatos SET status = 'avisado', notas = COALESCE(notas, '') || ? WHERE id = ?").run(
              `\n[${agora.slice(0, 10)}] Alvo atingido: ${titulo} (R$ ${precoDetectado.toFixed(2)})`,
              v.id
            );
            await enviarAlertaSistema(
              `🎯 *Pedido VIP atingido!*\nCliente: *${v.nome}*\nProduto: ${titulo}\nPreço: *R$ ${precoDetectado.toFixed(2)}*\nLink: ${conv.urlAfiliado}`
            );
          }
        } catch {
          /* nao bloqueia monitor */
        }
      }
    }
  }

  return {
    monitor_id: monitor.id,
    titulo,
    preco_anterior: monitor.preco_atual,
    preco_atual: precoDetectado,
    alvo_atingido: alvoAtingido,
    oferta_criada_id: ofertaCriadaId,
  };
}

export async function executarCicloAutomacao(forcar = false, pularColetaRss = false) {
  const db = getDbV4();
  const cfg = getConfigAutomacao();
  const op = getConfigOperacao();

  if (!forcar && !cfg.ativo) {
    return { executado: false, motivo: "Piloto automatico desligado." };
  }

  salvarConfigAutomacao({ ultimo_ciclo: new Date().toISOString() });

  // Limpa ofertas aprovadas que passaram de 60 minutos na fila sem disparo
  const limite60Min = new Date(Date.now() - 60 * 60_000).toISOString();
  try {
    db.prepare(
      "UPDATE ofertas SET status = 'descartada' WHERE status = 'aprovada' AND COALESCE(NULLIF(aprovada_em, ''), criado_em) <= ?"
    ).run(limite60Min);
  } catch {
    db.prepare("UPDATE ofertas SET status = 'descartada' WHERE status = 'aprovada' AND criado_em <= ?").run(limite60Min);
  }

  let ofertasColetadas = 0;
  let monitoresChecados = 0;
  let alertasDisparados = 0;
  let enviosFeitos = 0;
  const notas: string[] = [];

  if (cfg.coletar_rss && !pularColetaRss) {
    try {
      const fontes = db
        .prepare("SELECT * FROM fontes WHERE ativa = 1 AND tipo = 'rss'")
        .all() as unknown as Fonte[];
      for (const f of fontes) {
        const res = await coletarFonteRss(f);
        ofertasColetadas += res.novas || 0;
      }
      notas.push(`RSS: +${ofertasColetadas}`);
    } catch {
      notas.push("RSS: erro na coleta");
    }
  }

  if (cfg.checar_monitores) {
    const monitores = db
      .prepare("SELECT id FROM monitores_preco WHERE ativo = 1 LIMIT 12")
      .all() as unknown as Array<{ id: string }>;
    for (const m of monitores) {
      try {
        const res = await checarMonitor(m.id);
        monitoresChecados++;
        if (res?.oferta_criada_id) alertasDisparados++;
      } catch {
        /* proximo */
      }
    }
    notas.push(`Monitores: ${monitoresChecados} checados, ${alertasDisparados} alertas`);
  }

  if (cfg.disparar_aprovadas || cfg.auto_aprovar_desconto_min > 0 || cfg.desconto_min_qualidade > 0 || cfg.palavras_proibidas || cfg.exigir_imagem) {
    const marcaRef = db.prepare("SELECT * FROM marcas LIMIT 1").get() as unknown as Marca | undefined;
    const shopeeApiAtiva = Boolean(credenciaisShopee());
    const temAfiliadoOferta = (o: { loja: string; url_afiliado: string }) => {
      const u = (o.url_afiliado || "").toLowerCase();
      if (o.loja === "shopee" && (/shopee\.com\.br\/(?:m\/|cupons\b|search\b)/i.test(u) || /^https?:\/\/s\.shopee\.com\.br\//i.test(u))) {
        return false;
      }
      if (!u || /\/w\/wholesale-|amazon\.com\.br\/s\?k=/i.test(u)) {
        if (o.loja === "amazon" && marcaRef?.amazon_tag?.trim() && u.includes("tag=")) return true;
        return false;
      }
      return (
        (o.loja === "amazon" && /amazon\./.test(u) && Boolean(marcaRef?.amazon_tag?.trim())) ||
        (o.loja === "mercadolivre" && /mercadoli(vre|bre)\.com/.test(u) && Boolean(marcaRef?.mercadolivre_tag?.trim())) ||
        (o.loja === "shopee" && /(shopee\.com\.br|s\.shopee\.com\.br)/.test(u) && (Boolean(marcaRef?.shopee_id?.trim()) || shopeeApiAtiva)) ||
        (o.loja === "aliexpress" && /(aliexpress\.com|s\.click\.aliexpress\.com)/.test(u) && Boolean(marcaRef?.aliexpress_id?.trim())) ||
        (o.loja === "awin" && /(awin1\.com|magazineluiza\.com\.br|magalu\.com|kabum\.com\.br|nike\.com\.br|netshoes\.com\.br)/.test(u) && Boolean(marcaRef?.awin_id?.trim()))
      );
    };

    // Descarta automaticamente captadas sem afiliacao apos 15 min quando "so afiliado" estiver ativo, evitando entupir a fila
    if (cfg.auto_aprovar_so_afiliado) {
      const limiteSemTag = new Date(Date.now() - 15 * 60_000).toISOString();
      const antigasNova = db
        .prepare(
          "SELECT id, loja, url_afiliado FROM ofertas WHERE status = 'nova' AND COALESCE(NULLIF(captada_em, ''), criado_em) <= ? LIMIT 300"
        )
        .all(limiteSemTag) as unknown as Array<{ id: string; loja: string; url_afiliado: string }>;
      for (const ant of antigasNova) {
        if (!temAfiliadoOferta(ant)) {
          db.prepare("UPDATE ofertas SET status = 'descartada' WHERE id = ?").run(ant.id);
        }
      }
    }

    const descMin = Math.max(cfg.auto_aprovar_desconto_min, cfg.desconto_min_qualidade);
    const novasBrutas = db
      .prepare(
        "SELECT id, titulo, loja, url_afiliado, desconto_pct, imagem_url, criado_em, captada_em, fonte_id, origem_label FROM ofertas WHERE status = 'nova' AND COALESCE(desconto_pct, 0) >= ? ORDER BY COALESCE(NULLIF(captada_em, ''), criado_em) DESC LIMIT 200"
      )
      .all(descMin) as unknown as Array<{
        id: string;
        titulo: string;
        loja: string;
        url_afiliado: string;
        desconto_pct: number;
        imagem_url: string;
        criado_em: string;
        captada_em?: string;
        fonte_id?: string;
        origem_label?: string;
      }>;
    const ehGrupoWa = (o: { fonte_id?: string; origem_label?: string }) =>
      /^WhatsApp\b/i.test(o.origem_label || "") || o.fonte_id === "api_v1";
    // Prioridade maxima: 1o ofertas afiliadas, 2o grupos do WhatsApp, 3o mais novas primeiro
    const novas = [...novasBrutas].sort((a, b) => {
      const afA = Number(temAfiliadoOferta(a));
      const afB = Number(temAfiliadoOferta(b));
      if (afB !== afA) return afB - afA;
      const waDiff = Number(ehGrupoWa(b)) - Number(ehGrupoWa(a));
      if (waDiff !== 0) return waDiff;
      const tA = Date.parse(a.captada_em || a.criado_em || "") || 0;
      const tB = Date.parse(b.captada_em || b.criado_em || "") || 0;
      return tB - tA;
    });
    let autoAprovadas = 0;
    for (const n of novas) {
      if (autoAprovadas >= 5) break;
      const qual = passaFiltroQualidade(n, cfg);
      if (!qual.ok) {
        db.prepare("UPDATE ofertas SET status = 'descartada' WHERE id = ?").run(n.id);
        continue;
      }
      if (cfg.auto_aprovar_so_afiliado && !temAfiliadoOferta(n)) {
        continue;
      }
      if (cfg.disparar_aprovadas || cfg.auto_aprovar_desconto_min > 0) {
        db.prepare("UPDATE ofertas SET status = 'aprovada', aprovada_em = ? WHERE id = ?").run(
          new Date().toISOString(),
          n.id
        );
        autoAprovadas++;
      }
    }
    if (autoAprovadas > 0) notas.push(`Fila: +${autoAprovadas} aprovadas`);
  }

  if (cfg.disparar_aprovadas) {
    const marcaDisp = db.prepare("SELECT * FROM marcas LIMIT 1").get() as unknown as Marca | undefined;
    const shopeeApiDisp = Boolean(credenciaisShopee());
    const aprovadasBrutas = db
      .prepare(
        `SELECT o.id, o.loja, o.url_afiliado, o.criado_em, o.captada_em, o.aprovada_em, o.fonte_id, o.origem_label
         FROM ofertas o
         WHERE o.status = 'aprovada'
           AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.oferta_id = o.id AND e.status = 'enviado' AND e.criado_em >= ?)
         ORDER BY COALESCE(NULLIF(o.aprovada_em, ''), NULLIF(o.captada_em, ''), o.criado_em) DESC LIMIT 30`
      )
      .all(new Date(Date.now() - 12 * 3600_000).toISOString()) as unknown as Array<{
        id: string;
        loja: string;
        url_afiliado: string;
        criado_em: string;
        captada_em?: string;
        aprovada_em?: string;
        fonte_id?: string;
        origem_label?: string;
      }>;
    const aprovadas = [...aprovadasBrutas]
      .sort((a, b) => {
        const af = (x: { loja: string; url_afiliado: string }) => {
          const u = (x.url_afiliado || "").toLowerCase();
          return Number(
            (x.loja === "amazon" && /amazon\./.test(u) && Boolean(marcaDisp?.amazon_tag?.trim())) ||
              (x.loja === "mercadolivre" && /mercadoli(vre|bre)\.com/.test(u) && Boolean(marcaDisp?.mercadolivre_tag?.trim())) ||
              (x.loja === "shopee" && /(shopee\.com\.br|s\.shopee\.com\.br)/.test(u) && (Boolean(marcaDisp?.shopee_id?.trim()) || shopeeApiDisp)) ||
              (x.loja === "aliexpress" && /(aliexpress\.com|s\.click\.aliexpress\.com)/.test(u) && Boolean(marcaDisp?.aliexpress_id?.trim())) ||
              (x.loja === "awin" && /(awin1\.com|magazineluiza\.com\.br|magalu\.com|kabum\.com\.br|nike\.com\.br|netshoes\.com\.br)/.test(u) && Boolean(marcaDisp?.awin_id?.trim()))
          );
        };
        const diffAf = af(b) - af(a);
        if (diffAf !== 0) return diffAf;
        const waA = Number(/^WhatsApp\b/i.test(a.origem_label || "") || a.fonte_id === "api_v1");
        const waB = Number(/^WhatsApp\b/i.test(b.origem_label || "") || b.fonte_id === "api_v1");
        if (waB !== waA) return waB - waA;
        const tA = Date.parse(a.aprovada_em || a.captada_em || a.criado_em || "") || 0;
        const tB = Date.parse(b.aprovada_em || b.captada_em || b.criado_em || "") || 0;
        return tB - tA;
      })
      .slice(0, 3);
    const minMs = Math.max(0, cfg.jitter_min_seg) * 1000;
    const maxMs = Math.max(minMs, cfg.jitter_max_seg * 1000);
    const destinosManual = (cfg.destinos_grupos || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    for (let idx = 0; idx < aprovadas.length; idx++) {
      if (idx > 0 && maxMs > 0 && !op.modo_teste) {
        const espera = minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
        await new Promise((res) => setTimeout(res, Math.min(espera, 45_000)));
      }
      const r =
        destinosManual.length > 0
          ? await dispararOfertaEmGrupos(aprovadas[idx].id, destinosManual, {
              instancia: cfg.instancia_wa || undefined,
            })
          : await dispararOferta(aprovadas[idx].id);
      if (r?.ok) enviosFeitos++;
    }
    notas.push(`Disparos: ${enviosFeitos} (${op.modo_teste ? "simulacao" : "producao"})`);
  }

  const detalhe = notas.join(" | ") || "Ciclo concluido sem pendencias.";
  registrarLogAutomacao({
    ofertas_coletadas: ofertasColetadas,
    monitores_checados: monitoresChecados,
    alertas_disparados: alertasDisparados,
    envios_feitos: enviosFeitos,
    detalhe,
  });

  return {
    executado: true,
    ofertas_coletadas: ofertasColetadas,
    monitores_checados: monitoresChecados,
    alertas_disparados: alertasDisparados,
    envios_feitos: enviosFeitos,
    detalhe,
  };
}
