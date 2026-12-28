import { NextResponse } from "next/server";
import { lerComunidade, lerVersaoNova } from "@/lib/comunidade";

export const dynamic = "force-dynamic";

/** Estrelas e versao nova, para a tela Atualizacoes. Com ?so=versao, so o que o aviso do painel precisa. */
export async function GET(req: Request) {
  return NextResponse.json(new URL(req.url).searchParams.get("so") === "versao" ? { nova: await lerVersaoNova() } : await lerComunidade());
}
