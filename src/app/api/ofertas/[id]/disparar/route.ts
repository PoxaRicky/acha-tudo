import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { dispararOferta, dispararOfertaEmGrupos } from "@/lib/disparador";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await lerCorpo<{
    ignorar_travas?: boolean;
    destinos?: string[];
    instancia?: string;
    mensagem_custom?: string;
  }>(req, "instancia", "mensagem_custom");

  // Disparo direto para destinos escolhidos: a pessoa decidiu na hora, entao nao passa pelas travas.
  const destinos = Array.isArray(body.destinos) ? body.destinos.map(String).filter((d) => d.trim()) : [];
  if (destinos.length) {
    const r = await dispararOfertaEmGrupos(id, destinos, {
      instancia: body.instancia,
      mensagemCustom: body.mensagem_custom,
      ignorarTravas: true,
    });
    if (!r) {
      return NextResponse.json({ ok: false, erro: "Oferta nao encontrada." }, { status: 404 });
    }
    return NextResponse.json(r);
  }

  const resultado = await dispararOferta(id, Boolean(body.ignorar_travas));
  if (!resultado) return NextResponse.json({ ok: false, erro: "Oferta nao encontrada." }, { status: 404 });
  return NextResponse.json(resultado, { status: resultado.ok ? 200 : 422 });
}
