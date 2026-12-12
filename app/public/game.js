// Corre Piura — juego runner para el workshop de AWS User Group Piura.
// Pantalla completa, español por defecto, sol grande, responsive.
(() => {
  "use strict";

  // ─── i18n ────────────────────────────────────────────────────────────────
  const I18N = {
    es: {
      meters: "Metros", best: "Récord", water: "Agua",
      subtitle: "¡Escapa de la crecida del río Piura!",
      howto: "Salta algarrobos, casas y burritos. Recoge mangos. Si chocas, el agua se acerca…",
      name: "Tu nombre", boy: "Muñequito", girl: "Muñequita", play: "¡Jugar!",
      keys: "Espacio / ↑ / toque = saltar  ·  Doble salto en el aire  ·  P = pausa",
      caught: "¡Te alcanzó el agua!", score: "Puntaje", newRecord: "¡Nuevo récord! 🎉",
      again: "Jugar otra vez", paused: "Pausa", servedBy: "Servido por",
      local: "local", lang: "EN", rotate: "Gira tu celular para jugar",
    },
    en: {
      meters: "Meters", best: "Best", water: "Water",
      subtitle: "Escape the Piura river flood!",
      howto: "Jump over carob trees, houses and donkeys. Grab mangos. If you crash, the water gets closer…",
      name: "Your name", boy: "Boy", girl: "Girl", play: "Play!",
      keys: "Space / ↑ / tap = jump  ·  Double jump in mid-air  ·  P = pause",
      caught: "The water caught you!", score: "Score", newRecord: "New record! 🎉",
      again: "Play again", paused: "Paused", servedBy: "Served by",
      local: "local", lang: "ES", rotate: "Rotate your phone to play",
    },
  };

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  // Spanish by default regardless of browser language
  let lang = store.get("correPiuraLang", "es");
  const $ = (id) => document.getElementById(id);

  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (I18N[lang][key] !== undefined) el.textContent = I18N[lang][key];
    });
    $("langBtn").textContent = I18N[lang].lang;
  }

  // ─── Canvas & viewport ────────────────────────────────────────────────────
  const canvas = $("game");
  const ctx = canvas.getContext("2d");

  // Logical height is fixed; logical width adapts to the screen shape (phone,
  // tablet, desktop) so the game fills the screen without stretching.
  const LH = 480;
  let LW = 960;
  let HOME_X = Math.round(LW * 0.24);
  const GROUND = Math.round(LH * 0.73);   // ≈352

  function resizeCanvas() {
    const vw = window.innerWidth, vh = window.innerHeight;
    LW = Math.max(720, Math.min(1200, Math.round(LH * vw / vh)));
    HOME_X = Math.round(LW * 0.24);
    const scale = Math.min(vw / LW, vh / LH);          // CSS px per logical px
    const cssW = Math.round(LW * scale), cssH = Math.round(LH * scale);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);   // sharp on retina
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(canvas.width / LW, 0, 0, canvas.height / LH, 0, 0);
    if (typeof S !== "undefined" && S.player && S.mode !== "play") S.player.x = HOME_X;
    checkOrientation();
  }

  // Phones held upright: ask to rotate and pause an ongoing run
  function checkOrientation() {
    const portraitPhone = window.innerHeight > window.innerWidth && window.innerWidth < 700;
    const el = document.getElementById("rotate");
    if (el) el.hidden = !portraitPhone;
    if (portraitPhone && typeof S !== "undefined" && S.mode === "play") togglePause();
  }
  const WATER_START = 60;
  const GRAVITY  = 2300;
  const JUMP_V   = 800;
  const PX_PER_METER = 40;

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ─── State ────────────────────────────────────────────────────────────────
  const S = {
    mode: "start",
    elapsed: 0, time: 0, speed: 340, dist: 0, mangos: 0,
    best: Number(store.get("correPiuraBest", "0")) || 0,
    player: null, waterX: WATER_START,
    obstacles: [], items: [], particles: [],
    obstacleGap: 600, itemGap: 400, shake: 0,
    character: store.get("correPiuraChar", "chico"),
    name: store.get("correPiuraName", ""),
  };

  function newPlayer() {
    return { x: HOME_X, y: GROUND - 54, w: 34, h: 54, vy: 0, onGround: true, jumps: 0, inv: 0 };
  }
  S.player = newPlayer();

  // ─── Obstacles ───────────────────────────────────────────────────────────
  const OBSTACLES = {
    algarrobo: { w: 70, h: 82, hit: { dx: 12, dy: 8,  w: 46, h: 74 }, minTime: 0  },
    casa:      { w: 88, h: 66, hit: { dx: 6,  dy: 18, w: 76, h: 48 }, minTime: 0  },
    burrito:   { w: 66, h: 50, hit: { dx: 8,  dy: 10, w: 52, h: 40 }, minTime: 0  },
    casa2:     { w: 78, h: 104,hit: { dx: 6,  dy: 20, w: 66, h: 84 }, minTime: 25 },
  };

  function spawnObstacle() {
    const types = Object.keys(OBSTACLES).filter((t) => S.elapsed >= OBSTACLES[t].minTime);
    const type = pick(types);
    const def = OBSTACLES[type];
    S.obstacles.push({ type, x: LW + 20, y: GROUND - def.h, w: def.w, h: def.h, hitDone: false, vy: 0, rot: 0, seed: Math.random() });
  }

  function spawnMangos() {
    const n = Math.random() < 0.35 ? 3 : 1;
    const baseY = GROUND - rand(80, 170);
    for (let i = 0; i < n; i++) {
      const arc = n === 3 ? -Math.sin((i / 2) * Math.PI) * 30 : 0;
      S.items.push({ x: LW + 30 + i * 42, y: baseY + arc, r: 11, taken: false, phase: Math.random() * 6 });
    }
  }

  // ─── Particles ───────────────────────────────────────────────────────────
  function burst(x, y, color, n = 10, power = 220) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), p = rand(power * 0.3, power);
      S.particles.push({ x, y, vx: Math.cos(a) * p, vy: Math.sin(a) * p - 80, life: rand(0.4, 0.8), max: 0.8, color, size: rand(2, 5) });
    }
  }

  // ─── Controls ────────────────────────────────────────────────────────────
  function jump() {
    const p = S.player;
    if (S.mode !== "play") return;
    if (p.onGround) {
      p.vy = -JUMP_V; p.onGround = false; p.jumps = 1;
      burst(p.x + p.w / 2, GROUND, "#e8c48a", 6, 120);
    } else if (p.jumps < 2) {
      p.vy = -JUMP_V * 0.85; p.jumps = 2;
      burst(p.x + p.w / 2, p.y + p.h, "#ffffff", 6, 120);
    }
  }
  function releaseJump() {
    const p = S.player;
    if (S.mode === "play" && p.vy < -320) p.vy = -320;
  }

  function startGame() {
    S.name = $("playerName").value.trim().slice(0, 20);
    store.set("correPiuraName", S.name);
    Object.assign(S, {
      mode: "play", elapsed: 0, speed: 340, dist: 0, mangos: 0,
      player: newPlayer(), waterX: WATER_START,
      obstacles: [], items: [], particles: [],
      obstacleGap: 500, itemGap: 250, shake: 0,
    });
    $("startScreen").hidden = true;
    $("overScreen").hidden = true;
    $("pauseScreen").hidden = true;
    $("hud").hidden = false;
    $("hudBest").textContent = S.best;
    canvas.focus();
  }

  function gameOver() {
    S.mode = "over";
    const meters = Math.floor(S.dist / PX_PER_METER);
    const score = meters + S.mangos * 10;
    const isRecord = score > S.best;
    if (isRecord) { S.best = score; store.set("correPiuraBest", String(score)); }
    $("finalScore").textContent = score;
    $("finalMeters").textContent = meters;
    $("finalMangos").textContent = S.mangos;
    $("newRecord").hidden = !isRecord;
    $("overScreen").hidden = false;
    $("hud").hidden = true;
    fetch("api/score", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ player: S.name || "anon", character: S.character, score, meters, mangos: S.mangos }),
    }).catch(() => {});
    setTimeout(() => $("againBtn").focus(), 300);
  }

  function togglePause() {
    if (S.mode === "play")  { S.mode = "pause"; $("pauseScreen").hidden = false; }
    else if (S.mode === "pause") { S.mode = "play";  $("pauseScreen").hidden = true; }
  }

  // ─── Update ───────────────────────────────────────────────────────────────
  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function update(dt) {
    S.time += dt;
    if (S.mode === "start" || S.mode === "over") {
      S.dist += 120 * dt;
      updateParticles(dt);
      return;
    }
    if (S.mode !== "play") return;

    S.elapsed += dt;
    S.speed = Math.min(840, 340 + S.elapsed * 9);
    const move = S.speed * dt;
    S.dist += move;

    const p = S.player;
    p.vy += GRAVITY * dt;
    p.y  += p.vy * dt;
    if (p.y >= GROUND - p.h) {
      if (!p.onGround) burst(p.x + p.w / 2, GROUND, "#e8c48a", 4, 90);
      p.y = GROUND - p.h; p.vy = 0; p.onGround = true; p.jumps = 0;
    }
    if (p.x < HOME_X) p.x = Math.min(HOME_X, p.x + 11 * dt);
    p.inv = Math.max(0, p.inv - dt);

    S.waterX = WATER_START + Math.min(95, S.elapsed * 1.1);

    // Obstacles
    S.obstacleGap -= move;
    if (S.obstacleGap <= 0) {
      spawnObstacle();
      S.obstacleGap = rand(S.speed * 0.85, S.speed * 1.75) + 90;
    }
    const hitbox = { x: p.x + 6, y: p.y + 6, w: p.w - 12, h: p.h - 8 };
    for (const o of S.obstacles) {
      if (o.hitDone) {
        o.x -= move * 0.6; o.vy += GRAVITY * 0.6 * dt; o.y += o.vy * dt; o.rot += 6 * dt;
        continue;
      }
      o.x -= move;
      const def = OBSTACLES[o.type];
      const box = { x: o.x + def.hit.dx, y: o.y + def.hit.dy, w: def.hit.w, h: def.hit.h };
      if (p.inv <= 0 && overlap(hitbox, box)) {
        o.hitDone = true; o.vy = -420;
        p.x -= 72; p.inv = 1.2; S.shake = 0.35;
        burst(p.x + p.w, p.y + p.h / 2, "#ff5d5d", 14, 260);
      }
    }
    S.obstacles = S.obstacles.filter((o) => o.x + o.w > -60 && o.y < LH + 100);

    // Mangos
    S.itemGap -= move;
    if (S.itemGap <= 0) { spawnMangos(); S.itemGap = rand(380, 900); }
    for (const m of S.items) {
      m.x -= move;
      if (!m.taken) {
        const cx = clamp(m.x, hitbox.x, hitbox.x + hitbox.w);
        const cy = clamp(m.y, hitbox.y, hitbox.y + hitbox.h);
        if ((m.x - cx) ** 2 + (m.y - cy) ** 2 < (m.r + 4) ** 2) {
          m.taken = true; S.mangos++;
          burst(m.x, m.y, "#ffc300", 10, 200);
        }
      }
    }
    S.items = S.items.filter((m) => !m.taken && m.x > -40);

    updateParticles(dt);
    S.shake = Math.max(0, S.shake - dt);
    if (p.x <= S.waterX + 6) gameOver();
  }

  function updateParticles(dt) {
    for (const q of S.particles) {
      q.vy += 600 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt;
    }
    S.particles = S.particles.filter((q) => q.life > 0);
  }

  // ─── Draw ─────────────────────────────────────────────────────────────────
  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, "#3da8e0");
    g.addColorStop(0.65, "#8ecfed");
    g.addColorStop(1, "#ffe6b0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, LW, GROUND);

    // 🌞 BIG Piura sun — the city of eternal heat
    const sx = LW * 0.86, sy = LH * 0.14;
    const sunR = 72;   // big!

    // wide glow
    const sg = ctx.createRadialGradient(sx, sy, sunR * 0.2, sx, sy, sunR * 2.4);
    sg.addColorStop(0, "rgba(255,224,80,0.9)");
    sg.addColorStop(0.4, "rgba(255,200,50,0.4)");
    sg.addColorStop(1,   "rgba(255,180,0,0)");
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(sx, sy, sunR * 2.4, 0, Math.PI * 2); ctx.fill();

    // inner halo
    const sh = ctx.createRadialGradient(sx, sy, sunR * 0.1, sx, sy, sunR * 1.3);
    sh.addColorStop(0, "rgba(255,245,180,1)");
    sh.addColorStop(1, "rgba(255,210,60,0)");
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.arc(sx, sy, sunR * 1.3, 0, Math.PI * 2); ctx.fill();

    // sun disk
    ctx.fillStyle = "#ffd23f";
    ctx.beginPath(); ctx.arc(sx, sy, sunR, 0, Math.PI * 2); ctx.fill();

    // animated rays
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(S.time * 0.12);
    ctx.strokeStyle = "rgba(255,230,80,0.55)";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r1 = sunR + 10, r2 = sunR + 28 + (i % 2) * 14;
      ctx.lineWidth = i % 2 === 0 ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();

    // Clouds
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    const cOff = (S.dist * 0.045) % (LW + 320);
    for (let i = 0; i < 4; i++) {
      const x = ((i * 300 - cOff) % (LW + 320) + (LW + 320)) % (LW + 320) - 160;
      const y = 48 + (i % 2) * 44;
      cloud(x, y, 0.9 + (i % 3) * 0.2);
    }
  }

  function cloud(x, y, s) {
    ctx.beginPath();
    ctx.arc(x, y, 18 * s, 0, Math.PI * 2);
    ctx.arc(x + 22 * s, y - 10 * s, 22 * s, 0, Math.PI * 2);
    ctx.arc(x + 46 * s, y, 18 * s, 0, Math.PI * 2);
    ctx.rect(x, y, 46 * s, 16 * s);
    ctx.fill();
  }

  function drawHills() {
    const off = S.dist * 0.08;
    ctx.fillStyle = "#d9b98a";
    ctx.beginPath(); ctx.moveTo(0, GROUND);
    for (let x = 0; x <= LW; x += 10) {
      const wx = x + off;
      ctx.lineTo(x, GROUND * 0.6 + Math.sin(wx * 0.006) * 28 + Math.sin(wx * 0.017) * 10);
    }
    ctx.lineTo(LW, GROUND); ctx.closePath(); ctx.fill();

    // Bridge
    const seg = 620;
    const bOff = (S.dist * 0.18) % seg;
    for (let k = -1; k < Math.ceil(LW / seg) + 1; k++) drawBridge(k * seg - bOff + 120, GROUND * 0.56);

    // BG houses & palms
    const mSeg = 260;
    const mOff = (S.dist * 0.35) % mSeg;
    for (let k = -1; k < Math.ceil(LW / mSeg) + 2; k++) {
      const x = k * mSeg - mOff;
      const v = ((k + Math.floor(S.dist * 0.35 / mSeg)) % 3 + 3) % 3;
      if (v === 0) bgHouse(x + 30, GROUND - 6);
      else if (v === 1) bgPalm(x + 80, GROUND - 6);
      else { bgHouse(x + 10, GROUND - 6); bgPalm(x + 150, GROUND - 6); }
    }
  }

  function drawBridge(x, y) {
    ctx.fillStyle = "rgba(120,104,92,0.55)";
    ctx.fillRect(x, y, 380, 10); ctx.fillRect(x, y - 16, 380, 3);
    for (let i = 0; i <= 10; i++) ctx.fillRect(x + i * 38, y - 16, 3, 16);
    for (let i = 0; i < 3; i++) {
      const ax = x + 20 + i * 120;
      ctx.beginPath(); ctx.moveTo(ax, y + 10); ctx.lineTo(ax, y + 62); ctx.lineTo(ax + 14, y + 62);
      ctx.quadraticCurveTo(ax + 50, y + 18, ax + 86, y + 62);
      ctx.lineTo(ax + 100, y + 62); ctx.lineTo(ax + 100, y + 10); ctx.closePath(); ctx.fill();
    }
  }

  function bgHouse(x, base) {
    ctx.fillStyle = "#c98f5a"; ctx.fillRect(x, base - 46, 70, 46);
    ctx.fillStyle = "#9b5f35"; ctx.fillRect(x - 6, base - 52, 82, 8);
    ctx.fillStyle = "#6b3e22"; ctx.fillRect(x + 28, base - 28, 14, 28);
    ctx.fillStyle = "#7fb3d5";
    ctx.fillRect(x + 8, base - 36, 12, 10); ctx.fillRect(x + 50, base - 36, 12, 10);
  }

  function bgPalm(x, base) {
    ctx.strokeStyle = "#8a6a43"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x, base); ctx.quadraticCurveTo(x + 8, base - 40, x + 2, base - 80); ctx.stroke();
    ctx.fillStyle = "#4f8f3a";
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.6;
      ctx.beginPath(); ctx.ellipse(x + 2 + Math.cos(a) * 20, base - 80 + Math.sin(a) * 10, 24, 7, a, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawGround() {
    ctx.fillStyle = "#d9a35f"; ctx.fillRect(0, GROUND, LW, LH - GROUND);
    ctx.fillStyle = "#b9803f"; ctx.fillRect(0, GROUND, LW, 6);
    ctx.fillStyle = "rgba(120,72,30,0.35)";
    const off = S.dist % 60;
    for (let x = -off; x < LW; x += 60) ctx.fillRect(x, GROUND + 22, 28, 4);
    const off2 = (S.dist * 1.0) % 140;
    for (let x = -off2; x < LW; x += 140) {
      ctx.fillRect(x + 40, GROUND + 44, 10, 3);
      ctx.fillRect(x + 90, GROUND + 36, 6, 3);
    }
  }

  function drawObstacle(o) {
    ctx.save();
    if (o.hitDone) {
      ctx.translate(o.x + o.w / 2, o.y + o.h / 2); ctx.rotate(o.rot);
      ctx.translate(-(o.x + o.w / 2), -(o.y + o.h / 2)); ctx.globalAlpha = 0.8;
    }
    if (o.type === "algarrobo") drawAlgarrobo(o.x, o.y, o.w, o.h);
    else if (o.type === "casa" || o.type === "casa2") drawCasa(o.x, o.y, o.w, o.h, o.type === "casa2");
    else if (o.type === "burrito") drawBurrito(o.x, o.y);
    ctx.restore();
  }

  function drawAlgarrobo(x, y, w, h) {
    ctx.fillStyle = "#6d4c2f";
    ctx.beginPath();
    ctx.moveTo(x + w/2 - 7, y + h); ctx.lineTo(x + w/2 - 4, y + 36);
    ctx.lineTo(x + w/2 + 4, y + 36); ctx.lineTo(x + w/2 + 7, y + h); ctx.fill();
    ctx.strokeStyle = "#6d4c2f"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x + w/2, y + 44); ctx.lineTo(x + 14, y + 26); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + w/2, y + 48); ctx.lineTo(x + w - 12, y + 28); ctx.stroke();
    ctx.fillStyle = "#3f7d34";
    ctx.beginPath(); ctx.ellipse(x + w/2, y + 22, w/2, 20, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#5aa046";
    ctx.beginPath(); ctx.ellipse(x + w/2 - 12, y + 16, 16, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + w/2 + 14, y + 20, 14, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#d9b44a"; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(x + 18 + i*16, y + 34); ctx.quadraticCurveTo(x + 22 + i*16, y + 44, x + 16 + i*16, y + 50); ctx.stroke();
    }
  }

  function drawCasa(x, y, w, h, twoFloors) {
    const rH = 18;
    ctx.fillStyle = "#e3b27a"; ctx.fillRect(x + 4, y + rH, w - 8, h - rH);
    ctx.fillStyle = "#b5532f";
    ctx.beginPath(); ctx.moveTo(x - 4, y + rH + 2); ctx.lineTo(x + w/2, y); ctx.lineTo(x + w + 4, y + rH + 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#7a4424"; ctx.fillRect(x + w/2 - 9, y + h - 28, 18, 28);
    ctx.fillStyle = "#86c5e8"; ctx.strokeStyle = "#7a4424"; ctx.lineWidth = 2;
    const rows = twoFloors ? [y + rH + 10, y + rH + 46] : [y + rH + 10];
    for (const ry of rows) {
      ctx.fillRect(x + 12, ry, 14, 12); ctx.strokeRect(x + 12, ry, 14, 12);
      ctx.fillRect(x + w - 26, ry, 14, 12); ctx.strokeRect(x + w - 26, ry, 14, 12);
    }
    if (twoFloors) { ctx.fillStyle = "#c98f5a"; ctx.fillRect(x + 4, y + rH + 32, w - 8, 4); }
  }

  function drawBurrito(x, y) {
    const t = S.time * 10;
    ctx.fillStyle = "#6f6f6f";
    for (let i = 0; i < 4; i++) {
      const sw = Math.sin(t + i * 1.6) * 3;
      ctx.fillRect(x + 12 + i * 11 + sw, y + 32, 5, 18);
    }
    ctx.fillStyle = "#9a9a9a";
    ctx.beginPath(); ctx.ellipse(x + 30, y + 26, 26, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 56, y + 14, 10, 8, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(x + 48, y + 6, 6, 18);
    ctx.fillStyle = "#7c7c7c";
    ctx.beginPath(); ctx.ellipse(x + 52, y - 2, 3, 9, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 58, y, 3, 9, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#222"; ctx.beginPath(); ctx.arc(x + 58, y + 12, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e63946"; ctx.fillRect(x + 18, y + 10, 22, 10);
    ctx.fillStyle = "#ffb703"; ctx.fillRect(x + 18, y + 20, 22, 6);
    ctx.strokeStyle = "#7c7c7c"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x + 5, y + 22); ctx.lineTo(x - 2, y + 30 + Math.sin(t) * 2); ctx.stroke();
  }

  function drawMango(m) {
    const bob = Math.sin(S.time * 4 + m.phase) * 4;
    const x = m.x, y = m.y + bob;
    const g = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, m.r + 2);
    g.addColorStop(0, "#ffe066"); g.addColorStop(0.6, "#ffa62b"); g.addColorStop(1, "#e85d04");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, m.r, m.r * 1.2, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2d6a4f";
    ctx.beginPath(); ctx.ellipse(x + 5, y - m.r - 2, 6, 3, -0.6, 0, Math.PI * 2); ctx.fill();
  }

  function drawPlayer() {
    const p = S.player;
    if (p.inv > 0 && Math.floor(S.time * 20) % 2 === 0) return;
    const x = p.x, y = p.y;
    const running = p.onGround && S.mode === "play";
    const ph = running ? Math.sin(S.dist / 14) : (S.mode === "play" ? 0.6 : Math.sin(S.time * 8));
    const chica = S.character === "chica";
    const skin = "#b9784f";

    ctx.strokeStyle = chica ? "#5a3e2b" : "#264b8c"; ctx.lineWidth = 6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x+14, y+38); ctx.lineTo(x+14+ph*9, y+53); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x+20, y+38); ctx.lineTo(x+20-ph*9, y+53); ctx.stroke();

    if (chica) {
      ctx.fillStyle = "#ffffff"; ctx.fillRect(x+8, y+18, 18, 14);
      ctx.fillStyle = "#e5446d";
      ctx.beginPath(); ctx.moveTo(x+7, y+30); ctx.lineTo(x+27, y+30); ctx.lineTo(x+31, y+42); ctx.lineTo(x+3, y+42); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffb703"; ctx.fillRect(x+4, y+38, 26, 3);
    } else {
      ctx.fillStyle = "#ffffff"; ctx.fillRect(x+8, y+18, 18, 22);
      ctx.fillStyle = "#d62828"; ctx.fillRect(x+8, y+18, 18, 4); ctx.fillRect(x+4, y+20+ph*2, 6, 3);
    }

    ctx.strokeStyle = skin; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x+10, y+22); ctx.lineTo(x+6-ph*7, y+34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x+24, y+22); ctx.lineTo(x+28+ph*7, y+34); ctx.stroke();

    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(x+17, y+11, 8, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = "#222"; ctx.beginPath(); ctx.arc(x+20, y+10, 1.3, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = "#5a2d14"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x+19, y+13, 3, 0.2, Math.PI-0.6); ctx.stroke();

    if (chica) {
      ctx.strokeStyle = "#1d1d1d"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x+10, y+8); ctx.quadraticCurveTo(x+4, y+18, x+6-ph*2, y+26); ctx.stroke();
    }

    ctx.fillStyle = "#e9c46a";
    ctx.beginPath(); ctx.ellipse(x+17, y+4, 15, 3.5, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillRect(x+10, y-5, 14, 9);
    ctx.fillStyle = chica ? "#e5446d" : "#1d1d1d"; ctx.fillRect(x+10, y, 14, 3);
  }

  function drawWater() {
    const front = S.waterX, t = S.time, top = GROUND * 0.44;
    ctx.save();
    const g = ctx.createLinearGradient(0, top, 0, LH);
    g.addColorStop(0, "#6fc3ea"); g.addColorStop(1, "#1f6f99");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-20, LH); ctx.lineTo(-20, top + 10);
    for (let x = -20; x <= front - 20; x += 12) ctx.lineTo(x, top + Math.sin(x*0.05 + t*5)*6);
    ctx.quadraticCurveTo(front+30, top-14, front+26+Math.sin(t*6)*4, top+40);
    for (let y = top+40; y <= GROUND+6; y += 10) ctx.lineTo(front+10+Math.sin(y*0.08+t*7)*7, y);
    ctx.lineTo(front+60, GROUND+10); ctx.lineTo(front+60, LH); ctx.closePath(); ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (let y = top; y <= GROUND; y += 18) {
      const fx = front+10+Math.sin(y*0.08+t*7)*7;
      ctx.beginPath(); ctx.arc(fx+3, y, 5+Math.sin(t*9+y)*2, 0, Math.PI*2); ctx.fill();
    }
    for (let x = 0; x < front; x += 34) {
      ctx.beginPath(); ctx.arc(x+((t*40)%34), top+Math.sin(x*0.05+t*5)*6, 4, 0, Math.PI*2); ctx.fill();
    }
    ctx.fillStyle = "#7a4a26";
    ctx.save(); ctx.translate(front-30, top+60+Math.sin(t*3)*6); ctx.rotate(Math.sin(t*2)*0.4);
    ctx.fillRect(-14,-3,28,6); ctx.restore();
    ctx.restore();
  }

  function drawParticles() {
    for (const q of S.particles) {
      ctx.globalAlpha = clamp(q.life/q.max, 0, 1);
      ctx.fillStyle = q.color; ctx.fillRect(q.x, q.y, q.size, q.size);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    ctx.save();
    if (S.shake > 0) ctx.translate(rand(-6,6)*S.shake*2, rand(-4,4)*S.shake*2);
    drawSky(); drawHills(); drawGround();
    for (const m of S.items) drawMango(m);
    for (const o of S.obstacles) drawObstacle(o);
    drawPlayer(); drawWater(); drawParticles();
    ctx.restore();
  }

  // ─── HUD ─────────────────────────────────────────────────────────────────
  let lastHud = "";
  function updateHud() {
    if (S.mode !== "play") return;
    const meters = Math.floor(S.dist / PX_PER_METER);
    const danger = clamp(1 - (S.player.x - S.waterX) / (HOME_X - WATER_START), 0, 1);
    const key = `${meters}|${S.mangos}|${Math.round(danger * 100)}`;
    if (key === lastHud) return;
    lastHud = key;
    $("hudMeters").textContent = meters;
    $("hudMangos").textContent = S.mangos;
    const bar = $("dangerBar");
    bar.style.width = `${Math.round(danger * 100)}%`;
    bar.style.background = danger > 0.66 ? "#ef476f" : danger > 0.33 ? "#ffd166" : "#3aa6d9";
  }

  // ─── Event listeners ─────────────────────────────────────────────────────
  const JUMP_KEYS = new Set(["Space", "ArrowUp", "KeyW"]);
  window.addEventListener("keydown", (e) => {
    if (e.target?.tagName === "INPUT") {
      if (e.code === "Enter" && S.mode === "start") { e.preventDefault(); startGame(); }
      return;
    }
    if (JUMP_KEYS.has(e.code)) {
      if (S.mode === "play") { e.preventDefault(); if (!e.repeat) jump(); }
    } else if (e.code === "KeyP" || e.code === "Escape") {
      togglePause();
    } else if (e.code === "Enter" && (S.mode === "start" || S.mode === "over")) {
      e.preventDefault(); startGame();
    }
  });
  window.addEventListener("keyup", (e) => { if (JUMP_KEYS.has(e.code)) releaseJump(); });

  $("stage").addEventListener("pointerdown", (e) => {
    if (S.mode !== "play" || e.target.closest("button, input, a")) return;
    e.preventDefault(); jump();
  });
  $("stage").addEventListener("pointerup", releaseJump);
  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("orientationchange", () => setTimeout(resizeCanvas, 200));

  // ─── Fullscreen (Fullscreen API; iPhone Safari lacks it → use "Add to Home Screen") ──
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const canFs = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  function enterFullscreen() {
    if (fsEl() || !canFs) return;
    const root = document.documentElement;
    const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    Promise.resolve(p).then(() => {
      try { screen.orientation && screen.orientation.lock && screen.orientation.lock("landscape").catch(() => {}); } catch {}
    }).catch(() => {});
  }
  function toggleFullscreen() {
    if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else enterFullscreen();
  }
  const fsBtn = $("fsBtn");
  if (fsBtn) {
    if (!canFs) fsBtn.hidden = true;
    fsBtn.addEventListener("click", toggleFullscreen);
  }
  document.addEventListener("fullscreenchange", resizeCanvas);
  document.addEventListener("webkitfullscreenchange", resizeCanvas);
  $("pauseScreen").addEventListener("pointerdown", togglePause);
  document.addEventListener("visibilitychange", () => { if (document.hidden && S.mode === "play") togglePause(); });

  $("playBtn").addEventListener("click", () => { enterFullscreen(); startGame(); });
  $("againBtn").addEventListener("click", startGame);
  $("langBtn").addEventListener("click", () => {
    lang = lang === "es" ? "en" : "es";
    store.set("correPiuraLang", lang);
    applyLang();
    loadInfo();
  });

  document.querySelectorAll(".char").forEach((btn) => {
    btn.addEventListener("click", () => {
      S.character = btn.dataset.char;
      store.set("correPiuraChar", S.character);
      document.querySelectorAll(".char").forEach((b) => {
        const sel = b === btn;
        b.classList.toggle("selected", sel);
        b.setAttribute("aria-checked", String(sel));
      });
    });
    const sel = btn.dataset.char === S.character;
    btn.classList.toggle("selected", sel);
    btn.setAttribute("aria-checked", String(sel));
  });

  // ─── Container info ───────────────────────────────────────────────────────
  function loadInfo() {
    fetch("api/info", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((info) => { $("host").textContent = info.hostname; $("version").textContent = info.version; })
      .catch(() => { $("host").textContent = I18N[lang].local; $("version").textContent = "-"; });
  }

  // ─── Init ─────────────────────────────────────────────────────────────────
  $("playerName").value = S.name;
  applyLang();
  loadInfo();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    updateHud();
    requestAnimationFrame(frame);
  }
  resizeCanvas();
  requestAnimationFrame(frame);
})();
