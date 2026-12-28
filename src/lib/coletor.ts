import {
  getConfigOperacao,
  getDb,
  gerarId,
  type Fonte,
  type Marca,
} from "./db";
import {
  converterLinkAfiliado,
  desencurtarUrl,
  extrairHashDedup,
  type LojaDetectada,
} from "./afiliado";
import { extrairCupom, extrairPrecos, limparTituloOferta } from "./parser";
import { extrairMetadadosUrl, otimizarImagemProduto, registrarCupomAutomatico } from "./scraper-og";
import { registrarPrecoHistorico } from "./db-v3";
import { getDbV4 } from "./db-v4";
import { finalizarLinkAfiliado, credenciaisShopee } from "./shopee-api";
import { canalTelegramDaUrl, lerPostsDaPrevia, urlPreviaTelegram } from "./telegram-publico";

export interface ResultadoColeta {
  fonte_id: string;
  fonte_nome: string;
  lidas: number;
  novas: number;
  duplicadas: number;
  filtradas: number;
  cupons?: number;
  erro?: string;
}

function limparHtml(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function extrairTagXml(bloco: string, tag: string): string {
  const m = bloco.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? limparHtml(m[1]) : "";
}

function extrairImagemXml(bloco: string): string {
  const m =
    bloco.match(/<enclosure[^>]+url=["']([^"']+)["']/i) ||
    bloco.match(/<media:content[^>]+url=["']([^"']+)["']/i) ||
    bloco.match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : "";
}

const RE_DOMINIO_LOJA =
  /(?:amazon\.com(?:\.br)?|amzn\.to|a\.co|mercadoli(?:vre|bre)\.com(?:\.br)?|meli\.la|shopee\.com\.br|shope\.ee|s\.shopee\.com\.br|aliexpress\.com|s\.click\.aliexpress\.com|magazineluiza\.com\.br|magalu\.com|kabum\.com\.br|awin1\.com|tidd\.ly|canalte\.ch|tecno\.click|click\.linksynergy\.com|netshoes\.com\.br|nike\.com\.br)/i;

const RE_FONTE_INTERMEDIARIA =
  /(?:canaltech\.com\.br|promobit\.com\.br|adrenaline\.com\.br|tudocelular\.com|tecnoblog\.net|olhardigital\.com\.br|meiobit\.com|pelando\.com\.br|gatry\.com)/i;

export const RE_URL_INSTITUCIONAL =
  /(?:especiais\.magazineluiza\.com\.br\/seguranca|\/privacidade|\/politica-de-privacidade|\/programa-de-integridade|\/termos-de-uso|\/quem-somos|\/trabalhe-conosco|\/central-de-atendimento|\/ajuda\/|ir\.canalte\.ch\/ct-12579|canaltech\.com\.br\/m\/|shopee\.com\.br\/m\/|s\.shopee\.com\.br\/5q9BJUYQ8z)/i;

function escolherMelhorUrlLoja(urls: string[]): string | null {
  const candidatas = urls
    .map((u) => u.replace(/\\\//g, "/").replace(/&amp;/g, "&").replace(/["'<>\\]+$/g, "").trim())
    .filter(
      (u) =>
        /^https?:\/\//i.test(u) &&
        !RE_FONTE_INTERMEDIARIA.test(u) &&
        !RE_URL_INSTITUCIONAL.test(u)
    );

  // 1. Encurtadores editoriais diretos de oferta (canalte.ch/op..., tecno.click/...)
  const editorial = candidatas.find((u) =>
    /(?:^https?:\/\/canalte\.ch\/|^https?:\/\/tecno\.click\/)/i.test(u)
  );
  if (editorial) return editorial;

  // 2. Links diretos de produto em loja/encurtador oficial
  const direta = candidatas.find((u) =>
    /(?:amazon\.com(?:\.br)?\/(?:dp|gp\/product|.*\/dp)\/|amzn\.to\/|a\.co\/|mercadoli(?:vre|bre)\.com(?:\.br)?\/(?:p\/MLB|.*MLB-?\d+|sec\/|social\/)|meli\.la\/|shopee\.com\.br\/(?:.+-i\.\d+|(?:product|opaanlp)\/\d+\/\d+)|shope\.ee\/|s\.shopee\.com\.br\/|aliexpress\.com\/item\/|s\.click\.aliexpress\.com\/|magazineluiza\.com\.br\/.+\/p\/|kabum\.com\.br\/produto\/)/i.test(
      u
    )
  );
  if (direta) return direta;

  // 3. Qualquer link valido de dominio de loja (exceto home vazia ou rodape institucional)
  return (
    candidatas.find((u) => {
      if (!RE_DOMINIO_LOJA.test(u)) return false;
      try {
        const parsed = new URL(u);
        return parsed.pathname.length > 1 || parsed.search.length > 1;
      } catch {
        return false;
      }
    }) || null
  );
}

function extrairUrlsDeTextoBruto(texto: string): string[] {
  return texto.match(/https?:\\?\/\\?\/[^\s"'<>()\\]+/gi) || [];
}

function limparAreasForaDoArtigo(html: string): string {
  const artigo =
    html.match(/<article[\s\S]*?<\/article>/i)?.[0] ||
    html.match(/<main[\s\S]*?<\/main>/i)?.[0] ||
    html;
  return artigo
    .replace(/<(?:header|footer|nav|aside)[\s\S]*?<\/(?:header|footer|nav|aside)>/gi, " ");
}

function slugificarBusca(titulo: string): string {
  return titulo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 8)
    .join("-");
}

export async function resolverProdutoNaLojaPorBusca(
  titulo: string,
  loja: LojaDetectada,
  storeDomain = ""
): Promise<string | null> {
  const termo = titulo.trim().slice(0, 90);
  if (!termo || loja === "outra") return null;

  const ua =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  if (loja === "amazon") {
    try {
      const r = await fetch(`https://www.amazon.com.br/s?k=${encodeURIComponent(termo)}`, {
        headers: { "User-Agent": ua, Accept: "text/html", "Accept-Language": "pt-BR,pt;q=0.9" },
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        const html = await r.text();
        // Ignora anuncios patrocinados (AdHolder) para nao repetir o mesmo ASIN patrocinado em produtos diferentes
        const blocos = html.match(/<div[^>]+data-component-type=["']s-search-result["'][^>]*>/gi) || [];
        for (const divTag of blocos) {
          if (/AdHolder/i.test(divTag)) continue;
          const asin = divTag.match(/data-asin=["']([A-Z0-9]{10})["']/)?.[1];
          if (asin) return `https://www.amazon.com.br/dp/${asin}`;
        }
      }
    } catch {
      /* sem fallback de busca */
    }
    return null;
  }

  if (loja === "mercadolivre") {
    const slug = slugificarBusca(termo);
    if (!slug) return null;
    try {
      const r = await fetch(`https://lista.mercadolivre.com.br/${slug}`, {
        headers: { "User-Agent": "WhatsApp/2.24.12.78 A", Accept: "text/html" },
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        const html = await r.text();
        const m = html.match(/https?:\/\/(?:www\.|produto\.)?mercadolivre\.com\.br\/[^"'\s<>]*(?:\/p\/MLB\d+|MLB-?\d{7,14})[^"'\s<>]*/i);
        if (m?.[0]) return m[0].split("#")[0]!.split("?")[0]!;
      }
    } catch {
      /* sem fallback de busca */
    }
    return null;
  }

  return null;
}

export async function resolverLinkLojaReal(
  urlInicial: string,
  conteudoBruto = ""
): Promise<string> {
  const ua =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  // 1. Se ja veio no XML/HTML bruto do RSS (apenas XML/HTML com tags, nao texto multi-link do WhatsApp), extrai sem fazer requisicao HTTP extra
  if (conteudoBruto && /<(?:item|entry|article|a\s)/i.test(conteudoBruto)) {
    const noXml = escolherMelhorUrlLoja(extrairUrlsDeTextoBruto(conteudoBruto));
    if (noXml) {
      const des = await desencurtarUrl(noXml);
      if (!RE_URL_INSTITUCIONAL.test(des)) return des;
    }
  }

  // 2. Se a URL ja e de uma loja real (ou encurtador de loja), so expande
  if (!RE_FONTE_INTERMEDIARIA.test(urlInicial)) {
    return await desencurtarUrl(urlInicial);
  }

  // 3. Tratamento especifico para Canaltech (usa responseData -> ofertas.canaltech.com.br -> canalte.ch/op...)
  if (/canaltech\.com\.br/i.test(urlInicial)) {
    try {
      let urlOfertasCt = /^https?:\/\/ofertas\.canaltech\.com\.br\/[^/?#]+\/?/i.test(urlInicial)
        ? urlInicial
        : "";

      if (!urlOfertasCt) {
        const resArt = await fetch(urlInicial, {
          headers: { "User-Agent": ua, Accept: "text/html" },
          signal: AbortSignal.timeout(6500),
        });
        if (resArt.ok) {
          const html = await resArt.text();
          const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
          let escopo = "";
          if (nextMatch?.[1]) {
            try {
              const j = JSON.parse(nextMatch[1]);
              // Somente responseData (ignora navBarData onde fica especiais.magazineluiza.com.br/seguranca!)
              escopo = JSON.stringify(j?.props?.pageProps?.responseData || {});
            } catch {
              escopo = limparAreasForaDoArtigo(html);
            }
          } else {
            escopo = limparAreasForaDoArtigo(html);
          }

          const urlsArtigo = extrairUrlsDeTextoBruto(escopo).map((u) =>
            u.replace(/\\\//g, "/").replace(/&amp;/g, "&")
          );
          const diretaNoArtigo = escolherMelhorUrlLoja(urlsArtigo);
          if (diretaNoArtigo) {
            return await desencurtarUrl(diretaNoArtigo);
          }

          urlOfertasCt =
            urlsArtigo.find(
              (u) =>
                /^https?:\/\/ofertas\.canaltech\.com\.br\/[a-z0-9-]+/i.test(u) &&
                !/\/(?:categorias|lojas|marcas|cupom-de-desconto|grupos-de-oferta|perguntas-frequentes)\b/i.test(
                  u
                )
            ) || "";
        }
      }

      if (urlOfertasCt) {
        const resOf = await fetch(urlOfertasCt, {
          headers: { "User-Agent": ua, Accept: "text/html" },
          signal: AbortSignal.timeout(6500),
        });
        if (resOf.ok) {
          // Na pagina ofertas.canaltech.com.br o botao de compra (canalte.ch/op...) fica no card lateral (<aside>)
          const ofHtml = await resOf.text();
          const encontrada = escolherMelhorUrlLoja(extrairUrlsDeTextoBruto(ofHtml));
          if (encontrada) {
            return await desencurtarUrl(encontrada);
          }
        }
      }
    } catch {
      /* mantem urlInicial */
    }
    return urlInicial;
  }

  // 4. Demais portais (Adrenaline, TudoCelular, Tecnoblog, Pelando, Gatry, Promobit)
  try {
    const res = await fetch(urlInicial, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": ua,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-BR,pt;q=0.9",
      },
      signal: AbortSignal.timeout(6500),
    });
    if (res.url && !RE_FONTE_INTERMEDIARIA.test(res.url) && !RE_URL_INSTITUCIONAL.test(res.url)) {
      return await desencurtarUrl(res.url);
    }
    if (res.ok) {
      const htmlLimpo = limparAreasForaDoArtigo(await res.text());
      const encontrada = escolherMelhorUrlLoja(extrairUrlsDeTextoBruto(htmlLimpo));
      if (encontrada) {
        return await desencurtarUrl(encontrada);
      }
    }
  } catch {
    /* mantem urlInicial */
  }
  return urlInicial;
}

export function mapearLojaPorDominio(dominio?: string | null, nome?: string | null): LojaDetectada {
  const s = `${dominio || ""} ${nome || ""}`.toLowerCase();
  if (s.includes("amazon")) return "amazon";
  if (s.includes("mercadolivre") || s.includes("mercadolibre") || s.includes("mercado livre"))
    return "mercadolivre";
  if (s.includes("shopee")) return "shopee";
  if (s.includes("aliexpress")) return "aliexpress";
  if (s.includes("magalu") || s.includes("magazineluiza") || s.includes("kabum") || s.includes("nike") || s.includes("netshoes"))
    return "awin";
  return "outra";
}

function passaNosFiltros(
  titulo: string,
  preco: number,
  marca: Marca
): boolean {
  const lower = titulo.toLowerCase();
  const bloqueadas = marca.palavras_bloqueadas
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (bloqueadas.some((b) => lower.includes(b))) {
    return false;
  }
  if (preco > 0) {
    if (marca.preco_min > 0 && preco < marca.preco_min) return false;
    if (marca.preco_max > 0 && preco > marca.preco_max) return false;
  }
  return true;
}

const hashesEmVoo = new Set<string>();

function normalizarTituloDedup(titulo: string): string {
  return titulo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function jaExisteRecente(
  hashDedup: string,
  titulo?: string,
  urlOriginal?: string
): boolean {
  if (hashesEmVoo.has(hashDedup)) return true;

  const db = getDb();

  // 1. Mesmo hash_dedup nunca duplica (evita reimportar itens antigos de RSS/Promobit)
  const porHash = db
    .prepare("SELECT id FROM ofertas WHERE hash_dedup = ? LIMIT 1")
    .get(hashDedup) as { id: string } | undefined;
  if (porHash) return true;

  // 2. Mesma URL original exata nunca duplica
  if (urlOriginal && urlOriginal.length > 15 && urlOriginal !== "https://www.promobit.com.br/") {
    const porUrl = db
      .prepare("SELECT id FROM ofertas WHERE url_original = ? LIMIT 1")
      .get(urlOriginal) as { id: string } | undefined;
    if (porUrl) return true;
  }

  // 3. Mesmo titulo entre fontes diferentes dentro da janela de deduplicacao
  if (titulo) {
    const norm = normalizarTituloDedup(titulo);
    if (norm.length >= 12) {
      const chaveTitulo = `t:${norm}`;
      if (hashesEmVoo.has(chaveTitulo)) return true;
      const cfg = getConfigOperacao();
      const limiteIso = new Date(
        Date.now() - Math.max(24, cfg.janela_dedup_horas) * 3600 * 1000
      ).toISOString();
      const porTitulo = db
        .prepare("SELECT id FROM ofertas WHERE LOWER(TRIM(titulo)) = ? AND criado_em >= ? LIMIT 1")
        .get(titulo.trim().toLowerCase(), limiteIso) as { id: string } | undefined;
      if (porTitulo) return true;
    }
  }

  return false;
}

function reservarDedup(hashDedup: string, titulo?: string): () => void {
  const chaves = [hashDedup];
  if (titulo) {
    const norm = normalizarTituloDedup(titulo);
    if (norm.length >= 12) chaves.push(`t:${norm}`);
  }
  for (const c of chaves) hashesEmVoo.add(c);
  return () => {
    for (const c of chaves) hashesEmVoo.delete(c);
  };
}

interface PromobitOffer {
  offerId?: number;
  offerTitle?: string;
  offerPrice?: number;
  offerOldPrice?: number;
  offerDiscontPercentage?: number;
  offerCoupon?: string | null;
  offerPhoto?: string;
  offerSlug?: string;
  storeName?: string;
  storeDomain?: string;
  offerPublished?: string;
}

interface PromobitCoupon {
  couponCode?: string | null;
  couponDiscount?: string | null;
  couponTitle?: string | null;
  couponInstructions?: string | null;
  storeName?: string | null;
  storeDomain?: string | null;
}

async function resolverUrlPromobit(offerId: number, fallbackUrl: string): Promise<string> {
  try {
    const res = await fetch(`https://www.promobit.com.br/Redirect/to/${offerId}/`, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (res.url && !/promobit\.com\.br/i.test(res.url)) {
      return await desencurtarUrl(res.url);
    }
    const html = await res.text();
    const preferida = escolherMelhorUrlLoja(extrairUrlsDeTextoBruto(html));
    if (preferida) {
      return await desencurtarUrl(preferida);
    }
  } catch {
    /* fallback para pagina da oferta no Promobit */
  }
  return await resolverLinkLojaReal(fallbackUrl);
}

async function coletarPromobit(fonte: Fonte, marca: Marca): Promise<ResultadoColeta> {
  const db = getDb();
  const res: ResultadoColeta = {
    fonte_id: fonte.id,
    fonte_nome: fonte.nome,
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
    cupons: 0,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(fonte.url || "https://www.promobit.com.br/", {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-BR,pt;q=0.9",
      },
    });
    clearTimeout(timer);

    if (!response.ok) {
      res.erro = `Promobit retornou HTTP ${response.status}.`;
      return res;
    }

    const html = await response.text();
    const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!match?.[1]) {
      res.erro = "Estrutura de dados do Promobit nao encontrada.";
      return res;
    }

    const json = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          serverOffers?: { offers?: PromobitOffer[] } | PromobitOffer[];
          serverFeaturedOffers?: PromobitOffer[];
          sidebarFeaturedOffers?: PromobitOffer[];
          serverCoupons?: PromobitCoupon[] | { coupons?: PromobitCoupon[] };
          coupons?: PromobitCoupon[] | { coupons?: PromobitCoupon[] };
          initialCoupons?: PromobitCoupon[] | { coupons?: PromobitCoupon[] };
        };
      };
    };

    const extrairListaCupons = (
      val?: PromobitCoupon[] | { coupons?: PromobitCoupon[] }
    ): PromobitCoupon[] => {
      if (!val) return [];
      if (Array.isArray(val)) return val;
      return Array.isArray(val.coupons) ? val.coupons : [];
    };

    const pp = json.props?.pageProps || {};
    const cuponsPromobit: PromobitCoupon[] = [
      ...extrairListaCupons(pp.serverCoupons),
      ...extrairListaCupons(pp.coupons),
      ...extrairListaCupons(pp.initialCoupons),
    ];
    const listaServerOffers = Array.isArray(pp.serverOffers)
      ? pp.serverOffers
      : pp.serverOffers?.offers || [];
    const brutas: PromobitOffer[] = [
      ...listaServerOffers,
      ...(Array.isArray(pp.serverFeaturedOffers) ? pp.serverFeaturedOffers : []),
      ...(Array.isArray(pp.sidebarFeaturedOffers) ? pp.sidebarFeaturedOffers : []),
    ];

    // Deduplica por offerId e prioriza lojas afiliadas da marca + mais novas primeiro
    const shopeeApiOk = Boolean(credenciaisShopee());
    const lojaTemAfiliado = (loja: LojaDetectada) =>
      (loja === "mercadolivre" && Boolean(marca.mercadolivre_tag?.trim())) ||
      (loja === "shopee" && (Boolean(marca.shopee_id?.trim()) || shopeeApiOk)) ||
      (loja === "amazon" && Boolean(marca.amazon_tag?.trim())) ||
      (loja === "aliexpress" && Boolean(marca.aliexpress_id?.trim())) ||
      (loja === "awin" && Boolean(marca.awin_id?.trim()));

    // Limite rigido de 3 horas de vida para nao captar ofertas velhas/expiradas
    const limiteIdadeMs = Date.now() - 3 * 3600_000;
    const vistas = new Set<number>();
    const lista = brutas
      .filter((o) => {
        if (!o.offerTitle || !o.offerId || vistas.has(o.offerId)) return false;
        const pubMs = o.offerPublished ? Date.parse(o.offerPublished) : 0;
        if (pubMs > 0 && pubMs < limiteIdadeMs) return false;
        vistas.add(o.offerId);
        return true;
      })
      .sort((a, b) => {
        const lA = mapearLojaPorDominio(a.storeDomain, a.storeName);
        const lB = mapearLojaPorDominio(b.storeDomain, b.storeName);
        const afDiff = Number(lojaTemAfiliado(lB)) - Number(lojaTemAfiliado(lA));
        if (afDiff !== 0) return afDiff;
        const tA = (a.offerPublished && Date.parse(a.offerPublished)) || 0;
        const tB = (b.offerPublished && Date.parse(b.offerPublished)) || 0;
        return tB - tA;
      })
      .slice(0, 12);

    res.lidas = lista.length;
    getDbV4();

    const insertStmt = db.prepare(`
      INSERT INTO ofertas (
        id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
        cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
        cliques, exemplo, origem_label, texto_original, criado_em, captada_em, enviada_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', 0, 0, ?, ?, ?, ?, NULL)
    `);

    for (const o of lista) {
      const titulo = limparTituloOferta(o.offerTitle || "").slice(0, 140);
      const preco = Number(o.offerPrice) || 0;
      const oldRaw = Number(o.offerOldPrice) || 0;
      const precoAntigo = oldRaw > preco && preco > 0 ? oldRaw : null;
      const descontoPct =
        o.offerDiscontPercentage && o.offerDiscontPercentage > 0
          ? Math.round(o.offerDiscontPercentage)
          : precoAntigo && preco > 0
          ? Math.round(((precoAntigo - preco) / precoAntigo) * 100)
          : null;

      if (!passaNosFiltros(titulo, preco, marca)) {
        res.filtradas++;
        continue;
      }

      const urlPaginaPromobit = o.offerSlug
        ? `https://www.promobit.com.br/oferta/${o.offerSlug}/`
        : "https://www.promobit.com.br/";
      const hashDedup = `promobit:${o.offerId}`;

      if (jaExisteRecente(hashDedup, titulo, urlPaginaPromobit)) {
        res.duplicadas++;
        continue;
      }
      // Ignora postagens editoriais internas do proprio Promobit (sem loja real)
      if (
        !o.storeDomain ||
        /promobit\.com\.br/i.test(o.storeDomain) ||
        (o.storeName || "").trim().toLowerCase() === "promobit"
      ) {
        res.filtradas++;
        continue;
      }

      const lojaDeclarada = mapearLojaPorDominio(o.storeDomain, o.storeName);
      if (lojaDeclarada === "outra") {
        res.filtradas++;
        continue;
      }

      const liberarPromobit = reservarDedup(hashDedup, titulo);

      let urlOriginal = await resolverUrlPromobit(Number(o.offerId), urlPaginaPromobit);
      if (/promobit\.com\.br/i.test(urlOriginal) || RE_URL_INSTITUCIONAL.test(urlOriginal)) {
        const resolvidaPorBusca = await resolverProdutoNaLojaPorBusca(
          titulo,
          lojaDeclarada,
          o.storeDomain || ""
        );
        if (resolvidaPorBusca) {
          urlOriginal = resolvidaPorBusca;
        } else {
          // Promobit bloqueia /Redirect/to/ por GoCache na Shopee e a pagina so traz link de cupom (/m/cupom-de-desconto).
          // Sem URL direta de produto real, descarta para NUNCA mandar link de cupom ou pesquisa generica!
          if (typeof liberarPromobit === "function") liberarPromobit();
          res.filtradas++;
          continue;
        }
      }
      let imagem = o.offerPhoto
        ? o.offerPhoto.startsWith("http")
          ? o.offerPhoto
          : `https://i.promobit.com.br${o.offerPhoto}`
        : "";
      if (!/promobit\.com\.br/i.test(urlOriginal) && /^https?:\/\//i.test(urlOriginal)) {
        const metaLoja = await extrairMetadadosUrl(urlOriginal).catch(() => null);
        if (metaLoja?.imagemUrl) {
          imagem = metaLoja.imagemUrl;
        }
      }
      const cupom = (o.offerCoupon || "").trim().toUpperCase();
      const conv = await finalizarLinkAfiliado(converterLinkAfiliado(urlOriginal, marca), urlOriginal);
      // Se o link foi resolvido para a loja real, usa a loja detectada; se ficou no Promobit, marca como 'outra'
      const lojaFinal: LojaDetectada =
        conv.loja !== "outra"
          ? conv.loja
          : !/promobit\.com\.br/i.test(urlOriginal)
          ? lojaDeclarada
          : "outra";
      const agoraCap = new Date().toISOString();
      const criadoEm =
        o.offerPublished && !Number.isNaN(Date.parse(o.offerPublished))
          ? new Date(o.offerPublished).toISOString()
          : agoraCap;
      const origemLabel = o.storeName ? `Promobit · ${o.storeName}` : "Promobit";

      insertStmt.run(
        gerarId("ofr"),
        marca.id,
        fonte.id,
        titulo,
        lojaFinal,
        preco,
        precoAntigo,
        descontoPct,
        cupom,
        urlOriginal,
        conv.urlAfiliado,
        imagem,
        hashDedup,
        origemLabel,
        `${titulo} — ${o.storeName || ""}`.slice(0, 300),
        criadoEm,
        agoraCap
      );

      if (cupom) {
        registrarCupomAutomatico(cupom, lojaFinal, titulo);
        res.cupons = (res.cupons || 0) + 1;
      }
      if (preco > 0) registrarPrecoHistorico(hashDedup, preco);
      res.novas++;
      if (typeof liberarPromobit === 'function') liberarPromobit();
    }

    // Importa tambem os cupons reais do Promobit direto no Radar de Cupons
    for (const c of cuponsPromobit) {
      const cod = (c.couponCode || "").trim().toUpperCase();
      if (!cod || cod.length < 3) continue;
      const lojaCup = mapearLojaPorDominio(c.storeDomain, c.storeName);
      const desc =
        c.couponDiscount || c.couponTitle || c.couponInstructions || `Cupom ${c.storeName || ""}`;
      registrarCupomAutomatico(cod, lojaCup, `${c.storeName ? `${c.storeName} · ` : ""}${desc}`);
      res.cupons = (res.cupons || 0) + 1;
    }

    db.prepare(
      "UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?"
    ).run(new Date().toISOString(), res.novas, fonte.id);

    return res;
  } catch (err) {
    res.erro = err instanceof Error ? err.message : "Erro ao coletar Promobit.";
    return res;
  }
}

async function coletarAwinPromotions(fonte: Fonte, marca: Marca): Promise<ResultadoColeta> {
  const res: ResultadoColeta = {
    fonte_id: fonte.id,
    fonte_nome: fonte.nome,
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
    cupons: 0,
  };
  const cfg = getConfigOperacao();
  const token = (cfg.awin_api_token || process.env.AWIN_API_TOKEN || "").trim();
  if (!token) {
    res.erro = "Informe seu Awin API Token na Biblioteca de Fontes para sincronizar a Awin.";
    return res;
  }
  try {
    const response = await fetch(fonte.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ filters: { status: "active" }, pagination: { page: 1, pageSize: 50 } }),
    });
    if (!response.ok) {
      res.erro = `Awin API retornou HTTP ${response.status}.`;
      return res;
    }
    const json = (await response.json()) as {
      data?: Array<{
        title?: string;
        description?: string;
        voucher?: { code?: string };
        advertiser?: { name?: string };
        urlTracking?: string;
      }>;
    };
    const itens = json.data || [];
    res.lidas = itens.length;
    for (const it of itens) {
      const code = (it.voucher?.code || "").trim().toUpperCase();
      if (code) {
        registrarCupomAutomatico(
          code,
          "awin",
          `${it.advertiser?.name ? `${it.advertiser.name} · ` : ""}${it.title || it.description || "Cupom Awin"}`
        );
        res.cupons = (res.cupons || 0) + 1;
      }
    }
    const db = getDb();
    db.prepare(
      "UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?"
    ).run(new Date().toISOString(), res.cupons || 0, fonte.id);
    return res;
  } catch (err) {
    res.erro = err instanceof Error ? err.message : "Erro ao consultar Awin API.";
    return res;
  }
}

export async function coletarFonteRss(fonte: Fonte): Promise<ResultadoColeta> {
  const db = getDb();
  const res: ResultadoColeta = {
    fonte_id: fonte.id,
    fonte_nome: fonte.nome,
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
  };

  if (!fonte.url) {
    res.erro = "Fonte sem URL configurada.";
    return res;
  }

  const marca = db
    .prepare("SELECT * FROM marcas WHERE id = ?")
    .get(fonte.marca_id) as Marca | undefined;
  if (!marca) {
    res.erro = "Marca vinculada nao encontrada.";
    return res;
  }

  // Roteamento automatico para Promobit (ofertas + cupons ao vivo), Awin Promotions API e Canais Publicos do Telegram
  if (/promobit\.com\.br/i.test(fonte.url)) {
    return coletarPromobit(fonte, marca);
  }
  if (/api\.awin\.com\/publisher\//i.test(fonte.url)) {
    return coletarAwinPromotions(fonte, marca);
  }
  const slugTg = canalTelegramDaUrl(fonte.url);
  if (slugTg) {
    try {
      const rTg = await fetch(urlPreviaTelegram(slugTg), {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!rTg.ok) {
        res.erro = `Telegram retornou HTTP ${rTg.status}.`;
        return res;
      }
      const posts = lerPostsDaPrevia(await rTg.text()).reverse();
      res.lidas = posts.length;
      getDbV4();
      const insertStmt = db.prepare(`
        INSERT INTO ofertas (
          id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
          cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
          cliques, exemplo, origem_label, texto_original, criado_em, captada_em, enviada_em
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', 0, 0, ?, ?, ?, ?, NULL)
      `);
      const limite3h = Date.now() - 3 * 3600_000;
      const { parsearTextoOferta } = await import("./parser");
      for (const post of posts.slice(0, 10)) {
        const pubMs = post.data ? Date.parse(post.data) : Date.now();
        if (pubMs > 0 && pubMs < limite3h) {
          res.filtradas++;
          continue;
        }
        const parseada = await parsearTextoOferta(post.texto, marca);
        if (!parseada.url_original) continue;
        if (jaExisteRecente(parseada.hash_dedup, parseada.titulo, parseada.url_original)) {
          res.duplicadas++;
          continue;
        }
        const agoraIso = new Date().toISOString();
        insertStmt.run(
          gerarId("ofr"),
          marca.id,
          fonte.id,
          parseada.titulo.slice(0, 140),
          parseada.loja,
          parseada.preco,
          parseada.preco_antigo,
          parseada.desconto_pct,
          parseada.cupom,
          parseada.url_original,
          parseada.url_afiliado,
          parseada.imagem_url || post.foto,
          parseada.hash_dedup,
          `Telegram · @${slugTg}`,
          post.texto.slice(0, 500),
          post.data || agoraIso,
          agoraIso
        );
        res.novas++;
      }
      db.prepare("UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?").run(
        new Date().toISOString(),
        res.novas,
        fonte.id
      );
      return res;
    } catch (err) {
      res.erro = err instanceof Error ? err.message : "Erro ao ler canal publico do Telegram.";
      return res;
    }
  }

  if (fonte.tipo !== "rss") {
    res.erro = "Tipo de fonte nao suporta coleta HTTP.";
    return res;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const response = await fetch(fonte.url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Acha-Tudo/1.0",
        Accept: "application/rss+xml, application/xml, text/xml, */*",
      },
    });
    clearTimeout(timer);

    if (!response.ok) {
      res.erro = `HTTP ${response.status} ao ler o feed.`;
      return res;
    }

    const xml = await response.text();
    const itens = xml.match(/<(?:item|entry)[\s\S]*?<\/(?:item|entry)>/gi) || [];
    const limiteItens = itens.slice(0, 8);
    res.lidas = limiteItens.length;
    const limiteIdadeRssMs = Date.now() - 3 * 3600_000;

    getDbV4();
    const insertStmt = db.prepare(`
      INSERT INTO ofertas (
        id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
        cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
        cliques, exemplo, origem_label, texto_original, criado_em, captada_em, enviada_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', 0, 0, ?, ?, ?, ?, NULL)
    `);

    for (const bloco of limiteItens) {
      const pubDatePre = extrairTagXml(bloco, "pubDate") || extrairTagXml(bloco, "updated");
      const pubMsPre = pubDatePre ? Date.parse(pubDatePre) : 0;
      if (pubMsPre > 0 && pubMsPre < limiteIdadeRssMs) {
        res.filtradas++;
        continue;
      }
      const titulo = limparTituloOferta(extrairTagXml(bloco, "title"));
      const descricao =
        extrairTagXml(bloco, "description") || extrairTagXml(bloco, "summary");
      let link = extrairTagXml(bloco, "link");
      if (!link) {
        const hrefMatch = bloco.match(/<link[^>]+href=["']([^"']+)["']/i);
        if (hrefMatch) link = hrefMatch[1];
      }
      if (!titulo || !link) continue;

      const textoCombinado = `${titulo}\n${descricao}`;
      const { preco, precoAntigo, descontoPct } = extrairPrecos(textoCombinado);
      const cupom = extrairCupom(textoCombinado);
      let imagem = extrairImagemXml(bloco);

      if (!passaNosFiltros(titulo, preco, marca)) {
        res.filtradas++;
        continue;
      }

      const urlExpandida = await resolverLinkLojaReal(link, bloco);
      const conv = await finalizarLinkAfiliado(converterLinkAfiliado(urlExpandida, marca), urlExpandida);

      // Se veio de portal de noticias (Canaltech, Adrenaline, etc.) e nao tem link de loja real, ignora materias comuns
      if (RE_FONTE_INTERMEDIARIA.test(urlExpandida) || (RE_FONTE_INTERMEDIARIA.test(link) && conv.loja === "outra")) {
        res.filtradas++;
        continue;
      }

      if (!imagem) {
        const meta = await extrairMetadadosUrl(urlExpandida);
        imagem = meta.imagemUrl;
      } else {
        imagem = otimizarImagemProduto(imagem);
      }
      const hashDedup = extrairHashDedup(urlExpandida, titulo);

      if (jaExisteRecente(hashDedup, titulo, urlExpandida)) {
        res.duplicadas++;
        continue;
      }
      const liberarRss = reservarDedup(hashDedup, titulo);

      const lojaFinal =
        conv.loja !== "outra"
          ? conv.loja
          : fonte.loja_padrao || "outra";

      const agoraRss = new Date().toISOString();
      const pubDate = extrairTagXml(bloco, "pubDate") || extrairTagXml(bloco, "updated");
      const criadoEm =
        pubDate && !Number.isNaN(Date.parse(pubDate))
          ? new Date(pubDate).toISOString()
          : agoraRss;

      insertStmt.run(
        gerarId("ofr"),
        marca.id,
        fonte.id,
        titulo.slice(0, 140),
        lojaFinal,
        preco,
        precoAntigo,
        descontoPct,
        cupom,
        urlExpandida,
        conv.urlAfiliado,
        imagem,
        hashDedup,
        fonte.nome,
        textoCombinado.slice(0, 500),
        criadoEm,
        agoraRss
      );
      if (cupom) registrarCupomAutomatico(cupom, lojaFinal, titulo);
      if (preco > 0) registrarPrecoHistorico(hashDedup, preco);
      res.novas++;
      if (typeof liberarRss === 'function') liberarRss();
    }

    db.prepare(
      "UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?"
    ).run(new Date().toISOString(), res.novas, fonte.id);

    return res;
  } catch (err) {
    res.erro = err instanceof Error ? err.message : "Erro ao coletar feed.";
    return res;
  }
}
