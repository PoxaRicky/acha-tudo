import { redirect } from "next/navigation";
import { QuadroVersao } from "@/components/comeco/quadro";
import { AvisoVersao } from "@/components/comunidade/aviso";
import { BarraTopo } from "@/components/layout/barra-topo";
import { Sidebar } from "@/components/layout/sidebar";
import { estaInstalado, usuarioAtual } from "@/lib/auth";
import { faltaVerNovidade, lerComeco, tagsCadastradas } from "@/lib/comeco";
import { enderecoDaLogo } from "@/lib/db";
import { estadoDoPainel } from "@/lib/estado-painel";
import { NOVIDADES } from "@/lib/novidades";
import { termosAceitos } from "@/lib/termos";
import pacote from "../../../package.json";

export const dynamic = "force-dynamic";

export default async function PainelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Sem conta criada ainda: primeiro instala (cria conta, WhatsApp, tags, fontes)
  if (!estaInstalado()) {
    redirect("/instalar");
  }
  if (!(await usuarioAtual())) {
    redirect("/entrar");
  }
  // Quem atualizou ve o que mudou uma vez, com os termos novos no mesmo caminho
  if (faltaVerNovidade()) {
    return <QuadroVersao novidade={NOVIDADES[0]} jaSeguiu={Boolean(lerComeco().seguiuEm)} faltaTermos={!termosAceitos()} tags={tagsCadastradas()} />;
  }
  // Termos novos (ou nunca aceitos): le e aceita antes de usar o painel
  if (!termosAceitos()) {
    redirect("/termos");
  }
  const e = await estadoDoPainel();

  return (
    <div className="min-h-[100svh]">
      <Sidebar
        operacao={e.config.nome_vitrine}
        logoUrl={enderecoDaLogo(e.config.logo_data_url)}
        whatsapp={e.whatsapp}
        canais={e.canais}
        pedidos={e.pedidos}
        precos={e.precos}
        duvidosas={e.duvidosas}
        conversas={e.conversas}
        versao={pacote.version}
      />
      <div className="conteudo-painel flex min-h-[100svh] flex-col">
        <main className="pagina-entra mx-auto w-full flex-1 max-w-[1280px] px-4 pb-16 pt-5 sm:px-8 sm:pt-7">
          <BarraTopo />
          {children}
        </main>
      </div>
      <AvisoVersao />
    </div>
  );
}