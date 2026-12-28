import { TelaRanking } from "@/components/comunidade/ranking";
import { lerRanking } from "@/lib/ranking";

export const dynamic = "force-dynamic";

export default async function PaginaRanking({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  const pagina = Math.max(1, Math.trunc(Number((await searchParams).pagina)) || 1);
  return <TelaRanking key={pagina} inicial={await lerRanking(pagina)} pagina={pagina} />;
}
