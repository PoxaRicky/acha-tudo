"use client";

import { useEffect, useRef, useState } from "react";
import { Heart, ImagePlus, Send } from "lucide-react";
import { TrocarExemplo, type Acao, type Estado, type Layout, type Modelo } from "./comum";

const CORES = ["#b45309", "#e11d48", "#db2777", "#7c3aed", "#2563eb", "#0891b2", "#059669", "#0f0f0f"];

/** Miniatura de cada modelo de arte, desenhada com a cor escolhida. */
function Miniatura({ layout, cor, escuro }: { layout: Layout; cor: string; escuro: boolean }) {
  const fundo = escuro ? "#141210" : "#f7f5f0";
  const texto = escuro ? "#f5f1ea" : "#181614";
  const linha = (w: string, c = texto, h = 3) => <span className="block rounded-full" style={{ width: w, height: h, background: c, opacity: 0.85 }} />;
  if (layout === "vitrine") {
    return (
      <span className="flex h-full w-full flex-col bg-white">
        <span className="flex flex-1 items-center justify-center">
          <span className="h-9 w-9 rounded-[6px] bg-[#d9d4cc]" />
        </span>
        <span className="flex flex-col gap-1 rounded-t-[8px] px-2 pb-2 pt-2" style={{ background: escuro ? "#141210" : cor }}>
          {linha("70%", "#ffffff", 2)}
          {linha("55%", escuro ? cor : "#ffffff", 5)}
          <span className="mt-0.5 block h-2.5 rounded-full bg-white" />
        </span>
      </span>
    );
  }
  if (layout === "etiqueta") {
    return (
      <span className="flex h-full w-full flex-col items-center gap-1.5 px-2 py-3" style={{ background: fundo }}>
        <span className="h-10 w-10 rounded-full bg-white" style={{ border: `2px solid ${cor}` }} />
        {linha("70%", texto, 2)}
        <span className="my-auto block h-4 w-[70%] -rotate-6 rounded-[3px]" style={{ background: cor }} />
        {linha("60%", texto, 3)}
      </span>
    );
  }
  return (
    <span className="flex h-full w-full flex-col gap-1 px-2 py-3" style={{ background: fundo }}>
      <span className="flex flex-1 items-center justify-center rounded-[5px] bg-white">
        <span className="h-7 w-7 rounded-[4px] bg-[#d9d4cc]" />
      </span>
      {linha("80%", texto, 2)}
      {linha("55%", cor, 5)}
      <span className="block h-3 rounded-[3px]" style={{ background: escuro ? cor : "#1c1917" }} />
    </span>
  );
}

