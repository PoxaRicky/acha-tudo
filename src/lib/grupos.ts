import { gerarId, getConfigOperacao, expirarOfertasAntigas } from "./db";
import { getDbV4 } from "./db-v4";
import { versaoDoBanco } from "./versao";
import { conferirAntesDeSair } from "./quebra";
import { prepararQuebra } from "./quebra-banco";
import { FONTES_GERAIS, NICHOS, NICHOS_POR_ID, classificarNichos, lerListaNichos } from "./nichos";
import { canalDoDestino, PREFIXO_CONEXAO, PREFIXO_TELEGRAM, type Canal } from "./canais";
import { dispararOfertaEmGrupos, inicioDoDiaISO, NAO_CONFIRMOU, travaDoDestino } from "./disparador";
import { abrirNotas, lerCuradoria, type OfertaComNota } from "./curadoria";
import { iaLigada } from "./ia/config";
import { oQueEstaSeguro } from "./pausas";
import { lerRegrasRedes, type RegrasRedes } from "./regras-redes";
import { guardarBotAntigo, lerRegrasTelegram } from "./telegram";
import { detectarLoja, ehLojaOficial, linkDeLojaOficial, type LojaOficial } from "./afiliado";
import { formatarMensagemOferta } from "./parser";

/** manual: a fila do grupo enche sozinha e voce manda. auto: manda sozinho no ritmo do grupo. */
export type ModoGrupo = "manual" | "auto";

export interface GrupoAuto {
  jid: string;
  nome: string;
  instancia: string;
  nichos: string[];
  modo: ModoGrupo;
  desconto_min: number;
  /** Quantas ofertas manda por vez. */
  por_ciclo: number;
  /** De quantos em quantos minutos manda. */
  intervalo_envio_min: number;
  /** Lojas aceitas (vazio = todas as oficiais). */
  lojas: LojaOficial[];
  preco_min: number;
  /** 0 = sem teto. */
  preco_max: number;
  ativo: boolean;
  ultimo_envio: string;
  criado_em: string;
}

interface LinhaGrupo {
  jid: string;
  nome: string;
  instancia: string;
  nichos: string;
  modo: string;
  desconto_min: number;
  por_ciclo: number;
  intervalo_envio_min: number;
  lojas: string;
  preco_min: number;
  preco_max: number;
  ativo: number;
  ultimo_envio: string;
  criado_em: string;
}

/** Status de uma oferta na esteira de UM grupo. */
export type StatusNaEsteira = "fila" | "enviada" | "descartada";

let pronto = false;

/** So entra na fila o que a Sala de quebra liberou. Oferta de antes da sala nao tem linha nela e segue como estava. */
export const PASSOU_NA_QUEBRA = "NOT EXISTS (SELECT 1 FROM quebra q WHERE q.oferta_id = o.id AND q.passa IS NOT 1)";

/** Motivos de link com conserto: ver religar-links. */
export const MOTIVO_SEM_LINK = "Sem link oficial de loja";
export const MOTIVO_SEM_TAG = "Link sem a sua tag de afiliado";

