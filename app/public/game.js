// Corre Piura — carrera por la ribera, basada en el taller de AWS User Group Piura.
import { startStride, advanceStride, runningPose } from "./stride.mjs";
import { setupHistory } from "./history.mjs";

(() => {
  "use strict";

  // ─── i18n ────────────────────────────────────────────────────────────────

  const I18N = {
    es: {
      story:"Las lluvias de El Niño han hecho crecer el río Piura. ¡Salta los obstáculos, recoge mangos y escapa de la ola!",
      name:"Tu nombre", placeholder:"Escribe tu nombre o apodo", boy:"Piuranito", girl:"Piuranita",
      play:"Jugar", help:"Cómo jugar", note:"Tu apodo será público en el ranking.",
      history:"El Niño en Piura", art:"Foto referencial", sources:"Fuentes", previous:"Anterior", next:"Siguiente", returnHome:"Volver al inicio",
      invalid:"Usa de 1 a 20 letras o números. Empieza con una letra o un número.",
      rankingHint:"Un récord por nombre. Vuelve con el mismo apodo para superarlo.",
      keys:"Toca la pantalla o pulsa Espacio o ↑ para saltar. Mantén pulsado para ganar altura y vuelve a pulsar en el aire para un doble salto. Usa P para pausar.",
      rules:"Tienes tres vidas. Con cada choque pierdes un corazón y la ola se acerca. Al tercer choque te alcanza.",
      points:"Cada metro suma un punto y cada mango vale diez.",
      caught:"¡Te alcanzó la ola!", newRecord:"¡Nuevo récord!", best:"Tu récord", again:"Otra partida", paused:"Pausa",
      resume:"Continuar", home:"Inicio", lives:"Vidas", close:"Cerrar", fullscreen:"Pantalla completa",
      loading:"Cargando…", saving:"Guardando…", empty:"Aún no hay puntajes. ¡Inaugura el ranking!",
      failure:"No se pudo cargar el ranking.", saveError:"No se pudo guardar tu partida.",
      retry:"Reintentar", retrySave:"Reintentar guardado", more:"Ver más"
    },
    en: {
      story:"El Niño rains have swollen the Piura River. Jump over obstacles, collect mangoes and outrun the wave!",
      name:"Your name", placeholder:"Enter a name or nickname", boy:"Piura boy", girl:"Piura girl",
      play:"Play", help:"How to play", note:"Your nickname will appear on the public leaderboard.",
      history:"El Niño in Piura", art:"Reference photo", sources:"Sources", previous:"Previous", next:"Next", returnHome:"Back to start",
      invalid:"Use 1–20 characters, starting with a letter or number.",
      rankingHint:"One best score per name. Use the same nickname to beat your record.",
      keys:"Tap, press Space or ↑ to jump. Hold for a higher jump. Tap again in the air to double jump. Press P to pause.",
      rules:"You have three lives. Each hit costs one heart and brings the wave closer. The third hit ends your run.",
      points:"Each meter earns one point. Each mango adds ten.",
      caught:"The wave caught you!", newRecord:"New record!", best:"Your best", again:"Play again", paused:"Paused",
      resume:"Continue", home:"Home", lives:"Lives", close:"Close", fullscreen:"Fullscreen",
      loading:"Loading…", saving:"Saving…", empty:"No scores yet. Be the first to play!",
      failure:"Couldn't load the leaderboard.", saveError:"Couldn't save your score.",
      retry:"Retry", retrySave:"Retry saving", more:"Show more"
    }
  };
  const tr = key => I18N[lang][key];

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  // Spanish by default regardless of browser language
  let lang = store.get("correPiuraLang", "es")==="en" ? "en" : "es";
  const $ = (id) => document.getElementById(id);

  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (I18N[lang][key] !== undefined) el.textContent = I18N[lang][key];
    });
    $("langBtn").querySelector("span").textContent = lang.toUpperCase();
    input.placeholder = tr("placeholder");
    $("pauseBtn").ariaLabel = tr("paused");
    $("fsBtn").ariaLabel = tr("fullscreen");
    document.querySelectorAll(".close").forEach(el => el.ariaLabel = tr("close"));
    lookup();
  }

  // ─── Canvas & viewport ────────────────────────────────────────────────────
  const canvas = $("game");
  const ctx = canvas.getContext("2d");

  // Logical height is fixed; logical width adapts to the screen shape (phone,
  // tablet, desktop) so the game fills the screen without stretching.
  const LH = 480;
  let LW = 960, HOME_X = 230, skyPad = 0, floorPad = 0;
  const GROUND = 350;
  function resizeCanvas() {
    const vw = window.innerWidth, vh = window.innerHeight;
    LW = Math.max(480, Math.round(LH*vw/vh));
    const old = HOME_X;
    HOME_X = Math.round(clamp(LW*.25,140,290));
    const dx = HOME_X-old;
    S.player.x += dx; S.waterX += dx;
    for(const obj of [...S.items,...S.obstacles,...S.particles]) obj.x += dx;
    const scale = vw/LW, extra = Math.max(0, vh/scale-LH);
    skyPad = extra*.58; floorPad = extra-skyPad;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = vw + "px";canvas.style.height = vh + "px";
    canvas.width = Math.round(vw*dpr);canvas.height = Math.round(vh*dpr);
    ctx.setTransform(scale*dpr,0,0,scale*dpr,0,skyPad*scale*dpr);
  }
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
    best: 0, lives: 3,
    player: null, waterX: HOME_X-132,
    obstacles: [], items: [], particles: [],
    obstacleGap: 600, itemGap: 400, shake: 0,
    character: store.get("correPiuraChar", "chico"),
    name: store.get("correPiuraName", ""),
  };

  function newPlayer() {
    return { x: HOME_X, y: GROUND - 54, w: 34, h: 54, vy: 0, onGround: true, jumps: 0, inv: 0, step:startStride(340) };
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


  const input = $("playerName");
  const publicName = () => input.value.normalize("NFC").trim().replace(/\s+/gu, " ");
  const nameKey = name => name.toLowerCase().normalize("NFC");
  const validName = name => /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _'-]{0,19}$/u.test(name);
  const bests = new Map();
  let lookupTimer, runId = 0, lastRun, pendingSave;
  async function api(url, options) {
    const response = await fetch("api/" + url, { ...options, signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }
  function remember(row) {
    const key = nameKey(row.name);
    const best = Math.max(row.score, bests.get(key) || 0);
    bests.set(key, best);
    if (nameKey(S.name) === key) {
      S.best = best;
      $("hudBest").textContent = best;
    }
    if (key === nameKey(publicName()) && S.mode === "start") {
      $("note").textContent = tr("best") + " · " + best + " pts";
    }
  }
  function lookup() {
    clearTimeout(lookupTimer);
    const name = publicName();
    $("note").classList.remove("error");
    $("note").textContent = tr("note");
    if (!validName(name)) return;
    const found = bests.get(nameKey(name));
    if (found !== undefined) remember({ name, score:found });
    lookupTimer = setTimeout(async () => {
      try {
        const { best } = await api("best?player=" + encodeURIComponent(name));
        if (best) remember(best);
      } catch { /* Playing stays available while offline. */ }
    }, 420);
  }

  function startGame() {
    const name = publicName();
    if (!validName(name)) {
      $("note").textContent = tr("invalid");
      $("note").classList.add("error");
      input.focus();
      return;
    }
    input.value = name;
    runId++;
    store.set("correPiuraName", name);
    Object.assign(S, {
      mode:"play", name, best:bests.get(nameKey(name)) || 0, lives:3, elapsed:0,
      speed:340, dist:0, mangos:0, player:newPlayer(), waterX:HOME_X - 132,
      obstacles:[], items:[], particles:[], obstacleGap:500, itemGap:250, shake:0
    });
    $("startScreen").hidden = $("overScreen").hidden = $("pauseScreen").hidden = true;
    $("hud").hidden = false;
    $("hudBest").textContent = S.best;
    lastHud = "";
    updateHud();
    canvas.focus();
  }

  async function save(run, id) {
    $("retrySave").hidden = true;
    $("result").textContent = tr("saving");
    try {
      const row = await api("score", {
        method:"POST", headers: { "Content-Type":"application/json" }, body:JSON.stringify(run)
      });
      remember(row);
      if (id === runId) {
        $("result").textContent = row.improved ? tr("newRecord") : tr("best") + " · " + row.score + " pts";
      }
    } catch {
      if (id === runId) {
        $("result").textContent = tr("saveError");
        $("retrySave").hidden = false;
      }
    }
  }

  function gameOver() {
    S.mode = "over";
    const meters = Math.floor(S.dist / PX_PER_METER);
    const score = meters + S.mangos * 10;
    $("finalScore").textContent = score;
    $("finalMeters").textContent = meters;
    $("finalMangos").textContent = S.mangos;
    $("overScreen").hidden = false;
    $("hud").hidden = true;
    lastRun = { player:S.name, score, meters, mangos:S.mangos };
    pendingSave = save(lastRun, runId);
    $("againBtn").focus();
  }
  function goHome() {
    S.mode = "start";
    $("overScreen").hidden = $("pauseScreen").hidden = $("hud").hidden = true;
    $("startScreen").hidden = false;
    lookup();
  }
  function togglePause() {
    if (S.mode === "play") {
      S.mode = "pause"; $("pauseScreen").hidden = false; $("resume").focus();
    } else if (S.mode === "pause") {
      S.mode = "play"; $("pauseScreen").hidden = true; canvas.focus();
    }
  }

  let cursor, pageRequest = 0;
  async function morePlayers(reset = false) {
    const id = ++pageRequest;
    const list = $("players"), more = $("more"), status = $("listStatus");
    if (reset) { list.replaceChildren(); cursor = ""; }
    more.hidden = true;
    status.textContent = tr("loading");
    try {
      await pendingSave;
      const data = await api("leaderboard?cursor=" + encodeURIComponent(cursor));
      if (id !== pageRequest) return;
      const seen = new Set([...list.children].map(li => li.dataset.key));
      for (const player of data.players) {
        const key = nameKey(player.name);
        if (seen.has(key)) continue;
        seen.add(key);
        const li = document.createElement("li");
        li.dataset.key = key;
        if (key === nameKey(publicName())) li.classList.add("me");
        for (const [tag, text] of [["i", seen.size], ["span", player.name], ["b", player.score + " pts"]]) {
          const el = document.createElement(tag);
          el.textContent = text;
          li.append(el);
        }
        list.append(li);
      }
      cursor = data.next;
      more.hidden = !cursor;
      more.textContent = tr("more");
      status.textContent = seen.size ? "" : tr("empty");
    } catch {
      if (id !== pageRequest) return;
      status.textContent = tr("failure");
      more.textContent = tr("retry");
      more.hidden = false;
    }
  }

  // ─── Update ───────────────────────────────────────────────────────────────
  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function update(dt) {
    S.time += dt;
    if (S.mode === "caught") {
      S.waterX += dt*250;
      if (S.waterX >= S.player.x+72) gameOver();
      updateParticles(dt);
      return;
    }
    if (S.mode !== "play") return;
    S.elapsed += dt;
    S.speed = Math.min(840, LW*.99, 340 + S.elapsed * 9);
    const move = S.speed * dt;
    S.dist += move;

    const p = S.player;
    const oldX = p.x;
    if (p.x < HOME_X) p.x = Math.min(HOME_X, p.x + 11 * dt);
    p.vy += GRAVITY * dt;
    p.y  += p.vy * dt;
    if (p.y >= GROUND - p.h) {
      if (!p.onGround) {
        burst(p.x + p.w / 2, GROUND, "#e8c48a", 4, 90);
        p.step = startStride(S.speed, true);
      } else {
        advanceStride(p.step, move + (p.x - oldX), S.speed);
      }
      p.y = GROUND - p.h; p.vy = 0; p.onGround = true; p.jumps = 0;
    }
    p.inv = Math.max(0, p.inv - dt);

    const gap = [0, 35, 78, 125][S.lives] - Math.min(8, S.elapsed*.2);
    S.waterX += (HOME_X - gap - S.waterX) * (1-Math.exp(-6*dt));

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
        S.lives--;
        p.x -= 10; p.inv = 1.2; S.shake = 0.24;
        updateHud();
        if (!S.lives) { p.inv=0; S.mode="caught"; break; }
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
  }

  function updateParticles(dt) {
    for (const q of S.particles) {
      q.vy += 600 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt;
    }
    S.particles = S.particles.filter((q) => q.life > 0);
  }

  // ─── Draw ─────────────────────────────────────────────────────────────────

  // Panorama de la ribera. Las copias alternan orientación para unir los bordes.
  const panorama = new Image();
  panorama.src = "ribera.webp";
  function drawWorld() {
    const y = GROUND - 372;
    ctx.fillStyle = "#57b7ce";
    ctx.fillRect(-12, -skyPad-12, LW+24, GROUND+skyPad+15);
    if (panorama.naturalWidth) {
      const w = 372 * panorama.naturalWidth / panorama.naturalHeight;
      const shift = S.dist * .072;
      const first = Math.floor((shift - 12) / w);
      for (let i = first; i*w-shift < LW+12; i++) {
        ctx.save();
        ctx.translate(i*w-shift + (i%2 ? w : 0),y);
        if (i%2) ctx.scale(-1,1);
        ctx.drawImage(panorama,0,0,w+.6,372);
        ctx.restore();
      }
      if (skyPad>0) {
        const sky = ctx.createLinearGradient(0,-skyPad,0,90);
        sky.addColorStop(0,"#175e9a"); sky.addColorStop(.62,"#52b7cf"); sky.addColorStop(1,"#52b7cf00");
        ctx.fillStyle = sky; ctx.fillRect(-12,-skyPad-12,LW+24,skyPad+103);
      }
    }
    const floor = ctx.createLinearGradient(0,GROUND,0,LH+floorPad);
    floor.addColorStop(0,"#ffdb8b"); floor.addColorStop(.14,"#ed9953");
    floor.addColorStop(.24,"#b85c43"); floor.addColorStop(1,"#582f43");
    ctx.fillStyle = floor; ctx.fillRect(-16,GROUND,LW+32,LH+floorPad-GROUND+16);
    ctx.fillStyle = "#69334a"; ctx.fillRect(-16,GROUND-3,LW+32,4);
    for(let r=0;r<Math.ceil((LH+floorPad-GROUND)/28);r++){
      for(let i=-1;i<=LW/80+1;i++){
        const x = i*80-(S.dist+r%2*40)%80, py=GROUND+28*r;
        ctx.fillStyle = r ? "rgba(62,24,46,.32)" : "#ad6144";
        ctx.fillRect(x,py+25,80,3); ctx.fillRect(x,py+2,3,24);
        ctx.fillStyle = r ? "#ffbb731f" : "#fff0ad";
        ctx.fillRect(x+3,py,77,4); ctx.fillRect(x+6,py+6,22,2);
      }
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
    const p = S.player, girl = S.character === "chica";
    const { bob, drive:stride, legs } = runningPose(p.step, p.onGround);
    const scarf = girl ? "#ef2172" : "#e72b33";
    const outline = "#301f30";
    ctx.save();
    ctx.fillStyle = "#642c3e55";
    ctx.beginPath(); ctx.ellipse(p.x+14,GROUND+2,18,3,0,0,2*Math.PI); ctx.fill();
    if (p.inv > 0 && Math.floor(S.time * 16)%2) ctx.globalAlpha = .5;
    ctx.translate(p.x+16,p.y+54);
    function round(x,y,a,b,c,angle=0) {
      ctx.beginPath(); ctx.ellipse(x,y,a,b,angle,0,Math.PI*2);
      ctx.fillStyle=c; ctx.fill(); ctx.strokeStyle=outline; ctx.lineWidth=1.35; ctx.stroke();
    }
    function limb(coords,width,color) {
      ctx.beginPath(); ctx.moveTo(coords[0],coords[1]);
      for(let i=2;i<coords.length;i+=2)ctx.lineTo(coords[i],coords[i+1]);
      ctx.lineCap="round"; ctx.lineJoin="round";ctx.strokeStyle=outline;ctx.lineWidth=width+2.3;ctx.stroke();
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    legs.forEach(({path,x,y,tilt},i) => {
      limb(path,6.8, i===0?"#223558":"#34518a");
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(tilt);
      round(2,0,6.6,3.2, i===0?"#b92036":"#ec383d");
      limb([-2,2,7,1],1.6,"#ffedc3");
      ctx.restore();
    });
    ctx.translate(0,-bob);
    limb([2,-32,6+stride*7,-25,11+stride*7,-31],5,"#b76941");
    limb([-3,-21,1,-33],13,"#ffefc9");
    const tail = Math.sin(S.time*17)*3;
    limb([-1,-35,-15,-35+tail,-27,-39-tail,-37,-36+tail],4,scarf);
    if(girl)limb([-5,-45,-14,-42,-18,-37+tail,-25,-34+tail],5,outline);
    round(4,-44,10.4,10,"#dc8949");
    round(-3,-46,5,7,outline);
    round(9,-44,1.2,2,outline);
    limb([7,-39,10,-38,12,-39],1,"#fff");
    round(1,-54,10,7,"#ffbf46",-.15);
    limb([-8,-52,10,-54],3,scarf);
    round(1,-51,18,3,"#ffdb6d",-.14);
    if(girl)round(-10,-54,3,3,"#ff60ad");
    limb([-4,-35,6,-33],3.2,scarf);
    const elbow = -4-stride*9;
    limb([-4,-31,elbow,-24,elbow+6,-25+stride*6],5,"#d7844c");
    round(-4,-30,4,4,"#fff4d8");
    ctx.restore();
  }

  // Una cresta enrollada, corrientes internas y gotas con trayectorias balísticas.
  function drawWater() {
    const t=S.time, swell=Math.sin(t*3.5), surge=Math.sin(t*5);
    ctx.save();
    ctx.translate(S.waterX,GROUND);
    const depth = LH+floorPad-GROUND+18;
    const top=-153 + swell*7 - (3-S.lives)*9;
    const lip=top+48+surge*6;
    const wave=new Path2D();
    wave.moveTo(-LW,depth);
    wave.lineTo(-LW,top+60);
    wave.lineTo(-199,top+60);
    wave.bezierCurveTo(-134,top+46,-72,top-44,-17,top+4);
    wave.bezierCurveTo(0,top+13,8,lip-14,2,lip);
    wave.bezierCurveTo(-22,lip-38,-85,lip-8,-55,lip+48);
    wave.bezierCurveTo(-42,-31,-29,-15,0,-5);
    wave.bezierCurveTo(25,10,9,31,24,depth);
    wave.closePath();
    const foam=ctx.createLinearGradient(0,top-20,0,depth);
    foam.addColorStop(0,"#b9ffff");foam.addColorStop(.13,"#13cec9");
    foam.addColorStop(.32,"#037aae");foam.addColorStop(.58,"#064d89");foam.addColorStop(1,"#052443");
    ctx.fillStyle=foam;ctx.fill(wave);
    ctx.save();ctx.clip(wave);
    ctx.lineCap="round";
    for (let i=0;i<15;i++) {
      const u=(i+t*2.5)%15, r=44+u*8;
      ctx.strokeStyle=i%3===0?"#02346e66":"#78fff270";
      ctx.lineWidth=i%3===0?5:1.6;
      ctx.beginPath();ctx.moveTo(22,10+u*10);
      ctx.bezierCurveTo(-r*1.5,4+u*4,-r*1.15,lip-r*.75,-16,lip-r*.67);
      ctx.stroke();
    }
    for (let i=0;i<46;i++) {
      const x=-((i*39+t*26)%220), y=depth-((t*42+i*51)%(depth-top));
      ctx.beginPath(); ctx.arc(x,y,1+i%4,0,Math.PI*2);ctx.strokeStyle="#89faff88";ctx.lineWidth=1.2;ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle="#a5ffff";ctx.lineWidth=4;ctx.stroke(wave);
    function bead(x,y,r,color="#efffff"){
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
    }
    for(let i=0;i<29;i++){
      const a=-2.75+i*.098;
      const r=1+Math.sin(t*6+i)*.06;
      const x=-47+49*Math.cos(a)*r,y=lip-2+59*Math.sin(a)*r;
      bead(x,y,7+Math.sin(i*3+t*7)*2,"#a2f5ef");
      bead(x,y-4,6+Math.cos(i+t*8)*2);
    }
    for(let i=0;i<36;i++){
      const u=(t*(1+i%5*.17)+i*.731)%1;
      const high=i%2===0;
      const x=(high?-4:-28)+u*(18+i%8*4);
      const y=high ? lip-19-u*(66+i%6*7)+150*u*u : -9-u*(68+i%4*12)+101*u*u;
      bead(x,y,(1-u)*(2+i%5),"#ecffff");
    }
    for(let i=0;i<18;i++)bead(-70+i*5,3+Math.sin(t*10+i)*3,6+i%5,i%2?"#b5fffa":"#fff");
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
    drawWorld();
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
    const key = [meters,S.mangos,S.lives].join("|");
    if (lastHud === key) return;
    lastHud = key;
    $("hudMeters").textContent = meters;
    $("hudMangos").textContent = S.mangos;
    $("hearts").ariaLabel = tr("lives") + " " + S.lives;
    [...$("hearts").children].forEach((el, i) => el.classList.toggle("lost", i >= S.lives));
  }

  // ─── Event listeners ─────────────────────────────────────────────────────
  const JUMP_KEYS = new Set(["Space", "ArrowUp", "KeyW"]);
  window.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || e.target.tagName === "INPUT") return;
    if (JUMP_KEYS.has(e.code) && S.mode === "play") {
      e.preventDefault(); if (!e.repeat) jump();
    } else if ((e.code === "KeyP" || e.code === "Escape") && !e.repeat) togglePause();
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
  $("pauseBtn").addEventListener("click", togglePause);
  $("resume").addEventListener("click", togglePause);
  document.addEventListener("visibilitychange", () => { if (document.hidden && S.mode === "play") togglePause(); });

  $("setup").addEventListener("submit", e => { e.preventDefault(); startGame(); });
  input.addEventListener("input", lookup);
  $("againBtn").addEventListener("click", startGame);
  $("retrySave").addEventListener("click", () => { pendingSave = save(lastRun,runId); });
  document.querySelectorAll(".back").forEach(btn => btn.onclick = goHome);
  $("langBtn").onclick = () => {
    lang = lang === "es" ? "en" : "es";
    store.set("correPiuraLang", lang);
    applyLang();
  };
  $("helpBtn").onclick = () => $("help").showModal();
  setupHistory($, tr);
  document.querySelectorAll(".close").forEach(btn => btn.onclick = () => btn.closest("dialog").close());
  document.querySelectorAll(".ranking").forEach(btn => btn.onclick = () => {
    $("board").showModal();
    $("board").scrollTop = 0;
    morePlayers(true);
  });
  $("more").onclick = () => morePlayers();
  function selectCharacter(name) {
    S.character = name;
    store.set("correPiuraChar", name);
    $("startScreen").dataset.char = name;
    document.querySelectorAll(".char").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.char === name)));
  }
  document.querySelectorAll(".char").forEach(btn => btn.onclick = () => selectCharacter(btn.dataset.char));
  selectCharacter(S.character === "chica" ? "chica" : "chico");
  input.value = S.name;
  applyLang();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (S.mode !== "start" && S.mode !== "over") {
      update(dt);
      render();
      updateHud();
    }
    requestAnimationFrame(frame);
  }
  resizeCanvas();
  requestAnimationFrame(frame);
})();
