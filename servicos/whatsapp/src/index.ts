/**
 * Servico local de WhatsApp do pega-oferta (Baileys por QR Code) - v3.0 Multi-Instancia
 *
 * - Suporta multiplas contas/numeros de WhatsApp simultaneos ("principal" em .sessao/, extras em .sessao-<id>/)
 * - Cache de grupos em memoria por instancia (TTL 5 min + pre-aquecimento ao conectar) -> abertura instantanea!
 * - Persiste grupos espelhados em .espelho.json e registro de instancias em .instancias.json
 * - GET  /status           -> estado da principal + lista completa de instancias
 * - GET  /grupos           -> lista grupos em cache (?instancia=principal|todas|<id>&forcar=1)
 * - GET  /convite?jid=...  -> gera/le link de convite do grupo (se admin)
 * - POST /conectar         -> conecta instancia existente ou cria nova ({ nova: true, nome })
 * - POST /desconectar      -> encerra sessao de uma instancia ({ instancia })
 * - POST /espelho          -> salva lista de grupos espelhados
 * - POST /enviar           -> envia texto (ou foto + legenda) pela instancia escolhida
 */
import http from "node:http";
import path from "node:path";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  isJidGroup,
  useMultiFileAuthState,
  type GroupMetadata,
  type WAMessage,
  type WAMessageKey,
  type WASocket,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import sharp from "sharp";

const HOST = process.env.WHATSAPP_HOST || "127.0.0.1";
const PORT = Number(process.env.WHATSAPP_PORT) || 4320;
const TOKEN = process.env.WHATSAPP_TOKEN || "";
const APP_URL = (process.env.APP_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const ESPELHO_FILE = path.resolve(process.cwd(), ".espelho.json");
const INSTANCIAS_FILE = path.resolve(process.cwd(), ".instancias.json");
const MIDIA_DIR = path.resolve(process.cwd(), "..", "..", "dados", "midia");
const CACHE_GRUPOS_TTL_MS = 5 * 60_000;

type Estado = "desconectado" | "aguardando_qr" | "reconectando" | "conectado";

interface GrupoInfo {
  jid: string;
  nome: string;
  participantes: number;
  espelhando: boolean;
  espelhado_em?: string | null;
  souAdmin: boolean;
  instancia: string;
  instancia_nome: string;
  numero: string | null;
}

interface EspelhoRegistro {
  jid: string;
  usuario_id: string;
  selecionado_em: string;
  selecionado_em_ms: number;
}

interface InstanciaWa {
  id: string;
  nome: string;
  sessaoDir: string;
  sock: WASocket | null;
  estado: Estado;
  qrDataUrl: string | null;
  numero: string | null;
  iniciando: boolean;
  gruposCache: GrupoInfo[];
  gruposCacheEm: number;
  buscandoGrupos: Promise<GrupoInfo[]> | null;
}

interface MsgCache {
  id: string;
  jid: string;
  texto: string;
  timestampMs: number;
  imagemDataUrl?: string;
}

const logger = pino({ level: "silent" });
const instancias = new Map<string, InstanciaWa>();
const enviadosIds = new Set<string>();
const processadosIds = new Set<string>();
const processadosTextoRecente = new Map<string, number>();

function chaveTextoEspelho(usuarioId: string, texto: string): string {
  const norm = texto.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 220);
  return `${usuarioId}::${norm}`;
}
const nomesGrupos = new Map<string, string>();
const historicoGrupos = new Map<string, MsgCache[]>();
const gruposRawMetadata = new Map<string, GroupMetadata>();
const mensagensBrutasCache = new Map<string, Record<string, unknown>>();
const ultimasChavesGrupo = new Map<string, { key: WAMessageKey; timestampMs: number }>();

interface EnvioRecente {
  id: string;
  key: WAMessageKey;
  jid: string;
  texto: string;
  tem_imagem: boolean;
  enviado_em: string;
}
const ultimosEnviadosPorGrupo = new Map<string, EnvioRecente[]>();

function registrarEnvioRecente(jid: string, entry: EnvioRecente) {
  const lista = ultimosEnviadosPorGrupo.get(jid) || [];
  lista.unshift(entry);
  if (lista.length > 5) lista.length = 5;
  ultimosEnviadosPorGrupo.set(jid, lista);
}

function salvarMensagemBrutaCache(id: string | null | undefined, msg: Record<string, unknown> | null | undefined) {
  if (!id || !msg) return;
  mensagensBrutasCache.set(id, msg);
  if (mensagensBrutasCache.size > 600) {
    const firstKey = mensagensBrutasCache.keys().next().value;
    if (firstKey) mensagensBrutasCache.delete(firstKey);
  }
}

function dirDaInstancia(id: string): string {
  return id === "principal"
    ? path.resolve(process.cwd(), ".sessao")
    : path.resolve(process.cwd(), `.sessao-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`);
}

function criarRegistroInstancia(id: string, nome?: string): InstanciaWa {
  const existente = instancias.get(id);
  if (existente) {
    if (nome?.trim()) existente.nome = nome.trim();
    return existente;
  }
  const inst: InstanciaWa = {
    id,
    nome: nome?.trim() || (id === "principal" ? "WhatsApp Principal" : `WhatsApp ${instancias.size + 1}`),
    sessaoDir: dirDaInstancia(id),
    sock: null,
    estado: "desconectado",
    qrDataUrl: null,
    numero: null,
    iniciando: false,
    gruposCache: [],
    gruposCacheEm: 0,
    buscandoGrupos: null,
  };
  instancias.set(id, inst);
  return inst;
}

function carregarInstanciasSalvas() {
  criarRegistroInstancia("principal", "WhatsApp Principal");
  try {
    if (fsSync.existsSync(INSTANCIAS_FILE)) {
      const parsed = JSON.parse(fsSync.readFileSync(INSTANCIAS_FILE, "utf8")) as Array<{
        id: string;
        nome: string;
      }>;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item?.id) criarRegistroInstancia(item.id, item.nome);
        }
      }
    }
  } catch {
    /* ignora arquivo corrompido */
  }
}

async function salvarInstancias() {
  const lista = Array.from(instancias.values()).map((i) => ({ id: i.id, nome: i.nome }));
  await fs.writeFile(INSTANCIAS_FILE, JSON.stringify(lista, null, 2), "utf8");
}

function guardarNoHistorico(item: MsgCache) {
  const lista = historicoGrupos.get(item.jid) || [];
  if (lista.some((x) => x.id === item.id)) return;
  lista.push(item);
  if (lista.length > 200) lista.splice(0, lista.length - 200);
  historicoGrupos.set(item.jid, lista);
}

