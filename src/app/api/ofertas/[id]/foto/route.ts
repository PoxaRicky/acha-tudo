import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { extrairMetadadosUrl } from "@/lib/scraper-og";

export const dynamic = "force-dynamic";

async function _POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  const row = db
    .prepare("SELECT id, url_original, url_afiliado FROM ofertas WHERE id = ?")
    .get(id) as { id: string; url_original?: string; url_afiliado?: string } | undefined;

  if (!row) {
    return NextResponse.json({ erro: "Oferta não encontrada." }, { status: 404 });
  }

  const alvo = row.url_original || row.url_afiliado || "";
  if (!alvo) {
    return NextResponse.json({ erro: "Oferta sem URL para buscar foto." }, { status: 400 });
  }

  const meta = await extrairMetadadosUrl(alvo);
  if (!meta.imagemUrl) {
    return NextResponse.json({ erro: "Não foi possível obter a foto na loja agora." }, { status: 422 });
  }

  db.prepare("UPDATE ofertas SET imagem_url = ? WHERE id = ?").run(meta.imagemUrl, id);
  return NextResponse.json({ ok: true, imagem_url: meta.imagemUrl });
}

export async function POST(...args: Parameters<typeof _POST>) {
  return comContextoUsuario(() => _POST(...args));
}
