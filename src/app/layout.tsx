import type { Metadata } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Acha-Tudo — Motor de ofertas por Henrique Campos",
  description:
    "Garimpe ofertas, limpe textos, troque o link pela sua tag de afiliado, barre repetidas e dispare no WhatsApp, Telegram, redes e vitrine web.",
};

/** Tema e largura do menu escolhidos entram antes da primeira pintura, senao a tela pisca. */
const ANTES_DE_PINTAR = `try{var r=document.documentElement,t=localStorage.getItem("pega-oferta:tema");if(t==="claro"||t==="escuro")r.dataset.tema=t;r.dataset.menu=localStorage.getItem("pega-oferta:menu")==="recolhido"?"recolhido":"aberto"}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: ANTES_DE_PINTAR }} />
      </head>
      <body className="min-h-screen bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}