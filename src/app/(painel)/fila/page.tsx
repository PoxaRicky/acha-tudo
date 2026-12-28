"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { Gaveta } from "@/components/ui/gaveta";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GripVertical,
  Image as ImageIcon,
  MessageSquarePlus,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from "lucide-react";

interface ConfigOperacao {
  modo_teste: boolean;
  limite_diario: number;
  intervalo_segundos: number;
  janela_dedup_horas: number;
  expirar_ofertas_horas: number;
  horario_inicio: string;
  horario_fim: string;
}

interface ConfigAutomacao {
  ativo: boolean;
  intervalo_minutos: number;
  disparar_aprovadas: boolean;
  coletar_rss: boolean;
  checar_monitores: boolean;
  auto_aprovar_desconto_min?: number;
  auto_aprovar_so_afiliado?: boolean;
}

interface OfertaEsteira {
  id: string;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo?: number | null;
  desconto_pct: number | null;
  cupom: string;
  imagem_url: string;
  url_original?: string;
  url_afiliado?: string;
  fonte_id?: string;
  origem_label?: string;
  status: "nova" | "aprovada" | "enviada" | "descartada";
  cliques: number;
  criado_em?: string;
  captada_em?: string;
  aprovada_em?: string;
}

function fmtHora(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

type ColunaId = "nova" | "aprovada" | "enviada";

interface MarcaAfiliados {
  amazon_tag?: string;
  mercadolivre_tag?: string;
  shopee_id?: string;
  aliexpress_id?: string;
  awin_id?: string;
}

const INFO_LOJAS: Record<string, { nome: string; logo: string }> = {
  amazon: { nome: "Amazon", logo: "/logos/amazon.svg" },
  mercadolivre: { nome: "Mercado Livre", logo: "/logos/mercadolivre-oficial.png" },
  shopee: { nome: "Shopee", logo: "/logos/shopee.svg" },
  aliexpress: { nome: "AliExpress", logo: "/logos/aliexpress.svg" },
  awin: { nome: "Magalu / Awin", logo: "/logos/magalu.png" },
};

function fmt(v: number) {
  if (!v || v <= 0) return "--";
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function FilaPage() {
  const [config, setConfig] = useState<ConfigOperacao | null>(null);
  const [autoCfg, setAutoCfg] = useState<ConfigAutomacao | null>(null);
  const [proximoCicloEm, setProximoCicloEm] = useState<number | null>(null);
  const [segundosRestantes, setSegundosRestantes] = useState<number | null>(null);
  const [ofertas, setOfertas] = useState<OfertaEsteira[]>([]);
  const [enviosHoje, setEnviosHoje] = useState(0);
  const [gruposWa, setGruposWa] = useState<
    Array<{
      jid: string;
      nome: string;
      participantes: number;
      souAdmin?: boolean;
      instancia?: string;
      instancia_nome?: string;
    }>
  >([]);
  const [instanciasWa, setInstanciasWa] = useState<
    Array<{ id: string; nome: string; estado: string; numero: string | null }>
  >([]);
  const [instanciaAtiva, setInstanciaAtiva] = useState<string>("principal");
  const [destinosSelecionados, setDestinosSelecionados] = useState<string[]>([]);
  const [waConectado, setWaConectado] = useState(false);
  const [gavetaDestinos, setGavetaDestinos] = useState(false);
  const [buscaDestino, setBuscaDestino] = useState("");

  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [rodandoCiclo, setRodandoCiclo] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [acaoId, setAcaoId] = useState<string | null>(null);
  const [movendoLote, setMovendoLote] = useState<string | null>(null);
  const [confirmarLimpar, setConfirmarLimpar] = useState(false);
  const [limpezaPendente, setLimpezaPendente] = useState<{
    snapshot: Array<{ id: string; status: OfertaEsteira["status"] }>;
    segundos: number;
  } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [afiliados, setAfiliados] = useState<MarcaAfiliados>({});
  const [soComAfiliado, setSoComAfiliado] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    const saved = window.localStorage.getItem("achatudo_so_com_afiliado");
    return saved === null ? true : saved === "true";
  });
  function alternarSoComAfiliado() {
    setSoComAfiliado((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("achatudo_so_com_afiliado", String(next));
      }
      return next;
    });
  }
  const [buscaOferta, setBuscaOferta] = useState("");
  const [filtroLoja, setFiltroLoja] = useState("todas");
  const [grupoEsteiraJid, setGrupoEsteiraJid] = useState<string>("todos");
  const [gruposConfig, setGruposConfig] = useState<
    Record<string, { jid: string; nome: string; nicho: string; palavras_nicho: string }>
  >({});
  const [salvandoNicho, setSalvandoNicho] = useState(false);
  const [novaEsteiraAberta, setNovaEsteiraAberta] = useState(false);
  const [novaEsteiraJid, setNovaEsteiraJid] = useState("");
  const [novaEsteiraNome, setNovaEsteiraNome] = useState("");
  const [novaEsteiraNicho, setNovaEsteiraNicho] = useState("cosmeticos");
  const [novaEsteiraPalavras, setNovaEsteiraPalavras] = useState("");
  const [esteiraParaExcluir, setEsteiraParaExcluir] = useState<{ jid: string; nome: string; nicho?: string } | null>(null);
  const [excluindoEsteira, setExcluindoEsteira] = useState(false);
  const [colunaParaLimpar, setColunaParaLimpar] = useState<{ id: ColunaId; titulo: string; total: number } | null>(null);
  const [buscandoFotoId, setBuscandoFotoId] = useState<string | null>(null);
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [gavetaMensagem, setGavetaMensagem] = useState(false);
  const [msgTexto, setMsgTexto] = useState("");
  const [msgImagemUrl, setMsgImagemUrl] = useState("");
  const [enviandoMsg, setEnviandoMsg] = useState(false);
  const [ultimosEnviados, setUltimosEnviados] = useState<
    Array<{ id: string; key: Record<string, unknown>; jid: string; texto: string; tem_imagem: boolean; enviado_em: string }>
  >([]);
  const [respondendoPost, setRespondendoPost] = useState<{
    id: string;
    key: Record<string, unknown>;
    texto: string;
    jid?: string;
    modo?: "responder" | "editar";
  } | null>(null);
  const [editandoOferta, setEditandoOferta] = useState<OfertaEsteira | null>(null);
  const [editTitulo, setEditTitulo] = useState("");
  const [editPreco, setEditPreco] = useState("");
  const [editPrecoAntigo, setEditPrecoAntigo] = useState("");
  const [editCupom, setEditCupom] = useState("");
  const [editUrlAfiliado, setEditUrlAfiliado] = useState("");
  const [editImagemUrl, setEditImagemUrl] = useState("");
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [reprocessando, setReprocessando] = useState(false);
  const idsEmLimpezaRef = useRef<Set<string>>(new Set());

  // Estado de Drag & Drop
  const [arrastandoId, setArrastandoId] = useState<string | null>(null);
  const [colunaHover, setColunaHover] = useState<ColunaId | null>(null);

  const carregar = useCallback(async () => {
    const [resFila, resAuto, resOfertas, resWa, resMarcas, resGrpCfg] = await Promise.all([
      fetch("/api/fila"),
      fetch("/api/automacao"),
      fetch("/api/ofertas"),
      fetch("/api/whatsapp/baileys").catch(() => null),
      fetch("/api/marcas").catch(() => null),
      fetch("/api/grupos/config").catch(() => null),
    ]);
    if (resGrpCfg && resGrpCfg.ok) {
      const gc = (await resGrpCfg.json()) as {
        grupos?: Array<{ jid: string; nome: string; nicho: string; palavras_nicho: string }>;
      };
      const mapa: Record<string, { jid: string; nome: string; nicho: string; palavras_nicho: string }> = {};
      for (const g of gc.grupos || []) mapa[g.jid] = g;
      setGruposConfig(mapa);
    }
    const dataFila = (await resFila.json()) as { envios_hoje: number; config: ConfigOperacao };
    const dataAuto = (await resAuto.json()) as {
      config: ConfigAutomacao;
      proximo_ciclo_em?: number | null;
      servidor_agora?: number;
    };
    const dataOfertas = (await resOfertas.json()) as { ofertas: OfertaEsteira[] };
    setEnviosHoje(dataFila.envios_hoje || 0);
    setConfig(dataFila.config);
    setAutoCfg(dataAuto.config);
    if (dataAuto.config?.ativo && dataAuto.proximo_ciclo_em) {
      const offset = dataAuto.servidor_agora ? Date.now() - dataAuto.servidor_agora : 0;
      setProximoCicloEm(dataAuto.proximo_ciclo_em + offset);
    } else {
      setProximoCicloEm(null);
      setSegundosRestantes(null);
    }
    const lista = dataOfertas.ofertas || [];
    const ocultos = idsEmLimpezaRef.current;
    setOfertas(
      ocultos.size > 0
        ? lista.map((o) => (ocultos.has(o.id) ? { ...o, status: "descartada" } : o))
        : lista
    );
    if (resMarcas && resMarcas.ok) {
      const m = (await resMarcas.json()) as { marcas?: MarcaAfiliados[] };
      if (m.marcas?.[0]) setAfiliados(m.marcas[0]);
    }
    if (resWa && resWa.ok) {
      const w = (await resWa.json()) as {
        estado?: string;
        instancias?: Array<{ id: string; nome: string; estado: string; numero: string | null }>;
        grupos?: Array<{
          jid: string;
          nome: string;
          participantes: number;
          souAdmin?: boolean;
          instancia?: string;
          instancia_nome?: string;
        }>;
      };
      const conectadas = (w.instancias || []).filter((i) => i.estado === "conectado");
      setInstanciasWa(conectadas);
      setWaConectado(w.estado === "conectado" || conectadas.length > 0);
      if (conectadas.length > 0 && !conectadas.some((i) => i.id === instanciaAtiva)) {
        setInstanciaAtiva(conectadas[0].id);
      }
      const ordenados = [...(w.grupos || [])].sort(
        (a, b) => Number(Boolean(b.souAdmin)) - Number(Boolean(a.souAdmin))
      );
      setGruposWa(ordenados);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("config") === "1") {
        setGavetaAberta(true);
      }
    }
    carregar();
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      carregar().catch(() => {});
    }, 25000);
    return () => window.clearInterval(id);
  }, [carregar]);

  const confirmarLimpezaAgora = useCallback(
    async (snapArg?: Array<{ id: string; status: OfertaEsteira["status"] }>) => {
      const snap = snapArg || limpezaPendente?.snapshot;
      if (!snap || snap.length === 0) return;
      setLimpezaPendente(null);
      await fetch("/api/ofertas/limpar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: snap.map((s) => s.id) }),
      }).catch(() => {});
      idsEmLimpezaRef.current = new Set();
      setAviso(`${snap.length} oferta(s) removida(s) das filas.`);
      await carregar();
    },
    [limpezaPendente, carregar]
  );

  useEffect(() => {
    if (!autoCfg?.ativo || !proximoCicloEm) {
      setSegundosRestantes(null);
      return;
    }
    const atualizar = () => {
      const diff = Math.max(0, Math.ceil((proximoCicloEm - Date.now()) / 1000));
      setSegundosRestantes(diff);
      if (diff === 0) {
        carregar().catch(() => {});
      }
    };
    atualizar();
    const t = window.setInterval(atualizar, 1000);
    return () => window.clearInterval(t);
  }, [autoCfg?.ativo, proximoCicloEm, carregar]);

  useEffect(() => {
    if (!limpezaPendente) return;
    if (limpezaPendente.segundos <= 0) {
      confirmarLimpezaAgora(limpezaPendente.snapshot);
      return;
    }
    const timer = window.setTimeout(() => {
      setLimpezaPendente((prev) =>
        prev ? { ...prev, segundos: prev.segundos - 1 } : null
      );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [limpezaPendente, confirmarLimpezaAgora]);

  function iniciarLimpezaFilas() {
    const alvos = ofertas.filter(
      (o) => o.status === "nova" || o.status === "aprovada" || o.status === "enviada"
    );
    setConfirmarLimpar(false);
    if (alvos.length === 0) return;

    const snapshot = alvos.map((o) => ({ id: o.id, status: o.status }));
    const ids = new Set(snapshot.map((s) => s.id));
    idsEmLimpezaRef.current = ids;
    setOfertas((prev) =>
      prev.map((o) => (ids.has(o.id) ? { ...o, status: "descartada" } : o))
    );
    setLimpezaPendente({ snapshot, segundos: 15 });
  }

  function desfazerLimpezaFilas() {
    if (!limpezaPendente) return;
    const mapa = new Map(limpezaPendente.snapshot.map((s) => [s.id, s.status]));
    idsEmLimpezaRef.current = new Set();
    setOfertas((prev) =>
      prev.map((o) => {
        const antigo = mapa.get(o.id);
        return antigo ? { ...o, status: antigo } : o;
      })
    );
    setLimpezaPendente(null);
    setAviso("Limpeza desfeita! Todas as ofertas voltaram para suas etapas.");
  }

  async function moverPara(id: string, destino: ColunaId) {
    const atual = ofertas.find((o) => o.id === id);
    if (!atual || atual.status === destino) return;

    if (destino === "enviada" && soComAfiliado && statusAfiliadoOferta(atual) !== "ok") {
      setAviso(
        "Bloqueado: esta oferta não possui sua tag de afiliado. Desmarque a chave 'Somente afiliados' se quiser disparar mesmo assim."
      );
      return;
    }

    setAcaoId(id);
    setAviso(null);
    // Atualizacao otimista
    setOfertas((prev) => prev.map((o) => (o.id === id ? { ...o, status: destino } : o)));

    try {
      if (destino === "enviada") {
        const payload =
          destinosSelecionados.length > 0
            ? { destinos: destinosSelecionados, instancia: instanciaAtiva, ignorar_travas: true }
            : { ignorar_travas: true };
        const res = await fetch(`/api/ofertas/${id}/disparar`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string; detalhe?: string };
        setAviso(
          d.ok
            ? destinosSelecionados.length === 1
              ? `Oferta disparada no grupo "${gruposWa.find((g) => g.jid === destinosSelecionados[0])?.nome || "selecionado"}" e publicada na Vitrine!`
              : destinosSelecionados.length > 1
              ? `Oferta disparada em ${destinosSelecionados.length} grupos selecionados e publicada na Vitrine!`
              : "Oferta disparada nas conexões cadastradas e publicada na Vitrine!"
            : d.erro || d.detalhe || "Disparo bloqueado pelas travas anti-ban."
        );
      } else {
        await fetch(`/api/ofertas/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: destino }),
        });
        setAviso(
          destino === "aprovada"
            ? "Oferta movida para a Fila de Disparo."
            : "Oferta devolvida para Captadas."
        );
      }
      await carregar();
    } finally {
      setAcaoId(null);
    }
  }

  async function moverTodas(origem: ColunaId, destino: ColunaId) {
    const itens = ofertas.filter(
      (o) =>
        o.status === origem &&
        (!soComAfiliado || statusAfiliadoOferta(o) === "ok")
    );
    if (itens.length === 0 || movendoLote) return;

    const chave = `${origem}->${destino}`;
    setMovendoLote(chave);
    setAviso(null);
    setOfertas((prev) => prev.map((o) => (o.status === origem ? { ...o, status: destino } : o)));

    try {
      let okCount = 0;
      let errCount = 0;
      for (const item of itens) {
        if (destino === "enviada") {
          const payload =
            destinosSelecionados.length > 0
              ? { destinos: destinosSelecionados, instancia: instanciaAtiva, ignorar_travas: true }
              : { ignorar_travas: true };
          const res = await fetch(`/api/ofertas/${item.id}/disparar`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const d = (await res.json().catch(() => ({}))) as { ok?: boolean };
          if (res.ok && d.ok) okCount++;
          else errCount++;
        } else {
          const res = await fetch(`/api/ofertas/${item.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: destino }),
          });
          if (res.ok) okCount++;
          else errCount++;
        }
      }
      const nomeDestino =
        destino === "nova" ? "Captadas" : destino === "aprovada" ? "Fila de Disparo" : "Enviadas";
      setAviso(
        errCount > 0
          ? `${okCount} oferta(s) movida(s) para ${nomeDestino}; ${errCount} bloqueada(s) ou com erro.`
          : `${okCount} oferta(s) movida(s) para ${nomeDestino}.`
      );
      await carregar();
    } finally {
      setMovendoLote(null);
    }
  }

  function onDragStart(e: React.DragEvent, id: string) {
    setArrastandoId(id);
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
  }

  function onDragOverColuna(e: React.DragEvent, col: ColunaId) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (colunaHover !== col) setColunaHover(col);
  }

  async function onDropColuna(e: React.DragEvent, col: ColunaId) {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || arrastandoId;
    setArrastandoId(null);
    setColunaHover(null);
    if (id) await moverPara(id, col);
  }

  async function alternarPiloto() {
    if (!autoCfg) return;
    const novo = !autoCfg.ativo;
    await fetch("/api/automacao", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ativo: novo }),
    });
    setAviso(novo ? "Piloto Automatico ligado." : "Piloto Automatico pausado.");
    await carregar();
  }

  async function rodarCicloAgora() {
    setRodandoCiclo(true);
    setAviso(null);
    try {
      const res = await fetch("/api/automacao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forcar: true }),
      });
      const data = (await res.json()) as { detalhe?: string };
      setAviso(`Ciclo concluido: ${data.detalhe || "ok"}`);
      await carregar();
    } finally {
      setRodandoCiclo(false);
    }
  }

  async function sincronizarOfertasAgora() {
    setSincronizando(true);
    setAviso(null);
    try {
      const res = await fetch("/api/fontes/coletar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const d = (await res.json().catch(() => ({}))) as {
        novas?: number;
        duplicadas?: number;
        erro?: string;
      };
      if (!res.ok) {
        setAviso(d.erro || "Falha ao sincronizar fontes.");
      } else {
        setAviso(
          d.novas && d.novas > 0
            ? `Sincronização concluída: +${d.novas} nova(s) oferta(s) em Captadas.`
            : `Sincronização concluída: nenhuma oferta nova (${d.duplicadas || 0} já estavam no histórico/descartadas).`
        );
      }
      await carregar();
    } finally {
      setSincronizando(false);
    }
  }

  async function reprocessarAfiliados() {
    setReprocessando(true);
    setAviso(null);
    try {
      const res = await fetch("/api/ofertas/reprocessar", { method: "POST" });
      const d = (await res.json().catch(() => ({}))) as { atualizadas?: number; total?: number };
      setAviso(
        `Links reprocessados: ${d.atualizadas || 0} de ${d.total || 0} oferta(s) pendente(s) atualizada(s) com suas tags atuais.`
      );
      await carregar();
    } finally {
      setReprocessando(false);
    }
  }

  async function salvarConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!config || !autoCfg) return;
    setSalvando(true);
    try {
      await Promise.all([
        fetch("/api/config", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(config),
        }),
        fetch("/api/automacao", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(autoCfg),
        }),
      ]);
      setGavetaAberta(false);
      setAviso("Regras da esteira e anti-ban salvas.");
      await carregar();
    } finally {
      setSalvando(false);
    }
  }

  function statusAfiliadoOferta(o: OfertaEsteira): "ok" | "sem_tag" | "agregador" {
    const url = (o.url_afiliado || "").toLowerCase();
    const l = (o.loja || "").toLowerCase();
    if (l === "shopee" && (/shopee\.com\.br\/(?:m\/|cupons\b|search\b)/i.test(url) || /^https?:\/\/s\.shopee\.com\.br\//i.test(url))) {
      return "sem_tag";
    }
    if (/\/w\/wholesale-|amazon\.com\.br\/s\?k=/i.test(url)) {
      if (l === "amazon" && afiliados.amazon_tag?.trim() && url.includes("tag=")) return "ok";
      return "sem_tag";
    }
    const ehLinkLojaDireto =
      (l === "amazon" && /amazon\./.test(url)) ||
      (l === "mercadolivre" && /mercadoli(vre|bre)\.com/.test(url)) ||
      (l === "shopee" && /(shopee\.com\.br|s\.shopee\.com\.br)/.test(url)) ||
      (l === "aliexpress" && /(aliexpress\.com|s\.click\.aliexpress\.com)/.test(url)) ||
      (l === "awin" &&
        /(awin1\.com|magazineluiza\.com\.br|magalu\.com|kabum\.com\.br|nike\.com\.br|netshoes\.com\.br)/.test(
          url
        ));

    if (!ehLinkLojaDireto) {
      return "agregador";
    }

    if (l === "amazon") return afiliados.amazon_tag?.trim() ? "ok" : "sem_tag";
    if (l === "mercadolivre") return afiliados.mercadolivre_tag?.trim() ? "ok" : "sem_tag";
    if (l === "shopee") return afiliados.shopee_id?.trim() ? "ok" : "sem_tag";
    if (l === "aliexpress") return afiliados.aliexpress_id?.trim() ? "ok" : "sem_tag";
    if (l === "awin") return afiliados.awin_id?.trim() ? "ok" : "sem_tag";
    return "agregador";
  }

  function ehOrigemWhatsapp(o: OfertaEsteira): boolean {
    return /^WhatsApp\b/i.test(o.origem_label || "") || o.fonte_id === "api_v1";
  }

  function ordenarPrioridadeEsteira(lista: OfertaEsteira[], col: ColunaId): OfertaEsteira[] {
    return [...lista].sort((a, b) => {
      const afDiff =
        Number(statusAfiliadoOferta(b) === "ok") - Number(statusAfiliadoOferta(a) === "ok");
      if (afDiff !== 0) return afDiff;
      const waDiff = Number(ehOrigemWhatsapp(b)) - Number(ehOrigemWhatsapp(a));
      if (waDiff !== 0) return waDiff;
      const refA =
        col === "aprovada"
          ? a.aprovada_em || a.captada_em || a.criado_em
          : a.captada_em || a.criado_em;
      const refB =
        col === "aprovada"
          ? b.aprovada_em || b.captada_em || b.criado_em
          : b.captada_em || b.criado_em;
      return (Date.parse(refB || "") || 0) - (Date.parse(refA || "") || 0);
    });
  }

  function alternarDestino(jid: string) {
    setDestinosSelecionados((prev) =>
      prev.includes(jid) ? prev.filter((x) => x !== jid) : [...prev, jid]
    );
  }

  const labelDestinoBotao =
    destinosSelecionados.length === 0
      ? "Disparar nos canais"
      : destinosSelecionados.length === 1
      ? `Disparar em "${gruposWa.find((g) => g.jid === destinosSelecionados[0])?.nome || "grupo"}"`
      : `Disparar em ${destinosSelecionados.length} grupos`;

  const gruposFiltradosDestino = gruposWa.filter((g) =>
    g.nome.toLowerCase().includes(buscaDestino.trim().toLowerCase())
  );
  const atalhosGrupos = gruposFiltradosDestino.filter((g) => g.souAdmin).slice(0, 6);
  const pillsDestinos = buscaDestino.trim()
    ? gruposFiltradosDestino.slice(0, 8)
    : atalhosGrupos.length > 0
    ? atalhosGrupos
    : gruposWa.slice(0, 5);

  async function salvarNichoGrupo(jid: string, nome: string, nicho: string, palavras_nicho: string) {
    setSalvandoNicho(true);
    try {
      const res = await fetch("/api/grupos/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jid, nome, nicho, palavras_nicho }),
      });
      if (res.ok) {
        setGruposConfig((prev) => ({
          ...prev,
          [jid]: { jid, nome, nicho, palavras_nicho },
        }));
        setAviso(`Esteira "${nome}" salva!`);
      }
    } finally {
      setSalvandoNicho(false);
    }
  }

  async function confirmarExclusaoEsteira() {
    if (!esteiraParaExcluir || esteiraParaExcluir.jid === "todos") return;
    setExcluindoEsteira(true);
    try {
      const alvo = esteiraParaExcluir;
      const res = await fetch(`/api/grupos/config?jid=${encodeURIComponent(alvo.jid)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setGruposConfig((prev) => {
          const copia = { ...prev };
          delete copia[alvo.jid];
          return copia;
        });
        if (grupoEsteiraJid === alvo.jid) {
          setGrupoEsteiraJid("todos");
        }
        setEsteiraParaExcluir(null);
        setAviso(`Esteira "${alvo.nome}" excluída com sucesso.`);
      }
    } finally {
      setExcluindoEsteira(false);
    }
  }

  async function carregarUltimosEnviados(jidAlvo?: string) {
    const jid = jidAlvo || destinosSelecionados[0] || "";
    const res = await fetch(`/api/whatsapp/mensagem${jid ? `?jid=${encodeURIComponent(jid)}` : ""}`).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as {
        mensagens?: Array<{ id: string; key: Record<string, unknown>; jid: string; texto: string; tem_imagem: boolean; enviado_em: string }>;
      };
      setUltimosEnviados((d.mensagens || []).slice(0, 5));
    }
  }

  async function enviarMensagemGrupo(e: React.FormEvent) {
    e.preventDefault();
    const alvos = destinosSelecionados.length > 0 ? destinosSelecionados : gruposWa.slice(0, 1).map((g) => g.jid);
    if (alvos.length === 0 || !msgTexto.trim()) return;
    setEnviandoMsg(true);
    try {
      if (respondendoPost?.modo === "editar") {
        const res = await fetch("/api/whatsapp/mensagem", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            destino: respondendoPost.jid || alvos[0],
            texto: msgTexto.trim(),
            key: respondendoPost.key,
            instancia: instanciaAtiva || undefined,
          }),
        });
        const d = (await res.json().catch(() => ({}))) as { ok?: boolean };
        if (d.ok) {
          setAviso("Post editado diretamente no WhatsApp!");
          setMsgTexto("");
          setRespondendoPost(null);
          await carregarUltimosEnviados(respondendoPost.jid || alvos[0]);
        } else {
          setAviso("Não foi possível editar este post (o WhatsApp permite editar até ~15 min após o envio).");
        }
        return;
      }

      const res = await fetch("/api/whatsapp/mensagem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinos: alvos,
          texto: msgTexto.trim(),
          imagem_url: msgImagemUrl.trim() || undefined,
          instancia: instanciaAtiva || undefined,
          ...(respondendoPost ? { responder_key: respondendoPost.key, responder_texto: respondendoPost.texto } : {}),
        }),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; enviados?: number };
      if (d.ok) {
        setAviso(
          respondendoPost
            ? `Correção enviada respondendo o post em ${d.enviados} grupo(s)!`
            : `Mensagem enviada para ${d.enviados} grupo(s)!`
        );
        setMsgTexto("");
        setMsgImagemUrl("");
        setRespondendoPost(null);
        await carregarUltimosEnviados(alvos[0]);
      } else {
        setAviso("Não foi possível enviar a mensagem. Verifique se o WhatsApp está conectado.");
      }
    } finally {
      setEnviandoMsg(false);
    }
  }

  function abrirEdicaoOferta(o: OfertaEsteira) {
    setEditandoOferta(o);
    setEditTitulo(o.titulo || "");
    setEditPreco(o.preco > 0 ? String(o.preco) : "");
    setEditPrecoAntigo(o.preco_antigo && o.preco_antigo > 0 ? String(o.preco_antigo) : "");
    setEditCupom(o.cupom || "");
    setEditUrlAfiliado(o.url_afiliado || o.url_original || "");
    setEditImagemUrl(o.imagem_url || "");
  }

  function handleUploadFotoOferta(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setEditImagemUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function salvarEdicaoOferta(e: React.FormEvent) {
    e.preventDefault();
    if (!editandoOferta) return;
    setSalvandoEdicao(true);
    try {
      const precoNum = Number(editPreco.replace(",", ".")) || 0;
      const antigoNum = Number(editPrecoAntigo.replace(",", ".")) || 0;
      const descPct =
        antigoNum > precoNum && precoNum > 0
          ? Math.round(((antigoNum - precoNum) / antigoNum) * 100)
          : editandoOferta.desconto_pct ?? null;

      const res = await fetch(`/api/ofertas/${editandoOferta.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titulo: editTitulo.trim(),
          preco: precoNum,
          preco_antigo: antigoNum > 0 ? antigoNum : null,
          desconto_pct: descPct,
          cupom: editCupom.trim().toUpperCase(),
          url_afiliado: editUrlAfiliado.trim(),
          imagem_url: editImagemUrl.trim(),
        }),
      });
      if (res.ok) {
        const d = (await res.json()) as { oferta?: OfertaEsteira };
        if (d.oferta) {
          setOfertas((prev) =>
            prev.map((x) => (x.id === editandoOferta.id ? { ...x, ...d.oferta } : x))
          );
        }
        setEditandoOferta(null);
        setAviso("Oferta atualizada e sincronizada na Esteira!");
      }
    } finally {
      setSalvandoEdicao(false);
    }
  }

  async function buscarFotoOferta(id: string) {
    setBuscandoFotoId(id);
    try {
      const res = await fetch(`/api/ofertas/${id}/foto`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; imagem_url?: string; erro?: string };
      if (res.ok && data.imagem_url) {
        setOfertas((prev) =>
          prev.map((o) => (o.id === id ? { ...o, imagem_url: data.imagem_url! } : o))
        );
        setAviso("Foto do produto recuperada em HD!");
      } else {
        setAviso(data.erro || "Não foi possível obter a foto deste link agora.");
      }
    } finally {
      setBuscandoFotoId(null);
    }
  }

  function ofertaPassaNichoGrupo(titulo: string): boolean {
    if (grupoEsteiraJid === "todos") return true;
    const cfg = gruposConfig[grupoEsteiraJid];
    if (!cfg || ((!cfg.nicho || cfg.nicho === "geral") && !cfg.palavras_nicho?.trim())) return true;
    const t = titulo.toLowerCase();
    const extra = (cfg.palavras_nicho || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (extra.some((p) => t.includes(p))) return true;
    const MAPA_NICHOS: Record<string, RegExp> = {
      cosmeticos: /(perfume|hidratante|creme|shampoo|condicionador|maquiagem|batom|protetor\s*solar|s[eé]rum|cerave|nivea|loreal|l'or[eé]al|natura|botic[aá]rio|eudora|skincare|beleza|cabelo|esmalte|desodorante|sabonete|lo[cç][aã]o|r[ií]mel)/i,
      tech: /(ssd|fone|iphone|samsung|celular|smartphone|notebook|tv|monitor|carregador|alexa|kindle|tablet|smartwatch|jbl|echo|bluetooth)/i,
      casa: /(air\s*fryer|fritadeira|cafeteira|aspirador|panela|ventilador|geladeira|micro|casa|cozinha|cama|torneira|lavadora|lava-lou[cç]as|freezer)/i,
      moda: /(t[eê]nis|nike|adidas|fila|camiseta|jaqueta|mochila|rel[oó]gio|esporte|blusa|cal[cç]a|bermuda|sand[aá]lia)/i,
      games: /(ps5|playstation|xbox|nintendo|switch|rtx|teclado|mouse|headset|gamer|controle|cadeira|console)/i,
      mercado: /(whey|creatina|caf[eé]|fralda|cerveja|chocolate|suplemento|leite|azeite)/i,
    };
    return Boolean(cfg.nicho && MAPA_NICHOS[cfg.nicho]?.test(t));
  }

  const colunas: Array<{
    id: ColunaId;
    etapa: string;
    titulo: string;
    corBadge: string;
    vazio: string;
    itens: OfertaEsteira[];
  }> = [
    {
      id: "nova",
      etapa: "ETAPA 1",
      titulo: "Chegaram (Captadas)",
      corBadge: "bg-rebaixo text-tinta",
      vazio: "Arraste aqui ou ative um grupo em Fontes & Espelho.",
      itens: ordenarPrioridadeEsteira(
        ofertas.filter(
          (o) =>
            o.status === "nova" &&
            ofertaPassaNichoGrupo(o.titulo) &&
            (!soComAfiliado || statusAfiliadoOferta(o) === "ok") &&
            (filtroLoja === "todas" || o.loja === filtroLoja) &&
            (!buscaOferta.trim() || o.titulo.toLowerCase().includes(buscaOferta.trim().toLowerCase()))
        ),
        "nova"
      ),
    },
    {
      id: "aprovada",
      etapa: "ETAPA 2",
      titulo: "Na Fila",
      corBadge: "bg-fogo-suave text-fogo",
      vazio: "Arraste uma oferta captada para ca para preparar o disparo.",
      itens: ordenarPrioridadeEsteira(
        ofertas.filter(
          (o) =>
            o.status === "aprovada" &&
            ofertaPassaNichoGrupo(o.titulo) &&
            (!soComAfiliado || statusAfiliadoOferta(o) === "ok") &&
            (filtroLoja === "todas" || o.loja === filtroLoja) &&
            (!buscaOferta.trim() || o.titulo.toLowerCase().includes(buscaOferta.trim().toLowerCase()))
        ),
        "aprovada"
      ),
    },
    {
      id: "enviada",
      etapa: "ETAPA 3",
      titulo: "Aprovadas & Enviadas",
      corBadge: "bg-ok-suave text-ok",
      vazio: "Arraste da Fila para ca para disparar e publicar na Vitrine.",
      itens: ordenarPrioridadeEsteira(
        ofertas.filter(
          (o) =>
            o.status === "enviada" &&
            ofertaPassaNichoGrupo(o.titulo) &&
            (!soComAfiliado || statusAfiliadoOferta(o) === "ok") &&
            (filtroLoja === "todas" || o.loja === filtroLoja) &&
            (!buscaOferta.trim() || o.titulo.toLowerCase().includes(buscaOferta.trim().toLowerCase()))
        ),
        "enviada"
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        sobrelinha="PASSO 3 · ESTEIRA KANBAN"
        titulo="Esteira & Fila."
        subtitulo="Arraste os cards de uma coluna para outra (ou use o botao de 1 clique) para aprovar e disparar."
        acoes={
          <>
            <button
              type="button"
              onClick={() => setConfirmarLimpar(true)}
              disabled={
                limpezaPendente !== null ||
                ofertas.filter((o) => o.status !== "descartada").length === 0
              }
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-perigo/35 bg-perigo/10 px-4 text-sm font-semibold text-perigo transition hover:bg-perigo/20 disabled:opacity-45"
            >
              <Trash2 className="h-4 w-4" />
              <span>Limpar filas</span>
            </button>
            <button
              type="button"
              onClick={sincronizarOfertasAgora}
              disabled={sincronizando}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-linha-forte bg-superficie px-4 text-sm font-semibold text-tinta transition hover:bg-rebaixo disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${sincronizando ? "animate-spin" : ""}`} />
              <span>{sincronizando ? "Sincronizando..." : "Sincronizar ofertas"}</span>
            </button>
            <button
              type="button"
              onClick={rodarCicloAgora}
              disabled={rodandoCiclo}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-linha-forte bg-superficie px-4 text-sm font-semibold text-tinta transition hover:bg-rebaixo disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              <span>{rodandoCiclo ? "Rodando..." : "Rodar ciclo agora"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!config) {
                  setConfig({
                    modo_teste: false,
                    limite_diario: 40,
                    intervalo_segundos: 45,
                    janela_dedup_horas: 24,
                    expirar_ofertas_horas: 24,
                    horario_inicio: "08:00",
                    horario_fim: "23:00",
                  });
                }
                if (!autoCfg) {
                  setAutoCfg({
                    ativo: true,
                    intervalo_minutos: 5,
                    disparar_aprovadas: true,
                    coletar_rss: true,
                    checar_monitores: true,
                    auto_aprovar_desconto_min: 0,
                    auto_aprovar_so_afiliado: true,
                  });
                }
                setGavetaAberta(true);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto transition hover:bg-acao-forte"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Configurar robô</span>
            </button>
          </>
        }
      />

      {limpezaPendente && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-fogo/40 bg-fogo/10 px-4 py-3 text-sm font-semibold text-tinta">
          <span>
            Filas limpas ({limpezaPendente.snapshot.length} ofertas). Confirmando remoção definitiva em{" "}
            <strong className="num text-fogo">{limpezaPendente.segundos}s</strong>...
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => confirmarLimpezaAgora()}
              style={{ backgroundColor: "#dc2626", color: "#ffffff" }}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-xs font-bold shadow-xs hover:opacity-90"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Confirmar agora</span>
            </button>
            <button
              type="button"
              onClick={desfazerLimpezaFilas}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-acao px-3 text-xs font-bold text-acao-texto hover:bg-acao-forte"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Desfazer ({limpezaPendente.segundos}s)</span>
            </button>
          </div>
        </div>
      )}

      {aviso && (
        <div className="flex items-center gap-2 rounded-[12px] border border-ok/30 bg-ok-suave px-4 py-3 text-sm font-medium text-ok">
          <Check className="h-4 w-4 shrink-0" />
          <span>{aviso}</span>
        </div>
      )}

      {/* Barra limpa de status operacional */}
      <div className="caixa flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Bot className={`h-4 w-4 ${autoCfg?.ativo ? "text-ok" : "text-tinta-3"}`} />
            <span className="font-semibold text-tinta">
              Piloto: {autoCfg?.ativo ? "Ligado" : "Pausado"}
            </span>
            <button
              type="button"
              onClick={alternarPiloto}
              className={`rounded-full px-2.5 py-0.5 font-semibold transition ${
                autoCfg?.ativo
                  ? "bg-ok-suave text-ok"
                  : "bg-rebaixo text-tinta-2 hover:text-tinta"
              }`}
            >
              {autoCfg?.ativo ? "Pausar" : "Ligar"}
            </button>
          </div>
          <span className="hidden text-linha-forte sm:inline">|</span>
          <div className="flex items-center gap-1.5 text-tinta-2">
            <Clock className="h-4 w-4 text-tinta-3" />
            <span>
              Busca a cada <strong className="num text-tinta">{autoCfg?.intervalo_minutos ?? 5} min</strong>
            </span>
          </div>
          {autoCfg?.ativo && segundosRestantes !== null && (
            <>
              <span className="hidden text-linha-forte sm:inline">|</span>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-ok-suave px-2.5 py-0.5 font-mono text-[11px] font-bold text-ok">
                <span>
                  {segundosRestantes > 0
                    ? `Próximo disparo: ${String(Math.floor(segundosRestantes / 60)).padStart(2, "0")}:${String(
                        segundosRestantes % 60
                      ).padStart(2, "0")}`
                    : "Disparando ciclo..."}
                </span>
              </div>
            </>
          )}
          <span className="hidden text-linha-forte sm:inline">|</span>
          <div className="flex items-center gap-1.5 text-tinta-2">
            <ShieldCheck className="h-4 w-4 text-fogo" />
            <span>{config?.modo_teste ? "Modo Simulação" : "Modo Produção"}</span>
          </div>
          <span className="hidden text-linha-forte sm:inline">|</span>
          <div className="num text-tinta-2">
            Envios hoje: <strong className="text-tinta">{enviosHoje}/{config?.limite_diario ?? 40}</strong>
          </div>
          <span className="hidden text-linha-forte sm:inline">|</span>
          <div className="num text-tinta-2">
            Janela: <strong className="text-tinta">{config?.horario_inicio ?? "08:00"}–{config?.horario_fim ?? "23:00"}</strong>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-tinta-3" />
            <input
              type="text"
              value={buscaOferta}
              onChange={(e) => setBuscaOferta(e.target.value)}
              placeholder="Buscar oferta..."
              className="h-8 w-40 rounded-full border border-linha bg-fundo pl-8 pr-3 text-xs text-tinta placeholder:text-tinta-3 focus:border-fogo focus:outline-none"
            />
          </div>
          <select
            value={filtroLoja}
            onChange={(e) => setFiltroLoja(e.target.value)}
            className="h-8 rounded-full border border-linha bg-fundo px-3 text-xs font-semibold text-tinta-2 focus:border-fogo focus:outline-none"
          >
            <option value="todas">Todas as lojas</option>
            <option value="mercadolivre">Mercado Livre</option>
            <option value="amazon">Amazon</option>
            <option value="shopee">Shopee</option>
            <option value="aliexpress">AliExpress</option>
            <option value="awin">Magalu / Awin</option>
          </select>
          <button
            type="button"
            role="switch"
            aria-checked={soComAfiliado}
            onClick={alternarSoComAfiliado}
            className={`inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition ${
              soComAfiliado
                ? "border-ok bg-ok-suave text-ok"
                : "border-linha-forte bg-fundo text-tinta-2 hover:border-fogo hover:text-tinta"
            }`}
          >
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition ${
                soComAfiliado ? "bg-ok" : "bg-linha-forte"
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition ${
                  soComAfiliado ? "translate-x-3.5" : "translate-x-0.5"
                }`}
              />
            </span>
            <span>Disparar só afiliados</span>
          </button>
          <button
            type="button"
            disabled={reprocessando}
            onClick={reprocessarAfiliados}
            title="Reaplicar suas tags de afiliado atuais nas ofertas pendentes"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-linha bg-fundo px-3 text-xs font-semibold text-tinta-2 transition hover:border-fogo hover:text-fogo disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${reprocessando ? "animate-spin" : ""}`} />
            <span>Reprocessar tags</span>
          </button>
        </div>
      </div>

      {/* SELETOR DE DESTINO DO DISPARO (MULTI-GRUPOS WHATSAPP OU CANAIS) */}
      <div className="caixa space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linha pb-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-tinta">
              <Send className="h-3.5 w-3.5 text-fogo" />
              <span>Para onde vai o disparo</span>
            </span>
            <span className="rounded-full bg-rebaixo px-2 py-0.5 text-[11px] font-semibold text-tinta-2">
              {destinosSelecionados.length > 0
                ? `${destinosSelecionados.length} grupo(s) selecionado(s)`
                : "Conexões padrão"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {waConectado && gruposWa.length > 0 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-tinta-3" />
                <input
                  type="search"
                  value={buscaDestino}
                  onChange={(e) => setBuscaDestino(e.target.value)}
                  placeholder="Pesquisar grupo..."
                  className="h-8 w-44 rounded-[8px] border border-linha-forte bg-superficie pl-8 pr-2 text-xs text-tinta placeholder:text-tinta-3 focus:border-fogo focus:outline-none"
                />
              </div>
            )}
            {instanciasWa.length > 0 && (
              <select
                value={instanciaAtiva}
                onChange={(e) => setInstanciaAtiva(e.target.value)}
                title="Qual WhatsApp envia neste grupo"
                className="h-8 rounded-[8px] border border-linha-forte bg-superficie px-2.5 text-xs font-semibold text-tinta"
              >
                {instanciasWa.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    WA: {inst.nome} {inst.numero ? `(${inst.numero.slice(-4)})` : ""}
                  </option>
                ))}
              </select>
            )}
            {waConectado && (
              <button
                type="button"
                onClick={() => {
                  setGavetaMensagem(true);
                  carregarUltimosEnviados();
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-fogo/40 bg-fogo/10 px-3 text-xs font-semibold text-fogo hover:bg-fogo/20"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                <span>Mensagem / Corrigir post</span>
              </button>
            )}
            <Link
              href="/marcas#modelo-mensagem"
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
            >
              <span>Editar texto do disparo</span>
            </Link>
            {waConectado ? (
              <button
                type="button"
                onClick={() => setGavetaDestinos(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
              >
                <Users className="h-3.5 w-3.5" />
                <span>
                  Escolher grupos ({destinosSelecionados.length}/{gruposWa.length})
                </span>
              </button>
            ) : (
              <Link
                href="/conexoes"
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-fogo hover:bg-rebaixo"
              >
                <span>Conectar WhatsApp</span>
              </Link>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => setDestinosSelecionados([])}
            className={`flex h-10 items-center justify-between gap-2 rounded-[10px] border px-3 text-left text-xs font-semibold transition ${
              destinosSelecionados.length === 0
                ? "border-acao bg-acao text-acao-texto shadow-xs"
                : "border-linha bg-fundo text-tinta-2 hover:border-linha-forte hover:text-tinta"
            }`}
          >
            <span className="truncate">Conexões padrão (Cadastradas)</span>
            {destinosSelecionados.length === 0 && <Check className="h-3.5 w-3.5 shrink-0" />}
          </button>
          {pillsDestinos.map((g) => {
            const ativo = destinosSelecionados.includes(g.jid);
            return (
              <button
                key={g.jid}
                type="button"
                onClick={() => alternarDestino(g.jid)}
                className={`flex h-10 items-center justify-between gap-2 rounded-[10px] border px-3 text-left text-xs font-semibold transition ${
                  ativo
                    ? "border-ok bg-ok text-white shadow-xs"
                    : "border-linha bg-fundo text-tinta-2 hover:border-linha-forte hover:text-tinta"
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {ativo && <Check className="h-3.5 w-3.5 shrink-0" />}
                  <span className="truncate">{g.nome}</span>
                </span>
                {g.souAdmin && (
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      ativo ? "bg-white/20 text-white" : "bg-fogo/15 text-fogo"
                    }`}
                  >
                    Admin
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ESTEIRAS POR GRUPO & NICHO (SEMPRE VISIVEL NA PAGINA PRINCIPAL) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-linha bg-fundo/60 px-3 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-bold text-tinta">Esteiras por Nicho:</span>
            <button
              type="button"
              onClick={() => setGrupoEsteiraJid("todos")}
              className={`rounded-full px-3 py-1 font-semibold transition ${
                grupoEsteiraJid === "todos"
                  ? "bg-acao text-acao-texto"
                  : "border border-linha-forte bg-superficie text-tinta-2 hover:text-tinta"
              }`}
            >
              Geral (Todas)
            </button>
            {Object.values(gruposConfig).map((gc) => {
              const ativa = grupoEsteiraJid === gc.jid;
              return (
                <div
                  key={gc.jid}
                  className={`inline-flex items-center rounded-full transition ${
                    ativa
                      ? "bg-fogo text-white shadow-xs"
                      : "border border-linha-forte bg-superficie text-tinta-2 hover:text-tinta"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setGrupoEsteiraJid(gc.jid);
                      if (gruposWa.some((g) => g.jid === gc.jid)) {
                        setDestinosSelecionados([gc.jid]);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 font-semibold"
                  >
                    <span>{gc.nome || gc.jid}</span>
                    {gc.nicho && gc.nicho !== "geral" && (
                      <span className="rounded bg-black/15 px-1.5 py-0.5 text-[10px] uppercase">
                        {gc.nicho}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNovaEsteiraJid(gc.jid);
                      setNovaEsteiraNome(gc.nome || "");
                      setNovaEsteiraNicho(gc.nicho || "geral");
                      setNovaEsteiraPalavras(gc.palavras_nicho || "");
                      setNovaEsteiraAberta(true);
                    }}
                    title={`Editar esteira "${gc.nome || gc.jid}"`}
                    className={`grid h-5 w-5 place-items-center rounded-full transition ${
                      ativa ? "hover:bg-white/20 text-white/90" : "hover:bg-rebaixo text-tinta-3 hover:text-tinta"
                    }`}
                  >
                    <Pencil className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEsteiraParaExcluir({
                        jid: gc.jid,
                        nome: gc.nome || gc.jid,
                        nicho: gc.nicho,
                      })
                    }
                    title={`Excluir esteira "${gc.nome || gc.jid}"`}
                    aria-label={`Excluir esteira ${gc.nome || gc.jid}`}
                    className={`mr-1 grid h-5 w-5 place-items-center rounded-full transition ${
                      ativa
                        ? "hover:bg-white/25 text-white"
                        : "hover:bg-perigo/15 text-tinta-3 hover:text-perigo"
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {grupoEsteiraJid !== "todos" && gruposConfig[grupoEsteiraJid] && (
              <button
                type="button"
                onClick={() =>
                  setEsteiraParaExcluir({
                    jid: grupoEsteiraJid,
                    nome: gruposConfig[grupoEsteiraJid].nome || grupoEsteiraJid,
                    nicho: gruposConfig[grupoEsteiraJid].nicho,
                  })
                }
                className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-perigo/35 bg-perigo/10 px-2.5 text-xs font-semibold text-perigo hover:bg-perigo/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Excluir esteira</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setNovaEsteiraJid("");
                setNovaEsteiraNome("");
                setNovaEsteiraPalavras("");
                setNovaEsteiraAberta((v) => !v);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:border-fogo hover:text-fogo"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nova Esteira / Nicho</span>
            </button>
          </div>
        </div>

        {novaEsteiraAberta && (
          <div className="flex flex-wrap items-end gap-2 rounded-[10px] border border-fogo/30 bg-fogo/5 p-3 text-xs">
            {gruposWa.length > 0 && (
              <div>
                <label className="mb-1 block font-semibold text-tinta-2">Grupo do WhatsApp</label>
                <select
                  value={novaEsteiraJid}
                  onChange={(e) => {
                    const jid = e.target.value;
                    setNovaEsteiraJid(jid);
                    const g = gruposWa.find((x) => x.jid === jid);
                    if (g) setNovaEsteiraNome(g.nome);
                  }}
                  className="h-8 rounded-[8px] border border-linha-forte bg-superficie px-2.5 text-xs text-tinta"
                >
                  <option value="">Selecionar grupo...</option>
                  {gruposWa.map((g) => (
                    <option key={g.jid} value={g.jid}>
                      {g.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="mb-1 block font-semibold text-tinta-2">Nome da Esteira</label>
              <input
                type="text"
                value={novaEsteiraNome}
                onChange={(e) => setNovaEsteiraNome(e.target.value)}
                placeholder="Ex.: Grupo Cosméticos"
                className="h-8 rounded-[8px] border border-linha-forte bg-superficie px-2.5 text-xs text-tinta"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-tinta-2">Nicho</label>
              <select
                value={novaEsteiraNicho}
                onChange={(e) => setNovaEsteiraNicho(e.target.value)}
                className="h-8 rounded-[8px] border border-linha-forte bg-superficie px-2.5 text-xs font-semibold text-tinta"
              >
                <option value="cosmeticos">Cosméticos &amp; Beleza</option>
                <option value="tech">Tech &amp; Eletrônicos</option>
                <option value="casa">Casa &amp; Cozinha</option>
                <option value="moda">Moda &amp; Esporte</option>
                <option value="games">Games &amp; PC</option>
                <option value="mercado">Mercado &amp; Saúde</option>
                <option value="geral">Geral (todas)</option>
              </select>
            </div>
            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block font-semibold text-tinta-2">Palavras-chave extras (opcional)</label>
              <input
                type="text"
                value={novaEsteiraPalavras}
                onChange={(e) => setNovaEsteiraPalavras(e.target.value)}
                placeholder="Ex.: perfume, creme, shampoo"
                className="h-8 w-full rounded-[8px] border border-linha-forte bg-superficie px-2.5 text-xs text-tinta"
              />
            </div>
            <button
              type="button"
              disabled={salvandoNicho}
              onClick={async () => {
                const jidFinal = novaEsteiraJid.trim() || `esteira_${Date.now().toString(36)}`;
                const nomeFinal = novaEsteiraNome.trim() || "Nova Esteira";
                await salvarNichoGrupo(jidFinal, nomeFinal, novaEsteiraNicho, novaEsteiraPalavras);
                setGrupoEsteiraJid(jidFinal);
                setNovaEsteiraAberta(false);
                setNovaEsteiraNome("");
                setNovaEsteiraPalavras("");
              }}
              className="h-8 rounded-[8px] bg-acao px-4 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
            >
              Criar Esteira
            </button>
          </div>
        )}
      </div>

      {/* KANBAN DRAG & DROP */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {colunas.map((col) => {
          const destacando = colunaHover === col.id;
          return (
            <section
              key={col.id}
              onDragOver={(e) => onDragOverColuna(e, col.id)}
              onDragLeave={() => setColunaHover(null)}
              onDrop={(e) => onDropColuna(e, col.id)}
              className={`caixa flex min-h-[420px] flex-col overflow-hidden transition ${
                destacando ? "border-fogo ring-2 ring-fogo/25" : ""
              }`}
            >
              <div
                className="flex items-center justify-between px-5 py-4"
                style={{
                  backgroundColor:
                    col.id === "nova"
                      ? "var(--sec-ofertas-bg)"
                      : col.id === "aprovada"
                      ? "var(--sec-esteira-bg)"
                      : "var(--sec-grupos-bg)",
                  color:
                    col.id === "nova"
                      ? "var(--sec-ofertas-fg)"
                      : col.id === "aprovada"
                      ? "var(--sec-esteira-fg)"
                      : "var(--sec-grupos-fg)",
                }}
              >
                <div>
                  <span className="text-[10.5px] font-bold uppercase tracking-wider opacity-80">
                    {col.etapa}
                  </span>
                  <h2 className="font-display text-base font-extrabold">{col.titulo}</h2>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-1 rounded-[10px] border border-current/20 bg-black/15 p-0.5">
                    {col.id !== "nova" && (
                      <button
                        type="button"
                        disabled={col.itens.length === 0 || movendoLote !== null}
                        onClick={() => moverTodas(col.id, col.id === "enviada" ? "aprovada" : "nova")}
                        title={
                          col.id === "enviada"
                            ? "Retornar todas para Fila de Disparo"
                            : "Retornar todas para Captadas"
                        }
                        className="grid h-7 w-7 place-items-center rounded-[7px] text-current transition hover:bg-black/20 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                    )}
                    {col.id !== "enviada" && (
                      <button
                        type="button"
                        disabled={col.itens.length === 0 || movendoLote !== null}
                        onClick={() => moverTodas(col.id, col.id === "nova" ? "aprovada" : "enviada")}
                        title={
                          col.id === "nova"
                            ? "Mover todas para Fila de Disparo"
                            : "Disparar/mover todas para Enviadas"
                        }
                        className="grid h-7 w-7 place-items-center rounded-[7px] text-current transition hover:bg-black/20 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={
                        ofertas.filter((o) => o.status === col.id).length === 0 || movendoLote !== null
                      }
                      onClick={() => {
                        const alvosColuna = ofertas.filter((o) => o.status === col.id);
                        if (alvosColuna.length === 0) return;
                        setColunaParaLimpar({ id: col.id, titulo: col.titulo, total: alvosColuna.length });
                      }}
                      title={`Limpar apenas ${col.titulo}`}
                      className="grid h-7 w-7 place-items-center rounded-[7px] text-current transition hover:bg-black/25 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <span className="num display text-2xl font-extrabold leading-none">
                    {col.itens.length}
                  </span>
                </div>
              </div>

              <div className="flex flex-1 flex-col gap-3 p-3.5">
                {col.itens.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-[14px] bg-fundo/70 p-8 text-center">
                    <div className="grid h-12 w-12 place-items-center rounded-2xl bg-superficie text-tinta-3 shadow-xs">
                      <Send className="h-5 w-5 opacity-60" />
                    </div>
                    <p className="mt-3 text-sm font-bold text-tinta">
                      {col.id === "enviada"
                        ? "Nada disparado ainda hoje"
                        : col.id === "aprovada"
                        ? "Fila limpa por enquanto"
                        : "Nenhuma oferta nova aqui"}
                    </p>
                    <p className="mt-1 max-w-[22ch] text-xs text-tinta-3">
                      {col.vazio}
                    </p>
                  </div>
                ) : (
                  col.itens.slice(0, 18).map((o) => (
                    <article
                      key={o.id}
                      draggable
                      onDragStart={(e) => onDragStart(e, o.id)}
                      onDragEnd={() => {
                        setArrastandoId(null);
                        setColunaHover(null);
                      }}
                      className={`group cursor-grab rounded-[13px] border border-linha bg-superficie p-3.5 shadow-[0_1px_2px_rgba(24,22,20,0.03)] transition hover:shadow-[var(--sombra)] active:cursor-grabbing ${
                        arrastandoId === o.id ? "opacity-45" : ""
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <GripVertical className="mt-1 h-4 w-4 shrink-0 text-tinta-3/60 group-hover:text-tinta-2" />
                        {o.imagem_url ? (
                          <img
                            src={o.imagem_url}
                            alt={o.titulo}
                            className="h-16 w-16 shrink-0 rounded-[10px] border border-linha bg-fundo object-cover"
                          />
                        ) : (
                          <button
                            type="button"
                            disabled={buscandoFotoId === o.id}
                            onClick={() => buscarFotoOferta(o.id)}
                            title="Clique para buscar a foto do produto na loja"
                            className="flex h-16 w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[10px] border border-dashed border-linha-forte bg-rebaixo px-1 text-center text-[9.5px] font-bold text-tinta-2 transition hover:border-fogo hover:text-fogo disabled:opacity-50"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>{buscandoFotoId === o.id ? "Buscando" : "Pegar foto"}</span>
                          </button>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex min-w-0 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-tinta-3">
                              {INFO_LOJAS[o.loja]?.logo && (
                                <img
                                  src={INFO_LOJAS[o.loja].logo}
                                  alt={INFO_LOJAS[o.loja].nome}
                                  className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
                                />
                              )}
                              <span className="truncate">
                                {INFO_LOJAS[o.loja]?.nome || o.origem_label || o.loja}
                              </span>
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              {(() => {
                                const st = statusAfiliadoOferta(o);
                                const tagResumo =
                                  o.loja === "shopee" && afiliados.shopee_id
                                    ? `Shopee ID: an_${afiliados.shopee_id.replace(/^an_/i, "")}`
                                    : o.loja === "mercadolivre" && afiliados.mercadolivre_tag
                                    ? `ML: ${afiliados.mercadolivre_tag}`
                                    : o.loja === "amazon" && afiliados.amazon_tag
                                    ? `Amazon: ${afiliados.amazon_tag}`
                                    : "Link direto da loja com sua tag de afiliado";
                                if (st === "ok") {
                                  return (
                                    <span
                                      title={`${tagResumo} — ${o.url_afiliado || ""}`}
                                      className="rounded bg-ok-suave px-1.5 py-0.5 text-[9.5px] font-bold text-ok"
                                    >
                                      ✓ Afiliado
                                    </span>
                                  );
                                }
                                if (st === "sem_tag") {
                                  return (
                                    <span
                                      title="Loja ainda sem tag de afiliado cadastrada em Contas de Afiliado"
                                      className="rounded bg-aviso/15 px-1.5 py-0.5 text-[9.5px] font-bold text-aviso"
                                    >
                                      ! Sem afiliado
                                    </span>
                                  );
                                }
                                return (
                                  <span
                                    title="Link de agregador/RSS (ex: Promobit) — não gera comissão direta"
                                    className="rounded bg-rebaixo px-1.5 py-0.5 text-[9.5px] font-bold text-tinta-3"
                                  >
                                    Sem link loja
                                  </span>
                                );
                              })()}
                              {o.desconto_pct && o.desconto_pct > 0 ? (
                                <span className="num rounded bg-ok-suave px-1.5 py-0.5 text-[10px] font-bold text-ok">
                                  -{o.desconto_pct}%
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs font-semibold leading-snug text-tinta">
                            {o.titulo}
                          </p>
                          <div className="mt-1.5 flex items-center justify-between">
                            <span className="num text-xs font-bold text-tinta">{fmt(o.preco)}</span>
                            {o.cupom && (
                              <span className="rounded bg-fogo-suave px-1.5 py-0.5 font-mono text-[10px] font-bold text-fogo">
                                {o.cupom}
                              </span>
                            )}
                          </div>
                          {o.criado_em && (
                            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-tinta-3">
                              <span>Chegou {fmtHora(o.criado_em)}</span>
                              <span>· Captada {fmtHora(o.captada_em || o.criado_em)}</span>
                              {o.aprovada_em && <span>· Aprovada {fmtHora(o.aprovada_em)}</span>}
                            </p>
                          )}
                          {(o.origem_label || ehOrigemWhatsapp(o)) && (
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <span
                                className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                                  ehOrigemWhatsapp(o)
                                    ? "bg-ok-suave text-ok"
                                    : "bg-rebaixo text-tinta-2"
                                }`}
                              >
                                {ehOrigemWhatsapp(o)
                                  ? `📱 ${o.origem_label || "Grupo WhatsApp"}`
                                  : `Fonte: ${o.origem_label}`}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-linha pt-2.5">
                        {col.id === "nova" && (
                          <div className="flex w-full items-center gap-1.5">
                            <button
                              type="button"
                              disabled={acaoId === o.id}
                              onClick={() => moverPara(o.id, "aprovada")}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[8px] border border-linha-forte bg-fundo py-1.5 text-xs font-semibold text-tinta transition hover:border-fogo hover:text-fogo disabled:opacity-50"
                            >
                              <span>Enviar para Fila</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirEdicaoOferta(o)}
                              title="Editar oferta (título, foto, link, cupom)"
                              aria-label="Editar oferta"
                              className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-linha-forte bg-fundo text-tinta-3 transition hover:border-fogo hover:text-fogo"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {o.url_afiliado && (
                              <a
                                href={o.url_afiliado}
                                target="_blank"
                                rel="noreferrer"
                                title={`Abrir link final de afiliado (${o.url_afiliado})`}
                                className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-linha-forte bg-fundo text-tinta-3 transition hover:border-fogo hover:text-fogo"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            {o.url_afiliado && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(o.url_afiliado || "");
                                  setCopiadoId(o.id);
                                  setTimeout(() => setCopiadoId(null), 1500);
                                }}
                                title="Copiar link de afiliado"
                                className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-linha-forte bg-fundo text-tinta-3 transition hover:border-ok hover:text-ok"
                              >
                                {copiadoId === o.id ? (
                                  <Check className="h-3.5 w-3.5 text-ok" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={acaoId === o.id}
                              onClick={async () => {
                                setAcaoId(o.id);
                                setOfertas((prev) => prev.filter((x) => x.id !== o.id));
                                try {
                                  await fetch(`/api/ofertas/${o.id}`, { method: "DELETE" });
                                  setAviso("Oferta captada excluída.");
                                } finally {
                                  setAcaoId(null);
                                  carregar().catch(() => {});
                                }
                              }}
                              title="Excluir oferta captada"
                              aria-label="Excluir oferta captada"
                              className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-linha-forte bg-fundo text-tinta-3 transition hover:border-perigo hover:text-perigo disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                        {col.id === "aprovada" && (
                          <div className="flex w-full items-center gap-1.5">
                            <button
                              type="button"
                              disabled={acaoId === o.id}
                              onClick={() => moverPara(o.id, "enviada")}
                              className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[8px] bg-acao px-2 py-1.5 text-xs font-semibold text-acao-texto transition hover:bg-acao-forte disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">
                                {acaoId === o.id ? "Disparando..." : labelDestinoBotao}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirEdicaoOferta(o)}
                              title="Editar oferta (título, foto, link, cupom)"
                              aria-label="Editar oferta"
                              className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-linha-forte bg-fundo text-tinta-3 transition hover:border-fogo hover:text-fogo"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {o.url_afiliado && (
                              <a
                                href={o.url_afiliado}
                                target="_blank"
                                rel="noreferrer"
                                title={`Abrir link final de afiliado (${o.url_afiliado})`}
                                className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-linha-forte bg-fundo text-tinta-3 transition hover:border-fogo hover:text-fogo"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={acaoId === o.id}
                              onClick={async () => {
                                setAcaoId(o.id);
                                setOfertas((prev) => prev.filter((x) => x.id !== o.id));
                                try {
                                  await fetch(`/api/ofertas/${o.id}`, { method: "DELETE" });
                                  setAviso("Oferta recusada e excluída da fila.");
                                } finally {
                                  setAcaoId(null);
                                  carregar().catch(() => {});
                                }
                              }}
                              title="Recusar / Excluir oferta da fila"
                              aria-label="Recusar e excluir oferta"
                              className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-linha-forte bg-fundo text-tinta-3 transition hover:border-perigo hover:text-perigo disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                        {col.id === "enviada" && (
                          <div className="flex w-full items-center justify-between text-[11px] text-tinta-3">
                            <span className="num font-semibold text-tinta-2">{o.cliques} cliques</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={acaoId === o.id}
                                onClick={() => moverPara(o.id, "enviada")}
                                title="Reenviar oferta no grupo"
                                className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-linha-forte bg-fundo px-2 text-[11px] font-semibold text-tinta-2 transition hover:border-fogo hover:text-fogo disabled:opacity-50"
                              >
                                <Send className="h-3 w-3" />
                                <span>Reenviar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => abrirEdicaoOferta(o)}
                                title="Editar oferta (título, foto, link, cupom)"
                                aria-label="Editar oferta"
                                className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-linha-forte bg-fundo text-tinta-3 transition hover:border-fogo hover:text-fogo"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={acaoId === o.id}
                                onClick={async () => {
                                  setAcaoId(o.id);
                                  setOfertas((prev) => prev.filter((x) => x.id !== o.id));
                                  try {
                                    await fetch(`/api/ofertas/${o.id}`, { method: "DELETE" });
                                    setAviso("Oferta excluída.");
                                  } finally {
                                    setAcaoId(null);
                                    carregar().catch(() => {});
                                  }
                                }}
                                title="Excluir oferta"
                                aria-label="Excluir oferta"
                                className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-linha-forte bg-fundo text-tinta-3 transition hover:border-perigo hover:text-perigo disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            {o.url_afiliado && (
                                <a
                                  href={o.url_afiliado}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Testar link de afiliado disparado"
                                  className="inline-flex items-center gap-1 font-semibold text-tinta-2 hover:text-tinta"
                                >
                                  <span>Testar link</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                              <Link
                                href="/vitrine"
                                target="_blank"
                                className="inline-flex items-center gap-1 font-semibold text-fogo hover:underline"
                              >
                                <span>Vitrine</span>
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>
                          </div>
                        )}
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* GAVETA DE CONFIGURACAO */}
      <Gaveta
        aberta={gavetaAberta}
        onFechar={() => setGavetaAberta(false)}
        titulo="Travas anti-ban e Piloto Automatico"
        subtitulo="Ajuste ritmo de disparo, horario permitido e modo simulacao."
      >
        {config && autoCfg && (
          <form onSubmit={salvarConfig} className="space-y-4">
            <label className="flex cursor-pointer items-center justify-between rounded-[11px] border border-linha bg-fundo/50 p-3.5">
              <div>
                <p className="text-sm font-semibold text-tinta">Modo Simulacao</p>
                <p className="text-xs text-tinta-3">Grava historico sem enviar de verdade nos grupos.</p>
              </div>
              <input
                type="checkbox"
                checked={config.modo_teste}
                onChange={(e) => setConfig({ ...config, modo_teste: e.target.checked })}
                className="h-4 w-4 accent-fogo"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">Limite diario</label>
                <input
                  type="number"
                  value={config.limite_diario}
                  onChange={(e) => setConfig({ ...config, limite_diario: Number(e.target.value) })}
                  className="campo"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">Intervalo (seg)</label>
                <input
                  type="number"
                  value={config.intervalo_segundos}
                  onChange={(e) =>
                    setConfig({ ...config, intervalo_segundos: Number(e.target.value) })
                  }
                  className="campo"
                />
              </div>
            </div>

            <div className="rounded-[11px] border border-linha bg-fundo/50 p-3.5 space-y-3">
              <div>
                <p className="text-sm font-semibold text-tinta">Auto-aprovação inteligente</p>
                <p className="text-xs text-tinta-3">
                  Move de Captadas para Na Fila automaticamente se atingir o desconto mínimo (0 = desligado).
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-tinta-2">Desconto mínimo (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={95}
                    value={autoCfg.auto_aprovar_desconto_min ?? 0}
                    onChange={(e) =>
                      setAutoCfg({ ...autoCfg, auto_aprovar_desconto_min: Number(e.target.value) })
                    }
                    className="campo"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 pt-4 text-xs font-semibold text-tinta-2">
                  <input
                    type="checkbox"
                    checked={autoCfg.auto_aprovar_so_afiliado ?? true}
                    onChange={(e) =>
                      setAutoCfg({ ...autoCfg, auto_aprovar_so_afiliado: e.target.checked })
                    }
                    className="h-4 w-4 accent-fogo"
                  />
                  <span>Só com afiliado</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">Inicio</label>
                <input
                  type="time"
                  value={config.horario_inicio}
                  onChange={(e) => setConfig({ ...config, horario_inicio: e.target.value })}
                  className="campo"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">Fim</label>
                <input
                  type="time"
                  value={config.horario_fim}
                  onChange={(e) => setConfig({ ...config, horario_fim: e.target.value })}
                  className="campo"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Expirar ofertas não enviadas após
              </label>
              <select
                value={config.expirar_ofertas_horas ?? 24}
                onChange={(e) =>
                  setConfig({ ...config, expirar_ofertas_horas: Number(e.target.value) })
                }
                className="campo"
              >
                <option value={6}>6 horas (super leve)</option>
                <option value={12}>12 horas</option>
                <option value={24}>24 horas (padrão recomendado)</option>
                <option value={48}>48 horas</option>
                <option value={72}>72 horas</option>
                <option value={0}>Nunca expirar</option>
              </select>
              <p className="mt-1 text-[11px] text-tinta-3">
                Ofertas antigas não enviadas somem da fila automaticamente para o sistema ficar sempre leve.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Frequência de busca automática das fontes
              </label>
              <select
                value={autoCfg.intervalo_minutos ?? 5}
                onChange={(e) =>
                  setAutoCfg({ ...autoCfg, intervalo_minutos: Number(e.target.value) })
                }
                className="campo"
              >
                <option value={1}>A cada 1 minuto (tempo real)</option>
                <option value={3}>A cada 3 minutos</option>
                <option value={5}>A cada 5 minutos (recomendado)</option>
                <option value={10}>A cada 10 minutos</option>
                <option value={15}>A cada 15 minutos</option>
                <option value={30}>A cada 30 minutos</option>
              </select>
              <p className="mt-1 text-[11px] text-tinta-3">
                Com o Piloto ligado, o sistema busca novas ofertas nas fontes sincronizadas nesse ritmo.
              </p>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-[11px] border border-linha bg-fundo/50 p-3.5">
              <div>
                <p className="text-sm font-semibold text-tinta">Coletar fontes automaticamente</p>
                <p className="text-xs text-tinta-3">Puxa ofertas e cupons das fontes ativas a cada ciclo.</p>
              </div>
              <input
                type="checkbox"
                checked={autoCfg.coletar_rss}
                onChange={(e) => setAutoCfg({ ...autoCfg, coletar_rss: e.target.checked })}
                className="h-4 w-4 accent-fogo"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-[11px] border border-linha bg-fundo/50 p-3.5">
              <div>
                <p className="text-sm font-semibold text-tinta">Disparar aprovadas no Piloto</p>
                <p className="text-xs text-tinta-3">Envia automaticamente itens da coluna Na Fila.</p>
              </div>
              <input
                type="checkbox"
                checked={autoCfg.disparar_aprovadas}
                onChange={(e) => setAutoCfg({ ...autoCfg, disparar_aprovadas: e.target.checked })}
                className="h-4 w-4 accent-fogo"
              />
            </label>

            <button
              type="submit"
              disabled={salvando}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-sm font-semibold text-acao-texto transition hover:bg-acao-forte disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{salvando ? "Salvando..." : "Salvar regras"}</span>
            </button>
          </form>
        )}
      </Gaveta>

      {/* GAVETA: ESCOLHER GRUPOS DE DESTINO PARA DISPARO */}
      <Gaveta
        aberta={gavetaDestinos}
        onFechar={() => setGavetaDestinos(false)}
        titulo="Escolher grupos de destino"
        subtitulo="Marque 1 ou mais grupos do WhatsApp onde os disparos da Esteira vão cair."
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-3" />
            <input
              value={buscaDestino}
              onChange={(e) => setBuscaDestino(e.target.value)}
              placeholder={`Buscar entre ${gruposWa.length} grupos...`}
              className="campo !pl-9 text-xs"
            />
          </div>

          <div className="flex items-center justify-between text-xs text-tinta-3">
            <span>{destinosSelecionados.length} selecionado(s)</span>
            {destinosSelecionados.length > 0 && (
              <button
                type="button"
                onClick={() => setDestinosSelecionados([])}
                className="font-semibold text-fogo hover:underline"
              >
                Limpar seleção
              </button>
            )}
          </div>

          <div className="space-y-1.5 pb-4">
            {gruposFiltradosDestino.map((g) => {
              const ativo = destinosSelecionados.includes(g.jid);
              return (
                <div
                  key={g.jid}
                  className={`flex items-center justify-between gap-2 rounded-[10px] border p-3 transition ${
                    ativo ? "border-ok/40 bg-ok-suave/50" : "border-linha bg-fundo/50"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-tinta">
                      {g.nome} {g.souAdmin ? "★" : ""}
                    </p>
                    <p className="text-[11px] text-tinta-3">
                      {g.participantes} membros {g.souAdmin ? "· Você é Admin" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => alternarDestino(g.jid)}
                    className={`shrink-0 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                      ativo
                        ? "bg-ok text-white"
                        : "border border-linha-forte bg-superficie text-tinta hover:border-fogo hover:text-fogo"
                    }`}
                  >
                    {ativo ? "Selecionado ✓" : "Escolher"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </Gaveta>

      {/* GAVETA: EDITAR OFERTA ANTES DE PUBLICAR (SINCRONIZADA NA ESTEIRA) */}
      <Gaveta
        aberta={Boolean(editandoOferta)}
        onFechar={() => setEditandoOferta(null)}
        titulo="Editar oferta antes de publicar"
        subtitulo="Tudo já vem preenchido — altere título, preços, cupom, link ou envie uma nova foto."
      >
        {editandoOferta && (
          <form onSubmit={salvarEdicaoOferta} className="space-y-4">
            <div className="flex items-center gap-3 rounded-[12px] border border-linha bg-fundo p-3">
              {editImagemUrl ? (
                <img
                  src={editImagemUrl}
                  alt={editTitulo}
                  className="h-16 w-16 shrink-0 rounded-[10px] border border-linha bg-superficie object-cover"
                />
              ) : (
                <div className="grid h-16 w-16 shrink-0 place-items-center rounded-[10px] bg-rebaixo text-[10px] font-bold text-tinta-3">
                  Sem foto
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-linha-forte bg-superficie px-3 py-1.5 text-xs font-semibold text-tinta hover:border-fogo hover:text-fogo">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Enviar foto do PC</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadFotoOferta}
                    className="hidden"
                  />
                </label>
                <p className="text-[11px] text-tinta-3">Ou cole a URL da imagem abaixo.</p>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Título do produto</label>
              <input
                required
                value={editTitulo}
                onChange={(e) => setEditTitulo(e.target.value)}
                className="campo text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">Preço atual (R$)</label>
                <input
                  value={editPreco}
                  onChange={(e) => setEditPreco(e.target.value)}
                  placeholder="99.90"
                  className="campo text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">Preço antigo (opcional)</label>
                <input
                  value={editPrecoAntigo}
                  onChange={(e) => setEditPrecoAntigo(e.target.value)}
                  placeholder="149.90"
                  className="campo text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Cupom (opcional)</label>
              <input
                value={editCupom}
                onChange={(e) => setEditCupom(e.target.value.toUpperCase())}
                placeholder="EX: PROMO10"
                className="campo font-mono text-xs uppercase"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Link da oferta (afiliado)</label>
              <input
                required
                type="url"
                value={editUrlAfiliado}
                onChange={(e) => setEditUrlAfiliado(e.target.value)}
                className="campo font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">URL da imagem</label>
              <input
                value={editImagemUrl}
                onChange={(e) => setEditImagemUrl(e.target.value)}
                placeholder="https://..."
                className="campo font-mono text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={salvandoEdicao}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{salvandoEdicao ? "Salvando..." : "Salvar alterações na Esteira"}</span>
            </button>
          </form>
        )}
      </Gaveta>

      {/* GAVETA: MENSAGEM AVULSA NO GRUPO + 5 ULTIMAS ENVIADAS PARA RESPONDER/CORRIGIR */}
      <Gaveta
        aberta={gavetaMensagem}
        onFechar={() => setGavetaMensagem(false)}
        titulo="Mensagem & Correção no Grupo"
        subtitulo="Envie uma mensagem direta ou responda um dos últimos 5 posts para corrigir link, imagem ou texto."
      >
        <div className="space-y-5">
          <form onSubmit={enviarMensagemGrupo} className="space-y-3">
            <div className="rounded-[10px] border border-linha bg-fundo px-3 py-2 text-xs text-tinta-2">
              <strong>Destino:</strong>{" "}
              {destinosSelecionados.length > 0
                ? `${destinosSelecionados.length} grupo(s) selecionado(s)`
                : gruposWa[0]?.nome || "Selecione um grupo na Esteira"}
            </div>

            {respondendoPost && (
              <div className="flex items-start justify-between gap-2 rounded-[10px] border border-fogo/40 bg-fogo/10 p-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-fogo">Respondendo ao post:</p>
                  <p className="mt-0.5 line-clamp-2 text-tinta-2">{respondendoPost.texto}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setRespondendoPost(null)}
                  className="shrink-0 rounded p-1 text-tinta-3 hover:text-tinta"
                  title="Cancelar resposta"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Texto da mensagem {respondendoPost ? "(correção)" : ""}
              </label>
              <textarea
                rows={4}
                required
                value={msgTexto}
                onChange={(e) => setMsgTexto(e.target.value)}
                placeholder="Ex.: ⚠️ Correção do link correto: https://..."
                className="campo text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                URL da imagem (opcional)
              </label>
              <input
                type="url"
                value={msgImagemUrl}
                onChange={(e) => setMsgImagemUrl(e.target.value)}
                placeholder="https://... (deixe vazio para enviar só texto)"
                className="campo text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={enviandoMsg || !msgTexto.trim()}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>
                {enviandoMsg
                  ? "Enviando..."
                  : respondendoPost?.modo === "editar"
                  ? "Salvar edição no WhatsApp"
                  : respondendoPost
                  ? "Enviar resposta corrigida"
                  : "Enviar mensagem no grupo"}
              </span>
            </button>
          </form>

          <div className="border-t border-linha pt-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-tinta">
                Últimas 5 enviadas
              </h3>
              <button
                type="button"
                onClick={() => carregarUltimosEnviados()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-fogo hover:underline"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Atualizar</span>
              </button>
            </div>

            {ultimosEnviados.length === 0 ? (
              <p className="rounded-[10px] border border-linha bg-fundo p-3 text-xs text-tinta-3">
                Nenhuma mensagem enviada nesta sessão ainda. Assim que disparar, as 5 últimas aparecerão aqui.
              </p>
            ) : (
              <div className="space-y-2">
                {ultimosEnviados.map((m) => (
                  <div key={m.id} className="rounded-[10px] border border-linha bg-fundo p-3 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[10.5px] text-tinta-3">
                      <span>{fmtHora(m.enviado_em)} {m.tem_imagem ? "· com foto" : ""}</span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRespondendoPost({ id: m.id, key: m.key, texto: m.texto, jid: m.jid, modo: "editar" });
                            setMsgTexto(m.texto);
                          }}
                          className="font-bold text-acao hover:underline"
                        >
                          Editar post
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRespondendoPost({ id: m.id, key: m.key, texto: m.texto, jid: m.jid, modo: "responder" });
                            if (!msgTexto.trim()) {
                              setMsgTexto("⚠️ Correção: ");
                            }
                          }}
                          className="font-bold text-fogo hover:underline"
                        >
                          Responder
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 line-clamp-3 whitespace-pre-line text-tinta-2">{m.texto}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Gaveta>

      {confirmarLimpar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Fechar confirmação"
            onClick={() => setConfirmarLimpar(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-md space-y-4 rounded-[16px] border border-linha bg-superficie p-6 shadow-2xl">
            <div>
              <h2 className="font-display text-lg font-bold text-tinta">Limpar todas as filas</h2>
              <p className="mt-1 text-xs text-tinta-3">
                Tem certeza que deseja limpar Captadas, Na Fila e Disparadas &amp; Vitrine?
              </p>
            </div>
            <div className="space-y-1.5 rounded-[12px] border border-linha bg-fundo p-4 text-xs text-tinta-2">
              <p>
                • <strong>Captadas:</strong> {ofertas.filter((o) => o.status === "nova").length} oferta(s)
              </p>
              <p>
                • <strong>Na Fila:</strong> {ofertas.filter((o) => o.status === "aprovada").length} oferta(s)
              </p>
              <p>
                • <strong>Disparadas &amp; Vitrine:</strong>{" "}
                {ofertas.filter((o) => o.status === "enviada").length} oferta(s)
              </p>
            </div>
            <p className="text-xs text-tinta-3">
              Após clicar em <strong>Confirmar limpeza</strong>, você ainda terá <strong>15 segundos</strong> para desfazer (ou confirmar na hora).
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmarLimpar(false)}
                className="h-10 rounded-[10px] border border-linha-forte bg-superficie px-4 text-sm font-semibold text-tinta hover:bg-rebaixo"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={iniciarLimpezaFilas}
                style={{ backgroundColor: "#dc2626", color: "#ffffff" }}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-bold shadow-sm transition hover:opacity-90"
              >
                <Trash2 className="h-4 w-4" />
                <span>Confirmar limpeza</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {esteiraParaExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Fechar confirmação de exclusão de esteira"
            onClick={() => !excluindoEsteira && setEsteiraParaExcluir(null)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-md space-y-4 rounded-[16px] border border-linha bg-superficie p-6 shadow-2xl">
            <div>
              <h2 className="font-display text-lg font-bold text-tinta">Excluir esteira</h2>
              <p className="mt-1 text-xs text-tinta-3">
                Tem certeza que deseja excluir a esteira <strong>&ldquo;{esteiraParaExcluir.nome}&rdquo;</strong>?
              </p>
            </div>
            <div className="rounded-[12px] border border-linha bg-fundo p-3.5 text-xs text-tinta-2">
              <p>
                • As ofertas continuarão salvas na esteira <strong>Geral (Todas)</strong>; apenas o filtro/regra de nicho desta esteira será removido.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={excluindoEsteira}
                onClick={() => setEsteiraParaExcluir(null)}
                className="h-10 rounded-[10px] border border-linha-forte bg-superficie px-4 text-sm font-semibold text-tinta hover:bg-rebaixo disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={excluindoEsteira}
                onClick={confirmarExclusaoEsteira}
                style={{ backgroundColor: "#dc2626", color: "#ffffff" }}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-bold shadow-sm transition hover:opacity-90 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>{excluindoEsteira ? "Excluindo..." : "Confirmar exclusão"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {colunaParaLimpar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Fechar confirmação de limpeza de coluna"
            onClick={() => setColunaParaLimpar(null)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-md space-y-4 rounded-[16px] border border-linha bg-superficie p-6 shadow-2xl">
            <div>
              <h2 className="font-display text-lg font-bold text-tinta">
                Limpar coluna &ldquo;{colunaParaLimpar.titulo}&rdquo;
              </h2>
              <p className="mt-1 text-xs text-tinta-3">
                Deseja remover as <strong>{colunaParaLimpar.total}</strong> oferta(s) de &ldquo;{colunaParaLimpar.titulo}&rdquo;?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setColunaParaLimpar(null)}
                className="h-10 rounded-[10px] border border-linha-forte bg-superficie px-4 text-sm font-semibold text-tinta hover:bg-rebaixo"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const alvo = colunaParaLimpar;
                  setColunaParaLimpar(null);
                  const ids = ofertas.filter((o) => o.status === alvo.id).map((o) => o.id);
                  setMovendoLote(`limpar-${alvo.id}`);
                  try {
                    await fetch("/api/ofertas/limpar", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ ids }),
                    });
                    setAviso(`Coluna "${alvo.titulo}" limpa (${ids.length} ofertas).`);
                    await carregar();
                  } finally {
                    setMovendoLote(null);
                  }
                }}
                style={{ backgroundColor: "#dc2626", color: "#ffffff" }}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-bold shadow-sm transition hover:opacity-90"
              >
                <Trash2 className="h-4 w-4" />
                <span>Confirmar limpeza</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
