import { NextResponse } from "next/server";
import { lerRanking } from "@/lib/ranking";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return NextResponse.json(await lerRanking(Number(new URL(req.url).searchParams.get("pagina")) || 1));
}
