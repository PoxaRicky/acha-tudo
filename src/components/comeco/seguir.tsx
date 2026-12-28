"use client";

import { useState, useTransition } from "react";
import { MARCAS } from "@/components/comunidade/marcas";
import { pedir } from "@/components/funil/comum";
import { Etiquetas, Titulo } from "./moldura";

/** Nao tem como pular: o botao de continuar so acorda depois do clique em seguir. */
export function Seguir({ jaSeguiu, aoContinuar }: { jaSeguiu: boolean; aoContinuar?: () => void }) {
  const [abriu, setAbriu] = useState(jaSeguiu);
  const [erro, setErro] = useState("");
  const [indo, ir] = useTransition();
  return (
    <div className="co-passo">
      <img className="co-foto" src="https://github.com/PoxaRicky.png?size=320" alt="Henrique Campos" width={148} height={148} />
      <Titulo>Me segue no X para abrir o galpão</Titulo>
      <p>É lá que eu solto os projetos.</p>
      <a href="https://x.com/intent/follow?screen_name=RiqueXL074" target="_blank" rel="noopener noreferrer" className={`co-x ${abriu ? "is-aberto" : ""}`} onClick={() => setAbriu(true)} onAuxClick={() => setAbriu(true)}>
        {MARCAS.x}
        {abriu ? "Abrir o X de novo" : "Seguir @RiqueXL074"}
        {abriu && !jaSeguiu && <Etiquetas />}
      </a>
      <button
        type="button"
        className={`co-segue ${abriu && !jaSeguiu ? "is-acordou" : ""}`}
        disabled={!abriu || indo}
        onClick={() =>
          ir(async () => {
            const r = await pedir("/api/comeco", "POST", { acao: "seguiu" });
            if (!r.ok) return setErro(String(r.erro || "Não consegui salvar. Tente de novo."));
            if (aoContinuar) aoContinuar();
            else window.location.assign("/instalar");
          })
        }
      >
        {abriu ? "Valeu! Continuar" : "Continuar"}
      </button>
      {erro && <p role="alert" className="co-erro">{erro}</p>}
      <small>O X abre numa aba nova. O Acha-Tudo não confere o follow: fica na sua mão.</small>
    </div>
  );
}
