"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Check, Layers, Play, Plus, RefreshCw, Search, Send, SlidersHorizontal, Trash2 } from "lucide-react";
import { Foto } from "@/components/funil/cartao";
import { ColarOferta } from "@/components/funil/colar";
import { buscarNovas, LOJAS, nomeLoja, pedir, quando, reais } from "@/components/funil/comum";
import { DetalheOferta } from "@/components/funil/detalhe";
import { MarcaCanal } from "@/components/marca-canal";
import { Aviso } from "@/components/ui/aviso";
import { nomeDoCanal, type Canal, type SituacaoNoCanal } from "@/lib/canais";
import { Selo } from "@/components/ofertas/nota";
import type { FiltroEstado, lerOfertas, OfertaNaTela, OrdemOfertas } from "@/lib/ofertas-tela";

type Dados = ReturnType<typeof lerOfertas>;

const PARTES: Array<{ id: FiltroEstado; nome: string }> = [
  { id: "todas", nome: "Chegaram" },
  { id: "espera", nome: "Esperando você" },
  { id: "fila", nome: "Na fila" },
  { id: "saiu", nome: "Já saíram" },
  { id: "fora", nome: "Não combinaram" },
];
const VAZIO: Record<FiltroEstado, string> = {
  todas: "Nada chegou ainda.",
  espera: "Nada esperando você.",
  fila: "Nenhuma oferta na fila.",
  saiu: "Nada saiu ainda.",
  fora: "Nenhuma ficou de fora.",
};

/** A situacao num canal, curta para caber no cartao. */
function comoEsta(s: SituacaoNoCanal, ligado: boolean): string {
  if (!ligado) return "Desligado";
  if (s.estado === "sem") return "Sem destino";
  if (s.estado === "saiu") return s.sairam < s.destinos ? `Saiu em ${s.sairam} de ${s.destinos}` : "Saiu";
  if (s.estado === "fila") return s.sairam ? `Saiu em ${s.sairam}, faltam ${s.na_fila}` : "Na fila";
  return s.motivo || "Não combinou";
}

/** A ultima lista vista: voltar para ca mostra na hora e atualiza em seguida. */
let guardado: Dados | null = null;

