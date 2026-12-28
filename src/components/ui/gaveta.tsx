"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

interface GavetaProps {
  aberta: boolean;
  aoFechar?: () => void;
  onFechar?: () => void;
  titulo: string;
  subtitulo?: string;
  sobrelinha?: string;
  children: ReactNode;
}

export function Gaveta({
  aberta,
  aoFechar,
  onFechar,
  titulo,
  subtitulo,
  sobrelinha,
  children,
}: GavetaProps) {
  const fechar = aoFechar || onFechar || (() => {});

  useEffect(() => {
    if (!aberta) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [aberta, fechar]);

  if (!aberta) return null;

  return (
    <div className="fixed inset-0 flex justify-end" style={{ zIndex: 999 }}>
      <button
        type="button"
        aria-label="Fechar painel lateral"
        onClick={fechar}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
      />
      <aside
        className="gaveta-entra relative z-10 flex h-full w-full max-w-[480px] flex-col border-l shadow-2xl"
        style={{ background: "var(--superficie)", color: "var(--tinta)", borderColor: "var(--linha)" }}
      >
        <div
          className="hachura flex items-start justify-between gap-4 border-b px-6 py-5"
          style={{ borderColor: "var(--linha)" }}
        >
          <div>
            {sobrelinha && (
              <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--tinta-3)" }}>
                {sobrelinha}
              </p>
            )}
            <h2 className="font-display text-xl font-bold" style={{ color: "var(--tinta)" }}>
              {titulo}
            </h2>
            {subtitulo && (
              <p className="mt-0.5 text-xs" style={{ color: "var(--tinta-2)" }}>
                {subtitulo}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border transition"
            style={{ background: "var(--superficie)", borderColor: "var(--linha)", color: "var(--tinta-2)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </aside>
    </div>
  );
}