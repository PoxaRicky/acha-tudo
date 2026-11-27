import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDb, getConfigOperacao } from "@/lib/db";

async function _GET() {
  const db = getDb();
  const limite10Min = new Date(Date.now() - 10 * 60_000).toISOString();
  try {
    db.prepare(
      "UPDATE ofertas SET status = 'descartada' WHERE status = 'aprovada' AND COALESCE(NULLIF(aprovada_em, ''), criado_em) <= ?"
    ).run(limite10Min);
  } catch {
    db.prepare("UPDATE ofertas SET status = 'descartada' WHERE status = 'aprovada' AND criado_em <= ?").run(limite10Min);
  }
  const envios = db
    .prepare(`
      SELECT e.*, o.titulo as oferta_titulo, o.loja as oferta_loja, o.preco as oferta_preco
      FROM envios e
      LEFT JOIN ofertas o ON o.id = e.oferta_id
      ORDER BY e.criado_em DESC
      LIMIT 100
    `)
    .all();

  const inicioHoje = new Date();
  inicioHoje.setHours(0, 0, 0, 0);
  const hoje = db
    .prepare(
      "SELECT COUNT(*) as total FROM envios WHERE status IN ('enviado', 'simulado') AND criado_em >= ?"
    )
    .get(inicioHoje.toISOString()) as { total: number };

  return NextResponse.json({
    envios,
    envios_hoje: hoje.total,
    config: getConfigOperacao(),
  });
}

export async function GET(...args: Parameters<typeof _GET>) {
  return comContextoUsuario(() => _GET(...args));
}
