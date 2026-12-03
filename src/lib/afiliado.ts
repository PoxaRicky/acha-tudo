import crypto from "node:crypto";
import dns from "node:dns";
import type { Marca } from "./db";

try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  /* ignora se indisponivel */
}

export type LojaDetectada =
  | "amazon"
  | "mercadolivre"
  | "shopee"
  | "aliexpress"
  | "awin"
  | "outra";

export const NOMES_LOJAS: Record<LojaDetectada, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  awin: "Awin",
  outra: "Loja",
};

const DOMINIOS_ENCURTADORES = [
  "amzn.to",
  "a.co",
  "link.amazon",
  "amzlinks.in",
  "shope.ee",
  "s.shopee.com.br",
  "mercadolivre.com/sec",
  "mercadolivre.com.br/social/",
  "mercadolivre.com/social/",
  "meli.la",
  "s.click.aliexpress.com",
  "bit.ly",
  "tinyurl.com",
  "tidd.ly",
  "gatry.com",
  "canalte.ch",
  "tecno.click",
  "click.linksynergy.com",
];

export function desembrulharParametroDestino(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    // Mercado Livre bot-verification redirect (?go=https://www.mercadolivre.com.br/p/MLB...)
    if (
      (host.includes("mercadolivre.com") || host.includes("mercadolibre.com")) &&
      (u.pathname.includes("/gz/account-verification") || u.pathname.includes("/lgz/login"))
    ) {
      const go = u.searchParams.get("go");
      if (go && /^https?:\/\//i.test(go)) return go;
    }
    // LinkSynergy / Rakuten deeplink (?murl=https://...)
    if (host.includes("linksynergy.com")) {
      const murl = u.searchParams.get("murl");
      if (murl && /^https?:\/\//i.test(murl)) return murl;
    }
    // Awin cread.php envolvendo Amazon/ML/Shopee/AliExpress (?ued=https://...)
    if (host.includes("awin1.com")) {
      const ued = u.searchParams.get("ued") || u.searchParams.get("p");
      if (
        ued &&
        /^https?:\/\//i.test(ued) &&
        /(?:amazon\.|mercadoli(?:vre|bre)\.|shopee\.|aliexpress\.)/i.test(ued)
      ) {
        return ued;
      }
    }
  } catch {
    /* mantem original */
  }
  return urlStr;
}

/** Detecta a loja pelo DOMINIO do link (nao por pedaco de texto: "loja.com" nao e "a.co"). */
export function detectarLoja(urlStr: string): LojaDetectada {
  const desempacotada = desembrulharParametroDestino(urlStr.trim());
  let host = "";
  try {
    host = new URL(/^https?:\/\//i.test(desempacotada) ? desempacotada : `https://${desempacotada}`).hostname.toLowerCase();
  } catch {
    return "outra";
  }
  const eh = (...dominios: string[]) => dominios.some((d) => host === d || host.endsWith(`.${d}`));
  if (eh("amazon.com.br", "amazon.com", "amzn.to", "amzn.com", "a.co", "link.amazon", "amzlinks.in")) return "amazon";
  if (eh("mercadolivre.com.br", "mercadolivre.com", "mercadolibre.com", "meli.la")) return "mercadolivre";
  if (eh("shopee.com.br", "shopee.com", "shope.ee")) return "shopee";
  if (eh("aliexpress.com", "aliexpress.us")) return "aliexpress";
  if (
    eh(
      "awin1.com",
      "tidd.ly",
      "magazineluiza.com.br",
      "magalu.com",
      "magalu.com.br",
      "kabum.com.br",
      "nike.com.br",
      "netshoes.com.br"
    )
  ) {
    return "awin";
  }
  return "outra";
}

const cacheImagemResolvida = new Map<string, string>();

export function obterImagemCacheadaUrl(urlStr: string): string {
  return cacheImagemResolvida.get(urlStr) || "";
}

export async function desencurtarUrl(urlInicial: string): Promise<string> {
  const comProto = /^https?:\/\//i.test(urlInicial.trim())
    ? urlInicial.trim()
    : `https://${urlInicial.trim()}`;
  const limpa = desembrulharParametroDestino(comProto);
  if (!/^https?:\/\//i.test(limpa)) return limpa;

  const ehEncurtador = (u: string) =>
    DOMINIOS_ENCURTADORES.some((d) => u.toLowerCase().includes(d)) ||
    (detectarLoja(u) === "outra" && !/promobit\.com\.br/i.test(u));

  if (!ehEncurtador(limpa)) return limpa;

  let atual = limpa;
  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
  };

  for (let hop = 0; hop < 5; hop++) {
    atual = desembrulharParametroDestino(atual);
    if (hop > 0 && !ehEncurtador(atual)) {
      break;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(atual, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers,
      });
      clearTimeout(timer);

      const loc = res.headers.get("location");
      if (loc && res.status >= 300 && res.status < 400) {
        atual = desembrulharParametroDestino(new URL(loc, atual).toString());
        continue;
      }

      if (res.ok) {
        const html = await res.text().catch(() => "");
        // Pagina /social/ do Mercado Livre (listas/perfis de terceiros): extrai a URL real do produto MLB + cacheia a foto HD
        if (/mercadoli(?:vre|bre)\.com(?:\.br)?\/social\//i.test(atual)) {
          const ogImgMatch = html.match(
            /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i
          );
          const mlImgId = ogImgMatch?.[1]?.match(/(\d{5,}-[A-Z]{3}\d+_\d+)/i)?.[1];
          const hdImg = mlImgId ? `https://http2.mlstatic.com/D_NQ_NP_2X_${mlImgId}-F.jpg` : "";

          const ehListaUnica = /\/social\/[^/?#]+\/lists\//i.test(atual);
          const mlbCandidatas = (
            html.match(/https?:\/\/(?:www\.|produto\.)?mercadolivre\.com\.br\/[^"'\s<>\\]+/gi) || []
          )
            .map((m) => m.replace(/\\u002F/gi, "/").replace(/&amp;/g, "&").split("#")[0]!)
            .filter((x) => /\/p\/MLB\d+|\/up\/MLBU\d+|MLB-?\d{7,14}/i.test(x) && !/\/social\//i.test(x));

          if (mlbCandidatas[0]) {
            const escolhida = desembrulharParametroDestino(mlbCandidatas[0]);
            if (hdImg) {
              cacheImagemResolvida.set(escolhida, hdImg);
              const pMlb = escolhida.match(/\/p\/(MLB\d+)/i)?.[1];
              if (pMlb) {
                cacheImagemResolvida.set(`https://www.mercadolivre.com.br/p/${pMlb.toUpperCase()}`, hdImg);
              }
            }
            // Se era /social/<perfil>?ref=... (nao /lists/), guarda flag ?_from_social_feed=1 para validar coerencia com o titulo
            if (!ehListaUnica) {
              try {
                const uTmp = new URL(escolhida);
                uTmp.searchParams.set("_from_social_feed", "1");
                atual = uTmp.toString();
              } catch {
                atual = escolhida;
              }
            } else {
              atual = escolhida;
            }
            break;
          }
          atual = "https://www.mercadolivre.com.br/cupons";
          break;
        }
        const metaRefresh = html.match(
          /<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["'][^"']*url=([^"'\s>]+)/i
        );
        if (metaRefresh?.[1]) {
          atual = new URL(metaRefresh[1], atual).toString();
          continue;
        }
        const jsRedirect = html.match(
          /(?:window\.location(?:\.href)?|location\.replace)\s*(?:=|\()\s*["'](https?:\/\/[^"']+)["']/i
        );
        if (jsRedirect?.[1]) {
          atual = jsRedirect[1];
          continue;
        }
      }
      break;
    } catch {
      break;
    }
  }

  return atual;
}

export function extrairHashDedup(urlStr: string, tituloFallback = ""): string {
  const loja = detectarLoja(urlStr);

  // Amazon ASIN
  if (loja === "amazon") {
    const m = urlStr.match(/(?:\/dp\/|\/gp\/product\/|\/product\/)([A-Z0-9]{10})/i);
    if (m) return `amazon:${m[1].toUpperCase()}`;
  }

  // Mercado Livre MLB ID
  if (loja === "mercadolivre") {
    const m = urlStr.match(/(MLB-?\d{7,14})/i);
    if (m) return `mercadolivre:${m[1].replace("-", "").toUpperCase()}`;
  }

  // Shopee item ID
  if (loja === "shopee") {
    const m =
      urlStr.match(/-i\.(\d+)\.(\d+)/) ||
      urlStr.match(/\/(?:product|opaanlp)\/(\d+)\/(\d+)/);
    if (m) return `shopee:${m[2]}`;
  }

  // AliExpress item ID
  if (loja === "aliexpress") {
    const m = urlStr.match(/\/item\/(\d+)\.html/);
    if (m) return `aliexpress:${m[1]}`;
  }

  // Fallback por URL limpa (sem query) ou titulo normalizado
  try {
    const u = new URL(urlStr);
    const base = `${u.hostname}${u.pathname}`.toLowerCase().replace(/\/+$/, "");
    const digest = crypto.createHash("sha1").update(base).digest("hex").slice(0, 12);
    return `${loja}:${digest}`;
  } catch {
    const norm = tituloFallback
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .slice(0, 60);
    const digest = crypto.createHash("sha1").update(norm || urlStr).digest("hex").slice(0, 12);
    return `${loja}:${digest}`;
  }
}

const TAGS_PLACEHOLDER = new Set([
  "suatag-20",
  "sua_tag_ml",
  "seu_id_shopee",
  "seu_id_aliexpress",
  "seu_id_awin",
  "pegaoferta-20",
]);

export function tagValida(valor?: string | null): string {
  const limpa = (valor || "").trim();
  if (!limpa || TAGS_PLACEHOLDER.has(limpa.toLowerCase())) return "";
  return limpa;
}

/**
 * Tag do Mercado Livre. O link oficial do Gerador de Links leva DOIS parametros:
 * matt_word (seu usuario de afiliado) e matt_tool (o ID da ferramenta/conta).
 * So o matt_tool nao identifica a conta. Aceita:
 *  - "usuario:12345678" (formato salvo)
 *  - "matt:usuario:12345678"
 *  - o link longo inteiro gerado pelo ML (com matt_word= e matt_tool=)
 *  - so um dos dois (fica marcado como incompleto)
 */
export function lerTagMercadoLivre(valor?: string | null): {
  word: string;
  tool: string;
  completa: boolean;
} {
  const limpa = tagValida(valor);
  let word = "";
  let tool = "";
  if (/matt_(word|tool)=/i.test(limpa)) {
    try {
      const u = new URL(limpa.startsWith("http") ? limpa : `https://x.com/?${limpa.replace(/^.*\?/, "")}`);
      word = (u.searchParams.get("matt_word") || "").trim();
      tool = (u.searchParams.get("matt_tool") || "").trim();
    } catch {
      /* segue vazio */
    }
  } else if (!/^https?:\/\//i.test(limpa) && limpa.includes(":")) {
    const partes = limpa.split(":").map((x) => x.trim()).filter(Boolean);
    if (partes[0]?.toLowerCase() === "matt") partes.shift();
    word = partes[0] || "";
    tool = partes[1] || "";
  } else if (/^\d+$/.test(limpa)) {
    tool = limpa;
  } else if (!/^https?:\/\//i.test(limpa)) {
    word = limpa;
  }
  return { word, tool, completa: Boolean(word && tool) };
}

/** Formato salvo no banco: "usuario:id". */
export function normalizarTagMercadoLivre(valor?: string | null): string {
  const t = lerTagMercadoLivre(valor);
  if (t.word && t.tool) return `${t.word}:${t.tool}`;
  return t.word || t.tool;
}

export function converterLinkAfiliado(
  urlExpandidaRaw: string,
  marca: Pick<
    Marca,
    "amazon_tag" | "shopee_id" | "mercadolivre_tag" | "aliexpress_id" | "awin_id"
  >
): { urlAfiliado: string; loja: LojaDetectada; convertido: boolean } {
  const urlExpandida = desembrulharParametroDestino(urlExpandidaRaw.trim());
  const loja = detectarLoja(urlExpandida);

  try {
    const u = new URL(urlExpandida);

    // Limpa parametros de rastreio de terceiros (Amazon, ML, Shopee, AliExpress, Ads)
    const remover = [
      "tag",
      "tb_target",
      "ref",
      "ref_",
      "linkCode",
      "linkId",
      "camp",
      "creative",
      "creativeASIN",
      "ascsubtag",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
      "fbclid",
      "gclid",
      "yclid",
      "matt_tool",
      "matt_word",
      "matt_tracing_id",
      "matt_event_ts",
      "matt_d2id",
      "_from_social_feed",
      "btn_type",
      "btn_ref",
      "forceInApp",
      "reco_item_pos",
      "sid",
      "wid",
      "mmp_pid",
      "uls_trackid",
      "af_siteid",
      "af_click_lookback",
      "smtt",
      "sp_atk",
      "xptdk",
      "aff_short_key",
      "aff_fcid",
      "aff_fsk",
      "aff_platform",
      "aff_trace_key",
      "terminal_id",
      "afSmartRedirect",
      "sk",
    ];
    for (const p of remover) u.searchParams.delete(p);

    const amz = tagValida(marca.amazon_tag);
    const ml = tagValida(marca.mercadolivre_tag);
    const shp = tagValida(marca.shopee_id);
    const ali = tagValida(marca.aliexpress_id);
    const awin = tagValida(marca.awin_id);

    if (loja === "amazon") {
      const m = urlExpandida.match(/(?:\/dp\/|\/gp\/product\/)([A-Z0-9]{10})/i);
      if (m) {
        const urlBase = `https://www.amazon.com.br/dp/${m[1].toUpperCase()}`;
        return {
          urlAfiliado: amz ? `${urlBase}?tag=${encodeURIComponent(amz)}` : urlBase,
          loja,
          convertido: Boolean(amz),
        };
      }
      if (amz) {
        u.searchParams.set("tag", amz);
        return { urlAfiliado: u.toString(), loja, convertido: true };
      }
    }

    if (loja === "mercadolivre" && ml) {
      const t = lerTagMercadoLivre(ml);
      // Nunca troca o username em /social/<outro>/lists/<uuid>, pois a lista pertence a outra conta e da 404!
      if (/^\/social\//i.test(u.pathname)) {
        u.pathname = "/cupons";
      }
      // Encurta URLs gigantes de catalogo (/nome-enorme-do-produto/p/MLB123456) para /p/MLB123456 limpo
      const pMlb = u.pathname.match(/\/p\/(MLB\d+)/i);
      if (pMlb?.[1]) {
        const limpaMl = new URL(`https://www.mercadolivre.com.br/p/${pMlb[1].toUpperCase()}`);
        if (t.word) limpaMl.searchParams.set("matt_word", t.word);
        if (t.tool) limpaMl.searchParams.set("matt_tool", t.tool);
        return { urlAfiliado: limpaMl.toString(), loja, convertido: t.completa };
      }
      if (t.word) u.searchParams.set("matt_word", t.word);
      if (t.tool) u.searchParams.set("matt_tool", t.tool);
      return { urlAfiliado: u.toString(), loja, convertido: t.completa };
    }

    if (loja === "shopee") {
      // Bloqueia links de central de cupons ou busca generica da Shopee — nunca converte como oferta afiliada!
      if (/shopee\.com\.br\/(?:m\/|cupons\b|search\b)/i.test(urlExpandida) || /^https?:\/\/s\.shopee\.com\.br\//i.test(urlExpandida)) {
        return { urlAfiliado: u.toString(), loja, convertido: false };
      }
      if (shp) {
        const shpNorm = shp.replace(/^an_/i, "");
        const mShopee =
          urlExpandida.match(/-i\.(\d+)\.(\d+)/) ||
          urlExpandida.match(/\/(?:product|opaanlp)\/(\d+)\/(\d+)/);
        if (mShopee) {
          return {
            urlAfiliado: `https://shopee.com.br/product/${mShopee[1]}/${mShopee[2]}?utm_source=${encodeURIComponent(
              `an_${shpNorm}`
            )}&utm_medium=affiliates&mmp_pid=${encodeURIComponent(`an_${shpNorm}`)}&utm_campaign=id_achatudo`,
            loja,
            convertido: true,
          };
        }
        u.searchParams.set("utm_source", `an_${shpNorm}`);
        u.searchParams.set("utm_medium", "affiliates");
        u.searchParams.set("mmp_pid", `an_${shpNorm}`);
        u.searchParams.set("utm_campaign", "id_achatudo");
        return { urlAfiliado: u.toString(), loja, convertido: true };
      }
    }

    // AliExpress Portals: a chave da conta (aff_short_key) vai no deep link oficial
    // s.click.aliexpress.com/deep_link.htm apontando pro produto limpo.
    if (loja === "aliexpress" && ali) {
      const m = urlExpandida.match(/\/item\/(\d+)\.html/);
      const alvo = m ? `https://pt.aliexpress.com/item/${m[1]}.html` : `${u.origin}${u.pathname}`;
      return {
        urlAfiliado: `https://s.click.aliexpress.com/deep_link.htm?aff_short_key=${encodeURIComponent(
          ali
        )}&dl_target_url=${encodeURIComponent(alvo)}`,
        loja,
        convertido: true,
      };
    }

    // Awin: o link ja traz o ID da loja (awinmid) ou aponta direto para loja parceira Awin.
    if (awin && loja === "awin") {
      const awinOriginal = new URL(urlExpandida);
      const hostAwin = awinOriginal.hostname.toLowerCase();
      const mid = awinOriginal.searchParams.get("awinmid") || awinOriginal.searchParams.get("mid");
      const destino = awinOriginal.searchParams.get("ued") || awinOriginal.searchParams.get("p");
      if (mid && destino && /awin1\.com$/i.test(hostAwin)) {
        return {
          urlAfiliado: `https://www.awin1.com/cread.php?awinmid=${encodeURIComponent(
            mid
          )}&awinaffid=${encodeURIComponent(awin)}&ued=${encodeURIComponent(destino)}`,
          loja,
          convertido: true,
        };
      }
      const AWIN_MIDS: Array<[RegExp, string]> = [
        [/magazineluiza\.com\.br|magalu\.com/i, "17629"],
        [/kabum\.com\.br/i, "17729"],
        [/nike\.com\.br/i, "17652"],
        [/netshoes\.com\.br/i, "17698"],
      ];
      const parMid = AWIN_MIDS.find(([re]) => re.test(hostAwin))?.[1];
      if (parMid) {
        return {
          urlAfiliado: `https://www.awin1.com/cread.php?awinmid=${parMid}&awinaffid=${encodeURIComponent(
            awin
          )}&ued=${encodeURIComponent(u.toString())}`,
          loja,
          convertido: true,
        };
      }
      return { urlAfiliado: urlExpandida, loja, convertido: false };
    }

    return { urlAfiliado: u.toString(), loja, convertido: false };
  } catch {
    return { urlAfiliado: urlExpandida, loja, convertido: false };
  }
}

export function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}
