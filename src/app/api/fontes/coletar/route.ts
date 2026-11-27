import { comContextoUsuario, ehUsuarioPrincipal, getDbAuth, usuarioAtual } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDb, userDbStorage, type Fonte } from "@/lib/db";
import { coletarFonteRss, type ResultadoColeta } from "@/lib/coletor";

export const dynamic = "force-dynamic";

let coletandoAgora = false;
let ultimaExecucao: string | null = null;
let novasUltima = 0;
let duplicadasUltima = 0;

async function _GET() {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) as total FROM fontes WHERE tipo = 'rss' AND ativa = 1")
    .get() as { total: number };
  return NextResponse.json({
    rodando: coletandoAgora,
    ultima_execucao: ultimaExecucao,
    novas_ultima: novasUltima,
    duplicadas_ultima: duplicadasUltima,
    fontes_ativas: row.total,
    intervalo_segundos: 20,
  });
}

async function _POST(req: Request) {
  const db = getDb();
  const body = (await req.json().catch(() => ({}))) as {
    fonte_id?: string;
    automatico?: boolean;
  };

  if (coletandoAgora && body.automatico) {
    return NextResponse.json({ pulado: true, motivo: "Coleta anterior ainda em andamento.", resultados: [] });
  }

  const fontes = (
    body.fonte_id
      ? db.prepare("SELECT * FROM fontes WHERE id = ?").all(body.fonte_id)
      : db.prepare("SELECT * FROM fontes WHERE tipo = 'rss' AND ativa = 1").all()
  ) as unknown as Fonte[];

  // Dispara tambem re-sincronizacao do historico recente dos grupos espelhados no WhatsApp
  const waUrl = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
  let espelhoNovas = 0;
  try {
    const rEsp = await fetch(`${waUrl}/espelho/sincronizar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(6000),
    });
    if (rEsp.ok) {
      const dEsp = (await rEsp.json().catch(() => ({}))) as { processadas?: number };
      espelhoNovas = dEsp.processadas || 0;
    }
  } catch {
    /* servico WA offline ou ocupado */
  }

  if (fontes.length === 0) {
    return NextResponse.json({ resultados: [], novas: espelhoNovas, duplicadas: 0 });
  }

  coletandoAgora = true;
  try {
    const settled = await Promise.allSettled(fontes.map((f) => coletarFonteRss(f)));
    const resultados: ResultadoColeta[] = settled.map((item, i) => {
      if (item.status === "fulfilled") return item.value;
      return {
        fonte_id: fontes[i].id,
        fonte_nome: fontes[i].nome,
        lidas: 0,
        novas: 0,
        duplicadas: 0,
        filtradas: 0,
        erro: item.reason instanceof Error ? item.reason.message : "Erro inesperado na coleta.",
      };
    });

    const novas = resultados.reduce((acc, r) => acc + (r.novas || 0), 0);
    const duplicadas = resultados.reduce((acc, r) => acc + (r.duplicadas || 0), 0);
    let novasExtras = 0;

    // No ciclo automatico (tudo.mjs sem cookie), tambem coleta fontes ativas dos usuarios secundarios
    if (body.automatico && !(await usuarioAtual())) {
      try {
        const usuarios = getDbAuth()
          .prepare("SELECT id FROM usuarios")
          .all() as Array<{ id: string }>;
        for (const u of usuarios) {
          if (ehUsuarioPrincipal(u.id)) continue;
          await userDbStorage.run(u.id, async () => {
            const udb = getDb();
            const uFontes = udb
              .prepare("SELECT * FROM fontes WHERE tipo = 'rss' AND ativa = 1")
              .all() as unknown as Fonte[];
            const uSettled = await Promise.allSettled(uFontes.map((f) => coletarFonteRss(f)));
            for (const item of uSettled) {
              if (item.status === "fulfilled") novasExtras += item.value.novas || 0;
            }
          });
        }
      } catch {
        /* segue sem travar ciclo principal */
      }
    }

    ultimaExecucao = new Date().toISOString();
    novasUltima = novas + novasExtras;
    duplicadasUltima = duplicadas;

    return NextResponse.json({ resultados, novas: novas + novasExtras, duplicadas });
  } finally {
    coletandoAgora = false;
  }
}

export async function GET(...args: Parameters<typeof _GET>) {
  return comContextoUsuario(() => _GET(...args));
}

export async function POST(...args: Parameters<typeof _POST>) {
  return comContextoUsuario(() => _POST(...args));
}
