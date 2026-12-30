import { canalDoDestino, ENVIOS_DO_CANAL, PREFIXO_BUFFER, PREFIXO_CONEXAO, PREFIXO_TELEGRAM } from "./canais";
import {
  getConfigOperacao,
  getDb,
  gerarId,
  type Conexao,
  type Marca,
  type Oferta,
} from "./db";
import { formatarMensagemOferta } from "./parser";
import { linkDoDestino } from "./rastreio";
import { EnderecoBloqueado, SemInternet, fetchConexao } from "./rede-segura";
import { linkComTagDoUsuario, linkDeLojaOficial } from "./afiliado";
import { credenciaisShopee } from "./shopee-api";
import { cabecalhosWhatsapp } from "./segredo-interno";
import { publicarOfertaNoBuffer } from "./buffer";
import { lerRegrasRedes } from "./regras-redes";
import { lerRegrasTelegram, postarNoTelegram } from "./telegram";

/** So link oficial de loja vai pro grupo (nunca pagina de agregador ou site qualquer). */
export function linkDeAgregador(url: string | null | undefined): boolean {
  return !linkDeLojaOficial(url);
}

const MSG_SEM_SUA_TAG =
  "O link dessa oferta não tem a SUA tag de afiliado, ou é um link curto de outra pessoa. Ela não sai para você não perder a comissão. Confira em Afiliado.";

/** Motivo para bloquear o envio, ou null se o link e de loja oficial e tem a sua tag. */
export function motivoBloqueioLink(oferta: Pick<Oferta, "url_afiliado" | "url_original">, marca: Marca | undefined): string | null {
  if (linkDeAgregador(oferta.url_afiliado)) return MSG_LINK_AGREGADOR;
  const comTag = linkComTagDoUsuario(oferta.url_afiliado, marca, {
    shopeeApiAtiva: Boolean(credenciaisShopee()),
    urlOriginal: oferta.url_original,
  });
  return comTag ? null : MSG_SEM_SUA_TAG;
}

const MSG_LINK_AGREGADOR =
  "Essa oferta não tem link oficial de loja (Amazon, Mercado Livre, Shopee ou AliExpress), então não sai.";

/** Mensagem de quem ainda nao escreveu a sua. */
export const TEMPLATE_PADRAO = "🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n{{bloco_cupom}}\n\n🛒 {{link}}";

/** Texto padrao de quando o modo teste segura um envio. */
export const MSG_MODO_TESTE = "Modo teste: nada saiu de verdade.";

/** Modo teste ligado? Todo envio pro WhatsApp tem que perguntar isso antes de sair. */
export function emModoTeste(): boolean {
  return getConfigOperacao().modo_teste;
}

/** Fuso das travas. O servidor (ex.: Docker) costuma rodar em UTC; o horario do painel e o do Brasil. */
const FUSO = process.env.PEGA_FUSO || "America/Sao_Paulo";

