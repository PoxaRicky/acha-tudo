import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

async function _GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const jid = (searchParams.get("jid") || "").trim();
  try {
    const r = await fetch(`${WA_URL}/enviados${jid ? `?jid=${encodeURIComponent(jid)}` : ""}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return NextResponse.json({ mensagens: [] });
    const d = (await r.json()) as { mensagens?: unknown[] };
    return NextResponse.json({ mensagens: (d.mensagens || []).slice(0, 5) });
  } catch {
    return NextResponse.json({ mensagens: [] });
  }
}

async function _POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    destinos?: string[];
    texto?: string;
    imagem_url?: string;
    instancia?: string;
    responder_key?: Record<string, unknown>;
    responder_texto?: string;
  };

  const destinos = Array.from(new Set((body.destinos || []).map((d) => d.trim()).filter(Boolean)));
  const texto = (body.texto || "").trim();
  if (destinos.length === 0 || !texto) {
    return NextResponse.json({ erro: "Informe pelo menos 1 grupo e o texto da mensagem." }, { status: 400 });
  }

  let enviados = 0;
  const erros: string[] = [];
  for (const destino of destinos) {
    try {
      const r = await fetch(`${WA_URL}/enviar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destino,
          texto,
          ...(body.imagem_url?.trim() ? { imagem_url: body.imagem_url.trim() } : {}),
          ...(body.instancia?.trim() ? { instancia: body.instancia.trim() } : {}),
          ...(body.responder_key ? { responder_key: body.responder_key } : {}),
          ...(body.responder_texto ? { responder_texto: body.responder_texto } : {}),
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (r.ok) enviados++;
      else erros.push(`${destino}: HTTP ${r.status}`);
    } catch (e) {
      erros.push(`${destino}: ${e instanceof Error ? e.message : "erro"}`);
    }
  }

  return NextResponse.json({ ok: enviados > 0, enviados, erros });
}

export async function GET(...args: Parameters<typeof _GET>) {
  return comContextoUsuario(() => _GET(...args));
}

export async function POST(...args: Parameters<typeof _POST>) {
  return comContextoUsuario(() => _POST(...args));
}

async function _PATCH(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    destino?: string;
    texto?: string;
    key?: Record<string, unknown>;
    instancia?: string;
  };
  if (!body.destino || !body.texto?.trim() || !body.key) {
    return NextResponse.json({ erro: "Informe destino, texto e key." }, { status: 400 });
  }
  const r = await fetch(`${WA_URL}/editar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const d = await r.json().catch(() => ({}));
  return NextResponse.json(d, { status: r.status });
}

export async function PATCH(...args: Parameters<typeof _PATCH>) {
  return comContextoUsuario(() => _PATCH(...args));
}
