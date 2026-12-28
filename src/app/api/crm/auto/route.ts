import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { gerarId, type Oferta } from "@/lib/db";
import { getDbV3, type CrmContato } from "@/lib/db-v3";
import { extrairDesejo, ofertasDosPedidos, pediuParaParar } from "@/lib/busca";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await lerCorpo<{
    telefone?: string;
    nome?: string;
    texto?: string;
  }>(req, "telefone", "nome", "texto");

  const telefone = (body.telefone || "").replace(/\D/g, "");
  const texto = (body.texto || "").trim();
  if (!telefone || !texto) {
    return NextResponse.json({ ignorado: true, motivo: "Sem telefone ou texto" }, { status: 400 });
  }

  const db = getDbV3();
  if (pediuParaParar(texto)) {
    const { changes } = db.prepare("UPDATE crm_contatos SET status = 'parou' WHERE telefone = ? AND status IN ('ativo', 'avisado')").run(telefone);
    return NextResponse.json({ ok: true, parou: Number(changes) > 0 });
  }
  const desejo = extrairDesejo(texto);
  if (!desejo) {
    return NextResponse.json({ ignorado: true, motivo: "Mensagem nao e pedido de alerta" });
  }

  const agora = new Date().toISOString();
  const nome = (body.nome || "").trim() || `Lead ${telefone.slice(-4)}`;

  const existente = db
    .prepare("SELECT id FROM crm_contatos WHERE telefone = ? LIMIT 1")
    .get(telefone) as { id: string } | undefined;

  let contatoId: string;
  if (existente) {
    contatoId = existente.id;
    db.prepare(`
      UPDATE crm_contatos
      SET desejo_produto = ?, desejo_preco_max = ?, status = 'ativo', notas = ?
      WHERE id = ?
    `).run(desejo.produto, desejo.precoMax, `Capturado via WhatsApp: "${texto.slice(0, 120)}"`, contatoId);
  } else {
    contatoId = gerarId("crm");
    db.prepare(`
      INSERT INTO crm_contatos (id, nome, telefone, tags, desejo_produto, desejo_preco_max, status, notas, criado_em)
      VALUES (?, ?, ?, 'whatsapp, auto', ?, ?, 'ativo', ?, ?)
    `).run(
      contatoId,
      nome,
      telefone,
      desejo.produto,
      desejo.precoMax,
      `Capturado via WhatsApp: "${texto.slice(0, 120)}"`,
      agora
    );
  }

  const contato = db.prepare("SELECT * FROM crm_contatos WHERE id = ?").get(contatoId) as unknown as CrmContato;
  const ofertas = db.prepare("SELECT * FROM ofertas WHERE exemplo = 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 200").all() as unknown as Oferta[];
  const match = ofertasDosPedidos([contato], ofertas).get(contatoId)?.[0];

  return NextResponse.json({
    ok: true,
    contato_id: contatoId,
    desejo,
    match_imediato: match
      ? { id: match.id, titulo: match.titulo, preco_atual: match.preco, url_afiliado: match.url_afiliado }
      : null,
  }, { status: 201 });
}