const CAMPOS_WRAPPER_MSG = [
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
  "deviceSentMessage",
  "editedMessage",
  "associatedChildMessage",
  "groupMentionedMessage",
  "limitSharingMessage",
  "groupStatusMessage",
  "groupStatusMessageV2",
  "groupStatusMentionMessage",
  "botInvokeMessage",
  "botForwardedMessage",
  "botTaskMessage",
  "statusMentionMessage",
  "questionMessage",
  "questionReplyMessage",
] as const;

function desembruharMensagemWa(raw: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  let m = raw;
  if (!m) return null;
  for (let i = 0; i < 6; i++) {
    const protoEdit: Record<string, unknown> | undefined =
      (m?.editedMessage as { message?: { protocolMessage?: { editedMessage?: Record<string, unknown> } } } | undefined)
        ?.message?.protocolMessage?.editedMessage ||
      (m?.protocolMessage as { editedMessage?: Record<string, unknown> } | undefined)?.editedMessage;

    let inner: Record<string, unknown> | undefined = protoEdit;
    if (!inner) {
      for (const k of CAMPOS_WRAPPER_MSG) {
        const candidato = (m?.[k] as { message?: Record<string, unknown> } | undefined)?.message;
        if (candidato && typeof candidato === "object") {
          inner = candidato;
          break;
        }
      }
    }
    if (!inner) {
      const tmpl = m?.templateMessage as
        | {
            hydratedTemplate?: Record<string, unknown>;
            hydratedFourRowTemplate?: Record<string, unknown>;
            fourRowTemplate?: Record<string, unknown>;
          }
        | undefined;
      inner = tmpl?.hydratedTemplate || tmpl?.hydratedFourRowTemplate || tmpl?.fourRowTemplate;
    }
    // Fallback generico para qualquer novo FutureProofMessage do WhatsApp ({ <wrapper>: { message: {...} } })
    if (
      !inner &&
      !m.conversation &&
      !m.extendedTextMessage &&
      !m.imageMessage &&
      !m.videoMessage &&
      !m.documentMessage &&
      !m.interactiveMessage &&
      !m.buttonsMessage
    ) {
      const entries: Array<[string, unknown]> = Object.entries(m);
      for (const [k, val] of entries) {
        if (k === "messageContextInfo" || k === "protocolMessage") continue;
        const sub: Record<string, unknown> | undefined = (
          val as { message?: Record<string, unknown> } | undefined
        )?.message;
        if (sub && typeof sub === "object") {
          inner = sub;
          break;
        }
      }
    }
    if (!inner) break;
    m = inner;
  }
  return m || null;
}

function extrairUrlsBotoesInterativos(m: Record<string, unknown>): string {
  const urls: string[] = [];
  const inter = m.interactiveMessage as
    | {
        nativeFlowMessage?: { buttons?: Array<{ buttonParamsJson?: string }> };
      }
    | undefined;
  for (const btn of inter?.nativeFlowMessage?.buttons || []) {
    if (btn?.buttonParamsJson) {
      try {
        const parsed = JSON.parse(btn.buttonParamsJson) as { url?: string; merchant_url?: string };
        if (parsed.url) urls.push(parsed.url);
        else if (parsed.merchant_url) urls.push(parsed.merchant_url);
      } catch {
        /* ignora json malformado */
      }
    }
  }
  const hydratedButtons = m.hydratedButtons as Array<{ urlButton?: { url?: string } }> | undefined;
  for (const hb of hydratedButtons || []) {
    if (hb?.urlButton?.url) urls.push(hb.urlButton.url);
  }
  return urls.join("\n");
}

function extrairTextoMsg(msg: { message?: Record<string, unknown> | null }): string {
  const m = desembruharMensagemWa(msg.message);
  if (!m) return "";
  const typed = m as {
    conversation?: string;
    extendedTextMessage?: { text?: string; description?: string; title?: string; matchedText?: string; canonicalUrl?: string };
    imageMessage?: { caption?: string };
    videoMessage?: { caption?: string };
    documentMessage?: { caption?: string };
    hydratedContentText?: string;
    hydratedTitleText?: string;
    buttonsMessage?: { contentText?: string; headerText?: string };
    interactiveMessage?: {
      header?: { title?: string; subtitle?: string };
      body?: { text?: string };
      footer?: { text?: string };
    };
  };
  const base = (
    typed?.conversation ||
    typed?.extendedTextMessage?.text ||
    typed?.imageMessage?.caption ||
    typed?.videoMessage?.caption ||
    typed?.documentMessage?.caption ||
    typed?.hydratedContentText ||
    typed?.buttonsMessage?.contentText ||
    [
      typed?.interactiveMessage?.header?.title,
      typed?.interactiveMessage?.body?.text,
      typed?.interactiveMessage?.footer?.text,
    ]
      .filter(Boolean)
      .join("\n") ||
    typed?.extendedTextMessage?.description ||
    typed?.extendedTextMessage?.matchedText ||
    typed?.extendedTextMessage?.canonicalUrl ||
    ""
  ).trim();
  const extraUrls = extrairUrlsBotoesInterativos(m);
  return extraUrls && !base.includes(extraUrls) ? `${base}\n${extraUrls}`.trim() : base;
}

function extrairTimestampMs(raw: unknown): number {
  if (typeof raw === "number" && raw > 0) return raw > 1e12 ? raw : raw * 1000;
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const n = Number(raw.trim());
    if (n > 0) return n > 1e12 ? n : n * 1000;
  }
  if (typeof raw === "bigint") {
    const n = Number(raw);
    return n > 1e12 ? n : n * 1000;
  }
  if (raw && typeof raw === "object") {
    const obj = raw as { toNumber?: () => number; low?: number };
    if (typeof obj.toNumber === "function") {
      const n = obj.toNumber();
      if (n > 0) return n > 1e12 ? n : n * 1000;
    }
    if (typeof obj.low === "number" && obj.low > 0) {
      return obj.low > 1e12 ? obj.low : obj.low * 1000;
    }
  }
  return Date.now();
}

function detectarLojaRapida(texto: string): string {
  const t = texto.toLowerCase();
  if (t.includes("amazon") || t.includes("amzn")) return "amazon";
  if (t.includes("mercado livre") || t.includes("mercadolivre") || t.includes("meli") || /\bml\b/.test(t))
    return "mercadolivre";
  if (t.includes("shopee") || t.includes("shope.ee")) return "shopee";
  if (t.includes("aliexpress")) return "aliexpress";
  if (t.includes("magalu") || t.includes("kabum")) return "awin";
  return "";
}

function extrairUsuarioDaInstancia(instId: string): string {
  const m = instId.match(/^u_(.+)_(?:principal|wa_[a-z0-9]+)$/i);
  return m?.[1] || "";
}

