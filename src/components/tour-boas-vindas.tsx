"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Link2,
  Plug,
  Radio,
  Sparkles,
  Tag,
  Ticket,
  X,
} from "lucide-react";

interface PassoTour {
  id: string;
  titulo: string;
  resumo: string;
  detalhes: string[];
  rota: string;
  cta: string;
  icone: React.ComponentType<{ className?: string }>;
}

const PASSOS_TOUR: PassoTour[] = [
  {
    id: "whatsapp",
    titulo: "1. Conecte seu WhatsApp e escolha os grupos",
    resumo:
      "Primeiro passo para suas ofertas chegarem aos seus grupos no piloto automático.",
    detalhes: [
      "Acesse Conexões e escaneie o QR Code com o WhatsApp que vai disparar.",
      "Clique em «Adicionar canal», selecione «WhatsApp QR (Baileys — Grupo conectado)» e escolha seus grupos.",
      "Você pode conectar mais de um número (ex.: um para espelhar e outro para enviar).",
    ],
    rota: "/conexoes",
    cta: "Ir para Conexões",
    icone: Plug,
  },
  {
    id: "afiliados",
    titulo: "2. Cadastre suas Contas de Afiliado",
    resumo:
      "É aqui que garantimos que todo link saia com a sua comissão.",
    detalhes: [
      "Cole sua tag da Amazon, Mercado Livre (matt_word:matt_tool), Shopee, AliExpress e Awin.",
      "Não sabe a tag? Use o extrator colando um link gerado no portal da loja.",
      "O painel mostra em tempo real quantas lojas já estão ativas.",
    ],
    rota: "/marcas",
    cta: "Ir para Contas de Afiliado",
    icone: Link2,
  },
  {
    id: "fontes",
    titulo: "3. Ative suas Fontes & Espelho",
    resumo:
      "Escolha de onde o Acha-Tudo vai garimpar promoções automaticamente.",
    detalhes: [
      "Use «Ativar principais recomendadas» para ligar Promobit, Canaltech e TudoCelular em 1 clique.",
      "Você também pode espelhar grupos de ofertas do WhatsApp que já participa.",
      "Se quiser parar uma fonte, basta clicar em «Dessincronizar» no card dela.",
    ],
    rota: "/fontes",
    cta: "Ir para Fontes & Espelho",
    icone: Radio,
  },
  {
    id: "ofertas",
    titulo: "4. Revise o catálogo em Ofertas",
    resumo:
      "Todas as promoções captadas passam pelo filtro anti-repetidas e chegam aqui.",
    detalhes: [
      "Confira foto, preço, desconto e cupom detectado automaticamente.",
      "Clique em «Sincronizar agora» sempre que quiser puxar ofertas manualmente.",
    ],
    rota: "/ofertas",
    cta: "Ir para Ofertas",
    icone: Tag,
  },
  {
    id: "esteira",
    titulo: "5. Opere na Esteira & Fila (ou ligue o Piloto Automático)",
    resumo:
      "Movimente ofertas entre Captadas, Na Fila e Disparadas & Vitrine.",
    detalhes: [
      "Use as setas no topo de cada coluna para mover ou retornar todas as ofertas de uma vez.",
      "Escolha os grupos em «Para onde vai o disparo» e desligue o Modo Teste quando estiver pronto.",
      "Ligue o Piloto Automático para buscar e disparar no intervalo que você definir.",
    ],
    rota: "/fila",
    cta: "Ir para Esteira & Fila",
    icone: Activity,
  },
  {
    id: "cupons",
    titulo: "6. Personalize Cupons e acompanhe sua Vitrine",
    resumo:
      "Deixe sua marca registrada nas artes de cupom e na sua página pública.",
    detalhes: [
      "Em Radar de Cupons, personalize a arte e fixe o seu @ para sair em todos os disparos.",
      "A Vitrine Pública reúne automaticamente tudo o que já foi disparado.",
    ],
    rota: "/cupons",
    cta: "Ir para Radar de Cupons",
    icone: Ticket,
  },
];

const CHAVE_TOUR = "acha-tudo:tour_concluido";

