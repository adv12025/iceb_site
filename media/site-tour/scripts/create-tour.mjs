import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { execFile } from "node:child_process";


const exec = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const TOUR = resolve(HERE, "..");
const HUB = resolve(TOUR, "../..");
const WORK = join(TOUR, "work");
const PORT = 3217;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

await mkdir(WORK, { recursive: true });
const log = createWriteStream(join(WORK, "server.log"), { flags: "w" });
/* Empty public values intentionally take precedence over .env.local. This makes
   LIVE false and uses only fake, browser-local accounts from demoSeed.js. */
const environment = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: "",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
  NEXT_TELEMETRY_DISABLED: "1",
  FORCE_COLOR: "0",
  PLAYWRIGHT_BROWSERS_PATH: join(TOUR, "browsers"),
};
process.env.PLAYWRIGHT_BROWSERS_PATH = environment.PLAYWRIGHT_BROWSERS_PATH;
/* Import Playwright only after setting its browser directory: the registry reads
   this setting when the module is loaded, not later at chromium.launch(). */
const { captureTour } = await import("./capture.mjs");
const { composeTour } = await import("./compose.mjs");
const server = spawn(process.execPath, [
  join(HUB, "node_modules", "next", "dist", "bin", "next"),
  "dev", "--hostname", "127.0.0.1", "--port", String(PORT),
], { cwd: HUB, env: environment, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
server.stdout.pipe(log, { end: false });
server.stderr.pipe(log, { end: false });
let serverExited = false;
server.once("exit", code => {
  serverExited = true;
  if (code) console.error(`Tour preview server exited with code ${code}.`);
});

async function waitForPreview() {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (serverExited) throw new Error("The isolated preview server did not start. See work/server.log.");
    try {
      const response = await fetch(`${BASE}/`, { signal: AbortSignal.timeout(3000) });
      if (response.ok && !serverExited) return;
    } catch { /* Next is still compiling the first page. */ }
    await sleep(350);
  }
  throw new Error("The isolated preview server did not become ready within two minutes.");
}

async function stopPreview() {
  if (serverExited || !server.pid) return;
  if (process.platform === "win32") {
    await exec("taskkill", ["/PID", String(server.pid), "/T", "/F"], { windowsHide: true }).catch(() => {});
  } else {
    server.kill("SIGTERM");
  }
}

try {
  console.log(`Starting isolated demo preview on ${BASE} …`);
  await waitForPreview();
  await captureTour(BASE);
  const result = await composeTour();
  await writeFile(join(TOUR, "verification.json"), JSON.stringify({
    file: "ICE-B-Hub-Feature-Tour.mp4",
    durationSeconds: Number(result.metadata.format.duration),
    sizeBytes: Number(result.metadata.format.size),
    streams: result.metadata.streams,
    audio: false,
    source: "Actual hub interface in a fresh browser-local demo profile",
    generatedAt: new Date().toISOString(),
  }, null, 2));
  console.log("Complete: ICE-B-Hub-Feature-Tour.mp4");
} finally {
  await stopPreview();
  log.end();
}