function chaveEspelho(usuarioId: string, jid: string): string {
  return `${usuarioId.trim()}::${jid.trim()}`;
}

function carregarEspelho(): Map<string, EspelhoRegistro> {
  const mapa = new Map<string, EspelhoRegistro>();
  const agoraIso = new Date().toISOString();
  const agoraMs = Date.now();
  for (const j of (process.env.ESPELHO_GRUPOS || "").split(",").map((s) => s.trim()).filter(Boolean)) {
    mapa.set(chaveEspelho("", j), {
      jid: j,
      usuario_id: "",
      selecionado_em: agoraIso,
      selecionado_em_ms: agoraMs,
    });
  }
  try {
    if (fsSync.existsSync(ESPELHO_FILE)) {
      const parsed = JSON.parse(fsSync.readFileSync(ESPELHO_FILE, "utf8")) as Array<
        string | Partial<EspelhoRegistro>
      >;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item.trim()) {
            const j = item.trim();
            mapa.set(chaveEspelho("", j), {
              jid: j,
              usuario_id: "",
              selecionado_em: agoraIso,
              selecionado_em_ms: agoraMs,
            });
          } else if (item && typeof item === "object" && typeof item.jid === "string" && item.jid.trim()) {
            const uid = String(item.usuario_id || "").trim();
            const selIso =
              typeof item.selecionado_em === "string" && !Number.isNaN(Date.parse(item.selecionado_em))
                ? item.selecionado_em
                : agoraIso;
            const selMs =
              typeof item.selecionado_em_ms === "number" && item.selecionado_em_ms > 0
                ? item.selecionado_em_ms
                : Date.parse(selIso) || agoraMs;
            mapa.set(chaveEspelho(uid, item.jid.trim()), {
              jid: item.jid.trim(),
              usuario_id: uid,
              selecionado_em: selIso,
              selecionado_em_ms: selMs,
            });
          }
        }
      }
    }
  } catch {
    /* ignora arquivo corrompido */
  }
  return mapa;
}

const espelhosMap = carregarEspelho();

async function salvarEspelho() {
  await fs.writeFile(ESPELHO_FILE, JSON.stringify([...espelhosMap.values()], null, 2), "utf8");
}

function listarEspelhosUsuario(usuarioId: string): {
  grupos: string[];
  detalhes: Record<string, string>;
} {
  const uid = usuarioId.trim();
  const grupos: string[] = [];
  const detalhes: Record<string, string> = {};
  for (const reg of espelhosMap.values()) {
    if (reg.usuario_id === uid) {
      grupos.push(reg.jid);
      detalhes[reg.jid] = reg.selecionado_em;
    }
  }
  return { grupos, detalhes };
}

function obterRegistrosEspelhoParaJid(uidInstancia: string, jid: string): EspelhoRegistro[] {
  const jidLimpo = jid.trim();
  const achados: EspelhoRegistro[] = [];
  for (const reg of espelhosMap.values()) {
    if (reg.jid !== jidLimpo) continue;
    if (!uidInstancia || reg.usuario_id === uidInstancia) {
      achados.push(reg);
    }
  }
  return achados;
}

async function processarMensagemGrupoEspelhado(item: MsgCache, registro: EspelhoRegistro): Promise<boolean> {
  const limite3hMs = Date.now() - 3 * 3600_000;
  if (item.timestampMs < Math.max(limite3hMs, registro.selecionado_em_ms - 2 * 60_000)) return false;

  const chaveProc = `${registro.usuario_id}::${item.id}`;
  if (processadosIds.has(chaveProc)) return false;
  processadosIds.add(chaveProc);
  if (processadosIds.size > 5000) {
    const first = processadosIds.values().next().value;
    if (first) processadosIds.delete(first);
  }

  const chaveTxt = chaveTextoEspelho(registro.usuario_id, item.texto);
  const vistoEm = processadosTextoRecente.get(chaveTxt) || 0;
  if (Date.now() - vistoEm < 6 * 3600_000) return false;
  processadosTextoRecente.set(chaveTxt, Date.now());
  if (processadosTextoRecente.size > 2000) {
    const firstTxt = processadosTextoRecente.keys().next().value;
    if (firstTxt) processadosTextoRecente.delete(firstTxt);
  }

  const nomeGrupo = nomesGrupos.get(item.jid) || item.jid;
  const origemLabel = `WhatsApp · ${nomeGrupo}`;
  const texto = item.texto;
  const criadoEm = new Date(item.timestampMs).toISOString();
  const headersInternos: Record<string, string> = {
    "Content-Type": "application/json",
    "x-pega-interno": "1",
    ...(registro.usuario_id ? { "x-usuario-id": registro.usuario_id } : {}),
  };

  const pareceExpirado = /(?:esgotou|acabou|expirou|encerrad[oa]|j[aá]\s+era|sem\s+estoque|n[aã]o\s+funciona\s+mais)/i.test(texto);
  const pareceAcabando = /(?:acabando|[uú]ltimas?\s+unidades?|pouco\s+estoque|quase\s+acabando|corra\s+que\s+acaba)/i.test(texto);
  if (pareceExpirado || pareceAcabando) {
    fetch(`${APP_URL}/api/cupons/status-auto`, {
      method: "POST",
      headers: headersInternos,
      body: JSON.stringify({
        texto,
        status: pareceExpirado ? "expirado" : "acabando",
        loja: detectarLojaRapida(texto),
      }),
    }).catch(() => {});
  }

  const temLink =
    /(?:https?:\/\/\S+|\b[a-z0-9-]+\.(?:com|com\.br|la|to|ee|vc|me|ly|in|net|org|app|shop|store|link|click)\/\S+)/i.test(
      texto
    );
  const temPistaCupom =
    /(?:cupom|cupons|c[oó]digo|desconto|off\b|meli|shopee|amazon|aliexpress)/i.test(texto) ||
    /\b[A-Z]{3,}[0-9]{1,}[A-Z0-9]*\b/.test(texto);

  let criou = false;
  if (temLink) {
    try {
      const r = await fetch(`${APP_URL}/api/v1/ofertas`, {
        method: "POST",
        headers: headersInternos,
        body: JSON.stringify({
          texto,
          disparar: false,
          origem_label: origemLabel,
          criado_em: criadoEm,
          ...(item.imagemDataUrl ? { imagem_url: item.imagemDataUrl } : {}),
        }),
      });
      console.log(`[espelho] Oferta capturada de "${nomeGrupo}" -> HTTP ${r.status}`);
      if (r.status >= 500) {
        processadosIds.delete(chaveProc);
      } else if (r.status === 201) {
        criou = true;
      }
    } catch (e) {
      processadosIds.delete(chaveProc);
      console.error(`[espelho] Falha ao enviar oferta de "${nomeGrupo}":`, e);
    }
  }

  if (temPistaCupom) {
    fetch(`${APP_URL}/api/cupons/capturar`, {
      method: "POST",
      headers: headersInternos,
      body: JSON.stringify({
        texto,
        origem_label: origemLabel,
      }),
    }).catch(() => {});
  }
  return criou;
}

