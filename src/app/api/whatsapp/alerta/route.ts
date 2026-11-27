import { NextResponse } from "next/server";
import { getConfigAutomacao } from "@/lib/db-v4";
import { enviarAlertaSistema } from "@/lib/disparador";

const ultimoAlertaPorInstancia = new Map<string, number>();
const COOLDOWN_MS = 15 * 60_000;

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      instancia?: string;
      nome?: string;
      estado?: string;
    };
    const cfg = getConfigAutomacao();
    if (!cfg.alerta_desconexao) {
      return NextResponse.json({ ok: true, ignorado: "Alerta desativado." });
    }

    const id = body.instancia || "principal";
    const agora = Date.now();
    const ultimo = ultimoAlertaPorInstancia.get(id) || 0;
    if (agora - ultimo < COOLDOWN_MS) {
      return NextResponse.json({ ok: true, ignorado: "Em cooldown." });
    }
    ultimoAlertaPorInstancia.set(id, agora);

    const nome = body.nome || id;
    const estado = body.estado || "desconectado";
    const msg = `⚠️ *Acha-Tudo — Alerta de Conexão*\n\nA instância *${nome}* mudou para *${estado}*.\nAcesse o painel em /conexoes para reconectar via QR Code.`;
    const enviados = await enviarAlertaSistema(msg);
    return NextResponse.json({ ok: true, enviados });
  } catch (err) {
    return NextResponse.json(
      { ok: false, erro: err instanceof Error ? err.message : "Erro ao enviar alerta." },
      { status: 500 }
    );
  }
}
