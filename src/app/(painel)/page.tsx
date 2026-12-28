import { redirect } from "next/navigation";
import { TelaInicio } from "@/components/inicio/tela";
import { usuarioAtual } from "@/lib/auth";
import { lerInicio } from "@/lib/inicio";

export const dynamic = "force-dynamic";

export default async function Inicio({ searchParams }: { searchParams: Promise<{ colar?: string | string[] }> }) {
  // O botao de favoritos salvo antes do Inicio existir abre /?colar=...
  const { colar } = await searchParams;
  if (typeof colar === "string" && colar) redirect(`/ofertas?colar=${encodeURIComponent(colar.slice(0, 4000))}`);
  const usuario = await usuarioAtual();
  if (!usuario) redirect("/entrar");
  const nome = usuario.nome.trim().split(/\s+/)[0] || "";
  return <TelaInicio d={await lerInicio()} nome={nome} />;
}
