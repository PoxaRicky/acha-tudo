import { NextResponse } from "next/server";
import { comContextoUsuario } from "@/lib/auth";
import { gerarId, getDb, type Oferta } from "@/lib/db";
import { getDbV4 } from "@/lib/db-v4";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  return comContextoUsuario(async () => {
    const { id } = await context.params;
    const db = getDb();
    const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id) as
      | Oferta
      | undefined;

    const destino = oferta?.url_afiliado || oferta?.url_original || "";
    if (!oferta || !/^https?:\/\//i.test(destino)) {
      return NextResponse.redirect(new URL("/vitrine", req.url));
    }

    const { searchParams } = new URL(req.url);
    let origem = (searchParams.get("origem") || "").trim().slice(0, 40);
    if (!origem) {
      const ref = req.headers.get("referer");
      if (ref) {
        try {
          origem = new URL(ref).hostname.slice(0, 40);
        } catch {
          origem = "direto";
        }
      } else {
        origem = "direto";
      }
    }

    db.prepare("UPDATE ofertas SET cliques = cliques + 1 WHERE id = ?").run(id);
    try {
      const dbV4 = getDbV4();
      dbV4
        .prepare(
          "INSERT INTO cliques_ofertas (id, oferta_id, loja, origem, criado_em) VALUES (?, ?, ?, ?, ?)"
        )
        .run(gerarId("clq"), id, oferta.loja || "outra", origem, new Date().toISOString());
    } catch {
      /* nao bloqueia o redirecionamento */
    }

    return NextResponse.redirect(destino, { status: 302 });
  });
}
