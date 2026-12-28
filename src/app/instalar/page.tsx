import { redirect } from "next/navigation";
import { CriarConta } from "@/components/comeco/conta";
import { Esteira, Moldura, PASSOS } from "@/components/comeco/moldura";
import { Seguir } from "@/components/comeco/seguir";
import { estaInstalado, usuarioAtual } from "@/lib/auth";
import { lerComeco } from "@/lib/comeco";

export const dynamic = "force-dynamic";

export default async function Instalar() {
  if (estaInstalado()) redirect((await usuarioAtual()) ? "/instalar/whatsapp" : "/entrar");
  const seguiu = Boolean(lerComeco().seguiuEm);
  return <Moldura esteira={<Esteira passos={PASSOS.map((p) => p.nome)} atual={seguiu ? 1 : 0} />}>{seguiu ? <CriarConta /> : <Seguir jaSeguiu={false} />}</Moldura>;
}
