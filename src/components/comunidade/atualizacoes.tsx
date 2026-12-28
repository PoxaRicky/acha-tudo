"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Star } from "lucide-react";
import { useLeitura } from "@/lib/ao-vivo";
import type { Comunidade } from "@/lib/comunidade";
import { NOVIDADES } from "@/lib/novidades";
import { MARCAS } from "./marcas";

const COMANDO = "git pull && npm install && npm run tudo";
const REDES = [
  { id: "x", nome: "Onde eu solto os projetos", acao: "Seguir @mongarde", link: "https://x.com/intent/follow?screen_name=mongarde" },
  { id: "youtube", nome: "Aprenda como eu faço", acao: "Ver no YouTube", link: "https://www.youtube.com/@mongarde" },
  { id: "instagram", nome: "O que vem por aí", acao: "Seguir @mongarde_", link: "https://instagram.com/mongarde_" },
  { id: "cafe", nome: "Te ajudou?", acao: "Pagar um café", link: "https://deidegraca.com.br" },
] as const;

/** Numero que anda ate o valor novo, em vez de pular. */
function useContador(alvo: number) {
  const [v, setV] = useState(0);
  const agora = useRef(0);
  useEffect(() => {
    const de = agora.current;
    if (de === alvo) return;
    const parado = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const inicio = performance.now();
    const dura = parado ? 1 : Math.min(1400, 300 + Math.abs(alvo - de) * 40);
    let quadro = 0;
    const passo = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - inicio) / dura));
      agora.current = Math.round(de + (alvo - de) * (1 - (1 - p) ** 3));
      setV(agora.current);
      if (p < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [alvo]);
  return v;
}

function Itens({ itens }: { itens: string[] }) {
  return (
    <ul className="at-itens">
      {itens.map((t) => (
        <li key={t}>
          <Check aria-hidden />
          {t}
        </li>
      ))}
    </ul>
  );
}

function Atualizar() {
  const [copiou, setCopiou] = useState(false);
  return (
    <div className="at-comando">
      <p>Pare o Pega Oferta, copie a pasta dados e rode no terminal, dentro da pasta dele:</p>
      <code>{COMANDO}</code>
      <button
        type="button"
        className="fn-bot is-forte"
        onClick={async () => {
          await navigator.clipboard.writeText(COMANDO).catch(() => {});
          setCopiou(true);
          window.setTimeout(() => setCopiou(false), 1500);
        }}
      >
        {copiou ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copiou ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

/** Tudo numa tela: quem fez e as redes em cima; a caixa da versao e a balanca das estrelas embaixo. */
export function TelaAtualizacoes() {
  const vivo = useLeitura<Comunidade>("/api/comunidade", 60_000);
  const estrelas = useContador(vivo?.estrelas?.total ?? 0);
  const [escolhida, escolher] = useState("");
  const nova = vivo?.nova;
  const versoes = nova ? [nova, ...NOVIDADES] : NOVIDADES;
  const aberta = versoes.find((v) => v.versao === escolhida) || versoes[0];
  const ajustes = !nova && aberta === NOVIDADES[0] && vivo?.ajustes?.novos ? vivo.ajustes : null;

  return (
    <div className="at">
      <section className="at-eu" aria-label="Quem fez">
        <div>
          <img src="https://github.com/matheusmongarde.png?size=320" alt="" width={120} height={120} />
          <h2>
            <small>Quem fez</small>
            Matheus Mongarde
          </h2>
        </div>
        <ul>
          {REDES.map((r) => (
            <li key={r.id} className={`is-${r.id}`}>
              <a href={r.link} target="_blank" rel="noreferrer">
                {MARCAS[r.id]}
                <strong>{r.nome}</strong>
                <span>{r.acao}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="at-caixa">
        <div className="at-rotulo">
          <header>
            <b className="num">{aberta.versao}</b>
            <h2>
              {aberta === nova && <small>Saiu versão nova</small>}
              {ajustes ? (ajustes.novos === 1 ? "1 ajuste novo no GitHub" : `${ajustes.novos} ajustes novos no GitHub`) : aberta.titulo}
            </h2>
            <div role="group" aria-label="Versão">
              {versoes.map((v) => (
                <button key={v.versao} type="button" className="num" aria-pressed={v === aberta} onClick={() => escolher(v.versao)}>
                  {v.versao}
                </button>
              ))}
            </div>
          </header>
          <Itens key={aberta.versao} itens={ajustes ? ajustes.titulos : aberta.itens} />
          {(aberta === nova || ajustes) && <Atualizar />}
        </div>
      </section>

      <section className="at-balanca" aria-label="Estrelas no GitHub">
        {vivo && !vivo.estrelas ? (
          <p>O GitHub não respondeu. Tento de novo daqui a pouco.</p>
        ) : (
          <>
            <strong className="num">
              <Star aria-hidden />
              {estrelas.toLocaleString("pt-BR")}
            </strong>
            <span>
              <i aria-hidden /> estrelas ao vivo
            </span>
            <a href={vivo?.estrelas?.url || "https://github.com/matheusmongarde/pega-oferta"} target="_blank" rel="noreferrer">
              Dar uma estrela
            </a>
          </>
        )}
      </section>
    </div>
  );
}
