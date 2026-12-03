import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { expirarOfertasAntigas, gerarId, type Marca, type Oferta } from "@/lib/db";
import { getDbV4 } from "@/lib/db-v4";
import { parsearTextoOferta } from "@/lib/parser";
import { jaExisteRecente } from "@/lib/coletor";
import { registrarCupomAutomatico } from "@/lib/scraper-og";
import { registrarPrecoHistorico } from "@/lib/db-v3";
import { credenciaisShopee } from "@/lib/shopee-api";

function ehOfertaAfiliada(
  o: { loja?: string; url_afiliado?: string },
  marca: Marca | undefined,
  shopeeApi: boolean
): boolean {
  const url = (o.url_afiliado || "").toLowerCase();
  const l = (o.loja || "").toLowerCase();
  if (!url) return false;
  if (/\/w\/wholesale-|amazon\.com\.br\/s\?k=/i.test(url)) {
    return l === "amazon" && Boolean(marca?.amazon_tag?.trim()) && url.includes("tag=");
  }
  if (l === "amazon") return /amazon\./.test(url) && Boolean(marca?.amazon_tag?.trim());
  if (l === "mercadolivre") return /mercadoli(vre|bre)\.com/.test(url) && Boolean(marca?.mercadolivre_tag?.trim());
  if (l === "shopee") {
    if (/shopee\.com\.br\/(?:m\/|cupons\b|search\b)/i.test(url) || /^https?:\/\/s\.shopee\.com\.br\//i.test(url)) {
      return false;
    }
    return /(shopee\.com\.br|s\.shopee\.com\.br)/.test(url) && (Boolean(marca?.shopee_id?.trim()) || shopeeApi);
  }
  if (l === "aliexpress")
    return /(aliexpress\.com|s\.click\.aliexpress\.com)/.test(url) && Boolean(marca?.aliexpress_id?.trim());
  if (l === "awin")
    return (
      /(awin1\.com|magazineluiza\.com\.br|magalu\.com|kabum\.com\.br|nike\.com\.br|netshoes\.com\.br)/.test(url) &&
      Boolean(marca?.awin_id?.trim())
    );
  return false;
}

async function _GET(req: Request) {
  expirarOfertasAntigas();
  const db = getDbV4();
  const marca = db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as Marca | undefined;
  const shopeeApi = Boolean(credenciaisShopee());
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const loja = searchParams.get("loja");
  const busca = searchParams.get("q");

  let sql = `SELECT id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
    cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
    cliques, exemplo, origem_label, criado_em, captada_em, enviada_em FROM ofertas WHERE 1=1`;
  const params: (string | number)[] = [];

  if (status === "expiradas") {
    sql += " AND status = 'descartada'";
  } else if (status && status !== "todas") {
    sql += " AND status = ?";
    params.push(status);
  } else {
    sql += " AND status != 'descartada'";
  }
  sql += " AND exemplo = 0";
  if (loja && loja !== "todas") {
    sql += " AND loja = ?";
    params.push(loja);
  }
  if (busca && busca.trim()) {
    sql += " AND (LOWER(titulo) LIKE ? OR LOWER(cupom) LIKE ?)";
    const term = `%${busca.trim().toLowerCase()}%`;
    params.push(term, term);
  }

  sql += " ORDER BY COALESCE(NULLIF(captada_em, ''), criado_em) DESC, criado_em DESC LIMIT 150";
  const brutas = db.prepare(sql).all(...params) as unknown as Array<
    Oferta & { captada_em?: string; aprovada_em?: string }
  >;

  // Prioridade global: 1o ofertas afiliadas, 2o mais novas (captada_em / criado_em DESC)
  const ofertas = brutas
    .map((o) => ({
      ...o,
      afiliada: ehOfertaAfiliada(o, marca, shopeeApi),
    }))
    .sort((a, b) => {
      const afDiff = Number(b.afiliada) - Number(a.afiliada);
      if (afDiff !== 0) return afDiff;
      const tA = Date.parse(a.captada_em || a.criado_em || "") || 0;
      const tB = Date.parse(b.captada_em || b.criado_em || "") || 0;
      return tB - tA;
    });

  // Contagem real por status (mesma regra do menu lateral), sem exemplos
  const linhas = db
    .prepare("SELECT status, COUNT(*) as total FROM ofertas WHERE exemplo = 0 GROUP BY status")
    .all() as Array<{ status: string; total: number }>;
  const por = Object.fromEntries(linhas.map((l) => [l.status, Number(l.total)])) as Record<string, number>;
  const contagem = {
    nova: por.nova || 0,
    aprovada: por.aprovada || 0,
    enviada: por.enviada || 0,
    expiradas: por.descartada || 0,
    todas: (por.nova || 0) + (por.aprovada || 0) + (por.enviada || 0),
  };
  return NextResponse.json({ ofertas, contagem });
}

async function _POST(req: Request) {
  const db = getDbV4();
  const body = (await req.json()) as {
    texto?: string;
    marca_id?: string;
    aprovar?: boolean;
    forcar_duplicada?: boolean;
  };

  if (!body.texto || !body.texto.trim()) {
    return NextResponse.json({ erro: "Cole um texto ou link de oferta." }, { status: 400 });
  }

  const marca = (
    body.marca_id
      ? db.prepare("SELECT * FROM marcas WHERE id = ?").get(body.marca_id)
      : db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get()
  ) as Marca | undefined;

  if (!marca) {
    return NextResponse.json({ erro: "Nenhuma marca encontrada." }, { status: 400 });
  }

  const parseada = await parsearTextoOferta(body.texto, marca);

  if (!body.forcar_duplicada && jaExisteRecente(parseada.hash_dedup)) {
    return NextResponse.json(
      {
        erro: "Oferta repetida bloqueada pela deduplicacao.",
        duplicada: true,
        parseada,
      },
      { status: 409 }
    );
  }

  const id = gerarId("ofr");
  const agora = new Date().toISOString();
  const statusInicial = body.aprovar ? "aprovada" : "nova";
  const aprovadaEm = statusInicial === "aprovada" ? agora : "";

  db.prepare(`
    INSERT INTO ofertas (
      id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
      cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
      cliques, exemplo, texto_original, criado_em, captada_em, aprovada_em, enviada_em
    ) VALUES (?, ?, 'fnt_manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, NULL)
  `).run(
    id,
    marca.id,
    parseada.titulo,
    parseada.loja,
    parseada.preco,
    parseada.preco_antigo,
    parseada.desconto_pct,
    parseada.cupom,
    parseada.url_original,
    parseada.url_afiliado,
    parseada.imagem_url,
    parseada.hash_dedup,
    statusInicial,
    body.texto.trim(),
    agora,
    agora,
    aprovadaEm
  );

  if (parseada.cupom) registrarCupomAutomatico(parseada.cupom, parseada.loja, parseada.titulo);
  registrarPrecoHistorico(parseada.hash_dedup, parseada.preco);
  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id);
  return NextResponse.json({ oferta, parseada }, { status: 201 });
}

async function _DELETE(req: Request) {
  const db = getDbV4();
  const { searchParams } = new URL(req.url);
  if (searchParams.get("exemplos") === "1") {
    db.prepare("DELETE FROM ofertas WHERE exemplo = 1").run();
    return NextResponse.json({ ok: true, mensagem: "Ofertas de exemplo removidas." });
  }
  return NextResponse.json({ erro: "Parametro exemplos=1 obrigatorio." }, { status: 400 });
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
