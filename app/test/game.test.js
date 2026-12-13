const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { parseRun, localBoard, cursorKey } = require("../leaderboard");
const { createApp, adapt } = require("../server");

function fixture(t) {
  const file = path.join(os.tmpdir(), "piura-" + require("node:crypto").randomUUID() + ".json");
  t.after(() => {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    if (fs.existsSync(file + ".tmp")) fs.unlinkSync(file + ".tmp");
  });
  return file;
}

test("El mismo nombre mantiene el mejor resultado al reiniciar", t => {
  const file = fixture(t);
  const board = localBoard(file);
  function save(player, score) {
    return board.save(parseRun({ player, score, meters: score, mangos:0 }));
  }
  assert.equal(save("  María   Sol ",65).improved, true);
  assert.equal(save("mari\u0301a sol", 50).improved, false);
  assert.equal(save("MARÍA SOL", 65).improved, false);
  assert.equal(save("María Sol", 76).improved, true);
  assert.deepEqual(localBoard(file).list("").players,[{ name:"María Sol", score:76 }]);
});

test("Orden, empates y páginas sin repetir registros", t => {
  const board = localBoard(fixture(t));
  for (let i=0;i<24;i++) board.save({ name:"Piura"+i, score:Math.floor(i/3) });
  const a=board.list(""), b=board.list(a.next), c=board.list(b.next);
  assert.ok(cursorKey(a.next));
  const rows=[...a.players,...b.players,...c.players];
  assert.equal(new Set(rows.map(r => r.name)).size, 24);
  assert.equal(c.next,null);
  assert.ok(rows.every((r,i) => !i || rows[i-1].score >= r.score));
});

test("Descarta nombres vacíos, HTML y puntajes inconsistentes", () => {
  const run = { player:"Sol", meters:40, mangos:2, score:60 };
  for(const invalid of [null,{}, ...[{player:" "},{player:"<b>"},{player:"a".repeat(21)},
    {score:61},{meters:-1},{mangos:1.5},{score:"60"},{player:{}}].map(r=>({...run,...r}))]) {
    assert.equal(parseRun(invalid),null);
  }
  assert.equal(parseRun(run).score,60);
});

test("Ambos pies acompañan al suelo en el apoyo y se adelantan en el aire", async () => {
  const { startStride, advanceStride, runningPose } = await import("../public/stride.mjs");
  for (const speed of [340, 550, 840]) {
    const step = startStride(speed);
    const planted = [0, 0], swing = [0, 0];
    let previous = runningPose(step, true).legs;
    for (let i = 0; i < 2 * step.length; i++) {
      advanceStride(step, 1, speed);
      const { legs } = runningPose(step, true);
      legs.forEach(({x, y, tilt, path}, index) => {
        const old = previous[index];
        assert.ok(y <= -4);
        if (y === -4 && old.y === -4) {
          planted[index]++;
          assert.ok(Math.abs(x - old.x + 1) < 1e-8);
          assert.equal(tilt, 0);
        }
        if (x > old.x) {
          swing[index]++;
          assert.ok(y < -4);
        }
        const [hipX, hipY, kneeX, kneeY] = path;
        assert.ok((kneeX-hipX)*(y-hipY) >= (kneeY-hipY)*(x-hipX) - 1e-9);
      });
      previous = legs;
    }
    assert.ok(planted.every(n => n > 40) && swing.every(n => n > 40));
    assert.ok(runningPose(step, false).legs.every(leg => leg.y < -4));
    const landing = startStride(speed, true);
    const front = runningPose(landing, true).legs[1];
    assert.equal(front.y, -4);
    advanceStride(landing, 8, speed);
    assert.equal(runningPose(landing, true).legs[1].x, front.x - 8);
  }
});

test("La historia de Piura incluye fuentes y textos accesibles en ambos idiomas", async () => {
  const { chapters } = await import("../public/history.mjs");
  assert.deepEqual(chapters.map(ch => ch.year), ["1982–83", "1997–98", "2017", "2026"]);
  for (const ch of chapters) {
    assert.equal(ch.photo, "historia/" + ch.year.replace("–", "-") + ".webp");
    for (const { title, text, alt } of [ch.es, ch.en]) assert.ok(title && text && alt);
    assert.ok(ch.sources.length && ch.sources.every(([name, url]) => name && new URL(url).protocol === "https:"));
  }
});

test("Integración HTTP API v2 de Lambda, archivos binarios, lectura y escritura", async t => {
  const handler = adapt(createApp(localBoard(fixture(t))));
  const call = (rawPath, body, rawQueryString="") => handler({
    version:"2.0",rawPath,rawQueryString,
    requestContext:{http:{method:body?"POST":"GET",path:rawPath,sourceIp:"127.0.0.1"}},
    headers:body?{"content-type":"application/json"}:{},body:body && JSON.stringify(body)
  },{});
  const html = (await call("/")).body;
  assert.match(html,/Corre Piura/);
  assert.match(html,/id="historyBtn"/);
  for (const url of ["/game.js","/stride.mjs","/history.mjs"]) {
    const result = await call(url);
    assert.equal(result.statusCode, 200);
    assert.match(result.headers["content-type"], /javascript/);
  }
  const { chapters } = await import("../public/history.mjs");
  const photos = chapters.map(ch => "/" + ch.photo);
  for (const url of ["/chico.webp","/chica.webp","/ribera.webp",...photos,"/nunito.woff2","/lilita.woff2"]) {
    const result = await call(url);
    assert.equal(result.statusCode, 200);
    if (photos.includes(url)) assert.match(result.headers["content-type"], /image\/webp/);
    assert.equal(result.isBase64Encoded,true);
    assert.ok(Buffer.from(result.body,"base64").length>1000);
  }
  assert.equal((await call("/api/score", {})).statusCode,400);
  const score = await call("/api/score",{ player:"Mar",score:70,meters:60,mangos:1 });
  assert.equal(JSON.parse(score.body).improved,true);
  assert.equal(JSON.parse((await call("/api/best",null,"player=mar")).body).best.score,70);
  assert.deepEqual(JSON.parse((await call("/api/leaderboard")).body).players,[{name:"Mar",score:70}]);
});
