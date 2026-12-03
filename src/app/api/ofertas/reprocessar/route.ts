import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDb, type Marca, type Oferta } from "@/lib/db";
import { converterLinkAfiliado } from "@/lib/afiliado";
import {
  mapearLojaPorDominio,
  RE_URL_INSTITUCIONAL,
  resolverLinkLojaReal,
  resolverProdutoNaLojaPorBusca,
} from "@/lib/coletor";
import { finalizarLinkAfiliado } from "@/lib/shopee-api";

export const dynamic = "force-dynamic";

async function _POST() {
  const db = getDb();
  const marca = db.prepare("SELECT * FROM marcas LIMIT 1").get() as Marca | undefined;
  if (!marca) {
    return NextResponse.json({ erro: "Marca não encontrada." }, { status: 404 });
  }

  const pendentes = db
    .prepare("SELECT * FROM ofertas WHERE status IN ('nova', 'aprovada')")
    .all() as unknown as (Oferta & { origem_label?: string; texto_original?: string })[];

  let atualizadas = 0;
  for (const o of pendentes) {
    let baseInicial = o.url_original || o.url_afiliado;
    if (!baseInicial) continue;

    // Se oferta da Shopee veio com /m/cupom, /search?keyword= ou s.shopee sem expandir, recupera do texto_original ou descarta!
    if (
      o.loja === "shopee" &&
      (/shopee\.com\.br\/(?:m\/|cupons\b|search\b)/i.test(baseInicial) ||
        /^https?:\/\/s\.shopee\.com\.br\//i.test(baseInicial))
    ) {
      const linksMsg = ((o.texto_original || "").match(/https?:\/\/[^\s<>()]+/gi) || [])
        .map((u) => u.replace(/[.,;!?]+$/, ""))
        .reverse();
      let achouProd = "";
      for (const cand of linksMsg) {
        const exp = await resolverLinkLojaReal(cand, "");
        if (
          exp &&
          /shopee\.com\.br/i.test(exp) &&
          !/shopee\.com\.br\/(?:m\/|cupons\b|search\b)/i.test(exp) &&
          !/^https?:\/\/s\.shopee\.com\.br\//i.test(exp)
        ) {
          achouProd = exp;
          break;
        }
      }
      if (achouProd) {
        baseInicial = achouProd;
      } else {
        db.prepare("UPDATE ofertas SET status = 'descartada' WHERE id = ?").run(o.id);
        atualizadas++;
        continue;
      }
    }

    // Se tinha pego link institucional de rodape ou ficou preso no Promobit/portal
    if (RE_URL_INSTITUCIONAL.test(baseInicial)) {
      if ((!o.preco || o.preco <= 0) && !o.cupom) {
        db.prepare("UPDATE ofertas SET status = 'descartada' WHERE id = ?").run(o.id);
        atualizadas++;
        continue;
      }
      const lojaInferida = mapearLojaPorDominio(o.origem_label || "", o.titulo);
      const recuperada = await resolverProdutoNaLojaPorBusca(o.titulo, lojaInferida, o.origem_label || "");
      if (recuperada) baseInicial = recuperada;
    }

    let base = await resolverLinkLojaReal(baseInicial);
    if (/promobit\.com\.br|canaltech\.com\.br|adrenaline\.com\.br|tudocelular\.com|tecnoblog\.net/i.test(base)) {
      if ((!o.preco || o.preco <= 0) && !o.cupom) {
        db.prepare("UPDATE ofertas SET status = 'descartada' WHERE id = ?").run(o.id);
        atualizadas++;
        continue;
      }
      const lojaInferida = mapearLojaPorDominio(o.origem_label || "", o.titulo);
      const porBusca = await resolverProdutoNaLojaPorBusca(o.titulo, lojaInferida, o.origem_label || "");
      if (porBusca) base = porBusca;
    }

    const conv = await finalizarLinkAfiliado(converterLinkAfiliado(base, marca), base);
    if (
      conv.urlAfiliado &&
      (base !== o.url_original || conv.urlAfiliado !== o.url_afiliado || conv.loja !== o.loja)
    ) {
      db.prepare("UPDATE ofertas SET url_original = ?, url_afiliado = ?, loja = ? WHERE id = ?").run(
        base,
        conv.urlAfiliado,
        conv.loja,
        o.id
      );
      atualizadas++;
    }
  }

  return NextResponse.json({ ok: true, total: pendentes.length, atualizadas });
}

export async function POST(...args: Parameters<typeof _POST>) {
  return comContextoUsuario(() => _POST(...args));
}
