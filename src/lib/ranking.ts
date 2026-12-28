/** O ranking semanal do Mamãe Virei Dev (API pública, só leitura). O navegador não chama direto: o site não libera CORS. */
export const SITE_RANKING = "https://mamaevireidev.com.br";

export type Projeto = { posicao: number; nome: string; descricao: string; pontos: number; logo: string | null; link: string; /** Posições ganhas desde ontem. */ variacao: number | "novo" | null };
export type Ranking = { fechaEm: string; total: number; pagina: number; paginas: number; podio: Projeto[]; itens: Projeto[] };

type Cru = { posicao?: number; slug?: string; name?: string; description?: string; score?: number; logo_url?: string | null; variacao?: number | "novo" };

function projeto(c: Cru): Projeto | null {
  if (!c?.slug || !c.name) return null;
  return {
    posicao: Number(c.posicao) || 0,
    nome: String(c.name).split(/[:|–—]\s|\s-\s/)[0].trim().slice(0, 60),
    descricao: String(c.description ?? "").slice(0, 260),
    pontos: Number(c.score) || 0,
    // Só imagem do próprio site: nada de endereço de fora entrando no painel.
    logo: typeof c.logo_url === "string" && c.logo_url.startsWith(`${SITE_RANKING}/`) ? c.logo_url : null,
    link: `${SITE_RANKING}/p/${encodeURIComponent(c.slug)}`,
    variacao: c.variacao === "novo" || typeof c.variacao === "number" ? c.variacao : null,
  };
}

const cache = new Map<number, { em: number; dado: Ranking }>();

export async function lerRanking(pagina = 1): Promise<Ranking | null> {
  const n = Math.min(500, Math.max(1, Math.trunc(pagina) || 1));
  const guardado = cache.get(n);
  if (guardado && Date.now() - guardado.em < 60_000) return guardado.dado;
  try {
    const r = await fetch(`${SITE_RANKING}/api/ranking?escopo=semana&pagina=${n}`, { headers: { accept: "application/json", "user-agent": "pega-oferta-painel" }, signal: AbortSignal.timeout(8_000), cache: "no-store" });
    if (!r.ok) return guardado?.dado ?? null;
    const d = (await r.json()) as { fechaEm?: string; totalProdutos?: number; pagina?: number; totalPaginas?: number; podio?: Cru[]; itens?: Cru[] };
    const lista = (x?: Cru[]) => (Array.isArray(x) ? x : []).map(projeto).filter((p) => p !== null);
    const dado: Ranking = { fechaEm: String(d.fechaEm ?? ""), total: Number(d.totalProdutos) || 0, pagina: Number(d.pagina) || 1, paginas: Number(d.totalPaginas) || 1, podio: lista(d.podio).slice(0, 3), itens: lista(d.itens).slice(0, 50) };
    cache.set(n, { em: Date.now(), dado });
    return dado;
  } catch {
    return guardado?.dado ?? null;
  }
}
