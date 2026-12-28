import {
  BrainCircuit,
  Crosshair,
  Filter,
  Hammer,
  House,
  Layers,
  LayoutGrid,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  PackageSearch,
  Radio,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Ticket,
  TrendingUp,
  Trophy,
  UserCog,
  UserRound,
  Users,
  WalletCards,
} from "lucide-react";
import type { ComponentType } from "react";
import type { Canal } from "@/lib/canais";

export interface Tela {
  href: string;
  nome: string;
  icone: ComponentType<{ className?: string }>;
}

/** Uma parte do menu. Com `telas`, abre e mostra o que tem dentro; `canal`, enquanto nao esta ligado, e so o caminho para ligar. */
export interface Parte extends Tela {
  telas?: Tela[];
  canal?: Canal;
}

/** O menu inteiro, na ordem: primeiro a oferta, depois os tres lugares por onde ela sai. */
export const MENU: Parte[] = [
  { href: "/", nome: "Início", icone: House },
  {
    href: "/ofertas",
    nome: "Ofertas",
    icone: PackageSearch,
    telas: [
      { href: "/ofertas", nome: "Todas", icone: LayoutGrid },
      { href: "/fila", nome: "Esteira & Fila", icone: Layers },
      { href: "/quebra", nome: "Sala de quebra", icone: Hammer },
      { href: "/fontes", nome: "Fontes", icone: Radio },
      { href: "/cupons", nome: "Cupons", icone: Ticket },
      { href: "/monitor", nome: "Preços", icone: Crosshair },
    ],
  },
  {
    href: "/whatsapp",
    nome: "WhatsApp",
    icone: MessageCircle,
    canal: "whatsapp",
    telas: [
      { href: "/whatsapp", nome: "Funil", icone: Filter },
      { href: "/cascata", nome: "Grupos e canais", icone: Users },
      { href: "/conversas", nome: "Conversas", icone: MessagesSquare },
      { href: "/crm", nome: "Pedidos", icone: WalletCards },
      { href: "/conexoes", nome: "Números", icone: Smartphone },
    ],
  },
  {
    href: "/telegram",
    nome: "Telegram",
    icone: Send,
    canal: "telegram",
    telas: [
      { href: "/telegram", nome: "Funil", icone: Filter },
      { href: "/telegram/canais", nome: "Canais", icone: Megaphone },
    ],
  },
  {
    href: "/redes",
    nome: "Redes",
    icone: Share2,
    canal: "redes",
    telas: [
      { href: "/redes", nome: "Funil", icone: Filter },
      { href: "/redes/contas", nome: "Contas", icone: UserRound },
    ],
  },
  { href: "/rastreamento", nome: "Vendas", icone: TrendingUp },
  { href: "/ia", nome: "Sua IA", icone: BrainCircuit },
  { href: "/marcas", nome: "Afiliado", icone: Tag },
  { href: "/ranking", nome: "Ranking", icone: Trophy },
  { href: "/atualizacoes", nome: "Atualizações", icone: Sparkles },
];

/** Ficam no rodape do menu, menores. */
export const RODAPE: Tela[] = [
  { href: "/vitrine", nome: "Vitrine", icone: Store },
  { href: "/conta", nome: "Conta", icone: UserCog },
];

const TODAS = [...MENU.flatMap((p) => p.telas ?? [p]), ...RODAPE];

/** A tela aberta. Entre "/redes" e "/redes/contas" vale o endereco mais comprido. */
export const telaDe = (caminho: string): Tela | undefined =>
  TODAS.filter((t) => (t.href === "/" ? caminho === "/" : caminho === t.href || caminho.startsWith(`${t.href}/`))).sort((a, b) => b.href.length - a.href.length)[0];

export const nomeDaTela = (caminho: string) => (caminho === "/ofertas" ? "Ofertas" : caminho === "/redes/contas" ? "Redes" : telaDe(caminho)?.nome ?? "");
