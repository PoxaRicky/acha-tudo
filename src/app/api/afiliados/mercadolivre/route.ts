import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { abrirLoginMercadoLivre, lerEstadoMercadoLivre } from "@/lib/mercado-livre";

export const dynamic = "force-dynamic";

/** Situacao do Chrome do Mercado Livre usado para ler a foto dos produtos. */
export async function GET() {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  return NextResponse.json(lerEstadoMercadoLivre());
}

/** Abre o Chrome do pega no Mercado Livre para fazer login. */
export async function POST() {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  try {
    const acesso = await abrirLoginMercadoLivre();
    return NextResponse.json({ ok: true, acesso });
  } catch {
    return NextResponse.json(
      { erro: "Não achei o Google Chrome nem o Microsoft Edge no computador que roda o pega-oferta." },
      { status: 502 }
    );
  }
}
