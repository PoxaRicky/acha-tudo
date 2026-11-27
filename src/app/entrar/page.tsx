"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { TelaAcesso } from "@/components/acesso/tela";
import "../acesso.css";

export default function EntrarPage() {
  const router = useRouter();
  const [modo, setModo] = useState<"entrar" | "cadastrar">("entrar");
  const [nome, setNome] = useState("");
  const [operacao, setOperacao] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    fetch("/api/auth")
      .then((r) => r.json())
      .then((d: { instalado?: boolean; usuario?: unknown }) => {
        if (!d.instalado) router.replace("/instalar");
        else if (d.usuario) router.replace("/");
      })
      .catch(() => {});
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          modo === "cadastrar"
            ? { acao: "cadastrar", nome, operacao, email, senha }
            : { acao: "entrar", email, senha }
        ),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
      if (!res.ok || !d.ok) {
        setErro(d.erro || "Não foi possível acessar.");
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <TelaAcesso
      titulo={modo === "entrar" ? "Bom te ver de novo" : "Crie sua conta no Acha-Tudo"}
      sub={
        modo === "entrar"
          ? "Suas fontes, conexões e afiliados estão esperando por você."
          : "Cada usuário tem seu próprio painel, WhatsApp, fontes e tags de afiliado."
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-[11px] bg-black/5 p-1 dark:bg-white/5">
        <button
          type="button"
          onClick={() => {
            setModo("entrar");
            setErro(null);
          }}
          className={`h-9 rounded-[8px] text-xs font-bold transition ${
            modo === "entrar" ? "bg-white text-black shadow-xs" : "opacity-70 hover:opacity-100"
          }`}
        >
          Entrar
        </button>
        <button
          type="button"
          onClick={() => {
            setModo("cadastrar");
            setErro(null);
          }}
          className={`h-9 rounded-[8px] text-xs font-bold transition ${
            modo === "cadastrar" ? "bg-white text-black shadow-xs" : "opacity-70 hover:opacity-100"
          }`}
        >
          Criar conta
        </button>
      </div>

      <form onSubmit={submit} className="ac-form">
        {erro && <p className="ac-aviso ac-aviso--erro">{erro}</p>}

        {modo === "cadastrar" && (
          <>
            <label className="ac-campo">
              <span className="ac-rotulo">Seu nome</span>
              <input
                type="text"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Maria"
                className="ac-entrada"
                required
              />
            </label>
            <label className="ac-campo">
              <span className="ac-rotulo">Nome da sua operação / grupo</span>
              <input
                type="text"
                value={operacao}
                onChange={(e) => setOperacao(e.target.value)}
                placeholder="Ex.: Achados da Maria"
                className="ac-entrada"
              />
            </label>
          </>
        )}

        <label className="ac-campo">
          <span className="ac-rotulo">E-mail</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="ac-entrada"
            autoComplete="email"
            required
            autoFocus
          />
        </label>

        <label className="ac-campo">
          <span className="ac-rotulo">Senha</span>
          <input
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            className="ac-entrada"
            autoComplete={modo === "cadastrar" ? "new-password" : "current-password"}
            minLength={modo === "cadastrar" ? 6 : undefined}
            required
          />
        </label>

        <button type="submit" disabled={enviando} className="ac-botao">
          {enviando
            ? modo === "cadastrar"
              ? "Criando conta..."
              : "Entrando..."
            : modo === "cadastrar"
            ? "Criar conta e entrar"
            : "Entrar no painel"}
        </button>

        <p className="ac-linha-baixo">
          Rede local multiusuário: sem limites de contas — cada usuário opera com suas próprias conexões e comissões.
        </p>
      </form>
    </TelaAcesso>
  );
}
