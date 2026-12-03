import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

async function _POST(req: Request) {
  const db = getDb();
  const body = (await req.json().catch(() => ({}))) as { ids?: string[]; tudo?: boolean };

  if (Array.isArray(body.ids) && body.ids.length > 0) {
    const stmt = db.prepare("UPDATE ofertas SET status = 'descartada' WHERE id = ?");
    db.exec("BEGIN");
    try {
      for (const id of body.ids) {
        if (typeof id === "string" && id.trim()) stmt.run(id.trim());
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    return NextResponse.json({ ok: true, total: body.ids.length });
  }

  if (body.tudo) {
    const res = db
      .prepare("UPDATE ofertas SET status = 'descartada' WHERE status IN ('nova', 'aprovada', 'enviada')")
      .run();
    return NextResponse.json({ ok: true, total: Number(res.changes || 0) });
  }

  return NextResponse.json({ ok: true, total: 0 });
}

export async function POST(...args: Parameters<typeof _POST>) {
  return comContextoUsuario(() => _POST(...args));
}
