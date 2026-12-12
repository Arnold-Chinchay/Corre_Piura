// Corre Piura - servidor web del juego / game web server
// Sirve el juego (carpeta public/), expone /health para el Application Load Balancer
// y escribe logs en formato JSON que luego vemos en Amazon CloudWatch Logs.

const express = require("express");
const os = require("os");
const path = require("path");

const PORT = Number(process.env.PORT) || 3000;
const APP_VERSION = process.env.APP_VERSION || "v1";
const STARTED_AT = new Date().toISOString();
const HOSTNAME = os.hostname();

function log(event, data = {}) {
  // Una línea JSON por evento: fácil de buscar con CloudWatch Logs Insights
  console.log(JSON.stringify({ ts: new Date().toISOString(), event, host: HOSTNAME, version: APP_VERSION, ...data }));
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2kb" }));

// Log de cada request (menos /health, para no llenar los logs)
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    if (req.path === "/health") return;
    log("http_request", { method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - start });
  });
  next();
});

// Health check: el ALB y ECS lo usan para saber si el contenedor está sano
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// Información del contenedor que atiende la petición
app.get("/api/info", (req, res) => {
  res.json({ hostname: HOSTNAME, version: APP_VERSION, startedAt: STARTED_AT });
});

// El juego envía aquí el puntaje al terminar cada partida
app.post("/api/score", (req, res) => {
  const body = req.body || {};
  const score = Number(body.score);
  const meters = Number(body.meters);
  const mangos = Number(body.mangos);
  const player = String(body.player || "anon").replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 20) || "anon";
  const character = body.character === "chica" ? "chica" : "chico";

  const valid = (n) => Number.isFinite(n) && n >= 0 && n <= 10_000_000;
  if (!valid(score) || !valid(meters) || !valid(mangos)) {
    return res.status(400).json({ error: "invalid score" });
  }

  log("game_over", { player, character, score: Math.floor(score), meters: Math.floor(meters), mangos: Math.floor(mangos) });
  res.status(204).end();
});

app.use(express.static(path.join(__dirname, "public"), { maxAge: "1h" }));

const server = app.listen(PORT, () => {
  log("server_started", { port: PORT });
});

// ECS envía SIGTERM cuando detiene una tarea: cerramos con elegancia
function shutdown(signal) {
  log("server_stopping", { signal });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
