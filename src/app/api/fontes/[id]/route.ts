import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

async function _PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  const body = (await req.json()) as { ativa?: boolean; url?: string; nome?: string };

  if (typeof body.ativa === "boolean") {
    db.prepare("UPDATE fontes SET ativa = ? WHERE id = ?").run(body.ativa ? 1 : 0, id);
  }
  if (typeof body.url === "string") {
    db.prepare("UPDATE fontes SET url = ? WHERE id = ?").run(body.url.trim(), id);
  }
  if (typeof body.nome === "string") {
    db.prepare("UPDATE fontes SET nome = ? WHERE id = ?").run(body.nome.trim(), id);
  }

  const fonte = db.prepare("SELECT * FROM fontes WHERE id = ?").get(id);
  return NextResponse.json({ fonte });
}

async function _DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  db.prepare("DELETE FROM fontes WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}

export async function PATCH(...args: Parameters<typeof _PATCH>) {
  return comContextoUsuario(() => _PATCH(...args));
}

export async function DELETE(...args: Parameters<typeof _DELETE>) {
  return comContextoUsuario(() => _DELETE(...args));
}
