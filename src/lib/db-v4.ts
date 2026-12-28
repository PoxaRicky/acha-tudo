import { getDbV3 } from "./db-v3";

function lerCfg(chave: string, padrao: string): string {
  const db = getDbV3();
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined;
  return row?.valor ?? padrao;
}

function gravarCfg(chave: string, valor: string) {
  const db = getDbV3();
  db.prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(chave, valor);
}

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

let inicializadoV4 = false;

export function getDbV4() {
  const db = getDbV3();
  if (inicializadoV4) return db;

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
  `);

  try {
    db.exec("ALTER TABLE ofertas ADD COLUMN origem_label TEXT NOT NULL DEFAULT ''");
  } catch {
    /* coluna ja existe */
  }
  db.exec("UPDATE ofertas SET origem_label = 'Exemplo' WHERE exemplo = 1 AND origem_label = ''");
  seedV4(db);
  inicializadoV4 = true;
  return db;
}

function seedV4(db: ReturnType<typeof getDbV3>) {
  // Instalacao limpa: remove os monitores ficticios de demonstracao
  db.prepare("DELETE FROM monitores_preco WHERE id LIKE 'mon_demo%'").run();
}

/** Site que barra leitura demais (ver coleta-ritmo): daqui para baixo nao adianta. */
const BUSCA_PADRAO_MIN = 15;

/** De quantos em quantos minutos os sites sao lidos. */
export const lerBuscaMin = () => Math.max(BUSCA_PADRAO_MIN, Number(lerCfg("auto_intervalo_min", "")) || BUSCA_PADRAO_MIN);

export const salvarBuscaMin = (minutos: number) => gravarCfg("auto_intervalo_min", String(Math.min(720, Math.max(BUSCA_PADRAO_MIN, Math.round(minutos) || BUSCA_PADRAO_MIN))));

export interface GrupoConfig {
  jid: string;
  nome: string;
  nicho: string;
  palavras_nicho: string;
  ativo: number;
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
  destinos_grupos: string;
  instancia_wa: string;
  ultimo_ciclo: string;
  respeitar_silencio: boolean;
  janela_silencio_inicio: string;
  janela_silencio_fim: string;
  variar_copy: boolean;
  jitter_min_seg: number;
  jitter_max_seg: number;
  desconto_min_qualidade: number;
  palavras_proibidas: string;
  exigir_imagem: boolean;
  alerta_desconexao?: boolean;
}

function lerBool(chave: string, padrao: string): boolean {
  const v = lerCfg(chave, padrao).trim().toLowerCase();
  return v === "1" || v === "true";
}

export function getConfigAutomacao(): ConfigAutomacao {
  getDbV4();
  return {
    ativo: lerBool("auto_ativo", "0"),
    intervalo_minutos: Number(lerCfg("auto_intervalo_min", "5")) || 5,
    disparar_aprovadas: lerBool("auto_disparar_aprovadas", "1"),
    coletar_rss: lerBool("auto_coletar_rss", "1"),
    checar_monitores: lerBool("auto_checar_monitores", "0"),
    auto_aprovar_desconto_min: Number(lerCfg("auto_aprovar_desconto_min", "0")) || 0,
    auto_aprovar_so_afiliado: lerBool("auto_aprovar_so_afiliado", "1"),
    destinos_grupos: lerCfg("auto_destinos_grupos", ""),
    instancia_wa: lerCfg("auto_instancia_wa", ""),
    ultimo_ciclo: lerCfg("auto_ultimo_ciclo", ""),
    respeitar_silencio: lerBool("auto_respeitar_silencio", "1"),
    janela_silencio_inicio: lerCfg("auto_silencio_ini", "23:00"),
    janela_silencio_fim: lerCfg("auto_silencio_fim", "08:00"),
    variar_copy: lerBool("auto_variar_copy", "1"),
    jitter_min_seg: Number(lerCfg("auto_jitter_min", "5")) || 5,
    jitter_max_seg: Number(lerCfg("auto_jitter_max", "15")) || 15,
    desconto_min_qualidade: Number(lerCfg("auto_desconto_min_qualidade", "0")) || 0,
    palavras_proibidas: lerCfg("auto_palavras_proibidas", ""),
    exigir_imagem: lerBool("auto_exigir_imagem", "0"),
  };
}

export function salvarConfigAutomacao(patch: Partial<ConfigAutomacao>): ConfigAutomacao {
  getDbV4();
  if (patch.ativo !== undefined) gravarCfg("auto_ativo", patch.ativo ? "1" : "0");
  if (patch.intervalo_minutos !== undefined) gravarCfg("auto_intervalo_min", String(patch.intervalo_minutos));
  if (patch.disparar_aprovadas !== undefined) gravarCfg("auto_disparar_aprovadas", patch.disparar_aprovadas ? "1" : "0");
  if (patch.coletar_rss !== undefined) gravarCfg("auto_coletar_rss", patch.coletar_rss ? "1" : "0");
  if (patch.checar_monitores !== undefined) gravarCfg("auto_checar_monitores", patch.checar_monitores ? "1" : "0");
  if (patch.auto_aprovar_desconto_min !== undefined) gravarCfg("auto_aprovar_desconto_min", String(patch.auto_aprovar_desconto_min));
  if (patch.auto_aprovar_so_afiliado !== undefined) gravarCfg("auto_aprovar_so_afiliado", patch.auto_aprovar_so_afiliado ? "1" : "0");
  if (patch.destinos_grupos !== undefined) gravarCfg("auto_destinos_grupos", patch.destinos_grupos);
  if (patch.instancia_wa !== undefined) gravarCfg("auto_instancia_wa", patch.instancia_wa);
  if (patch.ultimo_ciclo !== undefined) gravarCfg("auto_ultimo_ciclo", patch.ultimo_ciclo);
  return getConfigAutomacao();
}

export function registrarLogAutomacao(log: Omit<AutomacaoLog, "id" | "criado_em">) {
  const db = getDbV4();
  db.exec(`CREATE TABLE IF NOT EXISTS automacao_log (
    id TEXT PRIMARY KEY,
    ofertas_coletadas INTEGER DEFAULT 0,
    monitores_checados INTEGER DEFAULT 0,
    alertas_disparados INTEGER DEFAULT 0,
    envios_feitos INTEGER DEFAULT 0,
    detalhe TEXT DEFAULT '',
    criado_em TEXT NOT NULL
  )`);
  db.prepare(
    "INSERT INTO automacao_log (id, ofertas_coletadas, monitores_checados, alertas_disparados, envios_feitos, detalhe, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(
    `log_${Date.now().toString(36)}`,
    log.ofertas_coletadas,
    log.monitores_checados,
    log.alertas_disparados,
    log.envios_feitos,
    log.detalhe,
    new Date().toISOString()
  );
}
