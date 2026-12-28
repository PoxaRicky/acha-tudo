import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NOME, usuarioPorCookie } from "@/lib/auth";
import { tokenDoPedido, validarTokenApi } from "@/lib/api-tokens";
import { ehChamadaInterna } from "@/lib/segredo-interno";

/**
 * Tudo exige login (negacao por padrao), telas e /api. O layout sozinho nao basta: o Next monta a
 * tela junto com ele e os dados iam na resposta que mandava para o login.
 * Na /api, sem login: so entrar/instalar, o comeco e o "reportar cupom" da vitrine publica.
 * A /api/v1 tambem aceita token de API.
 * Chamadas entre os processos locais usam o segredo interno (dados/segredo-interno).
 */
export const config = {
  matcher: "/((?!_next/static/|_next/image).*)",
  runtime: "nodejs",
};

const ROTAS_PUBLICAS: Array<{ metodos: string[]; rota: RegExp }> = [
  { metodos: ["GET", "POST"], rota: /^\/api\/auth\/?$/ },
  { metodos: ["GET"], rota: /^\/api\/vivo\/?$/ },
  { metodos: ["GET"], rota: /^\/api\/midia\/[^/]+\/?$/ },
  // Seguir no X vem antes de criar a conta. Com a conta criada, a propria rota pede login
  { metodos: ["POST"], rota: /^\/api\/comeco\/?$/ },
  { metodos: ["POST"], rota: /^\/api\/cupons\/[^/]+\/reportar\/?$/ },
];

/** O que qualquer pessoa abre: vitrine, bio, links dos grupos, entrar, instalar, termos e os desenhos. */
const TELAS_PUBLICAS = /^\/(vitrine|bio|instalar(\/[^/]+)?|entrar(\/[^/]+)?|termos|logo|icon\.svg|l\/[^/]+|ir\/[^/]+|logos\/[^/]+)\/?$/;

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

function hostname(valor: string): string {
  const v = valor.trim().toLowerCase();
  if (!v) return "";
  try {
    return new URL(v.includes("://") ? v : `http://${v}`).hostname.replace(/^\[|\]$/g, "");
  } catch {
    return "";
  }
}

function hostsPermitidos(): Set<string> {
  const lista = new Set(["localhost", "127.0.0.1", "::1"]);
  const appUrl = hostname(process.env.NEXT_PUBLIC_APP_URL || "");
  if (appUrl) lista.add(appUrl);
  for (const h of (process.env.PEGA_HOSTS_PERMITIDOS || "").split(",")) {
    const nome = hostname(h);
    if (nome) lista.add(nome);
  }
  return lista;
}

function erro(status: number, mensagem: string) {
  return NextResponse.json({ erro: mensagem }, { status });
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!/^\/api(\/|$)/.test(pathname)) {
    if (TELAS_PUBLICAS.test(pathname) || usuarioPorCookie(req.cookies.get(COOKIE_NOME)?.value)) return NextResponse.next();
    // Mostra o login no mesmo endereco: redirecionar daqui levaria a localhost, mesmo atras de um dominio
    // Sempre http: atras de um proxy com HTTPS o endereco chega como https://localhost, e o painel so fala http
    const entrar = new URL("/entrar", req.url);
    entrar.protocol = "http:";
    return NextResponse.rewrite(entrar);
  }
  const metodo = req.method.toUpperCase();
  const permitidos = hostsPermitidos();

  // 1. Host: barra DNS rebinding (um site que aponta o proprio dominio para 127.0.0.1)
  const host = hostname(req.headers.get("host") || "");
  if (!permitidos.has(host)) {
    return erro(
      403,
      `Endereco nao permitido (${host || "sem host"}). Se voce acessa o painel por dominio ou IP, coloque-o em NEXT_PUBLIC_APP_URL ou PEGA_HOSTS_PERMITIDOS no .env e reinicie.`
    );
  }

  // 2. Processos locais (coletor, servico do WhatsApp)
  if (ehChamadaInterna(req.headers)) return NextResponse.next();

  // 3. /api/v1 com token de API (extensao, n8n, IA). Token nao e enviado sozinho pelo navegador,
  //    entao nao precisa da checagem de origem.
  if ((pathname.startsWith("/api/v1/") || pathname === "/api/mcp") && validarTokenApi(tokenDoPedido(req.headers))) {
    return NextResponse.next();
  }

  // 4. Daqui pra baixo vale o cookie do navegador: bloqueia pedidos vindos de outros sites
  if (!METODOS_SEGUROS.has(metodo)) {
    const origem = req.headers.get("origin");
    const deOutroSite = origem
      ? origem === "null" || !permitidos.has(hostname(origem))
      : req.headers.get("sec-fetch-site") === "cross-site";
    if (deOutroSite) return erro(403, "Pedido de outro site bloqueado.");
    const tipo = (req.headers.get("content-type") || "").toLowerCase();
    if (tipo && !tipo.startsWith("application/json")) {
      return erro(415, "Envie o corpo como application/json.");
    }
  }

  if (ROTAS_PUBLICAS.some((r) => r.metodos.includes(metodo) && r.rota.test(pathname))) {
    return NextResponse.next();
  }

  if (usuarioPorCookie(req.cookies.get(COOKIE_NOME)?.value)) return NextResponse.next();

  return erro(401, pathname.startsWith("/api/v1/") || pathname === "/api/mcp"
    ? "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..."
    : "Faca login no painel.");
}