export function TourBoasVindas({ primeiroNome }: { primeiroNome?: string }) {
  const [visivel, setVisivel] = useState(false);
  const [jaConcluiu, setJaConcluiu] = useState(true);
  const [indice, setIndice] = useState(0);

  useEffect(() => {
    try {
      const salvo = localStorage.getItem(CHAVE_TOUR);
      if (!salvo) {
        setVisivel(true);
        setJaConcluiu(false);
      } else {
        setJaConcluiu(true);
      }
    } catch {
      setVisivel(true);
    }
  }, []);

  function finalizarTour() {
    try {
      localStorage.setItem(CHAVE_TOUR, "1");
    } catch {
      /* ignora */
    }
    setVisivel(false);
    setJaConcluiu(true);
  }

  function reabrirTour() {
    setIndice(0);
    setVisivel(true);
  }

  if (!visivel) {
    return jaConcluiu ? (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={reabrirTour}
          className="inline-flex items-center gap-1.5 rounded-[9px] border border-linha bg-superficie px-3 py-1.5 text-xs font-semibold text-tinta-2 transition hover:border-fogo hover:text-fogo"
        >
          <Compass className="h-3.5 w-3.5" />
          <span>Ver tutorial passo a passo</span>
        </button>
      </div>
    ) : null;
  }

  const passo = PASSOS_TOUR[indice];
  const Icone = passo.icone;
  const ultimo = indice === PASSOS_TOUR.length - 1;
  const progresso = Math.round(((indice + 1) / PASSOS_TOUR.length) * 100);

  return (
    <section className="caixa relative overflow-hidden border-fogo/35 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-fogo/15 text-fogo">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-fogo">
              Tour guiado · Passo {indice + 1} de {PASSOS_TOUR.length}
            </p>
            <h2 className="font-display text-base font-extrabold text-tinta">
              {primeiroNome
                ? `${primeiroNome}, aprenda a usar o Acha-Tudo em ${PASSOS_TOUR.length} passos`
                : `Aprenda a usar o Acha-Tudo em ${PASSOS_TOUR.length} passos`}
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={finalizarTour}
          className="inline-flex items-center gap-1 rounded-[8px] border border-linha bg-fundo px-2.5 py-1.5 text-xs font-semibold text-tinta-3 transition hover:text-tinta"
        >
          <X className="h-3.5 w-3.5" />
          <span>Pular tutorial</span>
        </button>
      </div>

      {/* Barra de progresso */}
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-rebaixo">
        <div
          className="h-full rounded-full bg-fogo transition-all duration-300"
          style={{ width: `${progresso}%` }}
        />
      </div>

      {/* Conteudo do passo */}
      <div className="mt-4 rounded-[14px] border border-linha bg-fundo/70 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] bg-superficie text-fogo shadow-xs">
            <Icone className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-base font-extrabold text-tinta">{passo.titulo}</h3>
            <p className="mt-0.5 text-xs text-tinta-2">{passo.resumo}</p>
            <ul className="mt-3 space-y-1.5 text-xs text-tinta-2">
              {passo.detalhes.map((d) => (
                <li key={d} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" />
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Controles */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {PASSOS_TOUR.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setIndice(idx)}
              title={p.titulo}
              className={`h-2 rounded-full transition-all ${
                idx === indice ? "w-6 bg-fogo" : "w-2 bg-linha-forte hover:bg-tinta-3"
              }`}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={passo.rota}
            className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta transition hover:border-fogo hover:text-fogo"
          >
            <span>{passo.cta}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>

          {indice > 0 && (
            <button
              type="button"
              onClick={() => setIndice((i) => Math.max(0, i - 1))}
              className="inline-flex h-9 items-center gap-1 rounded-[9px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Anterior</span>
            </button>
          )}

          {ultimo ? (
            <button
              type="button"
              onClick={finalizarTour}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-ok px-4 text-xs font-bold text-white hover:opacity-90"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Concluir tutorial</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIndice((i) => Math.min(PASSOS_TOUR.length - 1, i + 1))}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-acao px-4 text-xs font-semibold text-acao-texto hover:bg-acao-forte"
            >
              <span>Próximo passo</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
