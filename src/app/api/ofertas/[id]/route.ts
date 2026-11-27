import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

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
    cupom?: string;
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
    db.prepare("UPDATE ofertas SET titulo = ? WHERE id = ?").run(body.titulo, id);
  }
  if (typeof body.preco === "number") {
    db.prepare("UPDATE ofertas SET preco = ? WHERE id = ?").run(body.preco, id);
  }
  if (typeof body.cupom === "string") {
    db.prepare("UPDATE ofertas SET cupom = ? WHERE id = ?").run(body.cupom, id);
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
