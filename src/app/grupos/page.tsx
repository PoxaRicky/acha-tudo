import Link from "next/link";
import { ArrowUpRight, Flame, Users } from "lucide-react";
import { comContextoUsuario } from "@/lib/auth";
import { getConfigOperacao } from "@/lib/db";
import { getDbV3 } from "@/lib/db-v3";

export const dynamic = "force-dynamic";

interface CampanhaResumo {
  campanha_slug: string;
  campanha_nome: string;
  total_grupos: number;
  vagas_abertas: number;
  cliques: number;
}

export default async function GruposLinkTreePage() {
  return comContextoUsuario(async () => {
    const config = getConfigOperacao();
    const db = getDbV3();

    const campanhas = db
      .prepare(
        `SELECT
           campanha_slug,
           MAX(campanha_nome) as campanha_nome,
           COUNT(*) as total_grupos,
           SUM(MAX(0, limite_membros - membros_atuais)) as vagas_abertas,
           SUM(cliques) as cliques
         FROM grupos_cascata
         WHERE ativo = 1
         GROUP BY campanha_slug
         ORDER BY MAX(criado_em) DESC`
      )
      .all() as unknown as CampanhaResumo[];

    return (
      <div className="min-h-screen bg-fundo px-4 py-12 text-tinta">
        <div className="mx-auto max-w-lg">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-acao text-acao-texto shadow-sm">
              <Flame className="h-7 w-7" />
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight">
              {config.nome_vitrine}
            </h1>
            <p className="mt-1.5 text-sm text-tinta-2">
              Entre nos grupos oficiais de ofertas · Redirecionamento automático para grupos com vaga
            </p>
          </div>

          {campanhas.length === 0 ? (
            <div className="caixa p-8 text-center">
              <Users className="mx-auto h-7 w-7 text-tinta-3" />
              <p className="mt-3 text-sm font-medium text-tinta-2">
                Nenhum grupo público configurado ainda.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {campanhas.map((c) => (
                <a
                  key={c.campanha_slug}
                  href={`/entrar/${c.campanha_slug}?utm_source=linktree`}
                  className="caixa caixa-viva flex items-center justify-between gap-4 p-4 transition hover:border-fogo"
                >
                  <div>
                    <h2 className="font-display text-base font-bold text-tinta">
                      {c.campanha_nome}
                    </h2>
                    <p className="mt-0.5 text-xs text-tinta-3">
                      {c.total_grupos} grupo(s) ·{" "}
                      {c.vagas_abertas > 0
                        ? `${c.vagas_abertas} vagas disponíveis`
                        : "Direcionamento automático"}
                    </p>
                  </div>
                  <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-[10px] bg-acao px-3.5 text-xs font-semibold text-acao-texto">
                    <span>Entrar</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </a>
              ))}
            </div>
          )}

          <div className="mt-8 text-center">
            <Link
              href="/vitrine"
              className="text-xs font-semibold text-tinta-2 underline underline-offset-4 hover:text-tinta"
            >
              Ver vitrine de ofertas →
            </Link>
          </div>
        </div>
      </div>
    );
  });
}
