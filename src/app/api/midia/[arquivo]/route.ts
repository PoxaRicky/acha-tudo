import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ arquivo: string }> }
) {
  const { arquivo } = await context.params;
  const nomeLimpo = path.basename(arquivo || "").replace(/[^a-zA-Z0-9._-]/g, "");
  if (!nomeLimpo) {
    return new NextResponse("Not found", { status: 404 });
  }
  const caminho = path.join(process.cwd(), "dados", "midia", nomeLimpo);
  if (!fs.existsSync(caminho)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const buf = fs.readFileSync(caminho);
  const ext = path.extname(nomeLimpo).toLowerCase();
  const mime =
    ext === ".png"
      ? "image/png"
      : ext === ".webp"
      ? "image/webp"
      : ext === ".gif"
      ? "image/gif"
      : "image/jpeg";

  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Cache-Control": "public, max-age=604800, immutable",
    },
  });
}
