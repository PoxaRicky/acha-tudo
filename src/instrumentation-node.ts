import { rodadaDaColeta } from "./lib/coleta";
import { getDbGrupos, rodadaDeEnvios } from "./lib/grupos";
import { rodadaDaIa } from "./lib/ia/tarefas";
import { rodadaDoAcabou } from "./lib/acabou";
import { rodadaDasFotos } from "./lib/conversas";
import { rodadaDoResumo } from "./lib/zap-dono";
import { rodadaDosPrecos } from "./lib/precos-vigiados";
import { rodadaDaQuebra } from "./lib/quebra";
import { rodadaDosPedidos } from "./lib/pedidos";
import { copiaDoDia } from "./lib/copia";
import { limparMidiaEHistoricoAntigo } from "./lib/limpeza-midia";
import { ligarRelogio } from "./lib/relogios";
import { religarLinksSemLoja } from "./lib/religar-links";
import { getConfigAutomacao } from "./lib/db-v4";
import { executarCicloAutomacao } from "./lib/automacao";

// Prepara grupos/nichos e liga as fontes por nicho na primeira vez
try {
  getDbGrupos();
} catch {
  /* banco ainda nao pronto: tenta no proximo uso */
}

const S = 1_000;
const MIN = 60 * S;

// Busca de ofertas: o relogio e curto, mas cada site so e aberto quando chega a vez dele
ligarRelogio("coleta", 10 * S, 10 * MIN, async () => {
  const rs = await rodadaDaColeta();
  const novas = rs.reduce((t, r) => t + r.novas, 0);
  if (novas) console.log(`[coleta] ${novas} novas: ${rs.filter((r) => r.novas).map((r) => r.fonte_nome).join(", ")}`);
  for (const r of rs) if (r.erro) console.log(`[coleta] ${r.fonte_nome}: ${r.erro}`);
});
ligarRelogio("precos", 10 * S, 10 * MIN, rodadaDosPrecos);

// Envio: a rodada cuida de cada canal na sua faixa. O relogio nao espera a volta terminar, senao um canal lento seguraria os outros
ligarRelogio("envios", 20 * S, MIN, async () => {
  const volta = rodadaDeEnvios().then((r) => {
    if (r.postadas) console.log(`[envios] ${r.notas.join(" | ")}`);
  });
  await Promise.race([volta, new Promise((ok) => setTimeout(ok, 15 * S))]);
  volta.catch((e) => console.error("[envios]", e instanceof Error ? e.message : e));
});

// Robo de Disparo (Piloto Automatico da Esteira & Fila): aprova e envia ofertas automaticamente quando ligado
ligarRelogio("piloto", 35 * S, MIN, async () => {
  const cfg = getConfigAutomacao();
  if (!cfg.ativo) return;
  const intervaloMs = Math.max(1, cfg.intervalo_minutos || 10) * MIN;
  const ultimo = cfg.ultimo_ciclo ? Date.parse(cfg.ultimo_ciclo) : 0;
  if (ultimo && Date.now() - ultimo < intervaloMs) return;
  const res = await executarCicloAutomacao(false, true);
  if (res.executado && (res.envios_feitos || res.ofertas_coletadas)) {
    console.log(`[piloto] ${res.detalhe}`);
  }
});

// Sala de quebra: abre os links, confere na loja e da o veredito
ligarRelogio("quebra", 5 * S, 5 * MIN, rodadaDaQuebra);

// IA que a pessoa ligou: opina, arruma titulo e da nota. Sem IA, nao faz nada
ligarRelogio("ia", 30 * S, 8 * MIN, rodadaDaIa);

// WhatsApp: resumo do dia, aviso de oferta que acabou e fotos de perfil. Uma coisa de cada por volta
ligarRelogio("whatsapp", 20 * S, 5 * MIN, async () => {
  const erros: unknown[] = [];
  for (const tarefa of [rodadaDoResumo, rodadaDoAcabou, rodadaDosPedidos, rodadaDasFotos]) await tarefa().catch((e) => erros.push(e));
  if (erros.length) throw erros[0];
});

// Ofertas que cairam por link (encurtador novo, vitrine do ML): tenta de novo e devolve pra esteira
ligarRelogio("links", MIN, 10 * MIN, religarLinksSemLoja);

// Copia do banco e limpeza automatica de midia/descartadas antigas (>7 dias)
ligarRelogio("copia", 5 * MIN, 30 * MIN, async () => {
  await copiaDoDia();
  const { arquivosRemovidos, descartadasRemovidas } = limparMidiaEHistoricoAntigo();
  if (arquivosRemovidos || descartadasRemovidas) {
    console.log(`[limpeza] ${arquivosRemovidos} foto(s) antiga(s) e ${descartadasRemovidas} descartada(s) removidas`);
  }
});
