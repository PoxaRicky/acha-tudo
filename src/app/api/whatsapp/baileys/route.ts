import { NextResponse } from "next/server";
import { ehUsuarioPrincipal, usuarioAtual } from "@/lib/auth";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
const WA_TOKEN = process.env.WHATSAPP_TOKEN || "";

function headers() {
  return {
    "Content-Type": "application/json",
    ...(WA_TOKEN ? { "x-whatsapp-token": WA_TOKEN } : {}),
  };
}

export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  const ehDono = ehUsuarioPrincipal(usuario?.id);
  const uidEscopo = usuario && !ehDono ? usuario.id : "";
  const prefixo = uidEscopo ? `u_${uidEscopo}_` : "";

  const { searchParams } = new URL(req.url);
  const conviteJid = searchParams.get("convite");
  const instancia = searchParams.get("instancia") || (prefixo ? `${prefixo}principal` : "");
  const forcar = searchParams.get("forcar") || "";

  if (conviteJid) {
    try {
      const qs = new URLSearchParams({ jid: conviteJid });
      if (instancia) qs.set("instancia", instancia);
      const res = await fetch(`${WA_URL}/convite?${qs.toString()}`, {
        headers: headers(),
      });
      const data = await res.json().catch(() => ({}));
      return NextResponse.json(data, { status: res.status });
    } catch {
      return NextResponse.json({ erro: "Servico do WhatsApp offline." }, { status: 503 });
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const qsGrupos = new URLSearchParams();
    if (instancia) qsGrupos.set("instancia", instancia);
    if (forcar === "1") qsGrupos.set("forcar", "1");
    const gruposUrl = `${WA_URL}/grupos${qsGrupos.toString() ? `?${qsGrupos.toString()}` : ""}`;
    const statusUrl = uidEscopo
      ? `${WA_URL}/status?usuario_id=${encodeURIComponent(uidEscopo)}`
      : `${WA_URL}/status`;
    const [stRes, grRes] = await Promise.all([
      fetch(statusUrl, { headers: headers(), signal: controller.signal, cache: "no-store" }),
      fetch(gruposUrl, { headers: headers(), signal: controller.signal, cache: "no-store" }).catch(() => null),
    ]);
    clearTimeout(timer);
    if (!stRes.ok) {
      return NextResponse.json({ online: false, estado: "offline", grupos: [], instancias: [] });
    }
    const status = (await stRes.json()) as {
      estado?: string;
      qr?: string | null;
      numero?: string | null;
      instancias?: Array<{ id: string; nome: string; estado: string; qr: string | null; numero: string | null }>;
      [k: string]: unknown;
    };
    const gruposData = grRes && grRes.ok ? ((await grRes.json()) as { grupos?: Array<{ instancia?: string }> }) : { grupos: [] };
    const todasInstancias = status.instancias || [];
    const instanciasUsuario = prefixo
      ? todasInstancias.filter((i) => i.id.startsWith(prefixo))
      : todasInstancias.filter((i) => !i.id.startsWith("u_"));
    const primeira = instanciasUsuario[0];
    const gruposUsuario = (gruposData.grupos || []).filter((g) =>
      prefixo ? (g.instancia || "").startsWith(prefixo) : !(g.instancia || "").startsWith("u_")
    );

    return NextResponse.json({
      online: true,
      ...status,
      estado: primeira?.estado || (prefixo ? "desconectado" : status.estado),
      qr: primeira?.qr ?? (prefixo ? null : status.qr),
      numero: primeira?.numero ?? (prefixo ? null : status.numero),
      instancias: instanciasUsuario,
      grupos: gruposUsuario,
    });
  } catch {
    return NextResponse.json({
      online: false,
      estado: "offline",
      qr: null,
      numero: null,
      grupos: [],
      instancias: [],
    });
  }
}

export async function POST(req: Request) {
  const usuario = await usuarioAtual();
  const ehDono = ehUsuarioPrincipal(usuario?.id);
  const uidEscopo = usuario && !ehDono ? usuario.id : "";
  const prefixo = uidEscopo ? `u_${uidEscopo}_` : "";

  const body = (await req.json().catch(() => ({}))) as {
    acao?: "conectar" | "desconectar" | "espelho" | "enviar";
    instancia?: string;
    nova?: boolean;
    nome?: string;
    grupos?: string[];
    destino?: string;
    texto?: string;
    imagem_url?: string;
    usuario_id?: string;
  };
  const acao = body.acao || "conectar";
  const payload = { ...body };
  if (acao === "espelho") {
    payload.usuario_id = uidEscopo;
  }
  if (prefixo && (acao === "conectar" || acao === "desconectar" || acao === "enviar")) {
    const rawInst = payload.instancia || "principal";
    payload.instancia = rawInst.startsWith(prefixo) ? rawInst : `${prefixo}${rawInst}`;
    if (acao === "conectar" && !payload.nome) {
      payload.nome = `WhatsApp ${usuario?.nome || "Usuário"}`;
    }
  }

  try {
    const res = await fetch(`${WA_URL}/${acao}`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json(
      {
        erro: "Servico local do WhatsApp nao esta rodando. Execute: npm run tudo",
      },
      { status: 503 }
    );
  }
}
