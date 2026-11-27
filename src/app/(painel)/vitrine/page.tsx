import Link from "next/link";
import { getConfigOperacao, getDb, type Oferta } from "@/lib/db";
import { getDbV3, isMenorPrecoHistorico, type Cupom } from "@/lib/db-v3";
import { VitrineCupons } from "@/components/vitrine-cupons";
import { VitrineOfertas } from "@/components/vitrine-ofertas";
import { comContextoUsuario } from "@/lib/auth";
import { Flame, Users } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function VitrinePage() {
  return comContextoUsuario(async () => {
    const db = getDb();
    const dbV3 = getDbV3();
    const config = getConfigOperacao();

    const ofertas = db
      .prepare(
        "SELECT * FROM ofertas WHERE status = 'enviada' AND exemplo = 0 ORDER BY criado_em DESC LIMIT 60"
      )
      .all() as unknown as Oferta[];

    const cuponsAtivos = dbV3
      .prepare(
        "SELECT * FROM cupons WHERE status IN ('ativo', 'acabando') ORDER BY criado_em DESC LIMIT 8"
      )
      .all() as unknown as Cupom[];

    const ofertasVitrine = ofertas.map((o) => ({
      id: o.id,
      titulo: o.titulo,
      loja: o.loja,
      preco: o.preco,
      preco_antigo: o.preco_antigo,
      desconto_pct: o.desconto_pct,
      cupom: o.cupom,
      imagem_url: o.imagem_url,
      menor_preco: isMenorPrecoHistorico(o.hash_dedup, o.preco),
    }));

    return (
      <div className="min-h-screen bg-fundo text-tinta">
        <header className="border-b border-linha bg-superficie">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              {config.logo_data_url ? (
                <img
                  src={config.logo_data_url}
                  alt={config.nome_vitrine}
                  className="h-10 w-10 rounded-[11px] border border-linha object-cover"
                />
              ) : (
                <span className="glow-fogo flex h-10 w-10 items-center justify-center rounded-[11px] bg-acao text-acao-texto">
                  <Flame className="h-5 w-5" />
                </span>
              )}
              <div>
                <span className="font-display text-lg font-bold tracking-tight text-tinta">
                  {config.nome_vitrine}
                </span>
                <span className="block font-mono text-xs text-tinta-3">
                  {config.arroba_marca || "@achatudo"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/grupos"
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-acao px-3.5 py-2 text-xs font-semibold text-acao-texto transition hover:bg-acao-forte"
              >
                <Users className="h-3.5 w-3.5" />
                <span>Grupos VIP</span>
              </Link>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3.5 py-2 text-xs font-semibold text-tinta transition hover:border-fogo hover:text-fogo"
              >
                <span>← Voltar ao Painel</span>
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="mb-8">
            <p className="sobrelinha mb-2">
              OFERTAS VERIFICADAS · {config.arroba_marca || "@achatudo"}
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              {config.nome_vitrine}
              <span className="text-fogo">.</span>
            </h1>
            <p className="mt-1.5 text-[15px] text-tinta-2">{config.subtitulo_vitrine}</p>
          </div>

          <VitrineCupons cuponsIniciais={cuponsAtivos.map((c) => ({ ...c }))} />

          <VitrineOfertas ofertas={ofertasVitrine} />
        </main>
      </div>
    );
  });
}
