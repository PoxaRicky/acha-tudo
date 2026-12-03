import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import {
  getConfigAutomacao,
  getDbV4,
  salvarConfigAutomacao,
  type AutomacaoLog,
} from "@/lib/db-v4";
import { executarCicloAutomacao } from "@/lib/automacao";

export const dynamic = "force-dynamic";

let cicloEmAndamento = false;

function calcularProximoCicloMs(cfg: ReturnType<typeof getConfigAutomacao>): number | null {
  if (!cfg.ativo) return null;
  const intervaloMs = Math.max(1, Number(cfg.intervalo_minutos) || 5) * 60_000;
  const baseMs = cfg.ultimo_ciclo && !Number.isNaN(Date.parse(cfg.ultimo_ciclo))
    ? Date.parse(cfg.ultimo_ciclo)
    : Date.now();
  return baseMs + intervaloMs;
}

async function _GET() {
  const db = getDbV4();
  let config = getConfigAutomacao();
  if (config.ativo && !config.ultimo_ciclo) {
    config = salvarConfigAutomacao({ ultimo_ciclo: new Date().toISOString() });
  }
  const logs = db
    .prepare("SELECT * FROM automacao_log ORDER BY criado_em DESC LIMIT 15")
    .all() as unknown as AutomacaoLog[];
  return NextResponse.json({
    config,
    proximo_ciclo_em: calcularProximoCicloMs(config),
    servidor_agora: Date.now(),
    rodando_agora: cicloEmAndamento,
    logs: logs.map((l) => ({ ...l })),
  });
}

async function _PATCH(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const ligandoAgora = body.ativo === true;
  const config = salvarConfigAutomacao({
    ativo: typeof body.ativo === "boolean" ? body.ativo : undefined,
    ...(ligandoAgora ? { ultimo_ciclo: new Date().toISOString(), disparar_aprovadas: true } : {}),
    intervalo_minutos:
      body.intervalo_minutos !== undefined ? Number(body.intervalo_minutos) : undefined,
    disparar_aprovadas:
      typeof body.disparar_aprovadas === "boolean" ? body.disparar_aprovadas : undefined,
    coletar_rss: typeof body.coletar_rss === "boolean" ? body.coletar_rss : undefined,
    checar_monitores:
      typeof body.checar_monitores === "boolean" ? body.checar_monitores : undefined,
    auto_aprovar_desconto_min:
      body.auto_aprovar_desconto_min !== undefined
        ? Number(body.auto_aprovar_desconto_min)
        : undefined,
    auto_aprovar_so_afiliado:
      typeof body.auto_aprovar_so_afiliado === "boolean"
        ? body.auto_aprovar_so_afiliado
        : undefined,
    destinos_grupos:
      typeof body.destinos_grupos === "string" ? body.destinos_grupos : undefined,
    instancia_wa:
      typeof body.instancia_wa === "string" ? body.instancia_wa : undefined,
  });
  return NextResponse.json({
    ok: true,
    config,
    proximo_ciclo_em: calcularProximoCicloMs(config),
    servidor_agora: Date.now(),
  });
}

async function _POST(req: Request) {
  if (cicloEmAndamento) {
    const cfgAtual = getConfigAutomacao();
    return NextResponse.json({
      ok: true,
      executado: false,
      motivo: "Ciclo ja em execucao.",
      config: cfgAtual,
      proximo_ciclo_em: calcularProximoCicloMs(cfgAtual),
      servidor_agora: Date.now(),
    });
  }
  cicloEmAndamento = true;
  try {
    const body = (await req.json().catch(() => ({}))) as { forcar?: boolean; pular_coleta?: boolean };
    const resultado = await executarCicloAutomacao(body.forcar !== false, Boolean(body.pular_coleta));
    const config = getConfigAutomacao();
    return NextResponse.json({
      ok: true,
      ...resultado,
      config,
      proximo_ciclo_em: calcularProximoCicloMs(config),
      servidor_agora: Date.now(),
    });
  } finally {
    cicloEmAndamento = false;
  }
}

export async function GET(...args: Parameters<typeof _GET>) {
  return comContextoUsuario(() => _GET(...args));
}

export async function PATCH(...args: Parameters<typeof _PATCH>) {
  return comContextoUsuario(() => _PATCH(...args));
}

export async function POST(...args: Parameters<typeof _POST>) {
  return comContextoUsuario(() => _POST(...args));
}
