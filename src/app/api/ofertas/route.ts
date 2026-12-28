import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { criarOferta } from "@/lib/criar-oferta";
import { expirarOfertasAntigas, getDb, type Oferta } from "@/lib/db";

export async function GET(req: Request) {
  expirarOfertasAntigas();
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const loja = searchParams.get("loja");
  const busca = searchParams.get("q");

  let sql = `SELECT o.*, COALESCE(NULLIF(o.origem_label, ''), f.nome, '') AS origem_label FROM ofertas o LEFT JOIN fontes f ON f.id = o.fonte_id WHERE 1=1`;
  const params: (string | number)[] = [];

  if (status === "expiradas") {
    sql += " AND o.status = 'descartada'";
  } else if (status && status !== "todas") {
    sql += " AND o.status = ?";
    params.push(status);
  } else {
    sql += " AND o.status != 'descartada'";
  }
  sql += " AND o.exemplo = 0";
  if (loja && loja !== "todas") {
    sql += " AND o.loja = ?";
    params.push(loja);
  }
  if (busca && busca.trim()) {
    sql += " AND (LOWER(o.titulo) LIKE ? OR LOWER(o.cupom) LIKE ?)";
    const term = `%${busca.trim().toLowerCase()}%`;
    params.push(term, term);
  }

  sql += " ORDER BY o.criado_em DESC LIMIT 1000";
  const ofertas = db.prepare(sql).all(...params) as unknown as Oferta[];

  // Contagem real por status (mesma regra do menu lateral), sem exemplos
  const linhas = db
    .prepare("SELECT status, COUNT(*) as total FROM ofertas WHERE exemplo = 0 GROUP BY status")
    .all() as Array<{ status: string; total: number }>;
  const por = Object.fromEntries(linhas.map((l) => [l.status, Number(l.total)])) as Record<string, number>;
  const contagem = {
    nova: por.nova || 0,
    aprovada: por.aprovada || 0,
    enviada: por.enviada || 0,
    expiradas: por.descartada || 0,
    todas: (por.nova || 0) + (por.aprovada || 0) + (por.enviada || 0),
  };
  return NextResponse.json({ ofertas, contagem });
}

export async function POST(req: Request) {
  const body = await lerCorpo<{ texto?: string; marca_id?: string; aprovar?: boolean; forcar_duplicada?: boolean }>(req, "texto", "marca_id");
  if (!body.texto?.trim()) return NextResponse.json({ erro: "Cole um texto ou link de oferta." }, { status: 400 });
  const r = await criarOferta({ texto: body.texto, marcaId: body.marca_id, aprovada: Boolean(body.aprovar), forcar: Boolean(body.forcar_duplicada) });
  if (!("erro" in r)) return NextResponse.json(r, { status: 201 });
  if (r.erro === "repetida") return NextResponse.json({ erro: "Essa oferta já está no painel.", duplicada: true, parseada: r.parseada }, { status: 409 });
  return NextResponse.json({ erro: "Nenhuma marca encontrada." }, { status: 400 });
}

export async function DELETE(req: Request) {
  const db = getDb();
  const { searchParams } = new URL(req.url);
  if (searchParams.get("exemplos") === "1") {
    db.prepare("DELETE FROM ofertas WHERE exemplo = 1").run();
    return NextResponse.json({ ok: true, mensagem: "Ofertas de exemplo removidas." });
  }
  return NextResponse.json({ erro: "Parametro exemplos=1 obrigatorio." }, { status: 400 });
}
