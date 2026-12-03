import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import fs from "node:fs";
import path from "node:path";

async function _PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  const body = (await req.json()) as {
    status?: string;
    titulo?: string;
    preco?: number;
    preco_antigo?: number | null;
    desconto_pct?: number | null;
    cupom?: string;
    imagem_url?: string;
    url_original?: string;
    url_afiliado?: string;
    loja?: string;
  };

  const existente = db.prepare("SELECT id FROM ofertas WHERE id = ?").get(id);
  if (!existente) {
    return NextResponse.json({ erro: "Oferta nao encontrada." }, { status: 404 });
  }

  if (body.status) {
    if (body.status === "aprovada") {
      db.prepare("UPDATE ofertas SET status = ?, aprovada_em = ? WHERE id = ?").run(
        body.status,
        new Date().toISOString(),
        id
      );
    } else {
      db.prepare("UPDATE ofertas SET status = ? WHERE id = ?").run(body.status, id);
    }
  }
  if (typeof body.titulo === "string") {
    db.prepare("UPDATE ofertas SET titulo = ? WHERE id = ?").run(body.titulo.trim(), id);
  }
  if (typeof body.preco === "number" && Number.isFinite(body.preco)) {
    db.prepare("UPDATE ofertas SET preco = ? WHERE id = ?").run(body.preco, id);
  }
  if (body.preco_antigo !== undefined) {
    db.prepare("UPDATE ofertas SET preco_antigo = ? WHERE id = ?").run(body.preco_antigo, id);
  }
  if (body.desconto_pct !== undefined) {
    db.prepare("UPDATE ofertas SET desconto_pct = ? WHERE id = ?").run(body.desconto_pct, id);
  }
  if (typeof body.cupom === "string") {
    db.prepare("UPDATE ofertas SET cupom = ? WHERE id = ?").run(body.cupom.trim().toUpperCase(), id);
  }
  if (typeof body.url_original === "string") {
    db.prepare("UPDATE ofertas SET url_original = ? WHERE id = ?").run(body.url_original.trim(), id);
  }
  if (typeof body.url_afiliado === "string") {
    db.prepare("UPDATE ofertas SET url_afiliado = ? WHERE id = ?").run(body.url_afiliado.trim(), id);
  }
  if (typeof body.loja === "string" && body.loja.trim()) {
    db.prepare("UPDATE ofertas SET loja = ? WHERE id = ?").run(body.loja.trim(), id);
  }
  if (typeof body.imagem_url === "string") {
    let imgFinal = body.imagem_url.trim();
    const mB64 = imgFinal.match(/^data:image\/([\w+-]+);base64,([\s\S]+)$/);
    if (mB64) {
      const ext = mB64[1].includes("png") ? "png" : mB64[1].includes("webp") ? "webp" : "jpg";
      const midiaDir = path.join(process.cwd(), "dados", "midia");
      fs.mkdirSync(midiaDir, { recursive: true });
      const nomeArq = `ed_${id.replace(/[^a-zA-Z0-9_-]/g, "")}_${Date.now().toString(36)}.${ext}`;
      fs.writeFileSync(path.join(midiaDir, nomeArq), Buffer.from(mB64[2], "base64"));
      imgFinal = `/api/midia/${nomeArq}`;
    }
    db.prepare("UPDATE ofertas SET imagem_url = ? WHERE id = ?").run(imgFinal, id);
  }

  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id);
  return NextResponse.json({ oferta });
}

async function _DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  db.prepare("UPDATE ofertas SET status = 'descartada' WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}

export async function PATCH(...args: Parameters<typeof _PATCH>) {
  return comContextoUsuario(() => _PATCH(...args));
}

export async function DELETE(...args: Parameters<typeof _DELETE>) {
  return comContextoUsuario(() => _DELETE(...args));
}
