import { NextResponse } from "next/server";
import { gravarChave, lerChave } from "@/lib/db";

export const dynamic = "force-dynamic";

const LOJAS_VALIDAS = ["mercadolivre", "amazon", "shopee", "aliexpress", "awin"] as const;

export async function GET() {
  const pausadas = LOJAS_VALIDAS.filter((l) => lerChave(`afiliado_pausado_${l}`) === "1");
  return NextResponse.json({ pausadas });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { loja?: string; pausada?: boolean };
  const loja = String(body.loja || "").trim().toLowerCase();
  if (!LOJAS_VALIDAS.includes(loja as (typeof LOJAS_VALIDAS)[number])) {
    return NextResponse.json({ erro: "Loja inválida." }, { status: 400 });
  }
  const pausada = Boolean(body.pausada);
  gravarChave(`afiliado_pausado_${loja}`, pausada ? "1" : "0");
  const pausadas = LOJAS_VALIDAS.filter((l) => lerChave(`afiliado_pausado_${l}`) === "1");
  return NextResponse.json({ ok: true, loja, pausada, pausadas });
}
