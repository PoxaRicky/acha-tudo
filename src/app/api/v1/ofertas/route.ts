import { NextResponse } from "next/server";
import { alcanca, entrarNaApi } from "@/lib/api-tokens";
import { lerCorpo } from "@/lib/corpo";
import { criarOferta } from "@/lib/criar-oferta";
import { getDbV4 } from "@/lib/db-v4";
import { dispararOferta } from "@/lib/disparador";
import { oQueEstaSeguro } from "@/lib/pausas";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const acesso = entrarNaApi(req, "ler");
  if (acesso instanceof Response) return acesso;
  const db = getDbV4();
  const ofertas = db.prepare("SELECT * FROM ofertas ORDER BY criado_em DESC LIMIT 50").all();
  return NextResponse.json({ ofertas });
}

export async function POST(req: Request) {
  const acesso = entrarNaApi(req, "fila");
  if (acesso instanceof Response) return acesso;
  const body = await lerCorpo<{
    texto?: string;
    marca_id?: string;
    disparar?: boolean;
    origem_label?: string;
    imagem_url?: string;
    criado_em?: string;
  }>(req, "texto", "marca_id", "origem_label", "imagem_url", "criado_em");
  if (!body.texto?.trim()) return NextResponse.json({ erro: "Campo texto obrigatorio." }, { status: 400 });
  if (body.disparar && !alcanca(acesso.nivel, "enviar")) return NextResponse.json({ erro: "Essa chave não pode enviar." }, { status: 403 });

  const r = await criarOferta({
    texto: body.texto,
    marcaId: body.marca_id,
    fonteId: "api_v1",
    origem: (body.origem_label || "").trim() || "API / Extensao",
    imagem: body.imagem_url,
    criadoEm: body.criado_em,
    aprovada: Boolean(body.disparar),
  });
  if ("erro" in r) {
    if (r.erro === "repetida") return NextResponse.json({ duplicada: true, parseada: r.parseada }, { status: 409 });
    return NextResponse.json({ erro: "Marca nao encontrada." }, { status: 404 });
  }
  const seguro = acesso.deFora ? oQueEstaSeguro() : null;
  const preso = seguro && (seguro.tudo || seguro.canais.has("whatsapp") || seguro.lojas.includes(r.oferta.loja));
  const disparo = !body.disparar ? null : preso ? { ok: false, status: "bloqueado", detalhe: "Os envios estão segurados no painel." } : await dispararOferta(r.oferta.id);
  return NextResponse.json({ oferta: getDbV4().prepare("SELECT * FROM ofertas WHERE id = ?").get(r.oferta.id), disparo }, { status: 201 });
}
