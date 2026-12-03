import { comContextoUsuario } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getDbV3, type Cupom } from "@/lib/db-v3";
import { notificarCupomExpiradoNosGrupos } from "@/lib/cupom-expirado";

async function _POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDbV3();
  const cupom = db.prepare("SELECT * FROM cupons WHERE id = ?").get(id) as Cupom | undefined;
  if (!cupom) return NextResponse.json({ erro: "Cupom nao encontrado." }, { status: 404 });

  const novosReportes = (cupom.reportes_expirado || 0) + 1;
  const novoStatus = novosReportes >= 3 ? "expirado" : novosReportes >= 2 ? "acabando" : cupom.status;

  db.prepare("UPDATE cupons SET reportes_expirado = ?, status = ? WHERE id = ?").run(
    novosReportes,
    novoStatus,
    id
  );

  if (novoStatus === "expirado" && cupom.status !== "expirado") {
    notificarCupomExpiradoNosGrupos(cupom.codigo, cupom.loja).catch(() => {});
  }

  const atualizado = db.prepare("SELECT * FROM cupons WHERE id = ?").get(id);
  return NextResponse.json({ cupom: atualizado });
}

export async function POST(...args: Parameters<typeof _POST>) {
  return comContextoUsuario(() => _POST(...args));
}
