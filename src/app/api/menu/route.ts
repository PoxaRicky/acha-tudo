import { NextResponse } from "next/server";
import { totalNaoLidas } from "@/lib/conversas";
import { canaisLigados, lerWhatsapp } from "@/lib/estado-painel";

export const dynamic = "force-dynamic";

/** O que muda no menu com a pagina parada: WhatsApp ligado ou nao, canais em uso e conversas por ler. */
export async function GET() {
  const whatsapp = await lerWhatsapp();
  return NextResponse.json({ whatsapp, canais: canaisLigados(whatsapp.conectado), conversas: totalNaoLidas() });
}
