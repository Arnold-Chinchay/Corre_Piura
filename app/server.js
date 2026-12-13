"use strict";
const express = require("express");
const path = require("node:path");
const { playerName, parseRun, cursorKey, localBoard, dynamoBoard } = require("./leaderboard");
const version = process.env.APP_VERSION || "v2.1";
const startedAt = new Date().toISOString();

function createApp(board) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    res.set("Referrer-Policy", "no-referrer");
    next();
  });
  app.use("/api", (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  app.use(express.json({ limit: "2kb" }));
  app.get("/health", (_, res) => res.json({ status: "ok" }));
  app.get("/api/info", (_, res) => res.json({ version, startedAt }));
  app.get("/api/leaderboard", async (req, res) => {
    const cursor = req.query.cursor ?? "";
    if (cursor !== "" && !cursorKey(cursor)) return res.sendStatus(400);
    res.json(await board.list(cursor));
  });
  app.get("/api/best", async (req, res) => {
    const name = playerName(req.query.player);
    if (!name) return res.sendStatus(400);
    res.json({ best: await board.best(name) });
  });
  app.post("/api/score", async (req, res) => {
    const row = parseRun(req.body);
    if (!row) return res.status(400).json({ error: "invalid run" });
    const best = await board.save(row);
    console.log(JSON.stringify({ event: "game_over", score: row.score, improved: best.improved }));
    res.json(best);
  });
  const fonts = {
    "lilita.woff2": "@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2",
    "nunito.woff2": "@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2"
  };
  for (const [name, file] of Object.entries(fonts)) {
    app.get("/" + name, (_, res) => res.sendFile(path.join(__dirname, "node_modules", file), { maxAge: "30d" }));
  }
  app.use(express.static(path.join(__dirname, "public"), {
    setHeaders(res, file) {
      res.set("Cache-Control", file.endsWith(".webp") ? "public, max-age=86400" : "no-cache");
    }
  }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.status === 400 || err.status === 413) return res.sendStatus(err.status);
    console.error("Request failed", err.name);
    res.sendStatus(503);
  });
  return app;
}

function configuredApp() {
  if (process.env.SCORES_TABLE) return createApp(dynamoBoard(process.env.SCORES_TABLE));
  if (process.env.AWS_LAMBDA_FUNCTION_NAME) throw new Error("Missing SCORES_TABLE");
  return createApp(localBoard(process.env.SCORES_FILE || path.join(__dirname, ".data", "scores.json")));
}

exports.createApp = createApp;
exports.adapt = app => require("serverless-http")(app, { binary: ["image/*", "font/*", "application/font-woff"] });
if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const server = configuredApp().listen(port, process.env.HOST || "0.0.0.0", () => console.log({ event: "server_started", port }));
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  });
} else if (process.env.AWS_LAMBDA_FUNCTION_NAME) {
  exports.handler = exports.adapt(configuredApp());
}
