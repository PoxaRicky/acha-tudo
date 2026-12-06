import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { comContextoUsuario } from "@/lib/auth";

const execFileAsync = promisify(execFile);

function caminhoAtalhoStartup(): string {
  const appData = process.env.APPDATA || "";
  return path.join(
    appData,
    "Microsoft",
    "Windows",
    "Start Menu",
    "Programs",
    "Startup",
    "Acha-Tudo.lnk"
  );
}

async function _GET() {
  if (process.platform !== "win32") {
    return NextResponse.json({ suportado: false, ativo: false });
  }
  const atalho = caminhoAtalhoStartup();
  return NextResponse.json({
    suportado: true,
    ativo: fs.existsSync(atalho),
  });
}

async function _POST(req: Request) {
  if (process.platform !== "win32") {
    return NextResponse.json(
      { ok: false, erro: "Disponível apenas no Windows." },
      { status: 400 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as { ativo?: boolean };
  const ativar = Boolean(body.ativo);
  const atalho = caminhoAtalhoStartup();
  const raiz = process.cwd();
  const vbs = path.join(raiz, "scripts", "iniciar-oculto.vbs");

  if (!ativar) {
    try {
      if (fs.existsSync(atalho)) fs.unlinkSync(atalho);
      await execFileAsync("schtasks", ["/Delete", "/TN", "AchaTudo", "/F"]).catch(() => {});
      return NextResponse.json({ ok: true, ativo: false });
    } catch {
      return NextResponse.json(
        { ok: false, erro: "Não foi possível remover o início automático." },
        { status: 500 }
      );
    }
  }

  try {
    const ps = `$ws=New-Object -ComObject WScript.Shell; $s=$ws.CreateShortcut('${atalho.replace(/'/g, "''")}'); $s.TargetPath='wscript.exe'; $s.Arguments='"${vbs.replace(/'/g, "''")}"'; $s.WorkingDirectory='${raiz.replace(/'/g, "''")}'; $s.Description='Acha-Tudo - Inicio automatico'; $s.Save()`;
    await execFileAsync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps]);
    return NextResponse.json({ ok: true, ativo: fs.existsSync(atalho) });
  } catch {
    return NextResponse.json(
      { ok: false, erro: "Não foi possível ativar o início automático." },
      { status: 500 }
    );
  }
}

export async function GET() {
  return comContextoUsuario(() => _GET());
}

export async function POST(req: Request) {
  return comContextoUsuario(() => _POST(req));
}