export function AbaArte({
  estado,
  modelo,
  setModelo,
  acao,
  ocupado,
  avisar,
}: {
  estado: Estado;
  modelo: Modelo;
  setModelo: (m: Modelo) => void;
  acao: Acao;
  ocupado: string;
  avisar: (texto: string) => void;
}) {
  const [indice, setIndice] = useState(0);
  const [previa, setPrevia] = useState("");
  const [gerando, setGerando] = useState(false);
  const [barras, setBarras] = useState(true);
  const urlAtual = useRef("");
  const exemplo = estado.exemplos[indice];
  const salvo = JSON.stringify(modelo) === JSON.stringify(estado.modelo);
  const instagram = estado.canais.find((c) => c.rede === "instagram");
  const perfil = (modelo.arroba || instagram?.nome || "seuperfil").replace(/^@/, "");

  function mudar<K extends keyof Modelo>(campo: K, valor: Modelo[K]) {
    setModelo({ ...modelo, [campo]: valor });
  }

  // Previa ao vivo: refaz 500ms depois da ultima mudanca (modelo ou oferta)
  useEffect(() => {
    const t = setTimeout(async () => {
      setGerando(true);
      try {
        const r = await fetch("/api/buffer/previa", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ modelo, oferta_id: exemplo?.id }),
        });
        if (!r.ok) return;
        const url = URL.createObjectURL(await r.blob());
        if (urlAtual.current) URL.revokeObjectURL(urlAtual.current);
        urlAtual.current = url;
        setPrevia(url);
      } finally {
        setGerando(false);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [modelo, exemplo?.id]);

  function escolherLogo(arquivo: File | undefined) {
    if (!arquivo) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(arquivo.type)) return avisar("Use um logo em PNG, JPG, WebP ou SVG.");
    if (arquivo.size > 512 * 1024) return avisar("Logo grande demais (máximo 512 KB).");
    const leitor = new FileReader();
    leitor.onload = () => mudar("logo", String(leitor.result || ""));
    leitor.readAsDataURL(arquivo);
  }

  /** Uma escolha entre poucas. */
  const troca = <K extends "tema" | "logo_posicao">(campo: K, nome: string, opcoes: Array<[Modelo[K], string]>) => (
    <div role="radiogroup" aria-label={nome} className="troca">
      {opcoes.map(([id, rotulo]) => (
        <button key={id} type="button" role="radio" aria-checked={modelo[campo] === id} onClick={() => mudar(campo, id)}>
          {rotulo}
        </button>
      ))}
    </div>
  );
  const texto = (campo: "arroba" | "chamada" | "subchamada", rotulo: string, max: number, vazio = "") => (
    <label>
      {rotulo}
      <input value={modelo[campo]} onChange={(e) => mudar(campo, e.target.value)} placeholder={vazio} maxLength={max} className="campo" />
    </label>
  );

  return (
    <div className="editor arte">
      <div>
        <div role="radiogroup" aria-label="Modelo da arte" className="arte-modelos">
          {(
            [
              ["cartao", "Cartão"],
              ["vitrine", "Vitrine"],
              ["etiqueta", "Etiqueta"],
            ] as const
          ).map(([id, nome]) => (
            <button key={id} type="button" role="radio" aria-checked={modelo.layout === id} onClick={() => mudar("layout", id)}>
              <span>
                <Miniatura layout={id} cor={modelo.cor} escuro={modelo.tema === "escuro"} />
              </span>
              {nome}
            </button>
          ))}
        </div>
        {troca("tema", "Tema da arte", [
          ["claro", "Claro"],
          ["escuro", "Escuro"],
        ])}
        <div className="arte-cores">
          {CORES.map((c) => (
            <button key={c} type="button" aria-label={`Cor ${c}`} aria-pressed={modelo.cor === c} onClick={() => mudar("cor", c)} style={{ background: c }} />
          ))}
          <label title="Outra cor" aria-pressed={!CORES.includes(modelo.cor)} style={CORES.includes(modelo.cor) ? undefined : { background: modelo.cor }}>
            <input type="color" value={modelo.cor} onChange={(e) => mudar("cor", e.target.value)} aria-label="Outra cor" />
            {CORES.includes(modelo.cor) && "+"}
          </label>
        </div>

        <div className="formu text-left">
          {texto("arroba", "@ do perfil", 31, "@seuperfil")}
          {texto("chamada", "Chamada", 28)}
          {texto("subchamada", "Linha de baixo", 40)}
        </div>

        <div className="botoes">
          {modelo.logo && <img src={modelo.logo} alt="Seu logo" className="arte-logo" />}
          <label className="fn-bot cursor-pointer">
            <ImagePlus className="h-4 w-4" /> {modelo.logo ? "Trocar logo" : "Pôr logo"}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => escolherLogo(e.target.files?.[0])} />
          </label>
          {modelo.logo && (
            <button type="button" className="fn-bot is-perigo" onClick={() => mudar("logo", "")}>
              Tirar logo
            </button>
          )}
        </div>
        {modelo.logo && (
          <>
            <div className="mt-5">
              {troca("logo_posicao", "Lugar do logo", [
                ["esquerda", "Esquerda"],
                ["centro", "Centro"],
                ["direita", "Direita"],
              ])}
            </div>
            <input type="range" min={50} max={200} step={5} value={modelo.logo_altura} onChange={(e) => mudar("logo_altura", Number(e.target.value))} aria-label="Tamanho do logo" className="regua" />
          </>
        )}
        <p className="dica mt-6">O Instagram não deixa pôr o adesivo de link por fora do aplicativo: o link fica na bio.</p>
      </div>

      {/* CELULAR */}
      <div className="arte-celular">
        <div className="mx-auto w-full max-w-[250px]">
          <div className="relative aspect-[9/19.5] overflow-hidden rounded-[40px] bg-[#0f0f0f] p-[9px] shadow-[0_30px_60px_-24px_rgba(0,0,0,0.55)]">
            <div className="relative h-full w-full overflow-hidden rounded-[32px] bg-[#1c1917]">
              {previa ? (
                <img
                  src={previa}
                  alt="Prévia do story"
                  className={`absolute inset-x-0 top-1/2 w-full -translate-y-1/2 transition-opacity duration-300 ${gerando ? "opacity-70" : "opacity-100"}`}
                />
              ) : (
                <span className="grid h-full place-items-center text-[13px] text-white/60">Gerando prévia...</span>
              )}
              {barras && previa && (
                <>
                  <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/40 to-transparent px-3.5 pb-8 pt-9">
                    <div className="flex gap-1">
                      <span className="h-[2px] flex-1 rounded-full bg-white" />
                      <span className="h-[2px] flex-1 rounded-full bg-white/40" />
                      <span className="h-[2px] flex-1 rounded-full bg-white/40" />
                    </div>
                    <div className="mt-2.5 flex items-center gap-2 text-[13px] font-semibold text-white">
                      <span className="grid h-7 w-7 place-items-center overflow-hidden rounded-full bg-white/20 text-[13px] ring-2 ring-[#d62976]">
                        {instagram?.avatar ? <img src={instagram.avatar} alt="" className="h-full w-full object-cover" /> : perfil.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="truncate">{perfil}</span>
                      <span className="font-normal text-white/70">agora</span>
                    </div>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex items-center gap-2.5 bg-gradient-to-t from-black/40 to-transparent px-3.5 pb-6 pt-10">
                    <span className="flex-1 rounded-full border border-white/70 px-3 py-2 text-[13px] text-white">Enviar mensagem</span>
                    <Heart className="h-5 w-5 text-white" />
                    <Send className="h-5 w-5 text-white" />
                  </div>
                </>
              )}
              <span className="absolute left-1/2 top-2.5 h-[22px] w-[84px] -translate-x-1/2 rounded-full bg-black" />
            </div>
          </div>

          <TrocarExemplo exemplos={estado.exemplos} indice={indice} trocar={setIndice} />
          <label className="mt-4 flex cursor-pointer items-center justify-center gap-2.5 text-[15px]">
            <input type="checkbox" checked={barras} onChange={(e) => setBarras(e.target.checked)} className="h-5 w-5 accent-[#c2410c]" />
            Barras do Instagram
          </label>
        </div>
      </div>

      {!salvo && (
        <div className="guardar">
          <button type="button" className="fn-bot" onClick={() => setModelo(estado.modelo)}>
            Desfazer
          </button>
          <button type="button" className="fn-bot is-forte" disabled={!!ocupado} onClick={() => acao("salvar_modelo", { modelo }, "Salvo. Os próximos stories saem assim.")}>
            {ocupado === "salvar_modelo" ? "Salvando" : "Salvar arte"}
          </button>
        </div>
      )}
    </div>
  );
}
