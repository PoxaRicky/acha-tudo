import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { criarTokenApi, listarTokensApi, revogarTokenApi } from "@/lib/api-tokens";

export const dynamic = "force-dynamic";

async function _GET() {
  return NextResponse.json({ tokens: listarTokensApi() });
}

async function _POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    nome?: string;
    escopos?: string;
  };
  const nome = (body.nome || "").trim() || "OpenBot / IA";
  const escopos = (body.escopos || "ofertas,cupons,disparar,grupos").trim();
  const criado = criarTokenApi(nome, escopos);
  return NextResponse.json({ ok: true, token: criado }, { status: 201 });
}

async function _DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = (searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ erro: "Informe o id do token." }, { status: 400 });
  }
  const ok = revogarTokenApi(id);
  return NextResponse.json({ ok });
}

export async function GET(...args: Parameters<typeof _GET>) {
  return comContextoUsuario(() => _GET(...args));
}

export async function POST(...args: Parameters<typeof _POST>) {
  return comContextoUsuario(() => _POST(...args));
}

export async function DELETE(...args: Parameters<typeof _DELETE>) {
  return comContextoUsuario(() => _DELETE(...args));
}
