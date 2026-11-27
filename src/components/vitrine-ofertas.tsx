"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Flame, Search, Tag, TrendingDown } from "lucide-react";

const NOMES_LOJAS: Record<string, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  awin: "Awin",
  magalu: "Magalu",
  outra: "Oferta",
};

function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor || 0);
}

export interface OfertaVitrine {
  id: string;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  imagem_url: string;
  menor_preco: boolean;
}

export function VitrineOfertas({ ofertas }: { ofertas: OfertaVitrine[] }) {
  const [busca, setBusca] = useState("");
  const [lojaAtiva, setLojaAtiva] = useState("todas");

  const lojasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const o of ofertas) set.add(o.loja || "outra");
    return Array.from(set);
  }, [ofertas]);

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return ofertas.filter((o) => {
      if (lojaAtiva !== "todas" && o.loja !== lojaAtiva) return false;
      if (q && !o.titulo.toLowerCase().includes(q) && !(o.cupom || "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [ofertas, busca, lojaAtiva]);

  if (ofertas.length === 0) {
    return (
      <div className="caixa p-12 text-center">
        <Tag className="mx-auto h-8 w-8 text-fogo" />
        <p className="mt-3 text-[15px] font-semibold">Nenhuma oferta publicada ainda.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-3" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar produto ou cupom..."
            className="h-10 w-full rounded-[10px] border border-linha-forte bg-superficie pl-9 pr-3 text-sm text-tinta placeholder:text-tinta-3 focus:border-fogo focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setLojaAtiva("todas")}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              lojaAtiva === "todas"
                ? "bg-acao text-acao-texto"
                : "border border-linha-forte bg-superficie text-tinta-2 hover:border-fogo"
            }`}
          >
            Todas ({ofertas.length})
          </button>
          {lojasDisponiveis.map((loja) => (
            <button
              key={loja}
              type="button"
              onClick={() => setLojaAtiva(loja)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                lojaAtiva === loja
                  ? "bg-acao text-acao-texto"
                  : "border border-linha-forte bg-superficie text-tinta-2 hover:border-fogo"
              }`}
            >
              {NOMES_LOJAS[loja] || loja}
            </button>
          ))}
        </div>
      </div>

      {filtradas.length === 0 ? (
        <div className="caixa p-10 text-center">
          <p className="text-sm font-medium text-tinta-2">
            Nenhuma oferta encontrada para &ldquo;{busca}&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtradas.map((o) => (
            <article key={o.id} className="caixa caixa-viva flex flex-col overflow-hidden">
              <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-linha bg-rebaixo">
                {o.imagem_url ? (
                  <img src={o.imagem_url} alt={o.titulo} className="h-full w-full bg-white object-contain p-2" />
                ) : (
                  <div className="grid h-full w-full place-items-center text-tinta-3">
                    <Flame className="h-8 w-8 opacity-40" />
                  </div>
                )}
                <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                    {NOMES_LOJAS[o.loja] || o.loja}
                  </span>
                  {o.desconto_pct ? (
                    <span className="rounded-full bg-fogo px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                      -{o.desconto_pct}%
                    </span>
                  ) : null}
                </div>
                {o.menor_preco ? (
                  <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-ok px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    <TrendingDown className="h-3 w-3" />
                    Menor preço
                  </span>
                ) : null}
              </div>

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <h2 className="line-clamp-2 min-h-[44px] text-[15px] font-semibold leading-snug text-tinta">
                    {o.titulo}
                  </h2>

                  {o.cupom ? (
                    <div className="mt-3 inline-flex items-center gap-1.5 rounded-[8px] border border-dashed border-linha-forte bg-rebaixo px-2.5 py-1 font-mono text-xs text-tinta">
                      <span className="text-tinta-3">Cupom:</span>
                      <span className="font-semibold">{o.cupom}</span>
                    </div>
                  ) : null}
                </div>

                <div className="mt-5 flex items-end justify-between gap-2 border-t border-linha pt-4">
                  <div>
                    {o.preco_antigo ? (
                      <span className="block font-mono text-xs text-tinta-3 line-through">
                        {formatarMoeda(o.preco_antigo)}
                      </span>
                    ) : null}
                    <span className="font-display text-2xl font-bold text-tinta">
                      {o.preco > 0 ? formatarMoeda(o.preco) : "Ver preço"}
                    </span>
                  </div>

                  <a
                    href={`/ir/${o.id}?origem=vitrine`}
                    target="_blank"
                    rel="noreferrer"
                    className="glow-fogo inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto transition hover:bg-acao-forte"
                  >
                    <span>Pegar</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
