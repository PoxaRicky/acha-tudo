"use client";

import { useState, useTransition, type CSSProperties } from "react";
import { BrainCircuit, Hammer, House, MessagesSquare, PackageOpen } from "lucide-react";
import { pedir } from "@/components/funil/comum";
import type { Novidade } from "@/lib/novidades";
import { Esteira, Etiquetas, Moldura, Titulo } from "./moldura";
import { Seguir } from "./seguir";

type Etapa = "seguir" | "novo" | "termos" | "tags";
const NOMES: Record<Etapa, string> = { seguir: "Seguir no X", novo: "O que mudou", termos: "Termos", tags: "Sua tag" };
const ICONES = { inicio: House, quebra: Hammer, conversas: MessagesSquare, ia: BrainCircuit };

/** Quem ja tinha conta: uma vez por versao, antes do painel. Sem fechar e sem pular o X. */
export function QuadroVersao({ novidade, jaSeguiu, faltaTermos, tags }: { novidade: Novidade; jaSeguiu: boolean; faltaTermos: boolean; tags: Array<{ loja: string; tag: string }> }) {
  const [ordem] = useState<Etapa[]>(() => (faltaTermos ? ["seguir", "novo", "termos", "tags"] : ["seguir", "novo", "tags"]));
  const [etapa, setEtapa] = useState<Etapa>("seguir");
  const [ciente, setCiente] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState("");
  const [indo, ir] = useTransition();

  // A tela de agora sai antes de a proxima entrar
  const seguir = () => {
    setErro("");
    setSaindo(true);
    window.setTimeout(() => {
      setSaindo(false);
      setEtapa(ordem[ordem.indexOf(etapa) + 1]);
      window.scrollTo(0, 0);
    }, 200);
  };
  const aceitar = () =>
    ir(async () => {
      const r = await pedir("/api/termos", "POST", { acao: "aceitar" });
      if (r.ok) seguir();
      else setErro(String(r.erro || "Não consegui salvar. Tente de novo."));
    });
  const fechar = (para: string) =>
    ir(async () => {
      const r = await pedir("/api/comeco", "POST", { acao: "visto" });
      if (!r.ok) return setErro(String(r.erro || "Não consegui salvar. Tente de novo."));
      setAbrindo(true);
      window.setTimeout(() => window.location.assign(para), window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1300);
    });
  const parado = indo || abrindo;

  return (
    <Moldura saindo={saindo} esteira={<Esteira passos={ordem.map((e) => NOMES[e])} atual={ordem.indexOf(etapa)} />}>
      {abrindo && <Etiquetas chuva />}
      {etapa === "seguir" && <Seguir jaSeguiu={jaSeguiu} aoContinuar={seguir} />}

      {etapa === "novo" && (
        <div className="co-passo is-largo">
          <Titulo>{`Pega Oferta ${novidade.versao}: ${novidade.titulo}`}</Titulo>
          <ul className="co-novo">
            {(novidade.destaques || []).map((d, i) => {
              const Icone = ICONES[d.icone as keyof typeof ICONES] || PackageOpen;
              return (
                <li key={d.texto} style={{ "--i": i } as CSSProperties}>
                  <Icone className="h-9 w-9" aria-hidden />
                  <strong>{d.texto}</strong>
                </li>
              );
            })}
          </ul>
          <button type="button" className="co-segue" onClick={seguir}>
            Continuar
          </button>
        </div>
      )}

      {etapa === "termos" && (
        <div className="co-passo">
          <Titulo>Os termos mudaram</Titulo>
          <div className="co-form chapa">
            <label className="is-aceite">
              <input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} />
              <span>
                Li e aceito os{" "}
                <a href="/termos" target="_blank" rel="noopener">
                  Termos de uso e privacidade
                </a>
                . Sou responsável pelos meus grupos e canais, pelo que eu divulgo e pelas fontes que eu ligar.
              </span>
            </label>
            <button type="button" className="co-segue" disabled={!ciente || parado} onClick={aceitar}>
              Aceitar e continuar
            </button>
          </div>
        </div>
      )}

      {etapa === "tags" && (
        <div className="co-passo">
          <Titulo>{tags.length ? "Sua tag ainda é esta?" : "Falta a sua tag"}</Titulo>
          {tags.length > 0 && (
            <ul className="co-ligadas chapa">
              {tags.map((t) => (
                <li key={t.loja}>
                  {t.loja}
                  <b>{t.tag}</b>
                </li>
              ))}
            </ul>
          )}
          <div className="co-botoes">
            <button type="button" className="co-segue" disabled={parado} onClick={() => fechar(tags.length ? "/" : "/marcas")}>
              {tags.length ? "Isso mesmo, abrir o painel" : "Pôr minha tag"}
            </button>
            <button type="button" className="co-segue is-leve" disabled={parado} onClick={() => fechar(tags.length ? "/marcas" : "/")}>
              {tags.length ? "Mudou, quero trocar" : "Abrir o painel"}
            </button>
          </div>
        </div>
      )}
      {erro && <p role="alert" className="co-erro">{erro}</p>}
    </Moldura>
  );
}
