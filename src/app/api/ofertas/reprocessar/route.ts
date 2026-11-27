import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDb, type Marca, type Oferta } from "@/lib/db";
import { converterLinkAfiliado } from "@/lib/afiliado";
import { finalizarLinkAfiliado } from "@/lib/shopee-api";

export const dynamic = "force-dynamic";

async function _POST() {
  const db = getDb();
  const marca = db.prepare("SELECT * FROM marcas LIMIT 1").get() as Marca | undefined;
  if (!marca) {
    return NextResponse.json({ erro: "Marca não encontrada." }, { status: 404 });
  }

  const pendentes = db
    .prepare("SELECT * FROM ofertas WHERE status IN ('nova', 'aprovada')")
    .all() as unknown as Oferta[];

  let atualizadas = 0;
  for (const o of pendentes) {
    const base = o.url_original || o.url_afiliado;
    if (!base) continue;
    const conv = await finalizarLinkAfiliado(converterLinkAfiliado(base, marca), base);
    if (conv.urlAfiliado && (conv.urlAfiliado !== o.url_afiliado || conv.loja !== o.loja)) {
      db.prepare("UPDATE ofertas SET url_afiliado = ?, loja = ? WHERE id = ?").run(
        conv.urlAfiliado,
        conv.loja,
        o.id
      );
      atualizadas++;
    }
  }

  return NextResponse.json({ ok: true, total: pendentes.length, atualizadas });
}

export async function POST(...args: Parameters<typeof _POST>) {
  return comContextoUsuario(() => _POST(...args));
}
