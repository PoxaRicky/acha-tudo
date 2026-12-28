import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { estaInstalado, usuarioAtual } from "@/lib/auth";
import { gravarComeco, lerComeco } from "@/lib/comeco";
import { NOVIDADE_ATUAL } from "@/lib/novidades";
import { termosAceitos } from "@/lib/termos";

export const dynamic = "force-dynamic";

/** "seguiu" vale antes de existir conta. "visto" fecha o quadro de versao nova. */
export async function POST(req: Request) {
  const { acao } = await lerCorpo<{ acao?: string }>(req, "acao");
  if (estaInstalado() && !(await usuarioAtual())) return NextResponse.json({ erro: "Faça login no painel." }, { status: 401 });
  if (acao === "seguiu") {
    gravarComeco({ seguiuEm: new Date().toISOString() });
    return NextResponse.json({ ok: true });
  }
  if (acao === "visto" && estaInstalado()) {
    if (!lerComeco().seguiuEm) return NextResponse.json({ erro: "Falta seguir no X." }, { status: 400 });
    if (!termosAceitos()) return NextResponse.json({ erro: "Falta aceitar os termos." }, { status: 400 });
    gravarComeco({ versao: NOVIDADE_ATUAL });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
}