export function TelaOfertas({ nichos, canais, colarInicial, ofertaInicial }: { nichos: Array<{ id: string; nome: string }>; canais: Record<Canal, boolean>; colarInicial: string; ofertaInicial: string }) {
  const [dados, setDados] = useState<Dados | null>(guardado);
  const [estado, setEstado] = useState<FiltroEstado>("todas");
  const [dias, setDias] = useState(1);
  const [loja, setLoja] = useState("");
  const [nicho, setNicho] = useState("");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<OrdemOfertas>("novas");
  const [soAfiliado, setSoAfiliado] = useState(false);
  const [quantas, setQuantas] = useState(60);
  const [aberta, setAberta] = useState(ofertaInicial);
  const [colando, setColando] = useState(Boolean(colarInicial));
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState<{ texto: string; ok: boolean } | null>(null);
  const [pilotoAtivo, setPilotoAtivo] = useState<boolean | null>(null);
  const [rodandoPiloto, setRodandoPiloto] = useState(false);
  const pedido = useRef(0);
  const versao = useRef("");

  const avisar = useCallback((texto: string, ok = true) => setAviso({ texto, ok }), []);
  const fecharDetalhe = useCallback(() => setAberta(""), []);
  const fecharColar = useCallback(() => setColando(false), []);

  const carregar = useCallback(async () => {
    const vez = ++pedido.current;
    const q = new URLSearchParams({
      estado,
      dias: String(dias),
      loja,
      nicho,
      q: busca,
      quantas: String(quantas),
      ordem,
      ...(soAfiliado ? { afiliado: "1" } : {}),
    });
    const r = await pedir(`/api/ofertas/tela?${q}`, "GET");
    // So vale a resposta do ultimo filtro escolhido
    if (vez !== pedido.current) return;
    if (!r.itens) return avisar(String(r.erro || "Não consegui abrir as ofertas."), false);
    const esta = `${r.versao}|${q}`;
    if (r.versao && versao.current === esta) return;
    versao.current = esta;
    setDados(r as unknown as Dados);
    if (estado === "todas" && dias === 1 && !loja && !nicho && !busca && ordem === "novas" && !soAfiliado) guardado = r as unknown as Dados;
  }, [estado, dias, loja, nicho, busca, quantas, ordem, soAfiliado, avisar]);

  useEffect(() => {
    const espera = window.setTimeout(carregar, busca ? 250 : 0);
    const id = window.setInterval(() => document.visibilityState === "visible" && carregar(), 10_000);
    return () => {
      window.clearTimeout(espera);
      window.clearInterval(id);
    };
  }, [carregar, busca]);

  useEffect(() => {
    if (colarInicial || ofertaInicial) window.history.replaceState(null, "", "/ofertas");
    fetch("/api/automacao")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { config?: { ativo?: boolean } } | null) => {
        if (d?.config) setPilotoAtivo(Boolean(d.config.ativo));
      })
      .catch(() => {});
  }, [colarInicial, ofertaInicial]);

  async function alternarPiloto() {
    const proximo = !pilotoAtivo;
    setPilotoAtivo(proximo);
    const r = await fetch("/api/automacao", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ativo: proximo }),
    }).catch(() => null);
    if (r?.ok) {
      avisar(proximo ? "Robô de disparo ligado!" : "Robô de disparo pausado.");
    }
  }

  async function rodarPilotoAgora() {
    setRodandoPiloto(true);
    try {
      const r = await fetch("/api/automacao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forcar: true }),
      });
      const d = (await r.json().catch(() => ({}))) as { detalhe?: string };
      avisar(d.detalhe || "Ciclo do robô concluído!");
      await carregar();
    } finally {
      setRodandoPiloto(false);
    }
  }

  async function fazer(chave: string, acao: () => Promise<{ ok: boolean; texto: string } | void>) {
    setOcupado(chave);
    const r = await acao();
    if (r) avisar(r.texto, r.ok);
    await carregar();
    setOcupado("");
  }

  const responder = (o: OfertaNaTela, pode: boolean) =>
    fazer(o.id, async () => {
      const r = await pedir("/api/quebra", "POST", { acao: pode ? "liberar" : "fora", id: o.id });
      if (!r.ok) return { ok: false, texto: String(r.erro || "Não deu certo.") };
    });

  const excluirOferta = (o: OfertaNaTela) =>
    fazer(o.id, async () => {
      const r = await fetch(`/api/ofertas/${o.id}`, { method: "DELETE" });
      if (!r.ok) return { ok: false, texto: "Não consegui excluir a oferta." };
      return { ok: true, texto: "Oferta recusada e excluída." };
    });

  const dispararAgora = (o: OfertaNaTela) =>
    fazer(o.id, async () => {
      const r = await fetch(`/api/ofertas/${o.id}/disparar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; detalhe?: string; erro?: string };
      if (!r.ok || d.ok === false) return { ok: false, texto: d.detalhe || d.erro || "Não consegui disparar agora." };
      return { ok: true, texto: d.detalhe || "Oferta disparada no grupo!" };
    });

  const total = dados?.total;
  const filtrando = Boolean(loja || nicho || busca);
  return (
    <>
      <Aviso texto={aviso?.texto ?? null} ok={aviso?.ok} aoFechar={() => setAviso(null)} />
      <div className="tela ot">
        <div
          className="chapa"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "10px 16px",
            marginBottom: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
            <Bot className="h-4 w-4" style={{ color: pilotoAtivo ? "#16a34a" : "#78716c" }} />
            <strong>Robô de Disparo:</strong>
            <span style={{ fontWeight: 700, color: pilotoAtivo ? "#16a34a" : "#78716c" }}>
              {pilotoAtivo ? "Ligado" : "Pausado"}
            </span>
            <button
              type="button"
              onClick={alternarPiloto}
              className={`fn-bot ${pilotoAtivo ? "" : "is-forte"}`}
              style={{ padding: "4px 12px", fontSize: 12 }}
            >
              {pilotoAtivo ? "Pausar robô" : "Ligar robô"}
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              disabled={ocupado === "buscar"}
              onClick={() => fazer("buscar", buscarNovas)}
              className="fn-bot"
              style={{ padding: "5px 12px", fontSize: 12 }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${ocupado === "buscar" ? "animate-spin" : ""}`} />{" "}
              {ocupado === "buscar" ? "Sincronizando..." : "Sincronizar ofertas"}
            </button>
            <button
              type="button"
              disabled={rodandoPiloto}
              onClick={rodarPilotoAgora}
              className="fn-bot"
              style={{ padding: "5px 12px", fontSize: 12 }}
            >
              <Play className="h-3.5 w-3.5" /> {rodandoPiloto ? "Disparando..." : "Rodar ciclo agora"}
            </button>
            <Link href="/fila?config=1" className="fn-bot" style={{ padding: "5px 12px", fontSize: 12 }}>
              <SlidersHorizontal className="h-3.5 w-3.5" /> Configurar robô
            </Link>
            <Link href="/fila" className="fn-bot" style={{ padding: "5px 12px", fontSize: 12 }}>
              <Layers className="h-3.5 w-3.5" /> Esteira &amp; Fila
            </Link>
          </div>
        </div>

        <div className="tela-topo">
          <button type="button" onClick={() => setColando(true)} className="fn-bot is-forte">
            <Plus className="h-4 w-4" /> Colar oferta
          </button>
          <button type="button" onClick={() => fazer("buscar", buscarNovas)} disabled={ocupado === "buscar"} className="fn-bot">
            <RefreshCw className={`h-4 w-4 ${ocupado === "buscar" ? "animate-spin" : ""}`} /> {ocupado === "buscar" ? "Buscando" : "Buscar novas"}
          </button>
          <label className="fn-busca">
            <span className="sr-only">Buscar produto ou cupom</span>
            <Search className="h-[18px] w-[18px]" />
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Produto ou cupom" />
          </label>
          <select value={loja} onChange={(e) => setLoja(e.target.value)} aria-label="Loja" className="campo">
            <option value="">Todas as lojas</option>
            {Object.entries(LOJAS).map(([id, nome]) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </select>
          <select value={nicho} onChange={(e) => setNicho(e.target.value)} aria-label="Nicho" className="campo">
            <option value="">Todos os nichos</option>
            {nichos.map((n) => (
              <option key={n.id} value={n.id}>
                {n.nome}
              </option>
            ))}
          </select>
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as OrdemOfertas)} aria-label="Ordem" className="campo">
            <option value="novas">Mais novas</option>
            <option value="nota">Melhor nota</option>
            <option value="ganho">Paga mais</option>
          </select>
          <button
            type="button"
            onClick={() => setSoAfiliado((v) => !v)}
            className={`fn-bot ${soAfiliado ? "is-forte" : ""}`}
            title="Mostrar apenas ofertas com seu link de afiliado"
          >
            {soAfiliado ? "✓ Só afiliados" : "Só afiliados"}
          </button>
          <button type="button" onClick={() => setDias(dias === 1 ? 7 : 1)} className="fn-bot" title={dias === 1 ? "Ver 7 dias" : "Ver só hoje"}>
            {dias === 1 ? "Hoje" : "7 dias"}
          </button>
        </div>

        <div role="radiogroup" aria-label="Quais ofertas" className="ot-partes">
          {PARTES.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={estado === p.id}
              onClick={() => {
                setEstado(p.id);
                setQuantas(60);
              }}
            >
              <strong className="num">{total ? total[p.id].toLocaleString("pt-BR") : "–"}</strong>
              {p.nome}
            </button>
          ))}
        </div>

        {estado === "espera" && Boolean(total?.espera) && (
          <div className="ot-espera">
            <p>A loja não deixou conferir o preço, ou ele veio estranho. Essas só saem com o seu ok.</p>
            <button
              type="button"
              className="fn-bot"
              disabled={Boolean(ocupado)}
              onClick={() =>
                fazer("todas", async () => {
                  const r = await pedir("/api/quebra", "POST", { acao: "liberar_nao_conferidas" });
                  const n = Number(r.liberadas) || 0;
                  return { ok: Boolean(r.ok), texto: r.ok ? (n ? `${n} ${n === 1 ? "liberada" : "liberadas"}.` : "As que sobraram têm preço estranho: olhe uma por uma.") : String(r.erro || "Não deu certo.") };
                })
              }
            >
              <Check className="h-4 w-4" /> Liberar as que só não deu para conferir
            </button>
          </div>
        )}

        {!dados ? (
          <div aria-busy className="ot-grade" />
        ) : dados.itens.length === 0 ? (
          <div className="vazio">
            <p>{filtrando ? "Nada com esse filtro." : VAZIO[estado]}</p>
            {!filtrando && estado === "todas" && (
              <Link href="/fontes" className="fn-bot mt-5">
                Escolher fontes
              </Link>
            )}
          </div>
        ) : (
          <ul className="ot-grade">
            {dados.itens.map((o) => (
              <li key={o.id} className={ocupado === o.id ? "is-ocupado" : ""}>
                <button type="button" className="ot-abre" onClick={() => setAberta(o.id)}>
                  <span className="ot-foto">
                    <Foto src={o.imagem_url} />
                    <Selo nota={o.nota} />
                  </span>
                  <span className="num ot-preco">
                    <strong>{o.preco > 0 ? reais(o.preco) : "Sem preço"}</strong>
                    {o.desconto_pct ? <em>-{o.desconto_pct}%</em> : null}
                  </span>
                  <span className="of-titulo">{o.titulo}</span>
                  <span className="num of-meta">
                    {nomeLoja(o.loja)}, {quando(o.criado_em)}
                    {o.ganho > 0 && <b> você ganha {reais(o.ganho)}</b>}
                  </span>
                  <span style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                    {o.tem_afiliado && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 6,
                          background: "var(--ok-suave)",
                          color: "var(--ok)",
                        }}
                      >
                        ✓ Afiliado
                      </span>
                    )}
                    {(o.origem_label || o.eh_whatsapp) && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 6,
                          background: o.eh_whatsapp ? "var(--ok-suave)" : "var(--rebaixo)",
                          color: o.eh_whatsapp ? "var(--ok)" : "var(--tinta-2)",
                          maxWidth: "100%",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {o.eh_whatsapp ? `📱 ${o.origem_label || "Grupo WhatsApp"}` : o.origem_label}
                      </span>
                    )}
                  </span>
                </button>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, padding: "0 12px 8px" }}>
                  <button
                    type="button"
                    disabled={Boolean(ocupado)}
                    onClick={() => dispararAgora(o)}
                    title="Disparar oferta agora no grupo"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "4px 10px",
                      borderRadius: 6,
                      border: "none",
                      background: "var(--acao)",
                      color: "var(--acao-texto)",
                      cursor: "pointer",
                    }}
                  >
                    <Send className="h-3 w-3" /> Disparar
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(ocupado)}
                    onClick={() => excluirOferta(o)}
                    title="Recusar / Excluir oferta"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "4px 8px",
                      borderRadius: 6,
                      border: "1px solid var(--linha)",
                      background: "transparent",
                      color: "var(--tinta-3)",
                      cursor: "pointer",
                    }}
                  >
                    <Trash2 className="h-3 w-3" /> Recusar
                  </button>
                </div>
                {o.sala === "espera" ? (
                  <div className="ot-ok">
                    <p>{o.motivo || "Preço não conferido"}</p>
                    <button type="button" className="is-sim" disabled={Boolean(ocupado)} onClick={() => responder(o, true)} aria-label={`Pode mandar: ${o.titulo}`}>
                      Pode mandar
                    </button>
                    <button type="button" disabled={Boolean(ocupado)} onClick={() => responder(o, false)} aria-label={`Não mandar: ${o.titulo}`}>
                      Não
                    </button>
                  </div>
                ) : o.sala ? (
                  <p className="ot-sala">{o.sala === "conferindo" ? "Conferindo o preço" : o.motivo || "Barrada na Sala de quebra"}</p>
                ) : (
                  <ul className="ot-canais">
                    {o.canais.map((s) => {
                      const ligado = canais[s.canal];
                      return (
                        <li key={s.canal} className={ligado ? `is-${s.estado}` : "is-sem"}>
                          <MarcaCanal canal={s.canal} tamanho={24} apagada={!ligado || s.estado === "sem" || s.estado === "fora"} />
                          <span className="sr-only">{nomeDoCanal(s.canal)}: </span>
                          <span>{comoEsta(s, ligado)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
        {dados && dados.itens.length < Math.min(300, dados.total[estado]) && dados.itens.length > 0 && (
          <div className="botoes">
            <button type="button" className="fn-bot" onClick={() => setQuantas((n) => n + 60)}>
              Mostrar mais
            </button>
          </div>
        )}
      </div>

      {aberta && <DetalheOferta id={aberta} canais={canais} aoFechar={fecharDetalhe} aoMudar={carregar} avisar={avisar} />}
      {colando && (
        <ColarOferta
          inicial={colarInicial}
          aoFechar={fecharColar}
          avisar={avisar}
          aoSalvar={() => {
            fecharColar();
            carregar();
          }}
        />
      )}
    </>
  );
}
