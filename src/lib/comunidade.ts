import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gravarChave, lerChave } from "./db";
import { NOVIDADE_ATUAL, versaoMaior, type Novidade } from "./novidades";

// O projeto no GitHub, so leitura e sem login: estrelas, versao nova e ajustes que ainda nao estao aqui.

const REPO = "matheusmongarde/pega-oferta";
const CABECALHOS = { accept: "application/vnd.github+json", "user-agent": "pega-oferta-painel", "x-github-api-version": "2022-11-28" };

export interface Estrelas {
  total: number;
  forks: number;
  url: string;
}
export type Ajustes = { novos: number; titulos: string[] } | null;

const buscar = (url: string) => fetch(url, { headers: CABECALHOS, signal: AbortSignal.timeout(8_000), cache: "no-store" });

/** Le no maximo uma vez a cada `vale` ms. Varias telas ao mesmo tempo esperam a mesma leitura; se falhar, fica o que ja tinha. */
function comMemoria<T>(vale: number, ler: (antes: T | null) => Promise<T | null>) {
  let em = 0;
  let dado: T | null = null;
  let lendo: Promise<T | null> | null = null;
  return () => {
    if (Date.now() - em < vale) return Promise.resolve(dado);
    lendo ??= ler(dado)
      .catch(() => dado)
      .then((novo) => {
        em = Date.now();
        lendo = null;
        return (dado = novo);
      });
    return lendo;
  };
}

/** Contador publico do shields.io, de reserva: o GitHub sem login so deixa 60 leituras por hora. */
async function contar(oQue: "stars" | "forks"): Promise<number | null> {
  const r = await buscar(`https://img.shields.io/github/${oQue}/${REPO}.json`).catch(() => null);
  const v = r?.ok ? String(((await r.json()) as { value?: string }).value ?? "") : "";
  // Acima de mil ele arredonda ("1.2k"): ai nao serve
  return /^\d+$/.test(v) ? Number(v) : null;
}

export const lerEstrelas = comMemoria<Estrelas>(5 * 60_000, async (memoria) => {
  const antes = memoria ?? (JSON.parse(lerChave("comunidade_estrelas") || "null") as Estrelas | null);
  const url = `https://github.com/${REPO}`;
  let novo: Estrelas | null = null;
  const r = await buscar(`https://api.github.com/repos/${REPO}`).catch(() => null);
  if (r?.ok) {
    const repo = (await r.json()) as { stargazers_count: number; forks_count: number };
    novo = { total: repo.stargazers_count, forks: repo.forks_count, url };
  } else {
    const [total, forks] = await Promise.all([contar("stars"), contar("forks")]);
    if (total !== null) novo = { total, forks: forks ?? antes?.forks ?? 0, url };
  }
  if (novo && (novo.total !== antes?.total || novo.forks !== antes?.forks)) gravarChave("comunidade_estrelas", JSON.stringify(novo));
  return novo ?? antes;
});

/** Ajustes que ja estao no GitHub e ainda nao estao aqui. null = sem git, ou o GitHub nao conhece o que roda aqui. */
export const lerAjustes = comMemoria<NonNullable<Ajustes>>(30 * 60_000, async (antes) => {
  const { stdout } = await promisify(execFile)("git", ["rev-parse", "HEAD"], { timeout: 3_000 });
  const daqui = stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(daqui)) return null;
  const r = await buscar(`https://api.github.com/repos/${REPO}/compare/${daqui}...main`);
  if (!r.ok) return r.status === 404 ? null : antes;
  const c = (await r.json()) as { ahead_by: number; commits: Array<{ commit: { message: string } }> };
  return { novos: c.ahead_by, titulos: c.commits.slice(-8).reverse().map((x) => x.commit.message.split("\n")[0].slice(0, 140)) };
});

/** A versao nova que ja saiu, com o que mudou. null = nenhuma maior que esta. O texto vem de fora: so entra no formato certo. */
export const lerVersaoNova = comMemoria<Novidade>(10 * 60_000, async (antes) => {
  const r = await buscar(`https://raw.githubusercontent.com/${REPO}/main/src/lib/novidades.json`);
  if (!r.ok) return r.status === 404 ? null : antes;
  const n = ((await r.json()) as Array<Partial<Novidade>>)?.[0];
  if (typeof n?.versao !== "string" || !/^\d+(\.\d+){0,2}$/.test(n.versao) || typeof n.titulo !== "string" || !Array.isArray(n.itens)) return null;
  if (!versaoMaior(n.versao, NOVIDADE_ATUAL)) return null;
  return { versao: n.versao, data: "", titulo: n.titulo.slice(0, 120), itens: n.itens.filter((x) => typeof x === "string").slice(0, 20).map((x) => x.slice(0, 240)) };
});

export async function lerComunidade() {
  const [estrelas, ajustes, nova] = await Promise.all([lerEstrelas(), lerAjustes(), lerVersaoNova()]);
  return { estrelas, ajustes, nova };
}
export type Comunidade = Awaited<ReturnType<typeof lerComunidade>>;
