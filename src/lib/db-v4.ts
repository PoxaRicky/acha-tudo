import { gerarId } from "./db";

function lerCfg(chave: string, padrao: string): string {
  const db = getDbV3();
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined;
  return row?.valor ?? padrao;
}

function gravarCfg(chave: string, valor: string) {
  const db = getDbV3();
  db.prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(chave, valor);
}
import { getDbV3 } from "./db-v3";

export interface MonitorPreco {
  id: string;
  titulo: string;
  url: string;
  loja: string;
  imagem_url: string;
  preco_atual: number;
  preco_alvo: number;
  menor_preco: number;
  ativo: number;
  status: "monitorando" | "alvo_atingido" | "erro";
  ultimo_check: string;
  criado_em: string;
}

export interface AutomacaoLog {
  id: string;
  ofertas_coletadas: number;
  monitores_checados: number;
  alertas_disparados: number;
  envios_feitos: number;
  detalhe: string;
  criado_em: string;
}

export interface ConfigAutomacao {
  ativo: boolean;
  intervalo_minutos: number;
  disparar_aprovadas: boolean;
  coletar_rss: boolean;
  checar_monitores: boolean;
  auto_aprovar_desconto_min: number;
  auto_aprovar_so_afiliado: boolean;
  ultimo_ciclo: string;
  desconto_min_qualidade: number;
  palavras_proibidas: string;
  exigir_imagem: boolean;
  respeitar_silencio: boolean;
  janela_silencio_inicio: string;
  janela_silencio_fim: string;
  jitter_min_seg: number;
  jitter_max_seg: number;
  alerta_desconexao: boolean;
  variar_copy: boolean;
  destinos_grupos: string;
  instancia_wa: string;
}

const inicializadosV4 = new WeakSet<object>();