function normalizarNumero(id?: string | null): string {
  if (!id) return "";
  return id.split(":")[0]!.split("@")[0]!.replace(/\D/g, "");
}

function mesmoNumero(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.startsWith("55") && b.startsWith("55") && a.slice(0, 4) === b.slice(0, 4)) {
    return a.slice(-8) === b.slice(-8);
  }
  return false;
}

async function atualizarCacheGrupos(inst: InstanciaWa, forcar = false): Promise<GrupoInfo[]> {
  if (!inst.sock || inst.estado !== "conectado") {
    return inst.gruposCache;
  }
  const uidInst = extrairUsuarioDaInstancia(inst.id);
  const agora = Date.now();
  if (!forcar && inst.gruposCache.length > 0 && agora - inst.gruposCacheEm < CACHE_GRUPOS_TTL_MS) {
    return inst.gruposCache.map((g) => {
      const reg = espelhosMap.get(chaveEspelho(uidInst, g.jid));
      return { ...g, espelhando: Boolean(reg), espelhado_em: reg?.selecionado_em || null };
    });
  }
  if (inst.buscandoGrupos) {
    return inst.buscandoGrupos;
  }

  const sockAtual = inst.sock;
  inst.buscandoGrupos = (async () => {
    try {
      const mapa = await sockAtual.groupFetchAllParticipating();
      for (const [gid, meta] of Object.entries(mapa)) {
        if (gid && meta) gruposRawMetadata.set(gid, meta);
      }
      const meuNum = normalizarNumero(sockAtual.user?.id);
      const meuLid = normalizarNumero((sockAtual.user as { lid?: string } | undefined)?.lid);

      const grupos: GrupoInfo[] = Object.values(mapa)
        .map((g) => {
          if (g.id && g.subject) nomesGrupos.set(g.id, g.subject);
          const ownerNum = normalizarNumero(g.owner);
          const ownerPn = normalizarNumero((g as { ownerPn?: string }).ownerPn);
          const souAdmin =
            mesmoNumero(meuNum, ownerNum) ||
            mesmoNumero(meuNum, ownerPn) ||
            (meuLid && ownerNum === meuLid) ||
            (g.participants || []).some((p) => {
              const pObj = p as {
                id?: string;
                jid?: string;
                lid?: string;
                phoneNumber?: string;
                admin?: string | null;
              };
              const candidatos = [
                normalizarNumero(pObj.id),
                normalizarNumero(pObj.jid),
                normalizarNumero(pObj.lid),
                normalizarNumero(pObj.phoneNumber),
              ].filter(Boolean);
              const bate = candidatos.some(
                (c) => mesmoNumero(meuNum, c) || (meuLid && c === meuLid)
              );
              return bate && (p.admin === "admin" || p.admin === "superadmin");
            });

          const regEspelho = espelhosMap.get(chaveEspelho(uidInst, g.id));
          return {
            jid: g.id,
            nome: g.subject || g.id,
            participantes: g.participants?.length ?? 0,
            espelhando: Boolean(regEspelho),
            espelhado_em: regEspelho?.selecionado_em || null,
            souAdmin: Boolean(souAdmin),
            instancia: inst.id,
            instancia_nome: inst.nome,
            numero: inst.numero,
          };
        })
        .sort((a, b) => Number(b.souAdmin) - Number(a.souAdmin) || b.participantes - a.participantes);

      inst.gruposCache = grupos;
      inst.gruposCacheEm = Date.now();
      return grupos;
    } catch {
      return inst.gruposCache;
    } finally {
      inst.buscandoGrupos = null;
    }
  })();

  return inst.buscandoGrupos;
}

