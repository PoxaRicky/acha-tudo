import { getDb, type Conexao } from "./db";
import { getConfigAutomacao } from "./db-v4";

const NOMES_LOJAS: Record<string, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  awin: "Magalu / KaBuM",
  outra: "Loja",
};

const avisosExpiradosRecentes = new Map<string, number>();

export async function notificarCupomExpiradoNosGrupos(codigo: string, loja: string): Promise<number> {
  const cod = codigo.trim().toUpperCase();
  if (!cod) return 0;

  const agora = Date.now();
  const ultimo = avisosExpiradosRecentes.get(cod) || 0;
  if (agora - ultimo < 30 * 60_000) return 0;
  avisosExpiradosRecentes.set(cod, agora);

  const lojaNome = NOMES_LOJAS[loja.toLowerCase()] || loja || "Loja";
  const texto = `⚠️ *Cupom expirado!*\n\nO cupom *${cod}* (${lojaNome}) infelizmente encerrou/acabou.\nFique de olho que já já chegam novos cupons!`;

  const waUrl = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
  const autoCfg = getConfigAutomacao();
  const destinos = (autoCfg.destinos_grupos || "")
    .split(",")
    .map((s: string) => s.trim())
    .filter(Boolean);

  let enviados = 0;
  if (destinos.length > 0) {
    for (const destino of destinos) {
      try {
        const r = await fetch(`${waUrl}/enviar`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            destino,
            texto,
            ...(autoCfg.instancia_wa ? { instancia: autoCfg.instancia_wa } : {}),
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (r.ok) enviados++;
      } catch {
        /* segue proximo */
      }
    }
    return enviados;
  }

  const db = getDb();
  const conexoes = db
    .prepare("SELECT * FROM conexoes WHERE ativa = 1 AND tipo IN ('whatsapp_baileys', 'telegram')")
    .all() as unknown as Conexao[];

  for (const c of conexoes) {
    if (!c.destino) continue;
    if (c.tipo === "whatsapp_baileys") {
      try {
        const r = await fetch(`${waUrl}/enviar`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            destino: c.destino,
            texto,
            ...(c.instancia ? { instancia: c.instancia } : {}),
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (r.ok) enviados++;
      } catch {
        /* segue */
      }
    }
  }
  return enviados;
}
