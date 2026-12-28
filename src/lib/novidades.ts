import lista from "./novidades.json";

/**
 * O que mudou em cada versao, a mais nova primeiro. Fica em JSON porque cada Pega Oferta instalado le este mesmo arquivo
 * no GitHub: versao maior la do que aqui = aviso de atualizacao na tela.
 * Para lancar: ponha a versao nova no topo do novidades.json e suba.
 */
export interface Novidade {
  versao: string;
  data: string;
  titulo: string;
  itens: string[];
  /** Os poucos que aparecem no quadro de quem acabou de atualizar. */
  destaques?: Array<{ icone: string; texto: string }>;
}

export const NOVIDADES: Novidade[] = lista;
export const NOVIDADE_ATUAL = NOVIDADES[0].versao;

/** "1.10" e maior que "1.9". */
export function versaoMaior(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split(".").map((n) => Number(n) || 0));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}
