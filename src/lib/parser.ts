import {
  converterLinkAfiliado,
  desencurtarUrl,
  extrairHashDedup,
  formatarMoeda,
  NOMES_LOJAS,
  type LojaDetectada,
} from "./afiliado";
import type { Marca } from "./db";
import { extrairMetadadosUrl } from "./scraper-og";
import { finalizarLinkAfiliado } from "./shopee-api";
import { resolverLinkLojaReal } from "./coletor";

export interface OfertaParseada {
  titulo: string;
  loja: LojaDetectada;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string;
  convertido: boolean;
  hash_dedup: string;
  preview_mensagem: string;
}

function parseNumeroBR(str: string): number {
  const limpo = str.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  const n = Number(limpo);
  return Number.isFinite(n) ? n : 0;
}

export function extrairPrecos(texto: string): {
  preco: number;
  precoAntigo: number | null;
  descontoPct: number | null;
} {
  // Remove trechos de cashback e frete antes de extrair precos para nao confundir com o valor do produto
  const textoLimpo = texto
    .replace(/R\$\s*\d+(?:[.,]\d{1,2})?\s*(?:de\s+)?cashback/gi, " ")
    .replace(/cashback\s*(?:de\s*)?R\$\s*\d+(?:[.,]\d{1,2})?/gi, " ")
    .replace(/frete[^.\n]{0,60}:\s*(?:a\s+partir\s+de\s+)?R\$\s*\d+(?:[.,]\d{1,2})?/gi, " ");

  const regex = /R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/gi;
  const encontrados: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(textoLimpo)) !== null) {
    const val = parseNumeroBR(match[1]);
    if (val > 0) encontrados.push(val);
  }

  if (encontrados.length === 0) {
    return { preco: 0, precoAntigo: null, descontoPct: null };
  }

  if (encontrados.length === 1) {
    return { preco: encontrados[0], precoAntigo: null, descontoPct: null };
  }

  // Se houver "de R$ X por R$ Y", o maior normalmente e o antigo e o menor o atual
  const sorted = [...encontrados].sort((a, b) => a - b);
  const preco = sorted[0];
  const precoAntigo = sorted[sorted.length - 1];
  const descontoPct =
    precoAntigo > preco
      ? Math.round(((precoAntigo - preco) / precoAntigo) * 100)
      : null;

  return {
    preco,
    precoAntigo: precoAntigo > preco ? precoAntigo : null,
    descontoPct,
  };
}

const PALAVRAS_NAO_CUPOM = new Set([
  "DE",
  "POR",
  "PARA",
  "COM",
  "LINK",
  "LOJA",
  "OFERTA",
  "GRATIS",
  "EXCLUSIVO",
  "MEMBROS",
  "PRIME",
  "APLICAR",
  "ATIVAR",
  "RESGATAR",
  "DESCONTO",
  "PARCELADO",
  "PRODUTOS",
  "SELECIONADOS",
  "OFICIAL",
  "AQUI",
  "HOJE",
]);

export function extrairCupom(texto: string): string {
  const semUrls = texto.replace(/https?:\/\/\S+/gi, " ");
  const padroes = [
    /\b(?:cupom|c[oó]digo|use\s+o\s+cupom|aplique|aplicar)\s*[:\-]\s*[*_~`"'\s]*([A-Za-z0-9]{4,22})\b/i,
    /\b(?:cupom|c[oó]digo|use\s+o\s+cupom)\s+[*_~`"']+([A-Z0-9]{4,22})[*_~`"']*/,
    /\b(?:cupom|c[oó]digo)\s+([A-Z0-9]{5,22})\b/,
    /🏷️?\s*[*_~`"']*([A-Z0-9]{5,20})\b/,
  ];
  for (const r of padroes) {
    const m = semUrls.match(r);
    if (m && m[1]) {
      const cod = m[1].toUpperCase();
      if (!PALAVRAS_NAO_CUPOM.has(cod)) {
        return cod;
      }
    }
  }
  return "";
}

export function extrairUrl(texto: string): string {
  const linhas = texto.split(/\r?\n/);
  const encontradas: Array<{ url: string; contexto: string }> = [];

  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]!;
    const anterior = i > 0 ? linhas[i - 1]! : "";
    const ctx = `${anterior} ${l}`.toLowerCase();

    const matchesHttp = l.match(/https?:\/\/[^\s<>()]+/gi) || [];
    for (const m of matchesHttp) {
      encontradas.push({ url: m.replace(/[.,;!?]+$/, ""), contexto: ctx });
    }
    if (matchesHttp.length === 0) {
      const semHttp = l.match(
        /\b(?:meli\.la|amzn\.to|a\.co|link\.amazon|amzlinks\.in|shope\.ee|s\.shopee\.com\.br|mercadolivre\.com(?:\.br)?\/sec|(?:www\.|produto\.)?mercadolivre\.com\.br|(?:www\.)?amazon\.com\.br|(?:www\.)?shopee\.com\.br|s\.click\.aliexpress\.com|(?:www\.)?magazineluiza\.com\.br|(?:www\.)?kabum\.com\.br)\/[^\s<>()]+/i
      );
      if (semHttp) {
        encontradas.push({ url: `https://${semHttp[0].replace(/[.,;!?]+$/, "")}`, contexto: ctx });
      }
    }
  }

  if (encontradas.length === 0) return "";
  if (encontradas.length === 1) return encontradas[0]!.url;

  // Quando a mensagem traz 2+ links (ex: "1 - Resgate o cupom aqui" + "2 - Loja oficial"), prefere o link do produto (sem "resgate/cupom")
  const deProduto = encontradas.filter(
    (x) =>
      !/resgat[ea]|pegue\s+o\s+cupom|ative\s+o\s+cupom|cupom\s+aqui|outros?\s+cupons?|todos?\s+os?\s+cupons?|\/m\/|\/cupons\b/i.test(
        x.contexto
      ) && !/\/m\/|\/cupons\b/i.test(x.url)
  );
  return (deProduto[deProduto.length - 1] || encontradas[encontradas.length - 1])!.url;
}

