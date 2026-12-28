/** Ranking ao vivo dos projetos públicos de Henrique Campos (@PoxaRicky) no GitHub. */
export const GITHUB_USER = "PoxaRicky";
export const SITE_RANKING = `https://github.com/${GITHUB_USER}?tab=repositories`;

export type Projeto = {
  posicao: number;
  nome: string;
  descricao: string;
  pontos: number;
  logo: string | null;
  link: string;
  variacao: number | "novo" | null;
};

export type Ranking = {
  fechaEm: string;
  total: number;
  pagina: number;
  paginas: number;
  podio: Projeto[];
  itens: Projeto[];
};

interface RepoGh {
  name?: string;
  description?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  html_url?: string;
  fork?: boolean;
  private?: boolean;
  created_at?: string;
  updated_at?: string;
  owner?: { avatar_url?: string };
}

let cache: { em: number; dado: Ranking } | null = null;

export async function lerRanking(pagina = 1): Promise<Ranking | null> {
  const n = Math.max(1, Math.trunc(pagina) || 1);
  if (cache && Date.now() - cache.em < 60_000) {
    return paginar(cache.dado, n);
  }
  try {
    const r = await fetch(
      `https://api.github.com/users/${GITHUB_USER}/repos?per_page=100&sort=updated`,
      {
        headers: {
          accept: "application/vnd.github+json",
          "user-agent": "acha-tudo-painel",
          "x-github-api-version": "2022-11-28",
        },
        signal: AbortSignal.timeout(8_000),
        cache: "no-store",
      }
    );
    if (!r.ok) return cache ? paginar(cache.dado, n) : null;
    const repos = (await r.json()) as RepoGh[];
    const agoraMs = Date.now();
    const trintaDiasMs = 30 * 86400_000;

    const ordenados = (Array.isArray(repos) ? repos : [])
      .filter((x) => x && x.name && !x.private)
      .sort((a, b) => {
        const stDiff = (b.stargazers_count || 0) - (a.stargazers_count || 0);
        if (stDiff !== 0) return stDiff;
        const fDiff = (b.forks_count || 0) - (a.forks_count || 0);
        if (fDiff !== 0) return fDiff;
        return Date.parse(b.updated_at || "") - Date.parse(a.updated_at || "");
      });

    const avatar = `https://github.com/${GITHUB_USER}.png?size=160`;
    const projetos: Projeto[] = ordenados.map((repo, idx) => {
      const criadoMs = Date.parse(repo.created_at || "") || 0;
      const ehNovo = criadoMs > 0 && agoraMs - criadoMs < trintaDiasMs;
      return {
        posicao: idx + 1,
        nome: String(repo.name || "").slice(0, 60),
        descricao: String(repo.description || "Projeto open-source por Henrique Campos no GitHub.").slice(0, 260),
        pontos: Number(repo.stargazers_count || 0),
        logo: repo.owner?.avatar_url || avatar,
        link: String(repo.html_url || SITE_RANKING),
        variacao: ehNovo ? "novo" : null,
      };
    });

    const completo: Ranking = {
      fechaEm: "",
      total: projetos.length,
      pagina: 1,
      paginas: Math.max(1, Math.ceil(projetos.length / 20)),
      podio: projetos.slice(0, 3),
      itens: projetos,
    };
    cache = { em: Date.now(), dado: completo };
    return paginar(completo, n);
  } catch {
    return cache ? paginar(cache.dado, n) : null;
  }
}

function paginar(completo: Ranking, pagina: number): Ranking {
  const porPagina = 20;
  const paginas = Math.max(1, Math.ceil(completo.itens.length / porPagina));
  const p = Math.min(paginas, Math.max(1, pagina));
  const ini = (p - 1) * porPagina;
  return {
    ...completo,
    pagina: p,
    paginas,
    itens: completo.itens.slice(ini, ini + porPagina),
  };
}
