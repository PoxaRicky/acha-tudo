import { NextResponse } from "next/server";
import { comContextoUsuario } from "@/lib/auth";
import { getDbV4 } from "@/lib/db-v4";

export async function GET() {
  return comContextoUsuario(async () => {
    const db = getDbV4();
    const seteDiasAtras = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();

    const totalCliques = (
      db.prepare("SELECT COALESCE(SUM(cliques), 0) as total FROM ofertas WHERE exemplo = 0").get() as {
        total: number;
      }
    ).total;

    const cliques7d = (
      db.prepare("SELECT COUNT(*) as total FROM cliques_ofertas WHERE criado_em >= ?").get(seteDiasAtras) as {
        total: number;
      }
    ).total;

    const porLoja = db
      .prepare(
        `SELECT loja, COUNT(*) as cliques
         FROM cliques_ofertas
         WHERE criado_em >= ?
         GROUP BY loja
         ORDER BY cliques DESC
         LIMIT 8`
      )
      .all(seteDiasAtras) as Array<{ loja: string; cliques: number }>;

    const porOrigem = db
      .prepare(
        `SELECT origem, COUNT(*) as cliques
         FROM cliques_ofertas
         WHERE criado_em >= ?
         GROUP BY origem
         ORDER BY cliques DESC
         LIMIT 8`
      )
      .all(seteDiasAtras) as Array<{ origem: string; cliques: number }>;

    const topOfertas = db
      .prepare(
        `SELECT id, titulo, loja, preco, cliques, criado_em
         FROM ofertas
         WHERE exemplo = 0 AND cliques > 0
         ORDER BY cliques DESC
         LIMIT 10`
      )
      .all() as Array<{
      id: string;
      titulo: string;
      loja: string;
      preco: number;
      cliques: number;
      criado_em: string;
    }>;

    return NextResponse.json({
      total_cliques: totalCliques,
      cliques_7d: cliques7d,
      por_loja: porLoja,
      por_origem: porOrigem,
      top_ofertas: topOfertas,
    });
  });
}