export function limparTituloOferta(raw: string): string {
  return (raw || "")
    .replace(/[\uFE0F\u200D]/g, "")
    .replace(/[\u{1F100}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[*_~`]/g, "")
    .replace(/^[\s•\-–—|\]>]+|[\s•\-–—|\[]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function limparUrlPlaceholder(urlStr: string): string {
  if (!urlStr) return "";
  try {
    const u = new URL(urlStr);
    const placeholders = new Set([
      "suatag-20",
      "sua_tag_ml",
      "an_seu_id_shopee",
      "seu_id_shopee",
      "seu_id_aliexpress",
      "seu_id_awin",
      "pegaoferta-20",
    ]);
    for (const [k, v] of Array.from(u.searchParams.entries())) {
      if (placeholders.has(v.toLowerCase())) {
        u.searchParams.delete(k);
      }
    }
    return u.toString();
  } catch {
    return urlStr;
  }
}

export function extrairTitulo(texto: string): string {
  const brutas = texto.split(/\r?\n/);
  const linhas = brutas
    .map((raw) => {
      const limpo = limparTituloOferta(raw.replace(/https?:\/\/\S+/gi, ""));
      const letras = limpo.replace(/[^A-Za-zÀ-ÿ]/g, "");
      const maiusculas = letras.replace(/[^A-ZÀ-Ý]/g, "").length;
      const ehCaixaAlta = letras.length >= 4 && maiusculas / letras.length >= 0.85;
      return { limpo, ehCaixaAlta };
    })
    .filter((x) => x.limpo.length >= 6);

  const candidatas = linhas.filter(
    (x) =>
      !/^(~?\s*de\s*:?\s*r\$|por\s*:?\s*r\$|r\$|cupom\b|use\s+o\s+cupom|resgate\s+o\s+cupom|^\d+\s*-\s*|compre\s+aqui|link\b|loja\b)/i.test(
        x.limpo
      ) && !/:\s*$/.test(x.limpo)
  );

  const reChamada =
    /\b(?:corree+|t[aá]\s+dad[ao]|menor\s+(?:valor|pre[cç]o)|boa\s+oportunidade|bugou|imperd[ií]vel|olha\s+ess[ea]|loucura|rel[aâ]mpago|aproveit[ea]m?|caiu\s+muito|pre[cç]o\s+de\s+custo|pre[cç][aã]o)\b/i;

  // Se a 1a linha e chamada em CAIXA ALTA (ex: *CHEGA DE LAVAR LOUCA NA MAO*) e a 2a linha tem o nome real do produto, usa a 2a!
  const escolhida =
    (candidatas.length >= 2 &&
    (candidatas[0]!.ehCaixaAlta || reChamada.test(candidatas[0]!.limpo)) &&
    !candidatas[1]!.ehCaixaAlta
      ? candidatas[1]?.limpo
      : candidatas[0]?.limpo) ||
    linhas[0]?.limpo ||
    "Oferta sem titulo";

  // Remove trechos de preco colados no fim da linha
  const limpa = escolhida
    .replace(/\s*(?:de\s+)?R\$\s*[\d.,]+.*$/i, "")
    .replace(/\s*cupom\s*:?.*$/i, "")
    .trim();

  const finalStr = limpa.length >= 4 ? limpa : escolhida;
  // Se estiver tudo em caixa alta, normaliza capitalizacao
  if (finalStr === finalStr.toUpperCase() && finalStr.length > 10) {
    return finalStr.charAt(0).toUpperCase() + finalStr.slice(1).toLowerCase();
  }
  return finalStr.slice(0, 140);
}

const CHAMADAS_COPY = [
  "🔥 Oferta verificada",
  "⚡ Baixou agora",
  "🏷️ Preço de oportunidade",
  "✅ Achado do dia",
];

export function passaFiltroQualidade(
  dados: { titulo: string; desconto_pct: number | null; imagem_url: string },
  cfg: { desconto_min_qualidade: number; palavras_proibidas: string; exigir_imagem: boolean }
): { ok: boolean; motivo?: string } {
  if (cfg.exigir_imagem && !dados.imagem_url?.trim()) {
    return { ok: false, motivo: "Sem imagem valida" };
  }
  if (cfg.desconto_min_qualidade > 0 && (dados.desconto_pct || 0) < cfg.desconto_min_qualidade) {
    return { ok: false, motivo: `Desconto abaixo de ${cfg.desconto_min_qualidade}%` };
  }
  if (cfg.palavras_proibidas?.trim()) {
    const tituloLower = (dados.titulo || "").toLowerCase();
    const termos = cfg.palavras_proibidas
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const achou = termos.find((t) => tituloLower.includes(t));
    if (achou) {
      return { ok: false, motivo: `Palavra bloqueada: ${achou}` };
    }
  }
  return { ok: true };
}

export function formatarMensagemOferta(
  oferta: {
    titulo: string;
    loja: string;
    preco: number;
    preco_antigo: number | null;
    desconto_pct: number | null;
    cupom: string;
    url_afiliado: string;
    imagem_url: string;
  },
  template: string,
  extras?: {
    marca?: string;
    vitrine?: string;
    variarCopy?: boolean;
    menorPrecoHistorico?: boolean;
  }
): string {
  const nomeLoja =
    NOMES_LOJAS[(oferta.loja as LojaDetectada) || "outra"] || oferta.loja;

  const temAntigo = Boolean(
    oferta.preco > 0 && oferta.preco_antigo && oferta.preco_antigo > oferta.preco
  );
  const economiaVal = temAntigo && oferta.preco_antigo ? oferta.preco_antigo - oferta.preco : 0;
  const economiaFmt = economiaVal > 0 ? formatarMoeda(economiaVal) : "";
  const parcelasFmt =
    oferta.preco >= 100 ? `10x de ${formatarMoeda(oferta.preco / 10)} sem juros` : "";

  let blocoPreco = "";
  if (temAntigo && oferta.preco_antigo) {
    const desc = oferta.desconto_pct ? ` _(-${oferta.desconto_pct}% OFF)_` : "";
    blocoPreco = `❌ De ~${formatarMoeda(oferta.preco_antigo)}~\n🔥 *Por ${formatarMoeda(
      oferta.preco
    )}*${desc}`;
  } else if (oferta.preco > 0) {
    blocoPreco = `🔥 *Por ${formatarMoeda(oferta.preco)}*`;
  }
  if (extras?.menorPrecoHistorico && blocoPreco) {
    blocoPreco += "\n📉 *Menor preço registrado!*";
  }

  const chamada =
    CHAMADAS_COPY[Math.abs(oferta.titulo.length + Math.round(oferta.preco)) % CHAMADAS_COPY.length];

  const blocoCupom = oferta.cupom ? `🎟️ Cupom: *${oferta.cupom}*` : "";
  const tituloLimpo = (limparTituloOferta(oferta.titulo) || oferta.titulo)
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const linkLimpo = limparUrlPlaceholder(oferta.url_afiliado);

  const mapa: Record<string, string> = {
    "{{titulo}}": tituloLimpo,
    "{{preco}}": oferta.preco > 0 ? formatarMoeda(oferta.preco) : "",
    "{{preco_antigo}}": temAntigo && oferta.preco_antigo ? formatarMoeda(oferta.preco_antigo) : "",
    "{{desconto}}": oferta.desconto_pct ? `${oferta.desconto_pct}%` : "",
    "{{economia}}": economiaFmt,
    "{{parcelas}}": parcelasFmt,
    "{{cupom}}": oferta.cupom || "",
    "{{loja}}": nomeLoja,
    "{{link}}": linkLimpo,
    "{{bloco_preco}}": blocoPreco,
    "{{bloco_cupom}}": blocoCupom,
    "{{marca}}": extras?.marca || "",
    "{{vitrine}}": extras?.vitrine || "",
    "{{chamada}}": chamada,
  };

  // Processa linha por linha: se uma linha continha variaveis opcionais que ficaram vazias, remove a linha inteira para nao deixar lixo visual
  const linhas = template.split(/\r?\n/);
  const saida: string[] = [];
  for (const linha of linhas) {
    const varsNaLinha = linha.match(/\{\{[a-z_]+\}\}/g) || [];
    let substituida = linha;
    for (const [k, v] of Object.entries(mapa)) {
      substituida = substituida.replaceAll(k, v);
    }
    if (varsNaLinha.length > 0) {
      const algumaPreenchida = varsNaLinha.some((v) => Boolean(mapa[v]));
      if (!algumaPreenchida) continue;
    }
    saida.push(substituida.replace(/[ \t]+$/g, ""));
  }

  const textoFinal = saida.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (extras?.variarCopy && !template.includes("{{chamada}}")) {
    return `${chamada}\n\n${textoFinal}`;
  }
  return textoFinal;
}

export async function parsearTextoOferta(
  textoBruto: string,
  marca: Marca
): Promise<OfertaParseada> {
  const ehUrlCupomShopee = (u: string) =>
    /shopee\.com\.br\/(?:m\/|cupons\b|search\b)/i.test(u) || /^https?:\/\/s\.shopee\.com\.br\//i.test(u);

  const urlEncontrada = extrairUrl(textoBruto);
  let urlExpandida = urlEncontrada ? await resolverLinkLojaReal(urlEncontrada, textoBruto) : "";
  // Se o link escolhido expandiu para central de cupons/campanha da Shopee (/m/...), testa os demais links da mensagem (do fim para o inicio, onde fica o link do produto)
  if (ehUrlCupomShopee(urlExpandida)) {
    const todosLinks = (textoBruto.match(/https?:\/\/[^\s<>()]+/gi) || [])
      .map((u) => u.replace(/[.,;!?]+$/, ""))
      .filter((u) => u !== urlEncontrada)
      .reverse();
    for (const alt of todosLinks) {
      const expAlt = await resolverLinkLojaReal(alt, "");
      if (expAlt && !ehUrlCupomShopee(expAlt)) {
        urlExpandida = expAlt;
        break;
      }
    }
  }
  const { preco, precoAntigo, descontoPct } = extrairPrecos(textoBruto);
  const cupom = extrairCupom(textoBruto);
  const tituloExtraido = extrairTitulo(textoBruto);

  // Se veio de /social/<perfil>?ref=... (feed geral) e o item retornado nao bate com o titulo (ex: oferta expirada no feed), cai na busca do produto ou central de cupons
  if (urlExpandida.includes("_from_social_feed=1")) {
    const palavrasTitulo = tituloExtraido
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !/^(novos|cupons|meli|mercado|livre|oferta|baixou|preco)$/.test(w));
    const urlNorm = urlExpandida.toLowerCase();
    const bateComProduto = palavrasTitulo.some((w) => urlNorm.includes(w));
    if (!bateComProduto && /cupons?\s+no\s+meli|novos\s+cupons/i.test(tituloExtraido)) {
      urlExpandida = "https://www.mercadolivre.com.br/cupons";
    }
  }

  const meta = urlExpandida ? await extrairMetadadosUrl(urlExpandida) : { imagemUrl: "", tituloPagina: "" };
  const tituloPareceSoChamada =
    /\b(?:corree+|t[aá]\s+dad[ao]|pra\s+gelar|chega\s+de|a\s+maleta\s+da|menor\s+valor|pre[cç][aã]o)\b/i.test(
      tituloExtraido
    );
  const titulo =
    (tituloExtraido === "Oferta sem titulo" || tituloPareceSoChamada) &&
    meta.tituloPagina &&
    meta.tituloPagina.length >= 8 &&
    !/^(mercado\s*livre|amazon|shopee|aliexpress)/i.test(meta.tituloPagina)
      ? meta.tituloPagina.slice(0, 140)
      : tituloExtraido;

  const conv = urlExpandida
    ? await finalizarLinkAfiliado(converterLinkAfiliado(urlExpandida, marca), urlExpandida)
    : { urlAfiliado: "", loja: "outra" as LojaDetectada, convertido: false };

  const hashDedup = extrairHashDedup(urlExpandida || titulo, titulo);

  const preview = formatarMensagemOferta(
    {
      titulo,
      loja: conv.loja,
      preco,
      preco_antigo: precoAntigo,
      desconto_pct: descontoPct,
      cupom,
      url_afiliado: conv.urlAfiliado || urlEncontrada,
    imagem_url: meta.imagemUrl,
    },
    marca.template_mensagem
  );

  return {
    titulo,
    loja: conv.loja,
    preco,
    preco_antigo: precoAntigo,
    desconto_pct: descontoPct,
    cupom,
    url_original: urlExpandida || urlEncontrada,
    url_afiliado: conv.urlAfiliado || urlEncontrada,
    imagem_url: meta.imagemUrl,
    convertido: conv.convertido,
    hash_dedup: hashDedup,
    preview_mensagem: preview,
  };
}
