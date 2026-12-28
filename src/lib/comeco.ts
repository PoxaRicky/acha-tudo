import { tagValida } from "./afiliado";
import { getDb, gravarChave, lerChave, type Marca } from "./db";
import { NOVIDADE_ATUAL } from "./novidades";

/** A primeira conta e o quadro de versao nova passam pelo mesmo portao: seguir no X. Fica no banco, vale em qualquer navegador. */
interface Comeco {
  seguiuEm?: string;
  versao?: string;
}

export function lerComeco(): Comeco {
  try {
    return JSON.parse(lerChave("comeco") || "{}") as Comeco;
  } catch {
    return {};
  }
}

export const gravarComeco = (m: Comeco) => gravarChave("comeco", JSON.stringify({ ...lerComeco(), ...m }));

/** Quem ja tinha conta passa pelo quadro uma vez a cada versao. */
export const faltaVerNovidade = () => lerComeco().versao !== NOVIDADE_ATUAL;

const LOJAS = { mercadolivre_tag: "Mercado Livre", amazon_tag: "Amazon", shopee_id: "Shopee", aliexpress_id: "AliExpress", awin_id: "Awin" } as const;

/** As tags de verdade (sem as de exemplo), para o quadro perguntar se ainda sao essas. */
export function tagsCadastradas(): Array<{ loja: string; tag: string }> {
  const m = getDb().prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as unknown as Marca | undefined;
  return (Object.keys(LOJAS) as Array<keyof typeof LOJAS>).map((k) => ({ loja: LOJAS[k], tag: tagValida(m?.[k]) })).filter((t) => t.tag);
}