async function conectarInstancia(id = "principal", nome?: string) {
  const inst = criarRegistroInstancia(id, nome);
  await salvarInstancias();
  if (inst.iniciando || (inst.sock && inst.estado !== "desconectado")) return inst;
  inst.iniciando = true;
  try {
    await fs.mkdir(inst.sessaoDir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(inst.sessaoDir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

    const s = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      logger,
      browser: Browsers.macOS(`pega-oferta-${inst.id}`),
      markOnlineOnConnect: false,
      keepAliveIntervalMs: 25_000,
      connectTimeoutMs: 60_000,
      defaultQueryTimeoutMs: 60_000,
      retryRequestDelayMs: 2_000,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => true,
      cachedGroupMetadata: async (jid) => gruposRawMetadata.get(jid),
      getMessage: async (key) => (key.id ? (mensagensBrutasCache.get(key.id) as never) : undefined),
    });
    inst.sock = s;
    inst.estado = "reconectando";

    s.ev.on("creds.update", saveCreds);

    s.ev.on("connection.update", async (u) => {
      if (inst.sock !== s) return;
      if (u.qr) {
        inst.estado = "aguardando_qr";
        inst.qrDataUrl = await QRCode.toDataURL(u.qr, { margin: 1, width: 320 }).catch(() => null);
      }
      if (u.connection === "open") {
        inst.estado = "conectado";
        inst.qrDataUrl = null;
        inst.numero = normalizarNumero(s.user?.id) || null;
        console.log(`[whatsapp:${inst.id}] conectado: ${inst.numero ?? "ok"}`);
        // Pre-aquece o cache de grupos assim que conecta (zero espera na UI!)
        atualizarCacheGrupos(inst, true).catch(() => {});
      }
      if (u.connection === "close") {
        const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
          ?.output?.statusCode;
        inst.sock = null;
        if (code === DisconnectReason.loggedOut || code === DisconnectReason.badSession) {
          await fs.rm(inst.sessaoDir, { recursive: true, force: true });
          inst.estado = "desconectado";
          inst.qrDataUrl = null;
          inst.numero = null;
          inst.gruposCache = [];
          return;
        }
        inst.estado = "desconectado";
        inst.qrDataUrl = null;
        if (fsSync.existsSync(path.join(inst.sessaoDir, "creds.json"))) {
          setTimeout(() => conectarInstancia(inst.id).catch(() => {}), 4000);
        }
      }
    });

    const uidInstancia = extrairUsuarioDaInstancia(inst.id);

    s.ev.on("groups.update", (updates) => {
      for (const up of updates) {
        if (!up.id) continue;
        if (up.subject) nomesGrupos.set(up.id, up.subject);
        const atual = gruposRawMetadata.get(up.id);
        if (atual) gruposRawMetadata.set(up.id, { ...atual, ...up } as GroupMetadata);
      }
    });

    const tratarMensagemGrupo = (
      msgKey: WAMessageKey & { remoteJidAlt?: string | null },
      msgContent: Record<string, unknown> | null | undefined,
      messageTimestamp: unknown,
      fullMsg: WAMessage | undefined,
      origemEv: string
    ) => {
      const msgId = msgKey?.id;
      if (!msgId || enviadosIds.has(msgId)) return;
      const jidRaw = msgKey?.remoteJid || "";
      const jidAlt = msgKey?.remoteJidAlt || "";
      const jid = isJidGroup(jidRaw) ? jidRaw : isJidGroup(jidAlt) ? jidAlt : "";
      if (!jid) return;
      if (obterRegistrosEspelhoParaJid(uidInstancia, jid).length === 0) return;

      const tsMs = extrairTimestampMs(messageTimestamp);
      ultimasChavesGrupo.set(jid, {
        key: {
          remoteJid: jid,
          fromMe: Boolean(msgKey.fromMe),
          id: msgId,
          ...(msgKey.participant ? { participant: msgKey.participant } : {}),
        },
        timestampMs: tsMs,
      });

      if (msgContent) salvarMensagemBrutaCache(msgId, msgContent);
      const regs = obterRegistrosEspelhoParaJid(uidInstancia, jid);
      const texto = extrairTextoMsg({ message: msgContent });

      if (!texto) {
        if (regs.length > 0) {
          const chavesMsg = msgContent ? Object.keys(msgContent).join(",") : "CIPHERTEXT/null";
          console.log(
            `[espelho-rx] msg sem texto em "${nomesGrupos.get(jid) || jid}" (${origemEv}) id=${msgId} keys=${chavesMsg}`
          );
          // Quando chega CIPHERTEXT em grupo espelhado, pede reenvio imediato ao celular principal (PDO)
          if (!msgContent && typeof s.requestPlaceholderResend === "function" && origemEv.startsWith("upsert")) {
            s.requestPlaceholderResend({
              remoteJid: jid,
              fromMe: Boolean(msgKey.fromMe),
              id: msgId,
              ...(msgKey.participant ? { participant: msgKey.participant } : {}),
            }).catch(() => {});
          }
        }
        return;
      }

      const item: MsgCache = {
        id: msgId,
        jid,
        texto,
        timestampMs: tsMs,
      };
      guardarNoHistorico(item);

      if (regs.length > 0) {
        const limite3hMs = Date.now() - 3 * 3600_000;
        const regsPendentes = regs.filter((r) => {
          if (tsMs < Math.max(limite3hMs, r.selecionado_em_ms - 2 * 60_000)) return false;
          if (processadosIds.has(`${r.usuario_id}::${msgId}`)) return false;
          const visto = processadosTextoRecente.get(chaveTextoEspelho(r.usuario_id, texto)) || 0;
          if (Date.now() - visto < 6 * 3600_000) return false;
          return true;
        });
        if (regsPendentes.length === 0) return;

        (async () => {
          const msgUnwrapped = desembruharMensagemWa(msgContent);
          if (msgUnwrapped && "imageMessage" in msgUnwrapped && fullMsg) {
            try {
              const msgParaDownload = {
                ...fullMsg,
                message: msgUnwrapped as WAMessage["message"],
              } as WAMessage;
              const mediaBuf = (await downloadMediaMessage(msgParaDownload, "buffer", {})) as Buffer;
              if (mediaBuf && mediaBuf.length > 1000 && mediaBuf.length < 2_500_000) {
                await fs.mkdir(MIDIA_DIR, { recursive: true });
                const nomeArq = `wa_${msgId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32)}.jpg`;
                await fs.writeFile(path.join(MIDIA_DIR, nomeArq), mediaBuf);
                item.imagemDataUrl = `/api/midia/${nomeArq}`;
              }
            } catch {
              /* segue com og:image */
            }
          }
          for (const r of regsPendentes) {
            await processarMensagemGrupoEspelhado(item, r);
          }
        })().catch(() => {});
      }
    };

    s.ev.on("messaging-history.set", async ({ messages }) => {
      for (const msg of messages || []) {
        tratarMensagemGrupo(
          (msg.key || {}) as WAMessageKey & { remoteJidAlt?: string | null },
          msg.message as Record<string, unknown> | null | undefined,
          msg.messageTimestamp,
          msg as WAMessage,
          "history"
        );
      }
    });

    s.ev.on("messages.upsert", async ({ messages, type }) => {
      for (const msg of messages) {
        const msgId = msg.key?.id;
        if (!msgId || enviadosIds.has(msgId)) continue;
        const jidAlt = (msg.key as { remoteJidAlt?: string }).remoteJidAlt || "";
        const jidRaw = msg.key?.remoteJid || "";
        const jid = isJidGroup(jidRaw) ? jidRaw : isJidGroup(jidAlt) ? jidAlt : jidRaw;

        if (!isJidGroup(jid)) {
          if (type !== "notify" || msg.key.fromMe) continue;
          const textoPriv = extrairTextoMsg(msg as { message?: Record<string, unknown> | null });
          if (textoPriv && /(?:quero|procurando|me\s*avisa|avisa\s*quando|alerta\s*de|buscando)/i.test(textoPriv)) {
            const telefone = normalizarNumero(jid);
            if (telefone) {
              fetch(`${APP_URL}/api/crm/auto`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  telefone,
                  nome: msg.pushName || "",
                  texto: textoPriv,
                }),
              }).catch(() => {});
            }
          }
          continue;
        }

        tratarMensagemGrupo(
          msg.key as WAMessageKey & { remoteJidAlt?: string | null },
          msg.message as Record<string, unknown> | null | undefined,
          msg.messageTimestamp,
          msg as WAMessage,
          `upsert:${type}`
        );
      }
    });

    s.ev.on("messages.update", async (updates) => {
      for (const u of updates) {
        if (!u.key?.id || !u.update?.message) continue;
        tratarMensagemGrupo(
          u.key as WAMessageKey & { remoteJidAlt?: string | null },
          u.update.message as Record<string, unknown>,
          u.update.messageTimestamp,
          { key: u.key, message: u.update.message } as WAMessage,
          "update"
        );
      }
    });
  } finally {
    inst.iniciando = false;
  }
  return inst;
}

function resumirInstancia(i: InstanciaWa) {
  return {
    id: i.id,
    nome: i.nome,
    estado: i.estado,
    qr: i.qrDataUrl,
    numero: i.numero,
    grupos_count: i.gruposCache.length,
  };
}

