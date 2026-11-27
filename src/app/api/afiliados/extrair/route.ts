import { NextResponse } from "next/server";
import { desencurtarUrl } from "@/lib/afiliado";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { url?: string };
    const raw = (body.url || "").trim();
    if (!raw) {
      return NextResponse.json({ ok: false, erro: "Informe uma URL." }, { status: 400 });
    }

    const normalizada = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const urlResolvida = await desencurtarUrl(normalizada);

    const u = new URL(urlResolvida);
    const p = u.searchParams;

    const mattWord = (p.get("matt_word") || "").trim();
    const mattTool = (p.get("matt_tool") || "").trim();
    if (mattWord || mattTool) {
      const valor = mattWord && mattTool ? `${mattWord}:${mattTool}` : mattWord || mattTool;
      return NextResponse.json({
        ok: true,
        campo: "mercadolivre_tag",
        valor,
        completo: Boolean(mattWord && mattTool),
        url_resolvida: urlResolvida,
        mensagem:
          mattWord && mattTool
            ? `Mercado Livre extraído: usuário ${mattWord} + ID ${mattTool}. Agora clique em Salvar!`
            : `Achei só o ${mattWord ? "matt_word" : "matt_tool"}. O ML precisa dos dois (matt_word e matt_tool) pra creditar a venda.`,
      });
    }

    const amzTag = (p.get("tag") || "").trim();
    if (amzTag) {
      return NextResponse.json({
        ok: true,
        campo: "amazon_tag",
        valor: amzTag,
        completo: true,
        url_resolvida: urlResolvida,
        mensagem: `Tag Amazon extraída: ${amzTag} — agora clique em Salvar!`,
      });
    }

    const utmShopee = (p.get("utm_source") || p.get("af_siteid") || "").trim();
    if (utmShopee && (/shopee/i.test(u.hostname) || /^an_\d+/i.test(utmShopee))) {
      const idNum = utmShopee.replace(/^an_/i, "").trim();
      return NextResponse.json({
        ok: true,
        campo: "shopee_id",
        valor: idNum,
        completo: true,
        url_resolvida: urlResolvida,
        mensagem: `ID Shopee extraído: ${idNum} — agora clique em Salvar!`,
      });
    }

    const awinId = (p.get("awinaffid") || p.get("awinmid") || "").trim();
    if (awinId && /awin/i.test(u.hostname)) {
      return NextResponse.json({
        ok: true,
        campo: "awin_id",
        valor: awinId,
        completo: true,
        url_resolvida: urlResolvida,
        mensagem: `Publisher ID Awin extraído: ${awinId} — agora clique em Salvar!`,
      });
    }

    const aliKey = (
      p.get("aff_short_key") ||
      u.pathname.match(/\/e\/(_[A-Za-z0-9]+)/)?.[1] ||
      ""
    ).trim();
    if (aliKey) {
      return NextResponse.json({
        ok: true,
        campo: "aliexpress_id",
        valor: aliKey,
        completo: true,
        url_resolvida: urlResolvida,
        mensagem: `Código AliExpress extraído: ${aliKey} — agora clique em Salvar!`,
      });
    }

    return NextResponse.json({
      ok: false,
      url_resolvida: urlResolvida,
      erro:
        urlResolvida === normalizada
          ? "Não foi possível expandir esse link encurtado. Abra ele no navegador e cole a URL longa final."
          : "Link expandido, mas não encontrei matt_tool=, tag=, utm_source=an_ ou awinaffid= na URL final.",
    });
  } catch {
    return NextResponse.json({ ok: false, erro: "URL inválida." }, { status: 400 });
  }
}
