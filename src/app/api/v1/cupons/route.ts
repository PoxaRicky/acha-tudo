import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { entrarNaApi } from "@/lib/api-tokens";
import { getDbV3 } from "@/lib/db-v3";
import { registrarCupomAutomatico } from "@/lib/scraper-og";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const acesso = entrarNaApi(req, "ler");
  if (acesso instanceof Response) return acesso;
  const db = getDbV3();
  const cupons = db
    .prepare("SELECT * FROM cupons ORDER BY criado_em DESC LIMIT 50")
    .all();
  return NextResponse.json({ cupons });
}

export async function POST(req: Request) {
  const acesso = entrarNaApi(req, "fila");
  if (acesso instanceof Response) return acesso;
  const body = await lerCorpo<{
    codigo?: string;
    loja?: string;
    descricao?: string;
  }>(req, "codigo", "loja", "descricao");
  if (!body.codigo?.trim()) {
    return NextResponse.json({ erro: "Campo codigo obrigatorio." }, { status: 400 });
  }
  registrarCupomAutomatico(
    body.codigo.trim().toUpperCase(),
    (body.loja || "outra").trim(),
    (body.descricao || "").trim()
  );
  return NextResponse.json({ ok: true, codigo: body.codigo.trim().toUpperCase() }, { status: 201 });
}