/** Hora, minuto e segundo de agora no fuso das travas. */
function relogioNoFuso(): { h: number; m: number; s: number } {
  try {
    const partes = new Intl.DateTimeFormat("en-GB", {
      timeZone: FUSO,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const v = (t: string) => Number(partes.find((p) => p.type === t)?.value) || 0;
    return { h: v("hour") % 24, m: v("minute"), s: v("second") };
  } catch {
    const d = new Date();
    return { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds() };
  }
}

/** Meia-noite de hoje (no fuso das travas), em ISO, para contar os envios do dia. */
export function inicioDoDiaISO(): string {
  const { h, m, s } = relogioNoFuso();
  const agora = Date.now();
  const desde = ((h * 60 + m) * 60 + s) * 1000 + (agora % 1000);
  return new Date(agora - desde).toISOString();
}

function minutosDe(hhmm: string, padrao: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || "").trim());
  if (!m) return padrao;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

/** Dentro da janela de envio? Aceita janela que vira a meia-noite (ex.: 18:00–02:00). */
export function dentroDaJanela(inicio: string, fim: string): boolean {
  const { h, m } = relogioNoFuso();
  const atual = h * 60 + m;
  const ini = minutosDe(inicio, 0);
  const fi = minutosDe(fim, 23 * 60 + 59);
  if (ini === fi) return true;
  return ini < fi ? atual >= ini && atual < fi : atual >= ini || atual < fi;
}

const SAIRAM = "e.status IN ('enviado', 'simulado')";

/** Segundos que ainda faltam para respeitar o intervalo minimo entre envios no WhatsApp (0 = pode enviar). */
function segundosParaProximoEnvio(intervaloSeg: number): number {
  if (!(intervaloSeg > 0)) return 0;
  const { ultimo } = getDb().prepare(`SELECT MAX(e.criado_em) AS ultimo FROM envios e WHERE ${SAIRAM} AND ${ENVIOS_DO_CANAL.whatsapp}`).get() as { ultimo: string | null };
  const falta = ultimo ? intervaloSeg * 1000 - (Date.now() - Date.parse(ultimo)) : 0;
  return falta > 0 ? Math.ceil(falta / 1000) : 0;
}

/**
 * O que impede esse destino de receber agora, ou null. Cada canal tem as suas travas: no WhatsApp elas protegem o numero e
 * valem para todos os grupos juntos; no Telegram e nas redes sao o horario e o limite por dia de cada canal.
 */
export function travaDoDestino(destino: string): string | null {
  const canal = canalDoDestino(destino);
  const contar = (de: string, ...v: string[]) => (getDb().prepare(`SELECT COUNT(*) AS n FROM envios e WHERE ${SAIRAM} AND e.criado_em >= ? AND ${de}`).get(inicioDoDiaISO(), ...v) as { n: number }).n;
  if (canal === "whatsapp") {
    const cfg = getConfigOperacao();
    if (!dentroDaJanela(cfg.horario_inicio, cfg.horario_fim)) return `Fora do horário de envio do WhatsApp (${cfg.horario_inicio} às ${cfg.horario_fim}).`;
    if (contar(ENVIOS_DO_CANAL.whatsapp) >= cfg.limite_diario) return `O WhatsApp já mandou os ${cfg.limite_diario} de hoje.`;
    const falta = segundosParaProximoEnvio(cfg.intervalo_segundos);
    return falta > 0 ? `Intervalo de ${cfg.intervalo_segundos}s entre envios: faltam ${falta}s.` : null;
  }
  const r = canal === "telegram" ? lerRegrasTelegram() : lerRegrasRedes();
  if (!dentroDaJanela(r.horario_inicio, r.horario_fim)) return `Fora do horário ${canal === "telegram" ? "do Telegram" : "das redes"} (${r.horario_inicio} às ${r.horario_fim}).`;
  if (r.limite_dia > 0 && contar("e.destino = ?", destino) >= r.limite_dia) return `Este ${canal === "telegram" ? "canal" : "perfil"} já postou os ${r.limite_dia} de hoje.`;
  return null;
}

async function enviarParaConexao(
  conexao: Conexao,
  mensagem: string,
  imagemUrl: string
): Promise<{ ok: boolean; detalhe: string; msg_id?: string; instancia?: string }> {
  try {
    if (conexao.tipo === "whatsapp_evolution") {
      if (!conexao.endpoint || !conexao.instancia || !conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Configure URL, instancia, apikey e grupo na Evolution API." };
      }
      const base = conexao.endpoint.replace(/\/+$/, "");
      const url = imagemUrl ? `${base}/message/sendMedia/${encodeURIComponent(conexao.instancia)}` : `${base}/message/sendText/${encodeURIComponent(conexao.instancia)}`;
      const res = await fetchConexao(url, {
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
      const res = await fetchConexao(conexao.endpoint, {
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
          ...cabecalhosWhatsapp(conexao.token),
        },
        signal: AbortSignal.timeout(100_000),
        body: JSON.stringify({ destino: conexao.destino, texto: mensagem, imagem_url: imagemUrl }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Servico Baileys retornou HTTP ${res.status}.` };
      }
      const d = (await res.json().catch(() => ({}))) as { id?: string; instancia?: string };
      return { ok: true, detalhe: "Enviado via WhatsApp QR (Baileys).", msg_id: d.id, instancia: d.instancia };
    }

    if (conexao.tipo === "webhook") {
      if (!conexao.endpoint) {
        return { ok: false, detalhe: "URL do webhook nao configurada." };
      }
      const res = await fetchConexao(conexao.endpoint, {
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
    if (err instanceof Error && err.name === "TimeoutError") return { ok: false, detalhe: "A conexão demorou e não confirmou o envio." };
    return {
      ok: false,
      detalhe: err instanceof SemInternet ? err.message : err instanceof EnderecoBloqueado ? "Endereço local ou da rede interna bloqueado. Se a sua API roda na sua rede, coloque PEGA_PERMITIR_ENDPOINT_LOCAL=1 no .env e reinicie." : err instanceof Error ? err.message : "Falha na comunicacao externa.",
    };
  }
}

/** O envio saiu daqui mas ninguem confirmou: pode ter chegado. Nao se tenta de novo sozinho. */
export const NAO_CONFIRMOU = /não confirmou|nao respondeu ao envio/;

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
const enviosGrupoRecentes = new Map<string, number>();

export async function enviarAlertaSistema(mensagem: string): Promise<number> {
  void mensagem;
  return 0;
}

export interface ResultadoDisparo {
  ok: boolean;
  status: "enviado" | "simulado" | "erro" | "bloqueado";
  detalhe: string;
  enviados: number;
  total: number;
  mensagem: string;
  imagem_url: string;
  /** O canal esta fora do ar: trocar de oferta nao resolve. */
  fora?: boolean;
  resultados: { destino: string; ok: boolean; erro?: string; ignorado_duplicado?: boolean }[];
}

interface Saida {
  ok: boolean;
  detalhe: string;
  msg_id?: string;
  instancia?: string;
  /** Nem chegou a tentar: nao entra no historico. */
  nada?: boolean;
}

async function mandarNoWhatsapp(destino: string, texto: string, foto: string, instancia: string): Promise<Saida> {
  try {
    const res = await fetch(`${WA_URL}/enviar`, {
      method: "POST",
      // O servico espera ate 25s uma reconexao e 60s o envio: passou disso, algo travou
      signal: AbortSignal.timeout(100_000),
      headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
      body: JSON.stringify({ destino, texto, ...(instancia ? { instancia } : {}), ...(foto ? { imagem_url: foto } : {}) }),
    });
    const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string; id?: string; instancia?: string };
    const ok = Boolean(res.ok && d.ok);
    return { ok, detalhe: ok ? "Enviado direto para grupo via WhatsApp QR." : d.erro || "Falha no envio.", msg_id: d.id, instancia: d.instancia, nada: res.status === 503 };
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") return { ok: false, detalhe: "O WhatsApp demorou e não confirmou o envio." };
    return { ok: false, detalhe: "O WhatsApp não respondeu. Ele está ligado?", nada: true };
  }
}

/** Manda a oferta agora para os destinos pedidos, de qualquer canal. Usado pelos funis, pela API e pelo automatico. */
export async function dispararOfertaEmGrupos(
  ofertaId: string,
  destinosBrutos: string[],
  opcoes: { instancia?: string; mensagemCustom?: string; ignorarTravas?: boolean; permitirDuplicado?: boolean } = {}
): Promise<ResultadoDisparo | null> {
  const db = getDb();
  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(ofertaId) as Oferta | undefined;
  if (!oferta) return null;
  const marca = db.prepare("SELECT * FROM marcas WHERE id = ?").get(oferta.marca_id) as Marca | undefined;
  const custom = opcoes.mensagemCustom?.trim();
  const modelo = marca?.template_mensagem || TEMPLATE_PADRAO;
  const mensagem = custom || formatarMensagemOferta(oferta, modelo);
  const destinos = Array.from(new Set(destinosBrutos.map((d) => String(d).trim()).filter(Boolean)));
  const base = { mensagem, imagem_url: oferta.imagem_url || "", total: destinos.length };
  const bloqueioLink = motivoBloqueioLink(oferta, marca);
  if (bloqueioLink) return { ...base, ok: false, status: "erro", detalhe: bloqueioLink, enviados: 0, resultados: [] };

  const resultados: ResultadoDisparo["resultados"] = [];
  const modoTeste = emModoTeste();
  let travados = 0;
  let fora = 0;
  const janelaDedupIso = new Date(Date.now() - 12 * 3600_000).toISOString();
  for (const destino of destinos) {
    const trava = opcoes.ignorarTravas ? null : travaDoDestino(destino);
    if (trava) {
      travados++;
      resultados.push({ destino, ok: false, erro: trava });
      continue;
    }
    const chave = `${oferta.id}::${destino}`;
    const chaveHash = oferta.hash_dedup ? `hash:${oferta.hash_dedup}::${destino}` : "";
    if (
      !modoTeste &&
      !opcoes.permitirDuplicado &&
      (Date.now() - (enviosGrupoRecentes.get(chave) || 0) < 60_000 ||
        (chaveHash && Date.now() - (enviosGrupoRecentes.get(chaveHash) || 0) < 60_000))
    ) {
      resultados.push({ destino, ok: true, ignorado_duplicado: true });
      continue;
    }
    // Bloqueio persistente no banco: impede enviar a mesma oferta ou mesmo produto (hash_dedup) no mesmo grupo em 12h
    if (!modoTeste && !opcoes.permitirDuplicado) {
      const jaSaiu = db
        .prepare(
          `SELECT e.id FROM envios e
           LEFT JOIN ofertas o ON o.id = e.oferta_id
           WHERE e.destino = ? AND e.status = 'enviado' AND e.criado_em >= ?
             AND (e.oferta_id = ? OR (o.hash_dedup != '' AND o.hash_dedup = ?))
           LIMIT 1`
        )
        .get(destino, janelaDedupIso, oferta.id, oferta.hash_dedup || "") as { id: string } | undefined;
      if (jaSaiu) {
        try {
          db.prepare("UPDATE grupo_esteira SET status = 'enviada', atualizado_em = ? WHERE oferta_id = ? AND jid = ?").run(
            new Date().toISOString(),
            oferta.id,
            destino
          );
        } catch {
          /* tabela opcional */
        }
        resultados.push({ destino, ok: true, ignorado_duplicado: true });
        continue;
      }
    }
    // Reserva o lock em memoria ANTES de qualquer await para evitar corrida simultanea entre relogios
    if (!modoTeste) {
      const agoraMs = Date.now();
      enviosGrupoRecentes.set(chave, agoraMs);
      if (chaveHash) enviosGrupoRecentes.set(chaveHash, agoraMs);
    }
    const canal = canalDoDestino(destino);
    const conexao = destino.startsWith(PREFIXO_CONEXAO)
      ? (db.prepare("SELECT * FROM conexoes WHERE id = ? AND ativa = 1").get(destino.slice(PREFIXO_CONEXAO.length)) as Conexao | undefined)
      : undefined;
    // Rastreamento: o link sai com a identificacao deste destino (tag, etiqueta, sub-ID)
    const info = db.prepare("SELECT nome, instancia FROM grupos_auto WHERE jid = ?").get(destino) as { nome: string; instancia: string } | undefined;
    const url = await linkDoDestino(oferta, destino, info?.nome || "", canal === "redes" ? info?.instancia || "" : canal);
    const daqui = url === oferta.url_afiliado ? oferta : { ...oferta, url_afiliado: url };
    const texto = custom ? custom.split(oferta.url_afiliado).join(url) : formatarMensagemOferta(daqui, (canal === "telegram" && lerRegrasTelegram().texto) || modelo);

    let r: Saida;
    if (modoTeste) r = { ok: true, detalhe: MSG_MODO_TESTE };
    else {
      if (canal === "redes") r = await publicarOfertaNoBuffer(destino.slice(PREFIXO_BUFFER.length), info?.instancia || "", daqui, texto);
      else if (canal === "telegram") r = await postarNoTelegram(info?.instancia || "", destino.slice(PREFIXO_TELEGRAM.length), texto, oferta.imagem_url);
      else if (destino.startsWith(PREFIXO_CONEXAO)) r = conexao ? await enviarParaConexao(conexao, texto, oferta.imagem_url) : { ok: false, detalhe: "Essa conexão não existe mais.", nada: true };
      else r = await mandarNoWhatsapp(destino, texto, oferta.imagem_url, opcoes.instancia || "");
      if (!r.ok) {
        enviosGrupoRecentes.delete(chave);
        if (chaveHash) enviosGrupoRecentes.delete(chaveHash);
      }
    }
    resultados.push({ destino, ok: r.ok, erro: r.ok ? undefined : r.detalhe });
    if (r.nada) {
      fora++;
      continue;
    }
    const agoraIso = new Date().toISOString();
    db.prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em, msg_id, instancia) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      gerarId("env"),
      oferta.id,
      conexao?.id || null,
      canal === "redes" ? "buffer" : canal === "telegram" ? "telegram" : conexao?.tipo || "whatsapp_baileys",
      destino,
      modoTeste ? "simulado" : r.ok ? "enviado" : "erro",
      r.detalhe,
      texto,
      agoraIso,
      r.msg_id || "",
      r.instancia || (canal === "telegram" ? info?.instancia : "") || ""
    );
    if (r.ok) {
      try {
        db.prepare("UPDATE grupo_esteira SET status = 'enviada', atualizado_em = ? WHERE oferta_id = ? AND jid = ?").run(
          agoraIso,
          oferta.id,
          destino
        );
      } catch {
        /* tabela opcional */
      }
    }
  }

  const enviados = resultados.filter((r) => r.ok && !r.ignorado_duplicado).length;
  if (enviados > 0) db.prepare("UPDATE ofertas SET status = 'enviada', enviada_em = ? WHERE id = ?").run(new Date().toISOString(), oferta.id);
  const erro = resultados.find((r) => !r.ok)?.erro;
  return {
    ...base,
    ok: resultados.some((r) => r.ok),
    status: enviados > 0 ? (modoTeste ? "simulado" : "enviado") : travados && travados === destinos.length ? "bloqueado" : "erro",
    detalhe: enviados > 0 ? `${modoTeste ? `${MSG_MODO_TESTE} ` : ""}Enviada em ${enviados} de ${destinos.length}.` : erro || "Essa oferta acabou de sair.",
    enviados,
    fora: fora > 0 && !enviados,
    resultados,
  };
}

/** Sem destino escolhido (API / Robo de Disparo / Esteira): envia para todos os grupos e canais ativos. */
export async function dispararOferta(ofertaId: string, ignorarTravas = false): Promise<ResultadoDisparo | null> {
  const db = getDb();
  let destinos = (db.prepare("SELECT jid FROM grupos_auto WHERE ativo = 1").all() as Array<{ jid: string }>).map((d) => d.jid);
  if (!destinos.length) {
    destinos = (db.prepare("SELECT destino FROM conexoes WHERE ativa = 1 AND destino != ''").all() as Array<{ destino: string }>).map((d) => d.destino);
  }
  if (!destinos.length) return { ok: false, status: "erro", detalhe: "Nenhum destino ativo: ative um grupo do WhatsApp em Grupos e canais ou ligue um canal do Telegram.", enviados: 0, total: 0, mensagem: "", imagem_url: "", resultados: [] };
  return dispararOfertaEmGrupos(ofertaId, destinos, { ignorarTravas });
}
