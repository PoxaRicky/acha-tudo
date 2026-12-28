"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { AvatarLogo } from "@/components/ui/avatar-logo";
import { useLeitura } from "@/lib/ao-vivo";
import type { Novidade } from "@/lib/novidades";

const CHAVE = "pega-oferta:aviso-fechado";

/** Saiu versao nova: aparece em qualquer tela. Fechou, so volta na proxima versao. */
export function AvisoVersao() {
  const caminho = usePathname();
  const nova = useLeitura<{ nova: Novidade | null }>("/api/comunidade?so=versao", 10 * 60_000)?.nova;
  const [fechado, setFechado] = useState("");
  useEffect(() => {
    try {
      setFechado(localStorage.getItem(CHAVE) || "");
    } catch {
      /* sem armazenamento */
    }
  }, []);
  if (!nova || nova.versao === fechado || caminho === "/atualizacoes") return null;
  return (
    <aside className="aviso-versao" role="status">
      <AvatarLogo size={44} />
      <p>
        <strong>Saiu o Pega Oferta {nova.versao}</strong>
        <span>{nova.titulo}</span>
      </p>
      <Link href="/atualizacoes" className="fn-bot is-forte">
        Atualizar
      </Link>
      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={() => {
          try {
            localStorage.setItem(CHAVE, nova.versao);
          } catch {
            /* sem armazenamento */
          }
          setFechado(nova.versao);
        }}
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
    </aside>
  );
}
