"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useLeitura } from "@/lib/ao-vivo";
import type { Projeto, Ranking } from "@/lib/ranking";

const SITE = "https://github.com/PoxaRicky?tab=repositories";
const pontos = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "estrela" : "estrelas"}`;

function Logo({ p }: { p: Projeto }) {
  const [falhou, setFalhou] = useState(false);
  return p.logo && !falhou ? <img src={p.logo} alt="" loading="lazy" onError={() => setFalhou(true)} className="rk-logo" /> : <span className="rk-logo">{p.nome.slice(0, 1).toUpperCase()}</span>;
}

/** Quanto falta para zerar. So no navegador: a hora do servidor nao vale aqui. */
function Relogio({ ate }: { ate: string }) {
  const [falta, setFalta] = useState(0);
  useEffect(() => {
    const contar = () => setFalta(Math.max(0, Math.floor((new Date(ate).getTime() - Date.now()) / 1000) || 0));
    contar();
    const t = setInterval(contar, 1000);
    return () => clearInterval(t);
  }, [ate]);
  const partes = [
    [Math.floor(falta / 86400), "dias"],
    [Math.floor(falta / 3600) % 24, "horas"],
    [Math.floor(falta / 60) % 60, "min"],
    [falta % 60, "seg"],
  ] as const;
  return (
    <div className="rk-relogio" role="timer" aria-label="Tempo até o ranking zerar" style={{ visibility: falta ? "visible" : "hidden" }}>
      <span>Zera em</span>
      {partes.map(([n, nome]) => (
        <b key={nome} className="num">
          {String(n).padStart(2, "0")}
          <small>{nome}</small>
        </b>
      ))}
    </div>
  );
}

function Subiu({ v }: { v: Projeto["variacao"] }) {
  if (v === "novo") return <i className="is-novo">novo</i>;
  if (!v) return null;
  return (
    <i className={v > 0 ? "is-sobe" : "is-desce"} aria-label={v > 0 ? `Subiu ${v}` : `Desceu ${-v}`}>
      {v > 0 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
      {Math.abs(v)}
    </i>
  );
}

/** O ranking do Mamae Virei Dev: os tres primeiros em cima dos caixotes, o resto em linha. */
export function TelaRanking({ inicial, pagina }: { inicial: Ranking | null; pagina: number }) {
  const r = useLeitura<Ranking>(`/api/ranking?pagina=${pagina}`, 60_000, inicial);
  if (!r)
    return (
      <div className="vazio chapa">
        <strong>O ranking não respondeu</strong>
        <span>Tento de novo em um minuto.</span>
      </div>
    );
  return (
    <div className="rk">
      <div className="rk-topo">
        {r.fechaEm ? <Relogio ate={r.fechaEm} /> : <span className="text-xs font-semibold text-tinta-2">Sincronizado ao vivo com GitHub (@PoxaRicky) · {r.total} projetos</span>}
        <a href={SITE} target="_blank" rel="noreferrer" className="fn-bot is-forte">
          Ver no GitHub
        </a>
      </div>
      {r.podio.length > 0 && (
        <ol className="rk-podio" aria-label="Pódio da semana">
          {r.podio.map((p, i) => (
            <li key={p.link} className={`is-p${i + 1}`}>
              <a href={p.link} target="_blank" rel="noreferrer" title={p.descricao}>
                <Logo p={p} />
                <strong>{p.nome}</strong>
                <span className="num">{pontos(p.pontos)}</span>
              </a>
              <b aria-hidden>{i + 1}</b>
            </li>
          ))}
        </ol>
      )}
      <ol className="rk-lista chapa">
        {r.itens.map((p) => (
          <li key={p.link}>
            <a href={p.link} target="_blank" rel="noreferrer">
              <b className="num">{p.posicao}</b>
              <Logo p={p} />
              <span>
                <strong>{p.nome}</strong>
                <small>{p.descricao}</small>
              </span>
              <em className="num">
                {pontos(p.pontos)}
                <Subiu v={p.variacao} />
              </em>
            </a>
          </li>
        ))}
      </ol>
      <nav className="rk-pe" aria-label="Páginas do ranking">
        {r.pagina > 1 && (
          <Link href={`/ranking?pagina=${r.pagina - 1}`} className="fn-bot">
            Voltar
          </Link>
        )}
        <span className="num">
          {r.pagina} de {r.paginas}
        </span>
        {r.pagina < r.paginas && (
          <Link href={`/ranking?pagina=${r.pagina + 1}`} className="fn-bot">
            Mais projetos
          </Link>
        )}
      </nav>
    </div>
  );
}
