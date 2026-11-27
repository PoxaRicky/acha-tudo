import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getConfigOperacao, salvarConfigOperacao, type ConfigOperacao } from "@/lib/db";

async function _GET() {
  return NextResponse.json({ config: getConfigOperacao() });
}

async function _PATCH(req: Request) {
  const body = (await req.json()) as Partial<ConfigOperacao>;
  const config = salvarConfigOperacao(body);
  return NextResponse.json({ config });
}

export async function GET(...args: Parameters<typeof _GET>) {
  return comContextoUsuario(() => _GET(...args));
}

export async function PATCH(...args: Parameters<typeof _PATCH>) {
  return comContextoUsuario(() => _PATCH(...args));
}