export function getDbV4() {
  const db = getDbV3();
  if (inicializadosV4.has(db)) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS monitores_preco (
      id TEXT PRIMARY KEY,
      titulo TEXT NOT NULL,
      url TEXT NOT NULL,
      loja TEXT NOT NULL DEFAULT 'outra',
      imagem_url TEXT NOT NULL DEFAULT '',
      preco_atual REAL NOT NULL DEFAULT 0,
      preco_alvo REAL NOT NULL DEFAULT 0,
      menor_preco REAL NOT NULL DEFAULT 0,
      ativo INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'monitorando',
      ultimo_check TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automacao_log (
      id TEXT PRIMARY KEY,
      ofertas_coletadas INTEGER NOT NULL DEFAULT 0,
      monitores_checados INTEGER NOT NULL DEFAULT 0,
      alertas_disparados INTEGER NOT NULL DEFAULT 0,
      envios_feitos INTEGER NOT NULL DEFAULT 0,
      detalhe TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cliques_ofertas (
      id TEXT PRIMARY KEY,
      oferta_id TEXT NOT NULL,
      loja TEXT NOT NULL DEFAULT 'outra',
      origem TEXT NOT NULL DEFAULT 'direto',
      criado_em TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cliques_oferta ON cliques_ofertas(oferta_id);
    CREATE INDEX IF NOT EXISTS idx_cliques_criado ON cliques_ofertas(criado_em);

    CREATE TABLE IF NOT EXISTS grupos_config (
      jid TEXT PRIMARY KEY,
      nome TEXT NOT NULL DEFAULT '',
      nicho TEXT NOT NULL DEFAULT '',
      palavras_nicho TEXT NOT NULL DEFAULT '',
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL
    );
  `);

  try {
    db.exec("ALTER TABLE ofertas ADD COLUMN origem_label TEXT NOT NULL DEFAULT ''");
  } catch {
    /* coluna ja existe */
  }
  try {
    db.exec("ALTER TABLE ofertas ADD COLUMN captada_em TEXT NOT NULL DEFAULT ''");
  } catch {
    /* coluna ja existe */
  }
  try {
    db.exec("ALTER TABLE ofertas ADD COLUMN aprovada_em TEXT NOT NULL DEFAULT ''");
  } catch {
    /* coluna ja existe */
  }
  db.exec("UPDATE ofertas SET captada_em = criado_em WHERE captada_em = '' AND criado_em != ''");
  db.exec("UPDATE ofertas SET origem_label = 'Exemplo' WHERE exemplo = 1 AND origem_label = ''");
  seedV4(db);
  inicializadosV4.add(db);
  return db;
}

function seedV4(db: ReturnType<typeof getDbV3>) {
  // Instalacao limpa: remove os monitores ficticios de demonstracao
  db.prepare("DELETE FROM monitores_preco WHERE id LIKE 'mon_demo%'").run();
}

export function getConfigAutomacao(): ConfigAutomacao {
  getDbV4();
  return {
    ativo: lerCfg("auto_ativo", "false") === "true",
    intervalo_minutos: Math.max(1, Number(lerCfg("auto_intervalo_min", "5")) || 5),
    disparar_aprovadas: lerCfg("auto_disparar_aprovadas", "true") !== "false",
    coletar_rss: lerCfg("auto_coletar_rss", "true") !== "false",
    checar_monitores: lerCfg("auto_checar_monitores", "true") !== "false",
    auto_aprovar_desconto_min: Math.max(0, Number(lerCfg("auto_aprovar_desconto_min", "0")) || 0),
    auto_aprovar_so_afiliado: lerCfg("auto_aprovar_so_afiliado", "true") !== "false",
    ultimo_ciclo: lerCfg("auto_ultimo_ciclo", ""),
    desconto_min_qualidade: Math.max(0, Number(lerCfg("auto_desconto_min_qualidade", "0")) || 0),
    palavras_proibidas: lerCfg("auto_palavras_proibidas", ""),
    exigir_imagem: lerCfg("auto_exigir_imagem", "false") === "true",
    respeitar_silencio: lerCfg("auto_respeitar_silencio", "false") === "true",
    janela_silencio_inicio: lerCfg("auto_janela_silencio_inicio", "23:00"),
    janela_silencio_fim: lerCfg("auto_janela_silencio_fim", "07:00"),
    jitter_min_seg: Math.max(0, Number(lerCfg("auto_jitter_min_seg", "12")) || 12),
    jitter_max_seg: Math.max(0, Number(lerCfg("auto_jitter_max_seg", "35")) || 35),
    alerta_desconexao: lerCfg("auto_alerta_desconexao", "true") !== "false",
    variar_copy: lerCfg("auto_variar_copy", "true") !== "false",
    destinos_grupos: lerCfg("auto_destinos_grupos", ""),
    instancia_wa: lerCfg("auto_instancia_wa", "principal"),
  };
}

export function salvarConfigAutomacao(parcial: Partial<ConfigAutomacao>): ConfigAutomacao {
  getDbV4();
  if (parcial.ativo !== undefined) gravarCfg("auto_ativo", String(Boolean(parcial.ativo)));
  if (parcial.intervalo_minutos !== undefined) {
    gravarCfg("auto_intervalo_min", String(Math.max(1, Math.min(240, Number(parcial.intervalo_minutos) || 5))));
  }
  if (parcial.disparar_aprovadas !== undefined) {
    gravarCfg("auto_disparar_aprovadas", String(Boolean(parcial.disparar_aprovadas)));
  }
  if (parcial.coletar_rss !== undefined) gravarCfg("auto_coletar_rss", String(Boolean(parcial.coletar_rss)));
  if (parcial.checar_monitores !== undefined) {
    gravarCfg("auto_checar_monitores", String(Boolean(parcial.checar_monitores)));
  }
  if (parcial.auto_aprovar_desconto_min !== undefined) {
    gravarCfg("auto_aprovar_desconto_min", String(Math.max(0, Math.min(95, Number(parcial.auto_aprovar_desconto_min) || 0))));
  }
  if (parcial.auto_aprovar_so_afiliado !== undefined) {
    gravarCfg("auto_aprovar_so_afiliado", String(Boolean(parcial.auto_aprovar_so_afiliado)));
  }
  if (parcial.ultimo_ciclo !== undefined) gravarCfg("auto_ultimo_ciclo", parcial.ultimo_ciclo);
  if (parcial.desconto_min_qualidade !== undefined) {
    gravarCfg("auto_desconto_min_qualidade", String(Math.max(0, Math.min(95, Number(parcial.desconto_min_qualidade) || 0))));
  }
  if (parcial.palavras_proibidas !== undefined) {
    gravarCfg("auto_palavras_proibidas", String(parcial.palavras_proibidas || "").slice(0, 1000));
  }
  if (parcial.exigir_imagem !== undefined) gravarCfg("auto_exigir_imagem", String(Boolean(parcial.exigir_imagem)));
  if (parcial.respeitar_silencio !== undefined) {
    gravarCfg("auto_respeitar_silencio", String(Boolean(parcial.respeitar_silencio)));
  }
  if (parcial.janela_silencio_inicio !== undefined) {
    gravarCfg("auto_janela_silencio_inicio", String(parcial.janela_silencio_inicio || "23:00").slice(0, 5));
  }
  if (parcial.janela_silencio_fim !== undefined) {
    gravarCfg("auto_janela_silencio_fim", String(parcial.janela_silencio_fim || "07:00").slice(0, 5));
  }
  if (parcial.jitter_min_seg !== undefined) {
    gravarCfg("auto_jitter_min_seg", String(Math.max(0, Math.min(120, Number(parcial.jitter_min_seg) || 0))));
  }
  if (parcial.jitter_max_seg !== undefined) {
    gravarCfg("auto_jitter_max_seg", String(Math.max(0, Math.min(300, Number(parcial.jitter_max_seg) || 0))));
  }
  if (parcial.alerta_desconexao !== undefined) {
    gravarCfg("auto_alerta_desconexao", String(Boolean(parcial.alerta_desconexao)));
  }
  if (parcial.variar_copy !== undefined) gravarCfg("auto_variar_copy", String(Boolean(parcial.variar_copy)));
  if (parcial.destinos_grupos !== undefined) {
    gravarCfg("auto_destinos_grupos", String(parcial.destinos_grupos || "").slice(0, 2000));
  }
  if (parcial.instancia_wa !== undefined) {
    gravarCfg("auto_instancia_wa", String(parcial.instancia_wa || "principal").slice(0, 80));
  }
  return getConfigAutomacao();
}

export interface GrupoConfig {
  jid: string;
  nome: string;
  nicho: string;
  palavras_nicho: string;
  ativo: number;
  criado_em: string;
}

const NICHOS_PADRAO: Record<string, RegExp> = {
  cosmeticos: /(perfume|hidratante|creme|shampoo|condicionador|maquiagem|batom|protetor\s*solar|s[eé]rum|cerave|nivea|loreal|l'or[eé]al|natura|botic[aá]rio|eudora|skincare|beleza|cabelo|esmalte|desodorante|sabonete|lo[cç][aã]o|r[ií]mel|base\s+facial)/i,
  tech: /(ssd|fone|iphone|samsung|celular|smartphone|notebook|tv|monitor|carregador|alexa|kindle|tablet|smartwatch|jbl|echo|bluetooth|usb|hdmi)/i,
  casa: /(air\s*fryer|fritadeira|cafeteira|aspirador|panela|ventilador|geladeira|micro|casa|cozinha|cama|torneira|lavadora|lava-lou[cç]as|freezer|liquidificador|batedeira)/i,
  moda: /(t[eê]nis|nike|adidas|fila|camiseta|jaqueta|mochila|rel[oó]gio|esporte|blusa|cal[cç]a|bermuda|sand[aá]lia|chinelo|bolsa)/i,
  games: /(ps5|playstation|xbox|nintendo|switch|rtx|teclado|mouse|headset|gamer|controle|cadeira|placa\s+de\s+v[ií]deo|console)/i,
  mercado: /(whey|creatina|caf[eé]|fralda|cerveja|chocolate|suplemento|leite|azeite|arroz|biscoito|energ[eé]tico)/i,
};

export function ofertaCombinaComNicho(
  titulo: string,
  nicho?: string | null,
  palavrasNicho?: string | null
): boolean {
  const n = (nicho || "").trim().toLowerCase();
  const extra = (palavrasNicho || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if ((!n || n === "geral") && extra.length === 0) return true;

  const t = (titulo || "").toLowerCase();
  if (extra.length > 0 && extra.some((p) => t.includes(p))) return true;
  if (n && NICHOS_PADRAO[n] && NICHOS_PADRAO[n]!.test(t)) return true;
  return false;
}

export function registrarLogAutomacao(dados: Omit<AutomacaoLog, "id" | "criado_em">) {
  const db = getDbV4();
  const agora = new Date().toISOString();
  db.prepare(`
    INSERT INTO automacao_log
      (id, ofertas_coletadas, monitores_checados, alertas_disparados, envios_feitos, detalhe, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    gerarId("aut"),
    dados.ofertas_coletadas,
    dados.monitores_checados,
    dados.alertas_disparados,
    dados.envios_feitos,
    dados.detalhe,
    agora
  );
  gravarCfg("auto_ultimo_ciclo", agora);
}