export function getDbGrupos() {
  const db = getDbV4();
  prepararQuebra(db);
  if (pronto) return db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS grupos_auto (
      jid TEXT PRIMARY KEY,
      nome TEXT NOT NULL DEFAULT '',
      instancia TEXT NOT NULL DEFAULT '',
      nichos TEXT NOT NULL DEFAULT '',
      modo TEXT NOT NULL DEFAULT 'manual',
      desconto_min INTEGER NOT NULL DEFAULT 20,
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL
    );
  `);
  for (const sql of [
    "ALTER TABLE ofertas ADD COLUMN nichos TEXT",
    "ALTER TABLE fontes ADD COLUMN nicho TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE grupos_auto ADD COLUMN lojas TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE grupos_auto ADD COLUMN preco_min REAL NOT NULL DEFAULT 0",
    "ALTER TABLE grupos_auto ADD COLUMN preco_max REAL NOT NULL DEFAULT 0",
    "ALTER TABLE grupos_auto ADD COLUMN intervalo_envio_min INTEGER NOT NULL DEFAULT 5",
    "ALTER TABLE grupos_auto ADD COLUMN ultimo_envio TEXT NOT NULL DEFAULT ''",
  ]) {
    try {
      db.exec(sql);
    } catch {
      /* coluna ja existe */
    }
  }
  try {
    db.exec("ALTER TABLE grupos_auto ADD COLUMN por_ciclo INTEGER NOT NULL DEFAULT 1");
    // Grupos que ja existiam no "Total" continuam como estavam: 3 por ciclo, sem desconto minimo
    db.exec("UPDATE grupos_auto SET por_ciclo = 3, desconto_min = 0 WHERE modo = 'total'");
  } catch {
    /* coluna ja existe */
  }
  // Esteira propria de cada grupo: cada oferta entra na fila ou e descartada (com o motivo)
  db.exec(`
    CREATE TABLE IF NOT EXISTS grupo_esteira (
      jid TEXT NOT NULL,
      oferta_id TEXT NOT NULL,
      status TEXT NOT NULL,
      motivo TEXT NOT NULL DEFAULT '',
      manual INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL,
      PRIMARY KEY (jid, oferta_id)
    );
    CREATE INDEX IF NOT EXISTS idx_grupo_esteira_recente ON grupo_esteira(jid, status, atualizado_em);
    CREATE INDEX IF NOT EXISTS idx_grupo_esteira_oferta ON grupo_esteira(oferta_id, status, jid);
    CREATE INDEX IF NOT EXISTS idx_grupo_esteira_link ON grupo_esteira(oferta_id) WHERE motivo IN ('${MOTIVO_SEM_LINK}', '${MOTIVO_SEM_TAG}');
    DROP INDEX IF EXISTS idx_grupo_esteira_status;
    CREATE TRIGGER IF NOT EXISTS oferta_apagada_sai_da_esteira AFTER DELETE ON ofertas
      BEGIN DELETE FROM grupo_esteira WHERE oferta_id = OLD.id; END;
    CREATE INDEX IF NOT EXISTS idx_ofertas_sem_nicho ON ofertas(id) WHERE nichos IS NULL;
  `);
  // Regra de link oficial ficou mais rigorosa: revisa uma vez o que estava na fila (o que voce mexeu na mao fica)
  if (!db.prepare("SELECT 1 FROM configuracoes WHERE chave = 'esteira_regra_link_v2'").get()) {
    db.exec("DELETE FROM grupo_esteira WHERE status = 'fila' AND manual = 0");
    db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES ('esteira_regra_link_v2', 'true')").run();
  }
  // Preco que a loja nao deixou conferir passou a esperar o seu ok. Quem ja tinha escolhido outra regra fica com a dela
  if (!db.prepare("SELECT 1 FROM configuracoes WHERE chave = 'quebra_rigor'").get()) {
    db.exec(`UPDATE quebra SET passa = 0 WHERE veredito = 'sem_conferir' AND decisao = '' AND passa = 1;
      DELETE FROM grupo_esteira WHERE status = 'fila' AND manual = 0 AND oferta_id IN (SELECT oferta_id FROM quebra WHERE passa = 0);
      INSERT INTO configuracoes (chave, valor) VALUES ('quebra_rigor', 'boas');`);
  }
  // Modos antigos ("com seguranca" / "total") viram automatico, com os mesmos ajustes
  db.exec("UPDATE grupos_auto SET modo = 'auto' WHERE modo IN ('seguro', 'total')");
  migrarDestinosAntigos(db);
  pronto = true;
  conexoesViramDestinos(db);
  ligarFontesDeNichoUmaVez(db);
  reclassificarNichosNovosUmaVez(db);
  return db;
}

/**
 * Nicho novo no catalogo (ex.: Brinquedos): as ofertas ja classificadas ganham o nicho novo
 * se o titulo casar, uma vez so. Nao tira nicho de ninguem.
 */
function reclassificarNichosNovosUmaVez(db: ReturnType<typeof getDbV4>) {
  const chave = "nichos_reclassificados_v2_brinquedos";
  if (db.prepare("SELECT 1 FROM configuracoes WHERE chave = ?").get(chave)) return;
  const ofertas = db.prepare("SELECT id, titulo, nichos FROM ofertas WHERE nichos IS NOT NULL").all() as Array<{
    id: string;
    titulo: string;
    nichos: string;
  }>;
  const upd = db.prepare("UPDATE ofertas SET nichos = ? WHERE id = ?");
  for (const o of ofertas) {
    const atuais = new Set(o.nichos.split(",").filter(Boolean));
    const antes = atuais.size;
    for (const n of classificarNichos(o.titulo)) atuais.add(n);
    if (atuais.size !== antes) upd.run(Array.from(atuais).join(","), o.id);
  }
  db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES (?, 'true')").run(chave);
}

/** Quem instala ou atualiza ja ganha as fontes de todos os nichos (so na primeira vez). */
function ligarFontesDeNichoUmaVez(db: ReturnType<typeof getDbV4>) {
  const marca = db.prepare("SELECT id FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as { id: string } | undefined;
  if (!marca) return; // instalacao ainda sem marca: tenta de novo na proxima
  ligarFontesGeraisUmaVez(db, marca.id);
  desligarFontesDeNoticiaUmaVez(db);
  const feito = db.prepare("SELECT 1 FROM configuracoes WHERE chave = 'fontes_nichos_v1'").get();
  if (feito) return;
  ligarFontesDosNichos(NICHOS.map((n) => n.id));
  db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES ('fontes_nichos_v1', 'true')").run();
}

/** Sites de noticia (sem link de loja) nao entregam oferta com link oficial: desliga uma vez. */
const FEEDS_DE_NOTICIA = [
  "canaltech.com.br",
  "adrenaline.com.br",
  "tudocelular.com",
  "tecnoblog.net",
  "olhardigital.com.br",
  "meiobit.com",
];

function desligarFontesDeNoticiaUmaVez(db: ReturnType<typeof getDbV4>) {
  const feito = db.prepare("SELECT 1 FROM configuracoes WHERE chave = 'fontes_noticia_off_v1'").get();
  if (feito) return;
  const upd = db.prepare("UPDATE fontes SET ativa = 0 WHERE url LIKE ?");
  for (const dominio of FEEDS_DE_NOTICIA) upd.run(`%${dominio}%`);
  db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES ('fontes_noticia_off_v1', 'true')").run();
}

/** Fontes gerais (ex.: Pechinchou) entram uma vez; se a pessoa desligar, continua desligada. */
function ligarFontesGeraisUmaVez(db: ReturnType<typeof getDbV4>, marcaId: string) {
  const feito = db.prepare("SELECT 1 FROM configuracoes WHERE chave = 'fontes_gerais_v1'").get();
  if (feito) return;
  for (const f of FONTES_GERAIS) {
    const existe = db.prepare("SELECT 1 FROM fontes WHERE url = ?").get(f.url);
    if (existe) continue;
    db.prepare(
      `INSERT INTO fontes (id, nome, tipo, url, loja_padrao, marca_id, ativa, intervalo_min, ultima_coleta, total_coletadas, criado_em, nicho)
       VALUES (?, ?, 'rss', ?, 'outra', ?, 1, 15, NULL, 0, ?, '')`
    ).run(gerarId("fnt"), f.nome, f.url, marcaId, new Date().toISOString());
  }
  db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES ('fontes_gerais_v1', 'true')").run();
}

/** Quem ja tinha grupos marcados na versao anterior nao perde nada. */
function migrarDestinosAntigos(db: ReturnType<typeof getDbV4>) {
  const feito = db.prepare("SELECT 1 FROM configuracoes WHERE chave = 'grupos_migrados'").get();
  if (feito) return;
  db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES ('grupos_migrados', 'true')").run();
  const total = (db.prepare("SELECT COUNT(*) as n FROM grupos_auto").get() as { n: number }).n;
  if (total > 0) return;
  const ler = (chave: string) =>
    (db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined)
      ?.valor;
  let destinos: string[] = [];
  try {
    destinos = JSON.parse(ler("auto_destinos") || "[]");
  } catch {
    destinos = [];
  }
  if (!Array.isArray(destinos) || destinos.length === 0) return;
  const automatico = ler("auto_aprovar") === "true" && ler("auto_disparar_aprovadas") === "true";
  const desconto = Number(ler("auto_aprovar_desconto_min") || "0") || 0;
  const modo: ModoGrupo = automatico ? "auto" : "manual";
  const ins = db.prepare(
    "INSERT OR IGNORE INTO grupos_auto (jid, nome, instancia, nichos, modo, desconto_min, ativo, criado_em) VALUES (?, '', ?, '', ?, ?, 1, ?)"
  );
  for (const jid of destinos) {
    if (typeof jid === "string" && jid) ins.run(jid, ler("auto_instancia") || "", modo, desconto || 20, new Date().toISOString());
  }
}

/**
 * Telegram, Evolution, Z-API e webhook eram um destino so, sem fila. Agora cada um e um destino com fila, filtro e ritmo
 * proprios, no canal dele. O que ja tinha saido por ali entra como enviado, para nao repetir.
 */
function conexoesViramDestinos(db: ReturnType<typeof getDbV4>) {
  if (db.prepare("SELECT 1 FROM configuracoes WHERE chave = 'conexoes_destinos_v1'").get()) return;
  const ler = (chave: string) => (db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined)?.valor;
  const modo: ModoGrupo = ler("auto_aprovar") === "true" && ler("auto_disparar_aprovadas") === "true" ? "auto" : "manual";
  const desconto = Number(ler("auto_aprovar_desconto_min")) || 0;
  const lista = db.prepare("SELECT id, tipo, nome, destino, token, ativa FROM conexoes").all() as Array<{ id: string; tipo: string; nome: string; destino: string; token: string; ativa: number }>;
  const agora = new Date().toISOString();
  deUmaVez(db, 2, () => {
    for (const c of lista) {
      const telegram = c.tipo === "telegram";
      if (telegram && (!c.token || !c.destino)) continue;
      const jid = telegram ? `${PREFIXO_TELEGRAM}${c.destino}` : `${PREFIXO_CONEXAO}${c.id}`;
      const bot = telegram ? guardarBotAntigo(c.token, c.nome) : "";
      db.prepare("INSERT OR IGNORE INTO grupos_auto (jid, nome, instancia, nichos, modo, desconto_min, ativo, criado_em) VALUES (?, ?, ?, '', ?, ?, ?, ?)").run(jid, c.nome, bot, modo, desconto, c.ativa, agora);
      db.prepare(
        `INSERT OR IGNORE INTO grupo_esteira (jid, oferta_id, status, motivo, manual, criado_em, atualizado_em)
         SELECT ?, oferta_id, 'enviada', '', 0, ?, MAX(criado_em) FROM envios WHERE conexao_id = ? AND status IN ('enviado', 'simulado') GROUP BY oferta_id`
      ).run(jid, agora, c.id);
      if (telegram) db.prepare("DELETE FROM conexoes WHERE id = ?").run(c.id);
    }
    db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES ('conexoes_destinos_v1', 'true')").run();
  });
}

function paraGrupo(l: LinhaGrupo): GrupoAuto {
  return {
    jid: l.jid,
    nome: l.nome,
    instancia: l.instancia,
    nichos: lerListaNichos(l.nichos),
    modo: l.modo === "auto" ? "auto" : "manual",
    desconto_min: Number(l.desconto_min) || 0,
    por_ciclo: Math.max(1, Number(l.por_ciclo) || 1),
    intervalo_envio_min: Math.max(1, Number(l.intervalo_envio_min) || 5),
    lojas: (l.lojas || "").split(",").filter((x): x is LojaOficial => ehLojaOficial(x)),
    preco_min: Number(l.preco_min) || 0,
    preco_max: Number(l.preco_max) || 0,
    ativo: Boolean(l.ativo),
    ultimo_envio: l.ultimo_envio || "",
    criado_em: l.criado_em,
  };
}

/** Todos os destinos, ou so os de um canal. */
export function listarGrupos(canal?: Canal): GrupoAuto[] {
  const todos = (getDbGrupos().prepare("SELECT * FROM grupos_auto ORDER BY criado_em ASC").all() as unknown as LinhaGrupo[]).map(paraGrupo);
  return canal ? todos.filter((g) => canalDoDestino(g.jid) === canal) : todos;
}

function grupoPorJid(jid: string): GrupoAuto | null {
  const l = getDbGrupos().prepare("SELECT * FROM grupos_auto WHERE jid = ?").get(jid) as unknown as LinhaGrupo | undefined;
  return l ? paraGrupo(l) : null;
}

export function adicionarGrupo(jid: string, nome: string, instancia: string): GrupoAuto {
  const db = getDbGrupos();
  db.prepare(
    `INSERT INTO grupos_auto (jid, nome, instancia, nichos, modo, desconto_min, ativo, criado_em)
     VALUES (?, ?, ?, '', 'manual', 0, 1, ?)
     ON CONFLICT(jid) DO UPDATE SET nome = excluded.nome, instancia = excluded.instancia, ativo = 1`
  ).run(jid, nome.slice(0, 120), instancia.slice(0, 80), new Date().toISOString());
  triarGrupo(jid);
  return grupoPorJid(jid)!;
}

export function atualizarGrupo(
  jid: string,
  parcial: Partial<
    Pick<
      GrupoAuto,
      | "nome"
      | "instancia"
      | "nichos"
      | "modo"
      | "desconto_min"
      | "por_ciclo"
      | "intervalo_envio_min"
      | "lojas"
      | "preco_min"
      | "preco_max"
      | "ativo"
    >
  >
): GrupoAuto | null {
  const db = getDbGrupos();
  const atual = grupoPorJid(jid);
  if (!atual) return null;
  const num = (v: unknown, padrao: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : padrao;
  };
  const novo: GrupoAuto = {
    ...atual,
    nome: (parcial.nome ?? atual.nome).slice(0, 120),
    instancia: (parcial.instancia ?? atual.instancia).slice(0, 80),
    nichos: parcial.nichos !== undefined ? parcial.nichos.filter((n) => NICHOS_POR_ID.has(n)) : atual.nichos,
    modo: parcial.modo === "auto" || parcial.modo === "manual" ? parcial.modo : atual.modo,
    desconto_min: Math.round(num(parcial.desconto_min ?? atual.desconto_min, atual.desconto_min)),
    por_ciclo: Math.max(1, Math.round(num(parcial.por_ciclo ?? atual.por_ciclo, atual.por_ciclo))),
    intervalo_envio_min: Math.max(
      1,
      Math.round(num(parcial.intervalo_envio_min ?? atual.intervalo_envio_min, atual.intervalo_envio_min))
    ),
    lojas: parcial.lojas !== undefined ? parcial.lojas.filter((x) => ehLojaOficial(x)) : atual.lojas,
    preco_min: num(parcial.preco_min ?? atual.preco_min, atual.preco_min),
    preco_max: num(parcial.preco_max ?? atual.preco_max, atual.preco_max),
    ativo: parcial.ativo !== undefined ? parcial.ativo : atual.ativo,
  };
  db.prepare(
    `UPDATE grupos_auto SET nome = ?, instancia = ?, nichos = ?, modo = ?, desconto_min = ?, por_ciclo = ?,
       intervalo_envio_min = ?, lojas = ?, preco_min = ?, preco_max = ?, ativo = ? WHERE jid = ?`
  ).run(
    novo.nome,
    novo.instancia,
    novo.nichos.join(","),
    novo.modo,
    novo.desconto_min,
    novo.por_ciclo,
    novo.intervalo_envio_min,
    novo.lojas.join(","),
    novo.preco_min,
    novo.preco_max,
    Number(novo.ativo),
    jid
  );
  if (parcial.nichos !== undefined) ligarFontesDosNichos(novo.nichos);
  // Mudou o filtro: a esteira do grupo e refeita na hora (o que voce mexeu na mao fica)
  const mudouFiltro = ["nichos", "desconto_min", "lojas", "preco_min", "preco_max"].some(
    (k) => (parcial as Record<string, unknown>)[k] !== undefined
  );
  if (mudouFiltro) {
    db.prepare("DELETE FROM grupo_esteira WHERE jid = ? AND status IN ('fila', 'descartada') AND manual = 0").run(jid);
  }
  triarGrupo(jid);
  return grupoPorJid(jid);
}

export function removerGrupo(jid: string) {
  const db = getDbGrupos();
  db.prepare("DELETE FROM grupos_auto WHERE jid = ?").run(jid);
  db.prepare("DELETE FROM grupo_esteira WHERE jid = ?").run(jid);
}

/** Escolheu o nicho, as fontes dele ja passam a garimpar. */
export function ligarFontesDosNichos(nichos: string[]): number {
  const db = getDbGrupos();
  const marca = db.prepare("SELECT id FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as { id: string } | undefined;
  if (!marca) return 0;
  let ligadas = 0;
  for (const id of nichos) {
    const nicho = NICHOS_POR_ID.get(id);
    if (!nicho) continue;
    for (const f of nicho.fontes) {
      const existe = db.prepare("SELECT id, ativa FROM fontes WHERE url = ?").get(f.url) as
        | { id: string; ativa: number }
        | undefined;
      if (existe) {
        db.prepare("UPDATE fontes SET ativa = 1, nicho = ? WHERE id = ?").run(id, existe.id);
        if (!existe.ativa) ligadas++;
      } else {
        db.prepare(
          `INSERT INTO fontes (id, nome, tipo, url, loja_padrao, marca_id, ativa, intervalo_min, ultima_coleta, total_coletadas, criado_em, nicho)
           VALUES (?, ?, 'rss', ?, 'outra', ?, 1, 15, NULL, 0, ?, ?)`
        ).run(gerarId("fnt"), f.nome, f.url, marca.id, new Date().toISOString(), id);
        ligadas++;
      }
    }
  }
  return ligadas;
}

/** Da nicho para as ofertas que ainda nao tem (titulo + nicho da fonte de onde vieram). */
export function classificarOfertasPendentes(): number {
  const db = getDbGrupos();
  const pendentes = db
    .prepare(
      `SELECT o.id, o.titulo, COALESCE(f.nicho, '') AS nicho_fonte
       FROM ofertas o LEFT JOIN fontes f ON f.id = o.fonte_id
       WHERE o.nichos IS NULL LIMIT 2000`
    )
    .all() as Array<{ id: string; titulo: string; nicho_fonte: string }>;
  const upd = db.prepare("UPDATE ofertas SET nichos = ? WHERE id = ?");
  deUmaVez(db, pendentes.length, () => {
    for (const p of pendentes) {
      const nichos = new Set(classificarNichos(p.titulo));
      if (p.nicho_fonte) nichos.add(p.nicho_fonte);
      upd.run(Array.from(nichos).join(","), p.id);
    }
  });
  return pendentes.length;
}

// ---------- Esteira de cada grupo ----------

/** Muitas gravacoes numa so ida ao disco. */
function deUmaVez(db: ReturnType<typeof getDbV4>, quantas: number, gravar: () => void) {
  if (quantas < 2 || db.isTransaction) return gravar();
  db.exec("BEGIN");
  try {
    gravar();
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

interface OfertaTriagem {
  id: string;
  titulo: string;
  loja: string;
  preco_antigo: number | null;
  imagem_url: string;
  preco: number;
  desconto_pct: number | null;
  cupom: string;
  url_afiliado: string;
  nichos: string | null;
}


const NOME_LOJA: Record<string, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
};

/** Destino das outras redes (canal do Buffer). */
export function ehDestinoRede(jid: string) {
  return canalDoDestino(jid) === "redes";
}

/** null = serve para o grupo. Texto = motivo do descarte. Nas outras redes vale tambem a nota minima. */
export function motivoDescarte(g: GrupoAuto, o: OfertaTriagem, regras?: RegrasRedes, notaDe?: ReturnType<typeof abrirNotas>): string | null {
  const loja = detectarLoja(o.url_afiliado || "");
  if (!linkDeLojaOficial(o.url_afiliado)) return MOTIVO_SEM_LINK;
  if (g.lojas.length && !(g.lojas as string[]).includes(loja)) return `${NOME_LOJA[loja] || loja} desmarcada no grupo`;
  if (g.nichos.length) {
    const daOferta = (o.nichos || "").split(",").filter(Boolean);
    if (!daOferta.some((n) => g.nichos.includes(n))) return "Fora do nicho do grupo";
  }
  if (!(o.preco > 0) && !o.cupom) return "Sem preço";
  const desconto = Number(o.desconto_pct) || 0;
  if (g.desconto_min > 0 && desconto < g.desconto_min) return `Desconto ${desconto}% (mínimo ${g.desconto_min}%)`;
  if (g.preco_min > 0 && o.preco < g.preco_min) return `Abaixo de R$ ${g.preco_min}`;
  if (g.preco_max > 0 && o.preco > g.preco_max) return `Acima de R$ ${g.preco_max}`;
  if (regras && regras.nota_min > 0) {
    const { nota } = (notaDe ?? abrirNotas())(o);
    if (nota < regras.nota_min) return `Nota ${nota} (mínimo ${regras.nota_min})`;
  }
  return null;
}

/** Dali para tras a oferta ja passou do "expirar ofertas" (o preco provavelmente mudou). "" = nunca expira. */
function limiteDaIdade(): string {
  const horas = Number(getConfigOperacao().expirar_ofertas_horas) || 0;
  return horas > 0 ? new Date(Date.now() - horas * 3600_000).toISOString() : "";
}

/** A expiracao geral nao pega oferta que ja saiu em outro grupo: ela ficaria parada na fila deste para sempre. */
function tirarVelhasDaFila() {
  const limite = limiteDaIdade();
  if (!limite) return;
  getDbGrupos()
    .prepare(
      `UPDATE grupo_esteira SET status = 'descartada', motivo = 'Passou do prazo', atualizado_em = ?
       WHERE status = 'fila' AND manual = 0 AND oferta_id IN (SELECT id FROM ofertas WHERE criado_em < ?)`
    )
    .run(new Date().toISOString(), limite);
}

/**
 * Cada oferta tem uma linha por destino. Com muitos destinos, o que nao serviu e ja venceu vira quase o banco inteiro:
 * dois dias depois, essas linhas saem. O que saiu de verdade fica.
 */
function esquecerVencidas() {
  const limite = limiteDaIdade();
  if (!limite) return;
  const doisDias = new Date(Date.now() - 2 * 86_400_000).toISOString();
  getDbGrupos()
    .prepare(
      `DELETE FROM grupo_esteira WHERE status = 'descartada' AND manual = 0 AND oferta_id IN (
         SELECT o.id FROM ofertas o WHERE o.criado_em < ? AND EXISTS (SELECT 1 FROM grupo_esteira x WHERE x.oferta_id = o.id AND x.status = 'descartada' AND x.manual = 0) LIMIT 150)`
    )
    .run(limite < doisDias ? limite : doisDias);
}

/** Toda oferta nova passa pela esteira do grupo: vai pra fila ou e descartada com o motivo. Rapido (so banco). */
export function triarGrupo(jid: string, soEstas?: string[]): { fila: number; descartadas: number } {
  const db = getDbGrupos();
  const g = grupoPorJid(jid);
  if (!g) return { fila: 0, descartadas: 0 };
  classificarOfertasPendentes();
  const novas = db
    .prepare(
      `SELECT o.id, o.titulo, o.loja, o.preco, o.preco_antigo, o.imagem_url, o.desconto_pct, o.cupom, o.url_afiliado, o.nichos
       FROM ofertas o
       WHERE o.exemplo = 0 AND o.status != 'descartada' AND o.criado_em >= ? AND ${PASSOU_NA_QUEBRA}
         AND NOT EXISTS (SELECT 1 FROM grupo_esteira x WHERE x.jid = ? AND x.oferta_id = o.id)
         ${soEstas ? "AND o.id IN (SELECT value FROM json_each(?))" : ""}`
    )
    .all(limiteDaIdade(), jid, ...(soEstas ? [JSON.stringify(soEstas)] : [])) as unknown as OfertaTriagem[];
  const jaEnviada = db.prepare(
    "SELECT 1 FROM envios WHERE oferta_id = ? AND destino = ? AND status IN ('enviado', 'simulado') LIMIT 1"
  );
  const ins = db.prepare(
    "INSERT OR IGNORE INTO grupo_esteira (jid, oferta_id, status, motivo, manual, criado_em, atualizado_em) VALUES (?, ?, ?, ?, 0, ?, ?)"
  );
  const agora = new Date().toISOString();
  const regras = ehDestinoRede(jid) ? lerRegrasRedes() : undefined;
  // Mesmo produto (mesmo titulo, outra oferta) ja saiu neste canal nos ultimos dias?
  const repetido = db.prepare(
    `SELECT 1 FROM envios e JOIN ofertas o2 ON o2.id = e.oferta_id
     WHERE e.destino = ? AND e.status IN ('enviado', 'simulado') AND e.criado_em >= ? AND o2.titulo = ? AND e.oferta_id != ? LIMIT 1`
  );
  const desdeRepetir = regras?.nao_repetir_dias ? new Date(Date.now() - regras.nao_repetir_dias * 86_400_000).toISOString() : "";
  const notaDe = regras && novas.length ? abrirNotas() : undefined;
  let fila = 0;
  let descartadas = 0;
  deUmaVez(db, novas.length, () => {
    for (const o of novas) {
      if (jaEnviada.get(o.id, jid)) {
        ins.run(jid, o.id, "enviada", "", agora, agora);
        continue;
      }
      let motivo = motivoDescarte(g, o, regras, notaDe);
      if (!motivo && desdeRepetir && repetido.get(jid, desdeRepetir, o.titulo, o.id)) {
        motivo = `Já saiu neste canal nos últimos ${regras!.nao_repetir_dias} dias`;
      }
      ins.run(jid, o.id, motivo ? "descartada" : "fila", motivo || "", agora, agora);
      if (motivo) descartadas++;
      else fila++;
    }
  });
  return { fila, descartadas };
}

let triadoEm = "";

/** Passa as ofertas novas por todos os grupos. Sem nada novo no banco desde a ultima vez, nao faz nada. */
export function triarTodos() {
  const grupos = listarGrupos();
  if (versaoDoBanco() === triadoEm) return;
  classificarOfertasPendentes();
  // Primeiro acha as ofertas que faltam em algum grupo, numa consulta so; quase sempre sao poucas ou nenhuma
  const faltando = (
    getDbGrupos()
      .prepare(
        `SELECT o.id FROM ofertas o WHERE o.exemplo = 0 AND o.status != 'descartada' AND o.criado_em >= ? AND ${PASSOU_NA_QUEBRA}
           AND (SELECT COUNT(*) FROM grupo_esteira x WHERE x.oferta_id = o.id AND +x.jid IN (SELECT jid FROM grupos_auto)) < ?`
      )
      .all(limiteDaIdade(), grupos.length) as Array<{ id: string }>
  ).map((o) => o.id);
  if (faltando.length) for (const g of grupos) triarGrupo(g.jid, faltando);
  triadoEm = versaoDoBanco();
}

let limpezaEm = 0;
let faxinaEm = 0;

/**
 * Antes do gatilho, oferta apagada deixava a linha dela na esteira de cada grupo para sempre, e o painel ficava mais
 * lento a cada semana. Limpa essas sobras uma vez, aos pedacos, para nao segurar o envio.
 */
function faxinaDaEsteira() {
  if (faxinaEm < 0) return;
  const db = getDbGrupos();
  const chave = "esteira_sem_sobras_v1";
  const fim = (db.prepare("SELECT COALESCE(MAX(rowid), 0) AS n FROM grupo_esteira").get() as { n: number }).n;
  if (faxinaEm >= fim || db.prepare("SELECT 1 FROM configuracoes WHERE chave = ?").get(chave)) {
    db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES (?, 'true')").run(chave);
    faxinaEm = -1;
    return;
  }
  db.prepare(
    "DELETE FROM grupo_esteira WHERE rowid > ? AND rowid <= ? AND NOT EXISTS (SELECT 1 FROM ofertas o WHERE o.id = grupo_esteira.oferta_id)"
  ).run(faxinaEm, faxinaEm + 50_000);
  faxinaEm += 50_000;
}

export interface ItemEsteira {
  oferta_id: string;
  status: StatusNaEsteira;
  motivo: string;
  manual: boolean;
  atualizado_em: string;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  imagem_url: string;
  url_afiliado: string;
  nichos: string | null;
  criado_em: string;
  /** Texto exatamente como vai (ou foi) para o grupo. */
  mensagem: string;
}

/** A esteira de um grupo, pronta pra tela. */
export function esteiraDoGrupo(jid: string, limite = 200) {
  const db = getDbGrupos();
  triarTodos();
  const marca = db.prepare("SELECT template_mensagem FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as
    | { template_mensagem: string }
    | undefined;
  const modelo = (canalDoDestino(jid) === "telegram" && lerRegrasTelegram().texto) || marca?.template_mensagem || "";
  const ultimaMensagem = db.prepare(
    "SELECT mensagem FROM envios WHERE oferta_id = ? AND destino = ? AND status IN ('enviado', 'simulado') ORDER BY criado_em DESC LIMIT 1"
  );
  const listar = (status: StatusNaEsteira, ordem: string) =>
    (
      db
        .prepare(
          `SELECT x.oferta_id, x.status, x.motivo, x.manual, x.atualizado_em, o.*
           FROM grupo_esteira x JOIN ofertas o ON o.id = x.oferta_id
           WHERE x.jid = ? AND x.status = ? ${status === "fila" ? "AND o.status != 'descartada'" : ""}
           ORDER BY ${ordem} LIMIT ?`
        )
        .all(jid, status, limite) as unknown as Array<Record<string, unknown>>
    ).map((r) => {
      let mensagem = "";
      if (status === "enviada") {
        mensagem = (ultimaMensagem.get(r.oferta_id as string, jid) as { mensagem: string } | undefined)?.mensagem || "";
      }
      if (!mensagem) {
        try {
          mensagem = formatarMensagemOferta(r as never, modelo);
        } catch {
          mensagem = String(r.titulo || "");
        }
      }
      return {
        oferta_id: r.oferta_id as string,
        // o.* tambem tem "status" (o da oferta): aqui vale o status na esteira deste grupo
        status,
        motivo: String(r.motivo || ""),
        manual: Boolean(r.manual),
        atualizado_em: String(r.atualizado_em || ""),
        titulo: String(r.titulo || ""),
        loja: String(r.loja || ""),
        preco: Number(r.preco) || 0,
        preco_antigo: r.preco_antigo == null ? null : Number(r.preco_antigo),
        desconto_pct: r.desconto_pct == null ? null : Number(r.desconto_pct),
        cupom: String(r.cupom || ""),
        imagem_url: String(r.imagem_url || ""),
        url_afiliado: String(r.url_afiliado || ""),
        nichos: (r.nichos as string | null) ?? null,
        criado_em: String(r.criado_em || ""),
        mensagem,
      } satisfies ItemEsteira;
    });
  const naFila = db.prepare(
    "SELECT COUNT(*) as n FROM grupo_esteira x JOIN ofertas o ON o.id = x.oferta_id WHERE x.jid = ? AND x.status = ? AND o.status != 'descartada'"
  );
  // Fora da fila nao precisa olhar a oferta: a que e apagada sai daqui junto
  const foraDaFila = db.prepare("SELECT COUNT(*) as n FROM grupo_esteira WHERE jid = ? AND status = ?");
  const contar = (status: StatusNaEsteira) => ((status === "fila" ? naFila : foraDaFila).get(jid, status) as { n: number }).n;
  return {
    fila: listar("fila", "o.criado_em DESC"),
    enviadas: listar("enviada", "x.atualizado_em DESC"),
    descartadas: listar("descartada", "x.atualizado_em DESC"),
    total: { fila: contar("fila"), enviadas: contar("enviada"), descartadas: contar("descartada") },
  };
}

/** Voce mexeu na mao: descartar ou devolver pra fila. Isso fica, mesmo se mudar o filtro. */
export function moverNaEsteira(jid: string, ofertaId: string, para: "fila" | "descartada", quem = "você") {
  getDbGrupos()
    .prepare(
      `INSERT INTO grupo_esteira (jid, oferta_id, status, motivo, manual, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(jid, oferta_id) DO UPDATE SET status = excluded.status, motivo = excluded.motivo,
         manual = 1, atualizado_em = excluded.atualizado_em`
    )
    .run(jid, ofertaId, para, para === "descartada" ? `Descartada por ${quem}` : "", new Date().toISOString(), new Date().toISOString());
}

/** A trava so pediu pra esperar o intervalo entre envios: tenta de novo na proxima volta do relogio. */
const RE_ESPERA_INTERVALO = /^Intervalo de \d+s entre envios/;

async function enviarUma(
  g: GrupoAuto,
  ofertaId: string,
  sozinha: boolean
): Promise<{ ok: boolean; parar: boolean; detalhe: string; esperando?: boolean }> {
  const db = getDbGrupos();
  const agora = new Date().toISOString();
  const marcar = (status: StatusNaEsteira, motivo = "") =>
    db
      .prepare(
        `INSERT INTO grupo_esteira (jid, oferta_id, status, motivo, manual, criado_em, atualizado_em)
         VALUES (?, ?, ?, ?, 0, ?, ?)
         ON CONFLICT(jid, oferta_id) DO UPDATE SET status = excluded.status, motivo = excluded.motivo,
           atualizado_em = excluded.atualizado_em`
      )
      .run(g.jid, ofertaId, status, motivo, agora, agora);

  // Saindo sozinha: confere na loja de novo se ja faz tempo. Mudou para pior, volta para a Sala de quebra
  if (sozinha) {
    const segurar = await conferirAntesDeSair(ofertaId);
    if (segurar) return { ok: false, parar: false, detalhe: segurar };
  }

  // Mesmo caminho no modo teste e no de verdade: confere link e tag, aplica as travas e,
  // no modo teste, so registra como simulado.
  const r = await dispararOfertaEmGrupos(ofertaId, [g.jid], { instancia: g.instancia || undefined });
  if (!r) {
    marcar("descartada", "Oferta apagada");
    return { ok: false, parar: false, detalhe: "Oferta nao encontrada." };
  }
  if (r.enviados) {
    marcar("enviada");
    return { ok: true, parar: false, detalhe: r.detalhe };
  }
  if (r?.status === "erro" && /link oficial/i.test(r.detalhe)) {
    marcar("descartada", "Sem link oficial de loja");
    return { ok: false, parar: false, detalhe: r.detalhe };
  }
  // Link sem a tag do usuario: tira da fila e segue com as proximas (antes travava o grupo inteiro).
  // Quando ele salvar/corrigir a tag, o religar-links devolve a oferta pra fila.
  if (r?.status === "erro" && /SUA tag/i.test(r.detalhe)) {
    marcar("descartada", MOTIVO_SEM_TAG);
    return { ok: false, parar: false, detalhe: r.detalhe };
  }
  const detalhe = r.detalhe || "Falha no envio";
  // Sem resposta a tempo ela pode ter saido: repetir no grupo e pior que perder uma
  if (NAO_CONFIRMOU.test(detalhe)) {
    marcar("descartada", "Pode ter saído: faltou a confirmação");
    return { ok: false, parar: true, detalhe };
  }
  // Horario, limite do dia, intervalo ou canal fora do ar: a oferta fica na fila e tenta depois
  if (r.status === "bloqueado" || r.fora) return { ok: false, parar: true, detalhe, esperando: RE_ESPERA_INTERVALO.test(detalhe) };
  // Falhou so ela, com o destino recebendo as outras: depois de 3 vezes o problema e a oferta
  const f = db
    .prepare(
      `SELECT f.n, EXISTS (SELECT 1 FROM envios b WHERE b.destino = ?1 AND b.status = 'enviado' AND b.criado_em > f.desde) AS recebe
       FROM (SELECT COUNT(*) AS n, MIN(criado_em) AS desde FROM envios WHERE oferta_id = ?2 AND destino = ?1 AND status = 'erro') f`
    )
    .get(g.jid, ofertaId) as { n: number; recebe: number };
  if (f.n >= 3 && f.recebe) marcar("descartada", `Falhou ${f.n} vezes: ${detalhe}`.slice(0, 200));
  return { ok: false, parar: false, detalhe };
}

/** Lojas que a pessoa mandou segurar ficam na fila, sem sair. */
const foraAs = (lojas: string[]) => (lojas.length ? ` AND o.loja NOT IN (${lojas.map(() => "?").join(", ")})` : "");

/** Quanto a oferta espera a opiniao da IA. Passou disso, ela esta fora do ar e vale a nota do painel. */
const ESPERA_DA_IA = 10 * 60_000;

/**
 * As proximas da fila. A que ja falhou aqui vai para o fim: ela nao pode prender as outras. Nas redes, e quando a IA escolhe,
 * sai a melhor nota; no resto, a mais nova.
 */
function proximasDaFila(jid: string, desde: string, quantas: number, seguras: string[], sozinho: boolean): string[] {
  const { modo, corte } = lerCuradoria();
  const escolhe = sozinho && modo === "decide";
  const pelaNota = escolhe || ehDestinoRede(jid);
  const fila = getDbGrupos()
    .prepare(
      `SELECT o.id, o.titulo, o.loja, o.preco, o.preco_antigo, o.desconto_pct, o.cupom, o.criado_em,
         (SELECT COUNT(*) FROM envios e WHERE e.oferta_id = o.id AND e.destino = x.jid AND e.status = 'erro') AS falhas
       FROM grupo_esteira x JOIN ofertas o ON o.id = x.oferta_id
       WHERE x.jid = ? AND x.status = 'fila' AND o.status != 'descartada' AND o.criado_em >= ?${foraAs(seguras)}
       ORDER BY falhas, o.criado_em DESC LIMIT ?`
    )
    .all(jid, desde, ...seguras, pelaNota ? 300 : quantas) as unknown as Array<OfertaComNota & { criado_em: string; falhas: number }>;
  if (!pelaNota) return fila.map((o) => o.id);
  const notaDe = abrirNotas();
  const semIa = !iaLigada();
  const cansou = new Date(Date.now() - ESPERA_DA_IA).toISOString();
  return fila
    .map((o) => ({ ...o, ...notaDe(o) }))
    .filter((o) => !escolhe || (o.nota >= corte && (o.destinos ? o.destinos.includes(jid) : semIa || o.criado_em < cansou)))
    .sort((a, b) => a.falhas - b.falhas || b.nota - a.nota || b.criado_em.localeCompare(a.criado_em))
    .slice(0, quantas)
    .map((o) => o.id);
}

/** Manda agora: uma oferta especifica ou as proximas N da fila do grupo. */
export async function enviarDoGrupo(
  jid: string,
  opcoes: { ofertaId?: string; quantidade?: number; sozinho?: boolean } = {}
): Promise<{ enviadas: number; detalhe: string }> {
  const db = getDbGrupos();
  const g = grupoPorJid(jid);
  if (!g) return { enviadas: 0, detalhe: "Grupo nao encontrado." };
  triarGrupo(jid);
  // Oferta mais velha que o "expirar ofertas" nao sai da fila sozinha (o preco provavelmente ja mudou).
  // Vale tambem pra oferta que ja foi pra outro grupo (status "enviada"), que a expiracao geral nao pega.
  const desde = limiteDaIdade();
  const quantidade = Math.max(1, opcoes.quantidade ?? g.por_ciclo);
  const seguras = opcoes.sozinho ? oQueEstaSeguro().lojas : [];
  // Duas de reserva: a que falha da lugar para a seguinte na mesma volta
  const ids = opcoes.ofertaId ? [opcoes.ofertaId] : proximasDaFila(jid, desde, quantidade + 2, seguras, Boolean(opcoes.sozinho));
  let enviadas = 0;
  let esperando = false;
  let detalhe = ids.length ? "" : "A fila desse grupo está vazia.";
  for (const id of ids) {
    if (enviadas >= quantidade) break;
    const r = await enviarUma(g, id, Boolean(opcoes.sozinho));
    if (r.ok) enviadas++;
    detalhe = r.detalhe;
    if (r.parar) {
      esperando = Boolean(r.esperando);
      break;
    }
  }
  // Barrado so pelo intervalo e nada saiu: nao conta como rodada, tenta de novo assim que liberar.
  if (enviadas > 0 || !esperando) {
    db.prepare("UPDATE grupos_auto SET ultimo_envio = ? WHERE jid = ?").run(new Date().toISOString(), jid);
  }
  return { enviadas, detalhe };
}

const ocupados = new Map<Canal, number>();
/** Uma faixa presa e largada depois disso. Cada envio ja desiste sozinho muito antes. */
const PRAZO_DA_FAIXA = 15 * 60_000;
/** No WhatsApp e um por vez, que protege o numero. Os outros canais aguentam mais. */
const JUNTOS: Record<Canal, number> = { whatsapp: 1, telegram: 4, redes: 3 };

/**
 * Roda sozinho no servidor: tria todos os grupos e manda nos automaticos quando der a hora de cada um. Cada canal anda na sua
 * faixa: WhatsApp lento ou fora do ar nao atrasa Telegram nem redes.
 */
export async function rodadaDeEnvios(): Promise<{ postadas: number; notas: string[] }> {
  let postadas = 0;
  const notas: string[] = [];
  // Expira as ofertas velhas aqui tambem (antes so acontecia ao abrir a tela Ofertas)
  try {
    expirarOfertasAntigas();
    if (Date.now() - limpezaEm > 60_000) {
      limpezaEm = Date.now();
      tirarVelhasDaFila();
      esquecerVencidas();
      faxinaDaEsteira();
    }
  } catch (e) {
    console.error("[envios] limpeza:", e instanceof Error ? e.message : e);
  }
  triarTodos();
  // Quem espera ha mais tempo vai primeiro: com muitos grupos, os do fim da lista nunca chegavam na vez
  const daVez = listarGrupos()
    .filter((g) => g.ativo && g.modo === "auto" && Date.now() - (Date.parse(g.ultimo_envio) || 0) >= g.intervalo_envio_min * 60_000)
    .sort((a, b) => (a.ultimo_envio || "").localeCompare(b.ultimo_envio || ""));

  const mandar = async (g: GrupoAuto) => {
    const canal = canalDoDestino(g.jid);
    // De novo a cada grupo: voce pode ter segurado tudo no meio da volta
    const seguro = oQueEstaSeguro();
    if (seguro.tudo || seguro.grupos.has(g.jid) || seguro.canais.has(canal) || travaDoDestino(g.jid)) return;
    try {
      const r = await enviarDoGrupo(g.jid, { sozinho: true });
      postadas += r.enviadas;
      if (r.enviadas || r.detalhe) notas.push(`${g.nome || "grupo"}: ${r.enviadas}${r.enviadas ? "" : ` (${r.detalhe})`}`);
    } catch (e) {
      // Um grupo com problema nao para os outros
      console.error(`[envios] ${g.nome || g.jid}:`, e instanceof Error ? e.message : e);
    }
  };
  await Promise.all(
    (Object.keys(JUNTOS) as Canal[]).map(async (canal) => {
      const desde = ocupados.get(canal);
      if (desde && Date.now() - desde < PRAZO_DA_FAIXA) return;
      const vez = Date.now();
      ocupados.set(canal, vez);
      const fila = daVez.filter((g) => canalDoDestino(g.jid) === canal);
      await Promise.all(
        Array.from({ length: JUNTOS[canal] }, async () => {
          for (let g = fila.shift(); g && ocupados.get(canal) === vez; g = fila.shift()) await mandar(g);
        })
      );
      if (ocupados.get(canal) === vez) ocupados.delete(canal);
    })
  );
  return { postadas, notas };
}

export interface ResumoGrupo {
  jid: string;
  postadas_hoje: number;
  na_fila: number;
}

export function resumoDosGrupos(canal?: Canal): ResumoGrupo[] {
  const db = getDbGrupos();
  triarTodos();
  const inicioHoje = inicioDoDiaISO();
  return listarGrupos(canal).map((g) => ({
    jid: g.jid,
    postadas_hoje: (
      db
        .prepare("SELECT COUNT(*) as n FROM envios WHERE destino = ? AND status IN ('enviado', 'simulado') AND criado_em >= ?")
        .get(g.jid, inicioHoje) as { n: number }
    ).n,
    na_fila: (
      db
        .prepare(
          "SELECT COUNT(*) as n FROM grupo_esteira x JOIN ofertas o ON o.id = x.oferta_id WHERE x.jid = ? AND x.status = 'fila' AND o.status != 'descartada'"
        )
        .get(g.jid) as { n: number }
    ).n,
  }));
}