function resolverInstanciaParaEnvio(idDesejado?: string): InstanciaWa | undefined {
  if (idDesejado && instancias.has(idDesejado)) {
    const chosen = instancias.get(idDesejado)!;
    if (chosen.sock && chosen.estado === "conectado") return chosen;
  }
  const principal = instancias.get("principal");
  if (principal?.sock && principal.estado === "conectado") return principal;
  return Array.from(instancias.values()).find((i) => i.sock && i.estado === "conectado");
}

async function lerJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

const LARGURA_HD_WA = 1080;
const ALTURA_HD_WA = 960;

async function normalizarImagemParaWhatsApp(rawBuf: Buffer): Promise<{
  buffer: Buffer;
  width: number;
  height: number;
  jpegThumbnail: string;
} | null> {
  try {
    const meta = await sharp(rawBuf, { failOn: "none" }).metadata();
    if (!meta.width || !meta.height || meta.width < 40 || meta.height < 40) {
      return null;
    }

    const ratio = meta.width / meta.height;
    const jaEhHdCheia =
      !meta.hasAlpha &&
      meta.width >= 960 &&
      meta.height >= 720 &&
      ratio >= 0.88 &&
      ratio <= 1.45;

    let hdBuf: Buffer;
    if (jaEhHdCheia) {
      const redim = sharp(rawBuf, { failOn: "none" })
        .rotate()
        .flatten({ background: "#ffffff" })
        .resize({
          width: LARGURA_HD_WA,
          withoutEnlargement: false,
          kernel: sharp.kernel.lanczos3,
        })
        .jpeg({ quality: 90, mozjpeg: true });
      hdBuf = await redim.toBuffer();
      const outMeta = await sharp(hdBuf).metadata();
      const thumb = await sharp(hdBuf)
        .resize(72, Math.max(48, Math.round(72 / ((outMeta.width || LARGURA_HD_WA) / (outMeta.height || ALTURA_HD_WA)))), {
          fit: "cover",
        })
        .jpeg({ quality: 65 })
        .toBuffer();
      return {
        buffer: hdBuf,
        width: outMeta.width || LARGURA_HD_WA,
        height: outMeta.height || ALTURA_HD_WA,
        jpegThumbnail: thumb.toString("base64"),
      };
    }

    // Qualquer miniatura pequena (ex: 300x300 Promobit), PNG transparente, WebP ou tira vertical/horizontal
    // vai para um studio card 1080x960 branco nitido -> 100% da largura do balao no iPhone, Android e Web!
    let base = await sharp(rawBuf, { failOn: "none" })
      .rotate()
      .flatten({ background: "#ffffff" })
      .toBuffer();

    try {
      const trimmed = await sharp(base).trim({ threshold: 10 }).toBuffer();
      const tMeta = await sharp(trimmed).metadata();
      if (tMeta.width && tMeta.height && tMeta.width >= 32 && tMeta.height >= 32) {
        base = trimmed;
      }
    } catch {
      /* imagem uniforme ou sem borda para cortar */
    }

    const precisaNitidez = meta.width < 650 || meta.height < 650;
    let pipeline = sharp(base).resize(LARGURA_HD_WA - 96, ALTURA_HD_WA - 96, {
      fit: "inside",
      withoutEnlargement: false,
      kernel: sharp.kernel.lanczos3,
    });
    if (precisaNitidez) {
      pipeline = pipeline.sharpen({ sigma: 0.9 });
    }
    const miolo = await pipeline.toBuffer();

    hdBuf = await sharp({
      create: {
        width: LARGURA_HD_WA,
        height: ALTURA_HD_WA,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .composite([{ input: miolo, gravity: "center" }])
      .jpeg({ quality: 90, mozjpeg: true })
      .toBuffer();

    const thumbBuf = await sharp(hdBuf)
      .resize(72, 64, { fit: "cover" })
      .jpeg({ quality: 65 })
      .toBuffer();

    return {
      buffer: hdBuf,
      width: LARGURA_HD_WA,
      height: ALTURA_HD_WA,
      jpegThumbnail: thumbBuf.toString("base64"),
    };
  } catch (err) {
    console.error("[whatsapp/img] falha ao normalizar imagem HD:", err);
    return null;
  }
}

function responder(res: http.ServerResponse, status: number, dados: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(dados));
}

const server = http.createServer(async (req, res) => {
  if (TOKEN && req.headers["x-whatsapp-token"] !== TOKEN) {
    return responder(res, 401, { erro: "Token invalido." });
  }

  const urlObj = new URL(req.url || "/", `http://${HOST}:${PORT}`);
  const rota = urlObj.pathname;

  try {
    if (req.method === "GET" && rota === "/status") {
      const uidParam = (urlObj.searchParams.get("usuario_id") || "").trim();
      const espUser = listarEspelhosUsuario(uidParam);
      const principal = instancias.get("principal") || criarRegistroInstancia("principal");
      const primeiraConectada = resolverInstanciaParaEnvio();
      return responder(res, 200, {
        estado: primeiraConectada?.estado || principal.estado,
        qr: principal.qrDataUrl,
        numero: primeiraConectada?.numero || principal.numero,
        grupos_espelhados: espUser.grupos,
        espelhos_detalhes: espUser.detalhes,
        instancias: Array.from(instancias.values()).map(resumirInstancia),
      });
    }

    if (req.method === "POST" && rota === "/conectar") {
      const body = await lerJson(req);
      let id = String(body.instancia || "").trim();
      const nome = String(body.nome || "").trim();
      if (body.nova === true || !id) {
        id = body.nova === true ? `wa_${Date.now().toString(36)}` : "principal";
      }
      const inst = await conectarInstancia(id, nome || undefined);
      return responder(res, 200, {
        ok: true,
        instancia: resumirInstancia(inst),
        estado: inst.estado,
        qr: inst.qrDataUrl,
      });
    }

    if (req.method === "POST" && rota === "/desconectar") {
      const body = await lerJson(req);
      const id = String(body.instancia || "principal").trim() || "principal";
      const inst = instancias.get(id);
      if (inst) {
        if (inst.sock) {
          await inst.sock.logout().catch(() => {});
          inst.sock = null;
        }
        await fs.rm(inst.sessaoDir, { recursive: true, force: true });
        inst.estado = "desconectado";
        inst.qrDataUrl = null;
        inst.numero = null;
        inst.gruposCache = [];
        inst.gruposCacheEm = 0;
        if (id !== "principal") {
          instancias.delete(id);
          await salvarInstancias();
        }
      }
      return responder(res, 200, { ok: true, instancia: id });
    }

    if (req.method === "GET" && rota === "/grupos") {
      const instParam = (urlObj.searchParams.get("instancia") || "").trim();
      const forcar = urlObj.searchParams.get("forcar") === "1";

      if (instParam && instParam !== "todas") {
        const inst = instancias.get(instParam);
        if (!inst || !inst.sock || inst.estado !== "conectado") {
          return responder(res, 200, { grupos: [] });
        }
        const grupos = await atualizarCacheGrupos(inst, forcar);
        return responder(res, 200, { grupos });
      }

      // Sem parametro ou "todas": junta grupos de todas as instancias conectadas (principal primeiro)
      const conectadas = Array.from(instancias.values()).filter(
        (i) => i.sock && i.estado === "conectado"
      );
      if (conectadas.length === 0) {
        return responder(res, 200, { grupos: [] });
      }
      const listas = await Promise.all(conectadas.map((i) => atualizarCacheGrupos(i, forcar)));
      const vistos = new Set<string>();
      const grupos: GrupoInfo[] = [];
      for (const lista of listas) {
        for (const g of lista) {
          const chave = instParam === "todas" ? `${g.instancia}::${g.jid}` : g.jid;
          if (vistos.has(chave)) continue;
          vistos.add(chave);
          grupos.push(g);
        }
      }
      return responder(res, 200, { grupos });
    }

    if (req.method === "GET" && rota === "/convite") {
      const jid = urlObj.searchParams.get("jid") || "";
      const instParam = urlObj.searchParams.get("instancia") || undefined;
      const inst = resolverInstanciaParaEnvio(instParam);
      if (!inst?.sock || !jid) {
        return responder(res, 400, { erro: "WhatsApp desconectado ou JID invalido." });
      }
      try {
        const codigo = await inst.sock.groupInviteCode(jid);
        return responder(res, 200, {
          ok: true,
          link: codigo ? `https://chat.whatsapp.com/${codigo}` : "",
        });
      } catch (e) {
        return responder(res, 403, {
          erro: e instanceof Error ? e.message : "Sem permissao de admin para gerar link de convite.",
        });
      }
    }

    if (req.method === "POST" && rota === "/espelho") {
      const body = await lerJson(req);
      const uid = String(body.usuario_id || "").trim();
      const lista = Array.isArray(body.grupos)
        ? (body.grupos as string[]).map((s) => (typeof s === "string" ? s.trim() : "")).filter(Boolean)
        : [];
      const novosJids = new Set(lista);
      const agoraMs = Date.now();
      const agoraIso = new Date(agoraMs).toISOString();

      // Remove grupos desmarcados apenas deste usuario
      for (const [k, reg] of Array.from(espelhosMap.entries())) {
        if (reg.usuario_id === uid && !novosJids.has(reg.jid)) {
          espelhosMap.delete(k);
        }
      }
      // Adiciona novos grupos preservando o horario original dos que ja estavam selecionados
      for (const jid of novosJids) {
        const k = chaveEspelho(uid, jid);
        if (!espelhosMap.has(k)) {
          espelhosMap.set(k, {
            jid,
            usuario_id: uid,
            selecionado_em: agoraIso,
            selecionado_em_ms: agoraMs,
          });
        }
      }
      await salvarEspelho();
      for (const jid of novosJids) {
        const hist = historicoGrupos.get(jid) || [];
        const reg = espelhosMap.get(chaveEspelho(uid, jid));
        if (reg) {
          for (const item of hist) {
            await processarMensagemGrupoEspelhado(item, reg);
          }
        }
      }
      const espUser = listarEspelhosUsuario(uid);
      return responder(res, 200, {
        ok: true,
        grupos_espelhados: espUser.grupos,
        espelhos_detalhes: espUser.detalhes,
      });
    }

    if (req.method === "POST" && rota === "/espelho/sincronizar") {
      const instConectadas = Array.from(instancias.values()).filter(
        (i) => i.sock && i.estado === "conectado"
      );
      let pediuHistorico = false;
      for (const reg of espelhosMap.values()) {
        const ancora = ultimasChavesGrupo.get(reg.jid);
        if (ancora) {
          for (const inst of instConectadas) {
            if (typeof inst.sock?.fetchMessageHistory === "function") {
              await inst.sock
                .fetchMessageHistory(30, ancora.key, ancora.timestampMs)
                .then(() => {
                  pediuHistorico = true;
                })
                .catch(() => {});
            }
          }
        }
      }
      if (pediuHistorico) {
        await new Promise((r) => setTimeout(r, 2500));
      }
      let processadas = 0;
      for (const reg of espelhosMap.values()) {
        const hist = historicoGrupos.get(reg.jid) || [];
        for (const item of hist) {
          const ok = await processarMensagemGrupoEspelhado(item, reg);
          if (ok) processadas++;
        }
      }
      return responder(res, 200, { ok: true, processadas });
    }

    if (req.method === "GET" && rota === "/enviados") {
      const jidParam = (urlObj.searchParams.get("jid") || "").trim();
      const mensagens = jidParam
        ? ultimosEnviadosPorGrupo.get(jidParam) || []
        : Array.from(ultimosEnviadosPorGrupo.values()).flat().slice(0, 5);
      return responder(res, 200, { mensagens });
    }

    if (req.method === "POST" && rota === "/editar") {
      const body = await lerJson(req);
      const instParam = String(body.instancia || "").trim() || undefined;
      const inst = resolverInstanciaParaEnvio(instParam);
      if (!inst?.sock) return responder(res, 503, { erro: "WhatsApp desconectado." });
      const jid = String(body.destino || "").trim();
      const texto = String(body.texto || "").trim();
      const key = body.key as WAMessageKey | undefined;
      if (!jid || !texto || !key?.id) return responder(res, 400, { erro: "Informe destino, texto e key." });
      await inst.sock.sendMessage(jid, { edit: key, text: texto });
      const lista = ultimosEnviadosPorGrupo.get(jid) || [];
      const alvo = lista.find((m) => m.id === key.id);
      if (alvo) alvo.texto = texto;
      return responder(res, 200, { ok: true });
    }

    if (req.method === "POST" && rota === "/enviar") {
      const body = await lerJson(req);
      const instParam = String(body.instancia || "").trim() || undefined;
      const inst = resolverInstanciaParaEnvio(instParam);
      if (!inst?.sock) {
        return responder(res, 503, { erro: "WhatsApp desconectado. Escaneie o QR Code em Conexoes." });
      }
      const destinoRaw = String(body.destino || "").trim();
      const texto = String(body.texto || "").trim();
      const imagemUrl = String(body.imagem_url || "").trim();
      const imagemBase64 = String(body.imagem_base64 || "").trim();
      const responderKey = body.responder_key as WAMessageKey | undefined;
      const responderTexto = String(body.responder_texto || "").trim();
      const sendOpts = responderKey && responderKey.id ? { quoted: { key: responderKey, message: { conversation: responderTexto || "Postagem anterior" } } } : undefined;
      if (!destinoRaw || !texto) {
        return responder(res, 400, { erro: "Informe destino e texto." });
      }
      const jid = destinoRaw.includes("@")
        ? destinoRaw
        : `${destinoRaw.replace(/\D/g, "")}@s.whatsapp.net`;

      const dataImgRaw = imagemBase64 || (imagemUrl.startsWith("data:image/") ? imagemUrl : "");
      const imgLimpa = imagemUrl.replace(/\{sanitized_title\}/gi, "").trim();
      const imgNorm = imgLimpa.startsWith("/api/midia/")
        ? `${APP_URL}${imgLimpa}`
        : imgLimpa.startsWith("//")
        ? `https:${imgLimpa}`
        : imgLimpa;
      let sent;
      if (imgLimpa.startsWith("/api/midia/")) {
        try {
          const nomeLocal = path.basename(imgLimpa).replace(/[^a-zA-Z0-9._-]/g, "");
          const caminhoLocal = path.join(MIDIA_DIR, nomeLocal);
          if (nomeLocal && fsSync.existsSync(caminhoLocal)) {
            const buf = await fs.readFile(caminhoLocal);
            if (buf.length > 200) {
              const norm = await normalizarImagemParaWhatsApp(buf);
              if (norm) {
                sent = await inst.sock.sendMessage(jid, {
                  image: norm.buffer,
                  caption: texto,
                  mimetype: "image/jpeg",
                  width: norm.width,
                  height: norm.height,
                  jpegThumbnail: norm.jpegThumbnail,
                }, sendOpts);
              }
            }
          }
        } catch {
          /* fallback abaixo */
        }
      } else if (dataImgRaw) {
        try {
          const limpo = dataImgRaw.replace(/^data:image\/[\w+-]+;base64,/, "");
          const buf = Buffer.from(limpo, "base64");
          if (buf.length > 200) {
            const norm = await normalizarImagemParaWhatsApp(buf);
            if (norm) {
              sent = await inst.sock.sendMessage(jid, {
                image: norm.buffer,
                caption: texto,
                mimetype: "image/jpeg",
                width: norm.width,
                height: norm.height,
                jpegThumbnail: norm.jpegThumbnail,
              }, sendOpts);
            }
          }
        } catch {
          /* fallback abaixo */
        }
      } else if (imgNorm && /^https?:\/\//i.test(imgNorm)) {
        const candidatos: string[] = [];
        const mlId = imgNorm.match(/mlstatic\.com\/D_N?Q_NP_(?:2X_)?(\d{5,}-[A-Z]{3}\d+_\d+)/i)?.[1];
        if (mlId) {
          candidatos.push(
            `https://http2.mlstatic.com/D_NQ_NP_2X_${mlId}-F.jpg`,
            `https://http2.mlstatic.com/D_NQ_NP_2X_${mlId}-O.jpg`,
            `https://http2.mlstatic.com/D_NQ_NP_${mlId}-O.jpg`,
            `https://http2.mlstatic.com/D_Q_NP_2X_${mlId}-AB.jpg`
          );
        }
        candidatos.push(imgNorm);

        for (const candUrl of candidatos) {
          try {
            const imgRes = await fetch(candUrl, {
              redirect: "follow",
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                Accept: "image/jpeg,image/png,image/webp,image/*,*/*;q=0.8",
              },
              signal: AbortSignal.timeout(9000),
            });
            const ct = (imgRes.headers.get("content-type") || "").toLowerCase();
            if (
              imgRes.ok &&
              !ct.includes("text/html") &&
              (ct.startsWith("image/") ||
                /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(candUrl) ||
                /susercontent\.com\/file\//i.test(candUrl))
            ) {
              const rawBuf = Buffer.from(await imgRes.arrayBuffer());
              if (rawBuf.length > 500) {
                const norm = await normalizarImagemParaWhatsApp(rawBuf);
                if (norm) {
                  sent = await inst.sock.sendMessage(jid, {
                    image: norm.buffer,
                    caption: texto,
                    mimetype: "image/jpeg",
                    width: norm.width,
                    height: norm.height,
                    jpegThumbnail: norm.jpegThumbnail,
                  }, sendOpts);
                  break;
                }
              }
            }
          } catch {
            /* tenta proximo candidato */
          }
        }
      }
      if (!sent) {
        sent = await inst.sock.sendMessage(jid, { text: texto }, sendOpts);
      }
      if (sent?.key?.id) {
        enviadosIds.add(sent.key.id);
        registrarEnvioRecente(jid, { id: sent.key.id, key: sent.key, jid, texto, tem_imagem: Boolean(imgLimpa || dataImgRaw), enviado_em: new Date().toISOString() });
      }
      return responder(res, 200, { ok: true, id: sent?.key?.id || null, instancia: inst.id });
    }

    responder(res, 404, { erro: "Rota nao encontrada." });
  } catch (err) {
    responder(res, 500, { erro: err instanceof Error ? err.message : "Erro interno" });
  }
});

carregarInstanciasSalvas();

server.listen(PORT, HOST, () => {
  console.log(`[pega-oferta/whatsapp] ouvindo em http://${HOST}:${PORT} (multi-instancia)`);
  for (const inst of instancias.values()) {
    if (fsSync.existsSync(path.join(inst.sessaoDir, "creds.json"))) {
      console.log(`[whatsapp:${inst.id}] sessao encontrada, reconectando automaticamente...`);
      conectarInstancia(inst.id).catch(() => {});
    }
  }
});

// Auto-sync leve a cada 3 minutos apenas se nao chegaram mensagens recentes
setInterval(() => {
  const conectadas = Array.from(instancias.values()).filter((i) => i.sock && i.estado === "conectado");
  if (conectadas.length === 0 || espelhosMap.size === 0) return;
  for (const reg of espelhosMap.values()) {
    const ancora = ultimasChavesGrupo.get(reg.jid);
    if (!ancora || Date.now() - ancora.timestampMs < 2 * 60_000) continue;
    for (const inst of conectadas) {
      inst.sock?.fetchMessageHistory?.(8, ancora.key, ancora.timestampMs).catch(() => {});
    }
  }
}, 180_000);


// Watchdog de reconexao a cada 45s para nunca deixar sessao desconectada sozinha
setInterval(() => {
  for (const inst of instancias.values()) {
    if (inst.estado === "desconectado" && !inst.iniciando && fsSync.existsSync(path.join(inst.sessaoDir, "creds.json"))) {
      console.log(`[whatsapp:${inst.id}] watchdog reconectando...`);
      conectarInstancia(inst.id).catch(() => {});
    }
  }
}, 45_000);
