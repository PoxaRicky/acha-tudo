import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db";

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Remove fotos antigas (> 7 dias) em dados/midia que nao pertencem a nenhuma oferta ativa
 * e apaga ofertas descartadas com mais de 7 dias para manter disco e banco sempre leves.
 */
export function limparMidiaEHistoricoAntigo(): { arquivosRemovidos: number; descartadasRemovidas: number } {
  let arquivosRemovidos = 0;
  let descartadasRemovidas = 0;

  try {
    const db = getDb();
    const limiteIso = new Date(Date.now() - SETE_DIAS_MS).toISOString();

    const r = db
      .prepare("DELETE FROM ofertas WHERE status = 'descartada' AND criado_em < ?")
      .run(limiteIso);
    descartadasRemovidas = Number(r.changes || 0);

    const midiaDir = path.join(process.cwd(), "dados", "midia");
    if (fs.existsSync(midiaDir)) {
      const emUso = new Set<string>();
      const linhas = db
        .prepare("SELECT imagem_url FROM ofertas WHERE imagem_url LIKE '/api/midia/%'")
        .all() as Array<{ imagem_url: string }>;
      for (const l of linhas) {
        const nome = l.imagem_url.replace(/^\/api\/midia\//, "").trim();
        if (nome) emUso.add(nome);
      }

      const agora = Date.now();
      for (const arquivo of fs.readdirSync(midiaDir)) {
        if (emUso.has(arquivo)) continue;
        const completo = path.join(midiaDir, arquivo);
        try {
          const st = fs.statSync(completo);
          if (st.isFile() && agora - st.mtimeMs > SETE_DIAS_MS) {
            fs.unlinkSync(completo);
            arquivosRemovidos++;
          }
        } catch {
          /* ignora arquivo ocupado */
        }
      }
    }
  } catch {
    /* nao interrompe o relogio */
  }

  return { arquivosRemovidos, descartadasRemovidas };
}
