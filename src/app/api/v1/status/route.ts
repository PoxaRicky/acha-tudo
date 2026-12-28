import { NextResponse } from "next/server";
import { entrarNaApi } from "@/lib/api-tokens";
import { getDb } from "@/lib/db";
import { lerBuscaMin } from "@/lib/db-v4";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

export async function GET(req: Request) {
  const acesso = entrarNaApi(req, "ler");
  if (acesso instanceof Response) return acesso;

  const db = getDb();
  const totalOfertas = (db.prepare("SELECT COUNT(*) as total FROM ofertas").get() as { total: number }).total;
  const pendentes = (
    db.prepare("SELECT COUNT(*) as total FROM ofertas WHERE status IN ('nova', 'aprovada')").get() as {
      total: number;
    }
  ).total;

  let whatsapp: Record<string, unknown> = { online: false, instancias: [] };
  try {
    const r = await fetch(`${WA_URL}/status`, { cache: "no-store", signal: AbortSignal.timeout(20_000), headers: cabecalhosWhatsapp() });
    if (r.ok) whatsapp = { online: true, ...(await r.json()) };
  } catch {
    /* offline */
  }

  return NextResponse.json({
    ok: true,
    token_origem: acesso.origem,
    ofertas_total: totalOfertas,
    ofertas_pendentes: pendentes,
    busca_minutos: lerBuscaMin(),
    whatsapp,
  });
}
