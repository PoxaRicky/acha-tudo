import { NextResponse } from "next/server";
import { comContextoUsuario } from "@/lib/auth";
import { getDbV4, type GrupoConfig } from "@/lib/db-v4";

export const dynamic = "force-dynamic";

export async function GET() {
  return comContextoUsuario(async () => {
    const db = getDbV4();
    const grupos = db
      .prepare("SELECT * FROM grupos_config ORDER BY criado_em DESC")
      .all() as unknown as GrupoConfig[];
    return NextResponse.json({ grupos });
  });
}

export async function POST(req: Request) {
  return comContextoUsuario(async () => {
    const body = (await req.json().catch(() => ({}))) as {
      jid?: string;
      nome?: string;
      nicho?: string;
      palavras_nicho?: string;
      ativo?: boolean;
    };
    const jid = (body.jid || "").trim();
    if (!jid) {
      return NextResponse.json({ erro: "JID do grupo obrigatório." }, { status: 400 });
    }

    const db = getDbV4();
    const agora = new Date().toISOString();
    db.prepare(
      `INSERT INTO grupos_config (jid, nome, nicho, palavras_nicho, ativo, criado_em)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(jid) DO UPDATE SET
         nome = excluded.nome,
         nicho = excluded.nicho,
         palavras_nicho = excluded.palavras_nicho,
         ativo = excluded.ativo`
    ).run(
      jid,
      (body.nome || jid).trim().slice(0, 120),
      (body.nicho || "").trim().slice(0, 40),
      (body.palavras_nicho || "").trim().slice(0, 300),
      body.ativo === false ? 0 : 1,
      agora
    );

    const grupo = db
      .prepare("SELECT * FROM grupos_config WHERE jid = ?")
      .get(jid) as unknown as GrupoConfig;
    return NextResponse.json({ ok: true, grupo });
  });
}

export async function DELETE(req: Request) {
  return comContextoUsuario(async () => {
    const { searchParams } = new URL(req.url);
    const jid = (searchParams.get("jid") || "").trim();
    if (!jid) return NextResponse.json({ erro: "JID obrigatório." }, { status: 400 });
    const db = getDbV4();
    db.prepare("DELETE FROM grupos_config WHERE jid = ?").run(jid);
    return NextResponse.json({ ok: true });
  });
}
