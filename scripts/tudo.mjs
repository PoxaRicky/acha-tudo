import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const filhos = new Map();
let encerrando = false;

const modoProd = process.argv.includes("--prod") || process.env.NODE_ENV === "production";
const raiz = process.cwd();
const waDir = path.join(raiz, "servicos", "whatsapp");
const dadosDir = path.join(raiz, "dados");
const backupsDir = path.join(dadosDir, "backups");
const logFile = path.join(dadosDir, "acha-tudo.log");
const appUrl = (process.env.APP_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const waUrl = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

function subir(nome, comando, args, cwd) {
  let reinicios = 0;
  let janelaInicio = Date.now();

  const iniciar = () => {
    if (encerrando) return;
    const proc = spawn(comando, args, {
      cwd,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    filhos.set(nome, proc);

    proc.on("exit", (code) => {
      if (encerrando) return;
      console.log(`[${nome}] encerrado (codigo ${code ?? 0})`);
      const agora = Date.now();
      if (agora - janelaInicio > 3600_000) {
        janelaInicio = agora;
        reinicios = 0;
      }
      reinicios++;
      if (reinicios <= 10) {
        console.log(`[${nome}] reiniciando em 5s (tentativa ${reinicios}/10)...`);
        setTimeout(iniciar, 5_000);
      } else {
        console.error(`[${nome}] limite de reinicios na hora atingido.`);
      }
    });
  };

  iniciar();
}

function rotacionarLog() {
  try {
    if (!fs.existsSync(logFile)) return;
    const st = fs.statSync(logFile);
    if (st.size > 2 * 1024 * 1024) {
      const oldLog = `${logFile}.old`;
      if (fs.existsSync(oldLog)) fs.unlinkSync(oldLog);
      fs.copyFileSync(logFile, oldLog);
      fs.truncateSync(logFile, 0);
      console.log("[log] acha-tudo.log rotacionado (>2MB).");
    }
  } catch {
    /* ignora erro de rotacao */
  }
}

function fazerBackupBancos() {
  try {
    if (!fs.existsSync(dadosDir)) return;
    const hoje = new Date().toISOString().slice(0, 10);
    fs.mkdirSync(backupsDir, { recursive: true });

    const arquivos = fs.readdirSync(dadosDir).filter((f) => f.endsWith(".db"));
    for (const arq of arquivos) {
      const destino = path.join(backupsDir, `${arq.replace(/\.db$/, "")}-${hoje}.db.gz`);
      if (fs.existsSync(destino)) continue;
      const dados = fs.readFileSync(path.join(dadosDir, arq));
      const gz = zlib.gzipSync(dados, { level: 6 });
      fs.writeFileSync(destino, gz);
      console.log(`[backup] ${path.basename(destino)} salvo (${Math.round(gz.length / 1024)} KB)`);
    }

    // Mantem apenas os 14 arquivos de backup mais recentes
    const todosBackups = fs
      .readdirSync(backupsDir)
      .filter((f) => f.endsWith(".db.gz"))
      .map((f) => ({ nome: f, mtime: fs.statSync(path.join(backupsDir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    for (const antigo of todosBackups.slice(14)) {
      fs.unlinkSync(path.join(backupsDir, antigo.nome));
    }
  } catch {
    /* ignora erro de backup */
  }
}

console.log(
  `[tudo] Subindo Acha-Tudo (${modoProd ? "PRODUCAO - baixo CPU" : "dev"} + WhatsApp QR + Coletor + Piloto)...`
);
subir("web", "npm", ["run", modoProd ? "start" : "dev"], raiz);

if (fs.existsSync(path.join(waDir, "node_modules"))) {
  subir("whatsapp", "npm", ["start"], waDir);
} else {
  console.log("[tudo] servicos/whatsapp nao instalado. Rode: cd servicos/whatsapp && npm install");
}

// Loop unico e leve (45s) para evitar multiplos timers concorrentes e poupar CPU
let rodando = false;
let ultimaColeta = 0;
let ultimoDisparo = 0;
let ultimoCheckWa = 0;
let ultimaManutencao = 0;
const estadosWaAnteriores = new Map();

async function cicloUnico() {
  if (rodando || encerrando) return;
  rodando = true;
  const agora = Date.now();

  try {
    // Manutencao leve a cada 30 min (rotacao de log + backup diario)
    if (agora - ultimaManutencao > 30 * 60_000) {
      ultimaManutencao = agora;
      rotacionarLog();
      fazerBackupBancos();
    }

    // 1. Consulta estado da automacao (1 unica chamada HTTP)
    const autoRes = await fetch(`${appUrl}/api/automacao`);
    if (autoRes.ok) {
      const autoData = await autoRes.json().catch(() => ({}));
      const cfg = autoData?.config;

      if (cfg?.ativo) {
        if (cfg.coletar_rss && agora - ultimaColeta >= 120_000) {
          ultimaColeta = agora;
          const colRes = await fetch(`${appUrl}/api/fontes/coletar`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ automatico: true }),
          });
          if (colRes.ok) {
            const out = await colRes.json().catch(() => ({}));
            if (out?.novas > 0) {
              console.log(`[coletor] +${out.novas} novas ofertas (${out.duplicadas || 0} duplicadas barradas)`);
            }
          }
        }

        const intervaloMs = Math.max(1, Number(cfg.intervalo_minutos) || 5) * 60_000;
        if (agora - ultimoDisparo >= intervaloMs) {
          ultimoDisparo = agora;
          const run = await fetch(`${appUrl}/api/automacao`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ forcar: false, pular_coleta: true }),
          });
          const out = await run.json().catch(() => ({}));
          if (out?.executado) {
            console.log(`[piloto] Ciclo concluido: ${out.detalhe}`);
          }
        }
      }
    }

    // 2. Monitor de desconexao do WhatsApp a cada 60s
    if (agora - ultimoCheckWa >= 60_000) {
      ultimoCheckWa = agora;
      const waRes = await fetch(`${waUrl}/status`).catch(() => null);
      if (waRes?.ok) {
        const waData = await waRes.json().catch(() => ({}));
        const lista = Array.isArray(waData?.instancias) ? waData.instancias : [];
        for (const inst of lista) {
          const prev = estadosWaAnteriores.get(inst.id);
          estadosWaAnteriores.set(inst.id, inst.estado);
          if (prev === "conectado" && (inst.estado === "desconectado" || inst.estado === "aguardando_qr")) {
            console.log(`[whatsapp-alerta] Instancia ${inst.nome} caiu para ${inst.estado}`);
            await fetch(`${appUrl}/api/whatsapp/alerta`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                instancia: inst.id,
                nome: inst.nome,
                estado: inst.estado,
              }),
            }).catch(() => {});
          }
        }
      }
    }
  } catch {
    /* servidor ainda subindo */
  } finally {
    rodando = false;
  }
}

const inicioTimer = setTimeout(cicloUnico, 8_000);
const timerUnico = setInterval(cicloUnico, 45_000);

function encerrar() {
  encerrando = true;
  clearTimeout(inicioTimer);
  clearInterval(timerUnico);
  for (const p of filhos.values()) {
    try {
      p.kill();
    } catch {
      /* ja encerrado */
    }
  }
  process.exit(0);
}

process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);
