import { NextResponse } from "next/server";
import { entrarNaApi } from "@/lib/api-tokens";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

export async function GET(req: Request) {
  const acesso = entrarNaApi(req, "ler");
  if (acesso instanceof Response) return acesso;
  try {
    const [stRes, grRes] = await Promise.all([
      fetch(`${WA_URL}/status`, { cache: "no-store", signal: AbortSignal.timeout(20_000), headers: cabecalhosWhatsapp() }),
      fetch(`${WA_URL}/grupos?instancia=todas`, { cache: "no-store", signal: AbortSignal.timeout(20_000), headers: cabecalhosWhatsapp() }),
    ]);
    const st = stRes.ok ? await stRes.json() : { instancias: [] };
    const gr = grRes.ok ? await grRes.json() : { grupos: [] };
    return NextResponse.json({
      instancias: st.instancias || [],
      grupos: gr.grupos || [],
    });
  } catch {
    return NextResponse.json({ erro: "Servico WhatsApp offline.", instancias: [], grupos: [] }, { status: 503 });
  }
}
