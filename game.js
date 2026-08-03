/* ============================================================
   СОСАЛ vs MISTER 666 — ритм-битва
   Треки: «Гимн Скелетограда», «Алмазный Голем» (стемы!)
   FNF-like. Чистый JS + Canvas. Работает с file:// (без сервера)
   Сложности: НОРМАЛ / HARD / HELL SKELTOGRAD 666
   Режим: СОСАЛ / REVERSE (ты играешь за MISTER 666)
   ============================================================ */
(() => {
"use strict";

// ---------- базовая геометрия ----------
const W = 1280, H = 720;
const cv = document.getElementById("game");
const ctx = cv.getContext("2d");

function fit() {
  const k = Math.min(innerWidth / W, innerHeight / H);
  cv.style.width = (W * k) + "px";
  cv.style.height = (H * k) + "px";
}
addEventListener("resize", fit); fit();

// ---------- линии / рецепторы ----------
const DIRS = ["left", "down", "up", "right"];
const COLORS = ["#c24b99", "#00e5ff", "#12fa05", "#f9393f"];
const OPP_X = [120, 190, 260, 330];
const PLR_X = [830, 900, 970, 1040];
const REC_Y = 84;
const NOTE_SIZE = 62;

// ---------- окна попаданий ----------
const WIN = { SICK: 45, GOOD: 90, BAD: 135 };
const SCOREV = { SICK: 350, GOOD: 200, BAD: 100 };

// ---------- сложности ----------
const DIFFS = [
  {
    key: "normal", name: "НОРМАЛ", color: "#9ff8ff",
    scroll: 0.36, missHp: 5, hitK: 1.0,
    line: "Разогрев. Спокойный скролл, ноты по вокалу."
  },
  {
    key: "hard", name: "HARD", color: "#ffd23c",
    scroll: 0.42, missHp: 6.5, hitK: 0.9,
    line: "Плотнее ноты, аккорды на сильные доли, быстрее скролл."
  },
  {
    key: "hell", name: "HELL SKELTOGRAD 666", color: "#ff2626",
    scroll: 0.50, missHp: 8, hitK: 0.8,
    line: "16-е руны, дрэги, аккорды, адский скролл. Без пощады."
  },
];

// ---------- песни ----------
const SONGS = [
  {
    id: "anthem",
    title: "ГИМН СКЕЛЕТОГРАДА",
    durHint: "1:10",
    stems: false,
    desc: "Первый баттл. Один общий трек, классика.",
    tracks: [{ src: "assets/song.mp3" }],
  },
  {
    id: "golem",
    title: "АЛМАЗНЫЙ ГОЛЕМ ♦ НОВОЕ",
    durHint: "2:36",
    stems: true,
    desc: "Инструментал + оба вокала. Промах = вокал глохнет!",
    tracks: [
      { src: "assets/golem_inst.mp3" },
      { src: "assets/golem_666.mp3" },
      { src: "assets/golem_sosal.mp3" },
    ],
    vox: { plr: "assets/golem_sosal.mp3", opp: "assets/golem_666.mp3" },
  },
];
SONGS[0].data = CHART_ANTHEM;
SONGS[1].data = CHART_GOLEM;

// ---------- аудио ----------
const AUD = {};
function audioEl(src) {
  if (!AUD[src]) {
    const a = new Audio();
    a.src = src; a.preload = "auto";
    AUD[src] = a;
  }
  return AUD[src];
}
const curSong  = () => SONGS[G.song];
const curData  = () => curSong().data;
const trackEls = () => curSong().tracks.map(t => audioEl(t.src));
const masterEl = () => audioEl(curSong().tracks[0].src);
function playerVoxEl() {
  const s = curSong();
  if (!s.stems) return null;
  return audioEl(G.rev ? s.vox.opp : s.vox.plr);
}

// ---------- состояние игры ----------
const SONG = { bpm: 120, t0: 0, dur: 60000 };
let notes = [];
function leadMs() { return (H - REC_Y + 60) / G.scroll; }
const recY = () => G.downScroll ? H - 96 : REC_Y;

const G = {
  state: "load",           // load | title | count | play | pause | over | win
  song: 0,                 // индекс песни
  diff: 0,                 // индекс сложности
  rev: false,              // REVERSE: играть за 666 (только стемы)
  bindSel: 0, bindSlot: 0, bindWait: -1, // экран настройки управления
  downScroll: (() => { try { return localStorage.getItem("sosal666_down") === "1"; } catch (e) { return false; } })(),
  customChart: false,        // играем кастомный чарт из редактора
  scroll: 0.36, missHp: 5, hitK: 1.0, beat: 500,
  tPerf0: 0,
  songStartPerf: 0,
  started: false,
  pausedAt: 0,
  voxMuteAt: 0,

  health: 50,
  score: 0, combo: 0, maxCombo: 0, misses: 0,
  cSick: 0, cGood: 0, cBad: 0, ghost: 0,
  newBest: false,

  camPulse: 0, beatIdx: -1,
  mFrame: 0, mSingUntil: 0,
  sPose: "idle", sPoseUntil: 0, sMissUntil: 0,
  recGlowOpp: [0,0,0,0], recGlowPlr: [0,0,0,0],
  popups: [],
  bot: false,
  shake: 0,
  lowHpFlash: 0,
};

// сброс под новый раунд
function applyMeta() {
  const meta = curData().meta;
  SONG.bpm = meta.bpm;
  SONG.t0 = meta.t0 * 1000;
  SONG.dur = meta.duration * 1000;
  G.beat = 60000 / SONG.bpm;
}
function reset() {
  const d = DIFFS[G.diff];
  applyMeta();
  G.scroll = d.scroll;
  G.missHp = d.missHp;
  G.hitK = d.hitK;
  const custom = loadCustomChart();
  G.customChart = !!custom;
  const srcNotes = custom ? custom.notes : curData()[d.key].notes;
  const flip = G.rev && curSong().stems;
  notes = srcNotes.map(n => ({
    t: n.t, d: n.d,
    s: flip ? (n.s === "plr" ? "opp" : "plr") : n.s,
    hit: false, missed: false,
  }));
  Object.assign(G, {
    health: 50, score: 0, combo: 0, maxCombo: 0, misses: 0,
    cSick: 0, cGood: 0, cBad: 0, ghost: 0, newBest: false,
    camPulse: 0, beatIdx: -1, mFrame: 0, mSingUntil: 0, idleTick: -1,
    sPose: "idle", sPoseUntil: 0, sMissUntil: 0,
    popups: [], shake: 0, lowHpFlash: 0, voxMuteAt: 0,
  });
  G.recGlowOpp = [0,0,0,0]; G.recGlowPlr = [0,0,0,0];
}

// ---------- рекорды ----------
function bestKey() {
  return `sosal666_best_${curSong().id}_${DIFFS[G.diff].key}${G.rev && curSong().stems ? "_rev" : ""}`;
}
function getBest() {
  try { return parseInt(localStorage.getItem(bestKey()) || "0", 10) || 0; }
  catch (e) { return 0; }
}
function saveBest() {
  try {
    if (G.score > getBest()) { localStorage.setItem(bestKey(), String(G.score)); return true; }
  } catch (e) {}
  return false;
}

// ---------- часы ----------
function perf() { return performance.now(); }
function now() { // игровое время в мс (песенное)
  if (!G.started) return -(leadMs() + 2400) + (perf() - G.tPerf0);
  return masterEl().currentTime * 1000;
}

// ---------- звук: короткие клики + МИСС-SFX (синтез, без файлов) ----------
let AC = null;
function ac() {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  if (AC.state === "suspended") AC.resume().catch(() => {});
  return AC;
}
function beep(freq, dur, type, vol) {
  try {
    const a = ac();
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || "square"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.05, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination);
    o.start(); o.stop(a.currentTime + dur);
  } catch (e) {}
}
function missSfx() {
  try {
    const a = ac(), t0 = a.currentTime;
    // шумовой «смачный» чих
    const len = 0.3, buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
    const src = a.createBufferSource(); src.buffer = buf;
    const bp = a.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 750; bp.Q.value = 1.1;
    const g = a.createGain();
    g.gain.setValueAtTime(0.25, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
    src.connect(bp).connect(g).connect(a.destination);
    src.start(t0);
    // падающий «брааап»
    const o = a.createOscillator(); o.type = "sawtooth";
    o.frequency.setValueAtTime(230, t0);
    o.frequency.exponentialRampToValueAtTime(55, t0 + 0.22);
    const g2 = a.createGain();
    g2.gain.setValueAtTime(0.12, t0);
    g2.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
    o.connect(g2).connect(a.destination);
    o.start(t0); o.stop(t0 + 0.25);
  } catch (e) {}
}

// ---------- старт / пауза ----------
function startCount() {
  reset();
  G.state = "count";
  G.tPerf0 = perf();
  G.started = false;
  for (const el of trackEls()) { el.pause(); try { el.currentTime = 0; } catch (e) {} el.volume = 1; }
}
function realStart() {
  G.started = true;
  G.songStartPerf = perf();
  for (const el of trackEls()) {
    el.volume = 1;
    el.play().catch(() => {});
  }
  G.state = "play";
}
function togglePause() {
  if (G.state === "play") {
    G.state = "pause";
    for (const el of trackEls()) el.pause();
    G.pausedAt = perf();
  } else if (G.state === "pause") {
    G.state = "play";
    for (const el of trackEls()) el.play().catch(() => {});
  }
}
function stopAllAudio() {
  for (const el of trackEls()) el.pause();
}

// ---------- судейство ----------
function judge(dt) {
  const a = Math.abs(dt);
  if (a <= WIN.SICK) return "SICK";
  if (a <= WIN.GOOD) return "GOOD";
  if (a <= WIN.BAD) return "BAD";
  return null;
}
function applyHit(n, j) {
  n.hit = true;
  G.score += SCOREV[j];
  G.combo++; G.maxCombo = Math.max(G.maxCombo, G.combo);
  if (j === "SICK") { G.cSick++; G.health += 2.3 * G.hitK; }
  if (j === "GOOD") { G.cGood++; G.health += 1.5 * G.hitK; }
  if (j === "BAD")  { G.cBad++;  G.health += 0.5 * G.hitK; }
  G.health = Math.min(100, G.health);
  G.sPose = DIRS[n.d]; G.sPoseUntil = perf() + 320;
  // успешный хит сразу возвращает вокал
  const vox = playerVoxEl();
  if (vox && G.voxMuteAt) { vox.volume = 1; G.voxMuteAt = 0; }
  const col = j === "SICK" ? "#9ff8ff" : j === "GOOD" ? "#7dff8a" : "#ffd23c";
  popTxt(j === "SICK" ? "БРЕЙНРОТ!!" : j === "GOOD" ? "ХОРОШО" : "ТАК СЕБЕ", col);
  beep(j === "SICK" ? 880 : j === "GOOD" ? 660 : 440, 0.07, "square", 0.045);
}
function applyMiss(n) {
  n.missed = true;
  G.combo = 0; G.misses++;
  G.health -= G.missHp; if (G.health < 0) G.health = 0;
  G.sMissUntil = perf() + 420;
  G.shake = 10;
  popTxt("ПРОМАХ", "#ff4040");
  missSfx();
  // вокал игрока глохнет на ~0.8 сек
  const vox = playerVoxEl();
  if (vox) { vox.volume = 0; G.voxMuteAt = now() + 800; }
  if (G.health <= 0) gameOver();
}
function popTxt(txt, color) {
  G.popups.push({ txt, color, t0: perf(), x: PLR_X[1] + 35, y: 300 });
}

function gameOver() {
  G.newBest = saveBest();
  G.state = "over";
  stopAllAudio();
  beep(90, 1.2, "sawtooth", 0.1);
}
function win() {
  G.newBest = saveBest();
  G.state = "win";
  stopAllAudio();
}

// ---------- управление: привязки клавиш ----------
const DEFAULT_BINDS = [
  ["ArrowLeft", "KeyA"],
  ["ArrowDown", "KeyS"],
  ["ArrowUp", "KeyW"],
  ["ArrowRight", "KeyD"],
];
let BINDS = loadBinds();
let LANE_MAP = {};
function loadBinds() {
  try {
    const raw = localStorage.getItem("sosal666_binds");
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length === 4 && arr.every(p => Array.isArray(p)))
        return arr.map(p => [p[0] || null, p[1] || null]);
    }
  } catch (e) {}
  return JSON.parse(JSON.stringify(DEFAULT_BINDS));
}
function saveBinds() {
  try { localStorage.setItem("sosal666_binds", JSON.stringify(BINDS)); } catch (e) {}
}
function buildLanes() {
  LANE_MAP = {};
  BINDS.forEach((pair, lane) => pair.forEach(c => { if (c) LANE_MAP[c] = lane; }));
}
function laneOf(code) { return LANE_MAP[code]; }
buildLanes();

function keyName(code) {
  if (!code) return "—";
  const map = {
    ArrowLeft: "⬅", ArrowDown: "⬇", ArrowUp: "⬆", ArrowRight: "➡",
    Space: "SPACE", Enter: "ENTER", Tab: "TAB", Backspace: "BKSP",
    ShiftLeft: "SHIFT", ShiftRight: "SHIFT", ControlLeft: "CTRL", ControlRight: "CTRL",
    AltLeft: "ALT", AltRight: "ALT", CapsLock: "CAPS", Minus: "-", Equal: "=",
    BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Comma: ",", Period: ".",
    Slash: "/", Backslash: "\\", Backquote: "`",
  };
  if (map[code]) return map[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "NUM" + code.slice(6);
  if (code.startsWith("F")) return code;
  return code;
}

// обработчик клавиш на экране настроек
function bindsKey(e) {
  const code = e.code;
  if (G.bindWait >= 0) {                    // захват клавиши
    e.preventDefault();
    if (code === "Escape") { G.bindWait = -1; return; }
    for (const b of BINDS) {                // убрать этот код из других слотов
      if (b[0] === code) b[0] = null;
      if (b[1] === code) b[1] = null;
    }
    BINDS[G.bindWait][G.bindSlot] = code;
    G.bindWait = -1;
    saveBinds(); buildLanes();
    beep(520, 0.07, "square", 0.05);
    return;
  }
  if (code === "Escape") { G.state = "title"; return; }
  if (code === "ArrowUp" || code === "KeyW") { G.bindSel = (G.bindSel + 3) % 4; beep(300, 0.05, "square", 0.04); }
  else if (code === "ArrowDown" || code === "KeyS") { G.bindSel = (G.bindSel + 1) % 4; beep(300, 0.05, "square", 0.04); }
  else if (code === "ArrowLeft" || code === "KeyA" || code === "ArrowRight" || code === "KeyD" || code === "Tab") {
    G.bindSlot = 1 - G.bindSlot; e.preventDefault(); beep(360, 0.05, "square", 0.04);
  }
  else if (code === "Enter" || code === "Space") { G.bindWait = G.bindSel; beep(430, 0.05, "square", 0.04); }
  else if (code === "Backspace" || code === "Delete") {
    BINDS[G.bindSel][G.bindSlot] = null; saveBinds(); buildLanes(); beep(200, 0.05, "square", 0.04);
  }
  else if (code === "KeyR") {
    BINDS = JSON.parse(JSON.stringify(DEFAULT_BINDS));
    saveBinds(); buildLanes(); beep(400, 0.07, "square", 0.04);
  }
}
// ---------- редактор чартов ----------
const ED_CUR = 400;               // y курсора на экране редактора
const ED = {
  time: 0, snapIdx: 2, zoom: 0.22, side: "plr",
  playing: false, data: null, confirmReset: 0, savedFlash: 0,
  mx: -1, my: -1,
};
const SNAPS = [["1/4", 1], ["1/8", 2], ["1/16", 4]];
function edStep() { return G.beat / SNAPS[ED.snapIdx][1]; }
function edSnap(t) { const s = edStep(); return Math.round(t / s) * s; }
const edClampT = (t) => Math.max(0, Math.min(SONG.dur, t));

function chartKey() { return `sosal666_chart_${curSong().id}_${DIFFS[G.diff].key}`; }
function loadCustomChart() {
  try {
    const raw = localStorage.getItem(chartKey());
    if (raw) { const j = JSON.parse(raw); if (j && Array.isArray(j.notes) && j.notes.length) return j; }
  } catch (e) {}
  return null;
}
function startEditor() {
  stopAllAudio();
  applyMeta();
  const custom = loadCustomChart();
  ED.data = custom ? JSON.parse(JSON.stringify(custom))
                   : JSON.parse(JSON.stringify(curData()[DIFFS[G.diff].key]));
  ED.time = 0; ED.playing = false; ED.side = "plr";
  ED.confirmReset = 0; ED.savedFlash = 0; ED.zoom = 0.22; ED.snapIdx = 2;
  G.state = "editor";
}
function saveEditor(flash) {
  try {
    localStorage.setItem(chartKey(), JSON.stringify(ED.data));
    if (flash !== false) ED.savedFlash = perf();
  } catch (e) {}
}
function edCounts() {
  let a = 0, b = 0;
  for (const n of ED.data.notes) (n.s === "plr" ? a++ : b++);
  return [a, b];
}
function edToggle(lane, side, t) {
  t = edSnap(t);
  if (t < 0 || t > SONG.dur) return false;
  t = Math.round(t);
  const arr = ED.data.notes;
  for (let i = 0; i < arr.length; i++) {
    const n = arr[i];
    if (n.t === t && n.d === lane && n.s === side) { arr.splice(i, 1); saveEditor(); return false; }
  }
  arr.push({ t, d: lane, s: side });
  arr.sort((x, y) => x.t - y.t || x.d - y.d);
  saveEditor();
  return true;
}
function syncTracksTo(ms) {
  for (const el of trackEls()) { try { el.currentTime = ms / 1000; } catch (e) {} }
}
function edPlayToggle() {
  if (!ED.playing) {
    syncTracksTo(ED.time);
    for (const el of trackEls()) { el.volume = 1; el.play().catch(() => {}); }
    ED.playing = true;
  } else {
    stopAllAudio(); ED.playing = false;
  }
}
function exitEditor() {
  stopAllAudio();
  saveEditor();
  ED.playing = false;
  G.state = "title";
}
function editorKey(e) {
  const code = e.code;
  if (code === "Escape") { exitEditor(); return; }
  if (code === "Space") { e.preventDefault(); edPlayToggle(); return; }
  if (code === "Tab") { e.preventDefault(); ED.side = ED.side === "plr" ? "opp" : "plr"; beep(360, 0.05, "square", 0.04); return; }
  if (code === "ArrowUp" || code === "ArrowDown") {
    ED.time = edClampT(ED.time + (code === "ArrowDown" ? 1 : -1) * edStep());
    if (ED.playing) syncTracksTo(ED.time);
    return;
  }
  if (code === "PageUp" || code === "PageDown") {
    ED.time = edClampT(ED.time + (code === "PageDown" ? 8 : -8) * edStep());
    if (ED.playing) syncTracksTo(ED.time);
    return;
  }
  if (code === "Home") { ED.time = 0; if (ED.playing) syncTracksTo(0); return; }
  if (code === "End") { ED.time = SONG.dur; if (ED.playing) syncTracksTo(ED.time); return; }
  if (code === "ArrowLeft" || code === "ArrowRight") {
    ED.snapIdx = (ED.snapIdx + (code === "ArrowRight" ? 1 : SNAPS.length - 1)) % SNAPS.length;
    beep(code === "ArrowRight" ? 420 : 300, 0.04, "square", 0.03);
    return;
  }
  if (code === "Minus" || code === "NumpadSubtract") { ED.zoom = Math.max(0.08, ED.zoom - 0.05); return; }
  if (code === "Equal" || code === "NumpadAdd") { ED.zoom = Math.min(0.5, ED.zoom + 0.05); return; }
  if (code === "Backspace" || code === "Delete") {
    const t = Math.round(edSnap(ED.time));
    ED.data.notes = ED.data.notes.filter(n => !(n.s === ED.side && Math.abs(n.t - t) < edStep() / 2));
    saveEditor(); beep(200, 0.06, "square", 0.04);
    return;
  }
  if (code === "F2") {
    e.preventDefault();
    if (ED.confirmReset > perf()) {
      try { localStorage.removeItem(chartKey()); } catch (err) {}
      ED.data = JSON.parse(JSON.stringify(curData()[DIFFS[G.diff].key]));
      ED.confirmReset = 0;
      beep(160, 0.25, "sawtooth", 0.06);
    } else {
      ED.confirmReset = perf() + 2500;
      beep(240, 0.08, "square", 0.05);
    }
    return;
  }
  const d = laneOf(code);
  if (d !== undefined) {
    e.preventDefault();
    const placed = edToggle(d, ED.side, ED.time);
    if (placed && !ED.playing) ED.time = edClampT(ED.time + edStep());
    beep(placed ? 700 : 220, 0.05, "square", 0.045);
  }
}

// мышь/колесо для редактора
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
}
addEventListener("mousemove", (e) => {
  const [x, y] = canvasPos(e); ED.mx = x; ED.my = y;
});
addEventListener("mousedown", (e) => {
  if (G.state !== "editor") return;
  const [gx, gy] = canvasPos(e); ED.mx = gx; ED.my = gy;
  const x0 = (W - 64 * 8) / 2;
  if (gy < 130 || gx < x0 || gx >= x0 + 64 * 8) return;
  const c = Math.floor((gx - x0) / 64);
  const lane = c % 4, side = c < 4 ? "opp" : "plr";
  ED.side = side;
  const t = edClampT(edSnap(ED.time + (gy - ED_CUR) / ED.zoom));
  const placed = edToggle(lane, side, t);
  beep(placed ? 700 : 220, 0.05, "square", 0.045);
});
addEventListener("wheel", (e) => {
  if (G.state !== "editor") return;
  e.preventDefault();
  ED.time = edClampT(ED.time + (e.deltaY > 0 ? 4 : -4) * edStep());
  if (ED.playing) syncTracksTo(ED.time);
}, { passive: false });

addEventListener("keydown", (e) => {
  if (e.repeat) return;
  const code = e.code;

  if (G.state === "binds") { bindsKey(e); return; }
  if (G.state === "editor") { editorKey(e); return; }
  if (G.state === "title") {
    if (code === "Enter" || code === "Space") { startCount(); }
    else if (code === "ArrowUp" || code === "KeyW") {
      G.song = (G.song + SONGS.length - 1) % SONGS.length; beep(300, 0.06, "square", 0.04);
    }
    else if (code === "ArrowDown" || code === "KeyS") {
      G.song = (G.song + 1) % SONGS.length; beep(300, 0.06, "square", 0.04);
    }
    else if (code === "ArrowLeft" || code === "KeyA") {
      G.diff = (G.diff + DIFFS.length - 1) % DIFFS.length; beep(360, 0.06, "square", 0.04);
    }
    else if (code === "ArrowRight" || code === "KeyD") {
      G.diff = (G.diff + 1) % DIFFS.length; beep(480, 0.06, "square", 0.04);
    }
    else if (code === "KeyM") {
      if (curSong().stems) { G.rev = !G.rev; beep(G.rev ? 500 : 340, 0.08, "square", 0.05); }
    }
    else if (code === "KeyC") { G.state = "binds"; G.bindSel = 0; G.bindSlot = 0; G.bindWait = -1; }
    else if (code === "KeyE") { startEditor(); }
    else if (code === "KeyV") {
      G.downScroll = !G.downScroll;
      try { localStorage.setItem("sosal666_down", G.downScroll ? "1" : "0"); } catch (err) {}
      beep(G.downScroll ? 300 : 500, 0.07, "square", 0.05);
    }
    else if (code === "KeyB") { G.bot = !G.bot; }
    return;
  }
  if (G.state === "over" || G.state === "win") {
    if (code === "KeyR") startCount();
    else if (code === "Escape") { stopAllAudio(); G.state = "title"; }
    else if (code === "KeyB") G.bot = !G.bot;
    return;
  }
  if (code === "Escape") { togglePause(); return; }
  if (code === "KeyB") { G.bot = !G.bot; popTxt(G.bot ? "БОТПЛЕЙ ВКЛ" : "БОТПЛЕЙ ВЫКЛ", "#ccc"); return; }
  if (code === "KeyR" && G.state === "pause") { startCount(); return; }
  if (G.state !== "play") return;

  const d = laneOf(code);
  if (d === undefined || G.bot) return;
  e.preventDefault();
  G.recGlowPlr[d] = perf() + 160;

  const t = now();
  let best = null, bestDt = 1e9;
  for (const n of notes) {
    if (n.s !== "plr" || n.d !== d || n.hit || n.missed) continue;
    const dt = t - n.t;
    if (Math.abs(dt) <= WIN.BAD && Math.abs(dt) < Math.abs(bestDt)) { best = n; bestDt = dt; }
  }
  if (best) {
    const j = judge(bestDt);
    if (j) { applyHit(best, j); return; }
  }
  G.ghost++;
});

addEventListener("keyup", (e) => {
  const d = laneOf(e.code);
  if (d !== undefined) G.recGlowPlr[d] = Math.min(G.recGlowPlr[d], perf() + 60);
});

// ---------- хелперы ----------
const isHell = () => DIFFS[G.diff].key === "hell";
const inRound = () => G.state === "play" || G.state === "count" || G.state === "pause";
const revMode = () => G.rev && curSong().stems;

// ---------- апдейт ----------
function update() {
  if (G.state === "editor") {
    if (ED.playing) {
      ED.time = Math.min(SONG.dur, masterEl().currentTime * 1000);
      if (masterEl().ended) { stopAllAudio(); ED.playing = false; ED.time = 0; }
    }
    return;
  }
  const t = now();

  if (G.state === "count") {
    if (t >= 0) realStart();
    return;
  }
  if (G.state !== "play") return;

  // ресинхронизация стемов к мастер-дорожке
  if (curSong().stems) {
    const m = masterEl().currentTime;
    for (const el of trackEls()) {
      if (el !== masterEl() && Math.abs(el.currentTime - m) > 0.08) {
        try { el.currentTime = m; } catch (e) {}
      }
    }
  }

  // вокал вернулся?
  if (G.voxMuteAt && t > G.voxMuteAt) {
    const vox = playerVoxEl();
    if (vox) vox.volume = 1;
    G.voxMuteAt = 0;
  }

  // бит/пульс (idle 666 шагает по ВОСЬМЫМ долям — в 2 раза живее)
  if (G.started) {
    const bi = Math.floor((t - SONG.t0) / G.beat);
    if (bi > G.beatIdx) { G.beatIdx = bi; G.camPulse = 1; }
    const fi = Math.floor((t - SONG.t0) / (G.beat / 2));
    if (fi > G.idleTick) { G.idleTick = fi; G.mFrame = (G.mFrame + 1) % 3; }
  }
  G.camPulse = Math.max(0, G.camPulse - 0.045);
  G.shake = Math.max(0, G.shake - 0.7);

  // ноты
  for (const n of notes) {
    if (n.s === "opp" && !n.hit && t >= n.t) {
      n.hit = true;
      G.recGlowOpp[n.d] = perf() + 200;
      G.mSingUntil = perf() + 260;
      G.camPulse = Math.min(1.2, G.camPulse + 0.25);
    }
    if (n.s === "plr") {
      if (!n.hit && !n.missed) {
        if (G.bot && t >= n.t) { applyHit(n, "SICK"); }
        else if (t - n.t > WIN.BAD + 10) applyMiss(n);
      }
    }
  }

  // низкое HP
  if (G.health <= 20) G.lowHpFlash = Math.sin(perf() / 120) * 0.5 + 0.5;
  else G.lowHpFlash = 0;

  // конец песни
  if (G.started && (masterEl().ended || t > SONG.dur + 1500) && G.state === "play") win();
}

// ---------- рисование ----------
function drawArrow(x, y, d, fill, stroke, scale, glow, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate([ -Math.PI/2, Math.PI, 0, Math.PI/2 ][d]);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha == null ? 1 : alpha;
  const s = NOTE_SIZE / 2;
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s, -2);
  ctx.lineTo(s * 0.38, -2);
  ctx.lineTo(s * 0.38, s * 0.9);
  ctx.lineTo(-s * 0.38, s * 0.9);
  ctx.lineTo(-s * 0.38, -2);
  ctx.lineTo(-s, -2);
  ctx.closePath();
  if (glow) { ctx.shadowColor = fill; ctx.shadowBlur = 22; }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 5;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

function drawImgC(im, cx, baseY, h, flip) {
  if (!im) return;
  const w = h * im.width / im.height;
  ctx.save();
  if (flip) { ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.drawImage(im, -w/2, baseY - h, w, h); }
  else ctx.drawImage(im, cx - w/2, baseY - h, w, h);
  ctx.restore();
}

function text(str, x, y, size, color, align, stroke, glow) {
  ctx.save();
  ctx.font = `900 ${size}px 'Arial Black', Impact, sans-serif`;
  ctx.textAlign = align || "center";
  ctx.textBaseline = "middle";
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; }
  if (stroke) { ctx.lineWidth = Math.max(3, size/9); ctx.strokeStyle = stroke; ctx.strokeText(str, x, y); }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
}

// ---------- сцены ----------
function drawBG() {
  if (IMG.bg) {
    const im = IMG.bg, k = Math.max(W / im.width, H / im.height);
    const w = im.width * k, h = im.height * k;
    ctx.drawImage(im, (W - w)/2, (H - h)/2, w, h);
  } else { ctx.fillStyle = "#08030a"; ctx.fillRect(0, 0, W, H); }
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W/2, H*0.65, 200, W/2, H*0.65, 900);
  const hellK = isHell() && inRound() ? 1.6 : 1;
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(120,0,0,${Math.min(0.75, (0.35 + G.camPulse * 0.15) * hellK)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // неоновые титры на стене (позиции зависят от режима)
  const fl = 0.75 + Math.sin(perf()/90) * 0.12 + G.camPulse * 0.3;
  const leftName  = revMode() ? "СОСАЛ" : "MISTER 666";
  const rightName = revMode() ? "MISTER 666" : "СОСАЛ";
  text(leftName, 225, 470, 46, `rgba(255,35,35,${0.50*fl})`, "center", null, 26);
  text(rightName, 945, 300, 46, `rgba(255,45,45,${0.50*fl})`, "center", null, 26);
}

// эффекты ада
function hellFx() {
  if (!isHell() || !inRound()) return;
  const p = perf();
  const a = 0.045 + Math.max(0, Math.sin(p / 170)) * 0.05 + G.camPulse * 0.10;
  ctx.fillStyle = `rgba(255,10,10,${Math.min(0.22, a)})`;
  ctx.fillRect(-60, -60, W + 120, H + 120);
  if (p % 3000 < 140) {
    text("6 6 6", W/2, H/2 - 80, 120, "rgba(255,0,0,0.10)", "center", null, 60);
  }
}

function drawChars() {
  const pulse = 1 + G.camPulse * 0.05;
  const p = perf();
  const rev = revMode();

  // ---- ЛЕВЫЙ (оппонент) ----
  ctx.save();
  ctx.translate(300, 0); ctx.scale(pulse, pulse); ctx.translate(-300, 0);
  if (rev) {
    // Сосал-оппонент
    const s = (p < G.mSingUntil && IMG.sUp) ? IMG.sUp : IMG.sIdle;
    drawImgC(s, 300, 650, 330 * pulse);
  } else {
    // Mister666-оппонент
    let m = [IMG.m1, IMG.m2, IMG.m3][G.mFrame];
    if (p < G.mSingUntil && IMG.mSing) m = IMG.mSing;
    drawImgC(m, 300, 660, 430 * pulse);
  }
  ctx.restore();

  // ---- ПРАВЫЙ (игрок) ----
  ctx.save();
  ctx.translate(985, 0); ctx.scale(pulse, pulse); ctx.translate(-985, 0);
  if (p < G.sMissUntil) ctx.filter = "grayscale(0.9) brightness(0.55)";
  if (rev) {
    let m = [IMG.m1, IMG.m2, IMG.m3][G.mFrame];
    if (p < G.sPoseUntil && IMG.mSing) m = IMG.mSing;
    drawImgC(m, 985, 660, 430 * pulse);
  } else {
    let s = IMG.sIdle;
    if (p < G.sPoseUntil) {
      if (G.sPose === "left" && IMG.sLeft) s = IMG.sLeft;
      if (G.sPose === "right" && IMG.sRight) s = IMG.sRight;
      if (G.sPose === "up" && IMG.sUp) s = IMG.sUp;
    }
    drawImgC(s, 985, 650, 330 * pulse);
  }
  ctx.restore();
  ctx.filter = "none";
}

function drawStrums() {
  const p = perf();
  const ry = recY();
  const wob = isHell() && inRound() ? 2.2 : 0;
  for (let d = 0; d < 4; d++) {
    const litO = p < G.recGlowOpp[d];
    const litP = p < G.recGlowPlr[d];
    const wo = Math.sin(p / 46 + d * 1.7) * wob;
    const wp = Math.cos(p / 52 + d * 2.1) * wob;
    drawArrow(OPP_X[d] + wo, ry + wp, d, litO ? COLORS[d] : "rgba(25,25,32,0.9)", litO ? "#fff" : "#7a7a86", 1, litO, 0.95);
    drawArrow(PLR_X[d] - wo, ry - wp, d, litP ? COLORS[d] : "rgba(25,25,32,0.9)", litP ? "#fff" : "#7a7a86", 1, litP, 0.95);
  }
}

function drawNotes() {
  const t = now();
  const ry = recY(), sgn = G.downScroll ? -1 : 1;
  for (const n of notes) {
    if (n.hit) continue;
    const y = ry + sgn * (n.t - t) * G.scroll;
    if (y < -60 || y > H + 70) continue;
    const x = n.s === "opp" ? OPP_X[n.d] : PLR_X[n.d];
    const a = n.missed ? 0.25 : 1;
    drawArrow(x, y, n.d, COLORS[n.d], "#0a0a0a", 1, true, a);
  }
}

function drawHUD() {
  // полоса здоровья
  const bw = 520, bx = (W - bw)/2, by = 668, bh = 22;
  ctx.save();
  roundRect(bx - 4, by - 4, bw + 8, bh + 8, 8);
  ctx.fillStyle = "#000"; ctx.fill();
  roundRect(bx, by, bw, bh, 6);
  ctx.fillStyle = "#5e0000"; ctx.fill();
  const pw = bw * (G.health / 100);
  roundRect(bx + (bw - pw), by, pw, bh, 6);
  ctx.fillStyle = "#ff2727"; ctx.fill();
  ctx.shadowColor = "#ff2020"; ctx.shadowBlur = G.lowHpFlash * 25;
  ctx.strokeStyle = "#1a0000"; ctx.lineWidth = 2;
  roundRect(bx, by, bw, bh, 6); ctx.stroke();
  ctx.restore();

  // иконки (левая — оппонент)
  const ix = bx + bw - pw;
  const leftIcon  = revMode() ? IMG.iSosal : IMG.i666;
  const rightIcon = revMode() ? IMG.i666 : IMG.iSosal;
  drawIcon(leftIcon,  Math.min(bx + bw - 30, ix - 30), by + bh/2, 62, G.health <= 10);
  drawIcon(rightIcon, Math.max(bx + 30, ix + 30), by + bh/2, 62, false);

  // счёт
  const acc = accuracy();
  text(`Счёт: ${G.score}  •  Промахи: ${G.misses}  •  Точность: ${acc}%  •  ${rating(acc)}`,
       W/2, 706, 18, "#eee", "center", "#000");

  // прогресс песни
  const t = Math.max(0, now());
  const frac = Math.min(1, t / SONG.dur);
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  roundRect(W/2 - 200, 8, 400, 10, 5); ctx.fill();
  ctx.fillStyle = isHell() ? "#ff5a00" : "#ff2a2a";
  if (frac > 0) { roundRect(W/2 - 200, 8, 400 * frac, 10, 5); ctx.fill(); }
  ctx.restore();
  const left = Math.max(0, SONG.dur - t);
  text(fmtTime(left), W/2, 32, 16, "#ccc", "center", "#000");

  // трек + сложность + режим
  text(curSong().title.replace(" ♦ НОВОЕ", ""), 20, 26, 15, "#ffb3b3", "left", "#000");
  const d = DIFFS[G.diff];
  text(d.name, W - 20, 26, 16, d.color, "right", "#000", isHell() ? 12 : 0);
  if (revMode()) text("ТЫ — MISTER 666", W - 20, 48, 13, "#ff8080", "right", "#000");
  if (G.customChart) text("★ КАСТОМНЫЙ ЧАРТ", W - 20, 68, 12, "#8fffd0", "right", "#000");
  if (G.voxMuteAt) text("вокал потерян!", PLR_X[1] + 35, 420, 18, "#ff6b6b", "center", "#000", 10);

  // комбо
  if (G.combo > 1) {
    text(G.combo + "", PLR_X[1] + 35, 360, 44, "#fff", "center", "#a00", G.combo >= 10 ? 20 : 0);
    if (G.combo >= 10) text("комбо", PLR_X[1] + 35, 392, 18, "#ffb3b3", "center", "#000");
  }

  if (G.bot) text("БОТПЛЕЙ", W/2, 150, 30, "rgba(255,255,255,0.55)", "center", "#000");
}

function drawIcon(im, cx, cy, size, blink) {
  if (!im) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size/2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  const k = size * 1.15;
  ctx.drawImage(im, cx - k/2, cy - k/2, k, k);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size/2, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = blink && (perf() % 400 < 200) ? "#ff0" : "#000";
  ctx.stroke();
  ctx.restore();
}

function drawPopups() {
  const p = perf();
  G.popups = G.popups.filter(pp => p - pp.t0 < 750);
  for (const pp of G.popups) {
    const k = (p - pp.t0) / 750;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    text(pp.txt, pp.x, pp.y - k * 60, 34 + (1 - k) * 6, pp.color, "center", "#000", 18);
    ctx.restore();
  }
}

function overlay(dim) {
  ctx.fillStyle = `rgba(0,0,0,${dim})`;
  ctx.fillRect(0, 0, W, H);
}

function drawTitle() {
  overlay(0.55);
  const fl = 0.8 + Math.sin(perf()/300) * 0.2;
  drawIcon(IMG.pSosal, W/2 - 210, 150, 120, false);
  drawIcon(IMG.i666,  W/2 + 210, 150, 120, false);
  text("VS", W/2, 150, 46, "#ff2222", "center", "#000", 30);
  text("СОСАЛ  против  MISTER 666", W/2, 255, 40, "#fff", "center", "#300", 14);

  // ---- выбор трека ----
  text("ВЫБЕРИ ТРЕК  ( ↑ ↓ )", W/2, 312, 16, "#999", "center", "#000");
  SONGS.forEach((s, i) => {
    const sel = i === G.song;
    const y = 348 + i * 38;
    const col = sel ? "#fff" : "rgba(170,170,170,0.6)";
    text(`${sel ? "▶ " : ""}${s.title}  [${s.durHint}]`, W/2, y, sel ? 24 : 20,
         sel ? (s.id === "golem" ? "#a9e9ff" : "#fff") : col, "center", "#000", sel ? 10 : 0);
  });
  text(curSong().desc, W/2, 348 + SONGS.length * 38 + 2, 15, "#8fa", "center", "#000");

  // ---- сложность ----
  const d = DIFFS[G.diff];
  const dy = 500;
  const customOn = !!loadCustomChart();
  text("◀  СЛОЖНОСТЬ  ▶", W/2, dy, 15, "#999", "center", "#000");
  const blink = 0.75 + Math.sin(perf()/200) * 0.25;
  text(`◀   ${d.name}${customOn ? " ★" : ""}   ▶`, W/2, dy + 34, 30,
       customOn ? "#8fffd0" : d.color, "center", "#000", (isHell() && !customOn ? 34 : 16) * blink);
  text(customOn ? "★ КАСТОМНЫЙ ЧАРТ (E — редактор)" : d.line, W/2, dy + 64, 14,
       customOn ? "#8fffd0" : "#bbb", "center", "#000");

  // ---- режим + скролл ----
  let infoY = dy + 92;
  if (curSong().stems) {
    const rc = G.rev ? "#ff8080" : "#8fa";
    text(`M — РЕЖИМ: ${G.rev ? "REVERSE — ты играешь за MISTER 666" : "СОСАЛ (классика)"}`,
         W/2, infoY, 16, rc, "center", "#000", G.rev ? 14 : 0);
    infoY += 23;
  }
  text(`V — СКРОЛЛ: ${G.downScroll ? "▼▼ DOWNSCROLL (ноты сверху вниз)" : "▲ обычный (ноты снизу вверх)"}`,
       W/2, infoY, 15, "#9fdcff", "center", "#000");
  infoY += 23;

  const best = getBest();
  if (best > 0) text(`РЕКОРД: ${best}`, W/2, infoY, 16, "#ffd23c", "center", "#000");

  text("НАЖМИ  ENTER", W/2, 656, 28, `rgba(255,255,255,${fl})`, "center", "#000", 12);
  text("↑↓ трек • ◀▶ сложн. • M режим • V скролл • C клавиши • E редактор • B ботплей • R реванш",
       W/2, 696, 14, "#999", "center", "#000");
}

// ---------- редактор: отрисовка ----------
function drawEditor() {
  ctx.fillStyle = "#07070d"; ctx.fillRect(-60, -60, W + 120, H + 120);
  const CUR = ED_CUR;
  const colW = 64, zoneW = colW * 4, x0 = (W - zoneW * 2) / 2;
  const px = ED.zoom;
  const yOf = (t) => CUR + (t - ED.time) * px;
  const step = edStep();

  // шапка
  text(`РЕДАКТОР ЧАРТА — ${curSong().title.replace(" ♦ НОВОЕ", "")} • ${DIFFS[G.diff].name}`,
       W/2, 20, 19, "#fff", "center", "#000");
  const [pc, oc] = edCounts();
  const customOn = !!loadCustomChart();
  text(`ноты: ты ${pc} • 666: ${oc}   |   сетка ${SNAPS[ED.snapIdx][0]}   |   зум ${ED.zoom.toFixed(2)}`,
       W/2, 46, 14, "#bbb", "center", "#000");
  if (perf() - ED.savedFlash < 1200) text("СОХРАНЕНО ✓", W - 24, 20, 14, "#7dff8a", "right", "#000");
  if (ED.confirmReset > perf())
    text("F2 ЕЩЁ РАЗ — ВЕРНУТЬ СТАНДАРТНЫЙ ЧАРТ!", W/2, 46, 15, "#ff5a5a", "center", "#000", 10);
  else if (customOn)
    text("★ кастомный чарт", W - 140, 46, 13, "#8fffd0", "center", "#000");

  // подсветка активной зоны
  ctx.save();
  ctx.fillStyle = ED.side === "opp" ? "rgba(255,80,80,0.10)" : "rgba(255,255,255,0.03)";
  ctx.fillRect(x0, 60, zoneW, H - 60);
  ctx.fillStyle = ED.side === "plr" ? "rgba(140,220,255,0.12)" : "rgba(255,255,255,0.03)";
  ctx.fillRect(x0 + zoneW, 60, zoneW, H - 60);
  ctx.restore();

  // горизонтальные линии долей
  const visTop = 70, visBot = H - 30;
  const tLine0 = Math.max(0, ED.time + (visTop - CUR) / px);
  const tLine1 = Math.min(SONG.dur, ED.time + (visBot - CUR) / px);
  const b0 = Math.floor(tLine0 / G.beat) * G.beat;
  for (let b = b0; b <= tLine1 + 0.01; b += G.beat / 2) {
    const y = yOf(b);
    if (y < visTop - 4 || y > visBot + 4) continue;
    const isBeat = Math.abs(b / G.beat - Math.round(b / G.beat)) < 1e-6;
    const meas = isBeat && Math.round(b / G.beat) % 4 === 0;
    ctx.strokeStyle = isBeat ? (meas ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.28)") : "rgba(255,255,255,0.09)";
    ctx.lineWidth = isBeat ? (meas ? 2.5 : 1.5) : 1;
    ctx.beginPath(); ctx.moveTo(x0 - 70, y); ctx.lineTo(x0 + zoneW * 2, y); ctx.stroke();
    if (isBeat) text(`т. ${Math.round(b / G.beat / 4) + 1}•${Math.round(b / G.beat) % 4 + 1}`, x0 - 76, y, 11, "#777", "right");
  }

  // вертикали + заголовки
  for (let c = 0; c <= 8; c++) {
    const cx = x0 + c * colW;
    ctx.strokeStyle = c === 4 ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.14)";
    ctx.lineWidth = c === 4 ? 3 : 1;
    ctx.beginPath(); ctx.moveTo(cx, 60); ctx.lineTo(cx, H); ctx.stroke();
  }
  text("MISTER 666", x0 + zoneW / 2, 74, 15, "#ff8080", "center");
  text("СОСАЛ (ты)", x0 + zoneW + zoneW / 2, 74, 15, "#9fdcff", "center");
  for (let c = 0; c < 8; c++) {
    drawArrow(x0 + c * colW + colW / 2, 104, c % 4, "rgba(20,20,28,0.95)", COLORS[c % 4], 0.5, false, 1);
  }

  // ноты
  for (const n of ED.data.notes) {
    if (n.t < tLine0 - step || n.t > tLine1 + step) continue;
    const cx = x0 + (n.s === "opp" ? n.d : 4 + n.d) * colW + colW / 2;
    drawArrow(cx, yOf(n.t), n.d, COLORS[n.d], "#000", 0.5, true, 0.95);
  }

  // подсветка клетки под мышкой
  if (ED.mx >= x0 && ED.mx < x0 + zoneW * 2 && ED.my > 130 && ED.my < H - 20) {
    const c = Math.floor((ED.mx - x0) / colW);
    const side = c < 4 ? "opp" : "plr";
    const t = edClampT(edSnap(ED.time + (ED.my - CUR) / px));
    ctx.save();
    ctx.strokeStyle = side === "plr" ? "#9fdcff" : "#ff8080";
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 + c * colW + 3, yOf(t) - 15, colW - 6, 30);
    ctx.restore();
    text(`${(t / 1000).toFixed(2)}с`, ED.mx, ED.my - 22, 11, "#aaa", "center");
  }

  // линия курсора
  ctx.save();
  ctx.strokeStyle = "#ff2626"; ctx.lineWidth = 3;
  ctx.shadowColor = "#ff2626"; ctx.shadowBlur = 12;
  ctx.beginPath(); ctx.moveTo(x0 - 70, CUR); ctx.lineTo(x0 + zoneW * 2, CUR); ctx.stroke();
  ctx.restore();
  text(`${(ED.time / 1000).toFixed(2)}с`, x0 - 76, CUR, 13, "#ff8080", "right");
  text(ED.side === "plr" ? "ставишь за СОСАЛА ◀ TAB" : "ставишь за 666 ◀ TAB",
       x0 + zoneW * 2 + 12, CUR, 13, ED.side === "plr" ? "#9fdcff" : "#ff8080", "left");

  // скроллбар прогресса
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.fillRect(W - 26, 130, 8, H - 170);
  ctx.fillStyle = "#ff2626";
  ctx.fillRect(W - 26, 130 + (H - 174) * (ED.time / SONG.dur), 8, 8);
  ctx.restore();

  text("клик или клавиши нот = нота • TAB сторона • SPACE играть/стоп • ↑↓±1 шаг • PgUp/PgDn±8 • ◀▶ сетка • -/= зум • BKSP стереть ряд • F2 стандарт • ESC выход (автосохранение)",
       W/2, H - 14, 12, "#999", "center");
}

function drawCount() {
  const t = now();
  overlay(0.35);
  const prog = t + leadMs() + 2400;
  const c = Math.floor(prog / 600);
  const map = ["3", "3", "2", "2", "1", "1", "ПОЕХАЛИ!", "ПОЕХАЛИ!"];
  const str = map[Math.max(0, Math.min(map.length - 1, c))];
  const kick = 1 + (1 - ((Math.max(0, prog) % 600) / 600)) * 0.25;
  ctx.save();
  ctx.translate(W/2, H/2);
  ctx.scale(kick, kick);
  text(str, 0, 0, str.length > 2 ? 78 : 130, "#ff2626", "center", "#000", 40);
  ctx.restore();
  text(curSong().title.replace(" ♦ НОВОЕ", ""), W/2, H/2 + 120, 26, "#fff", "center", "#000", 12);
  const d = DIFFS[G.diff];
  text(d.name + (revMode() ? "  •  ТЫ — 666" : ""), W/2, H/2 + 158, 22, d.color, "center", "#000", 10);
}

function drawBinds() {
  overlay(0.82);
  text("НАСТРОЙКА УПРАВЛЕНИЯ", W/2, 130, 40, "#fff", "center", "#000", 16);
  text("две клавиши на каждую стрелку-ноту", W/2, 172, 16, "#999", "center", "#000");
  const names = ["ВЛЕВО", "ВНИЗ", "ВВЕРХ", "ВПРАВО"];
  for (let i = 0; i < 4; i++) {
    const y = 250 + i * 78;
    const sel = i === G.bindSel;
    drawArrow(W/2 - 268, y, i, sel ? COLORS[i] : "rgba(25,25,32,0.9)", sel ? "#fff" : "#7a7a86", 0.72, sel, sel ? 1 : 0.9);
    text(names[i], W/2 - 218, y, 22, sel ? "#fff" : "#888", "left", "#000");
    for (let s = 0; s < 2; s++) {
      const x = W/2 + 40 + s * 200;
      const active = sel && G.bindSlot === s;
      const waiting = G.bindWait === i && active;
      ctx.save();
      roundRect(x, y - 26, 170, 52, 10);
      ctx.fillStyle = waiting ? "rgba(255,40,40,0.25)" : active ? "rgba(255,255,255,0.13)" : "rgba(0,0,0,0.5)";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = active ? COLORS[i] : "#3a3a44";
      if (active && !waiting) ctx.stroke();
      if (waiting && perf() % 600 < 320) ctx.stroke();
      ctx.restore();
      const bound = BINDS[i][s];
      const label = waiting ? "жми…" : bound ? keyName(bound) : "—";
      text(label, x + 85, y, waiting ? 20 : 22, waiting ? "#ff8080" : bound ? "#fff" : "#777", "center");
    }
  }
  text("↑↓ строка   •   ◀▶ слот   •   ENTER — назначить   •   DEL — очистить   •   R — сброс", W/2, 600, 17, "#bbb", "center", "#000");
  text("ESC зарезервирован под паузу • в меню всегда работают стрелки + WASD + ENTER", W/2, 632, 14, "#888", "center", "#000");
  text("ESC — сохранить и назад", W/2, 668, 18, "#9ff8ff", "center", "#000", 10);
}

function drawPause() {
  overlay(0.65);
  text("ПАУЗА", W/2, 260, 64, "#fff", "center", "#000", 20);
  text(curSong().title.replace(" ♦ НОВОЕ", ""), W/2, 320, 22, "#ffb3b3", "center", "#000");
  text(DIFFS[G.diff].name + (revMode() ? " • ТЫ — 666" : ""), W/2, 352, 20, DIFFS[G.diff].color, "center", "#000");
  text("ESC — продолжить   •   R — заново", W/2, 412, 24, "#ccc", "center", "#000");
}

function drawOver() {
  overlay(0.7);
  const fl = 0.7 + Math.sin(perf()/150) * 0.3;
  text("ТЕБЯ ЗАСОСАЛИ…", W/2, 240, 58, `rgba(255,30,30,${fl})`, "center", "#000", 30);
  text(isHell()
       ? "Ад Скелетограда не прощает ошибок. Mister 666 доволен."
       : "Mister 666 забирает твою душу в Скелетоград",
       W/2, 306, 22, "#ddd", "center", "#000");
  statLines(380);
  text("R — РЕВАНШ   •   ESC — меню", W/2, 616, 26, "#fff", "center", "#000", 16);
}

function drawWin() {
  overlay(0.65);
  let head, sub;
  if (G.misses === 0)      { head = "FULL COMBO!!"; sub = (revMode() ? "Mister 666" : "Сосал") + " разнёс оппонента без единого промаха"; }
  else if (G.health > 60)  { head = "ПОБЕДА!"; sub = "Скелетоград поёт в твою честь"; }
  else                     { head = "ВЫЖИЛ…"; sub = "Еле отбился. Реванш неизбежен"; }
  if (isHell() && G.misses === 0) { head = "АД ПРОЙДЕН НА FC!!"; sub = "666 склоняется. Легенда Скелетограда."; }
  text(head, W/2, 240, 60, "#ff2626", "center", "#000", 35);
  text(sub, W/2, 306, 22, "#eee", "center", "#000");
  text(DIFFS[G.diff].name + (revMode() ? "  •  REVERSE" : ""), W/2, 342, 20, DIFFS[G.diff].color, "center", "#000", 12);
  statLines(396);
  text("R — СЫГРАТЬ ЕЩЁ   •   ESC — меню", W/2, 616, 24, "#fff", "center", "#000", 14);
}

function statLines(y) {
  const acc = accuracy();
  const lines = [
    `Счёт: ${G.score}     Макс. комбо: ${G.maxCombo}`,
    `Брейнрот: ${G.cSick}   Хорошо: ${G.cGood}   Так себе: ${G.cBad}   Промахи: ${G.misses}`,
    `Точность: ${acc}%   —   Рейтинг: ${rating(acc)}`,
  ];
  if (G.newBest) lines.push("★ НОВЫЙ РЕКОРД! ★");
  lines.forEach((l, i) => {
    const last = i === lines.length - 1 && G.newBest;
    text(l, W/2, y + i * 42, last ? 30 : 26,
         last ? "#ffe600" : i === 2 ? "#ffd23c" : "#fff", "center", "#000", last ? 22 : 0);
  });
}

function accuracy() {
  const hits = G.cSick + G.cGood + G.cBad;
  const tot = hits + G.misses;
  if (!tot) return "100.0";
  const v = (G.cSick + G.cGood * 0.75 + G.cBad * 0.3) / tot * 100;
  return v.toFixed(1);
}
function rating(acc) {
  const a = parseFloat(acc);
  if (G.misses === 0 && a >= 99) return "SFC";
  if (G.misses === 0) return "FC";
  if (a >= 95) return "SSS";
  if (a >= 85) return "S";
  if (a >= 70) return "A";
  if (a >= 50) return "B";
  return "C";
}
function fmtTime(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s/60)}:${String(s%60).padStart(2, "0")}`;
}

// ---------- картинки ----------
const IMG = {};
const SRC = {
  bg:         "assets/bg.jpg",
  i666:       "assets/icon666.png",
  iSosal:     "assets/iconsosal.jpg",
  pSosal:     "assets/sosalpixel.png",
  m1:         "assets/666idle1.png",
  m2:         "assets/666idle2.png",
  m3:         "assets/666idle3.png",
  mSing:      "assets/666sing.png",
  sIdle:      "assets/sosalidle.png",
  sLeft:      "assets/sosalleft.png",
  sRight:     "assets/sosalright.png",
  sUp:        "assets/sosalup.png",
};

function loadAll() {
  const jobs = Object.entries(SRC).map(([k, src]) => new Promise((res) => {
    const im = new Image();
    im.onload = () => { IMG[k] = im; res(); };
    im.onerror = () => { console.warn("no img", src); res(); };
    im.src = src;
  }));
  // прогреваем аудио-элементы всех треков заранее
  for (const s of SONGS) for (const t of s.tracks) audioEl(t.src);
  return Promise.all(jobs);
}

// ---------- главный цикл ----------
function frame() {
  requestAnimationFrame(frame);
  update();

  ctx.clearRect(0, 0, W, H);
  ctx.save();

  const zoom = 1 + G.camPulse * 0.03 + (isHell() && G.state === "play" ? 0.008 : 0);
  const hellShake = isHell() && G.state === "play" ? 1.6 : 0;
  const sx = (G.shake || hellShake) ? (Math.random() - 0.5) * (G.shake + hellShake) : 0;
  const sy = (G.shake || hellShake) ? (Math.random() - 0.5) * (G.shake + hellShake) : 0;
  ctx.translate(W/2 + sx, H/2 + sy);
  ctx.scale(zoom, zoom);
  ctx.translate(-W/2, -H/2);

  if (G.state === "load") {
    ctx.fillStyle = "#000"; ctx.fillRect(-50, -50, W+100, H+100);
    text("ЗАГРУЗКА СКЕЛЕТОГРАДА…", W/2, H/2, 30, "#f33", "center", "#000", 20);
    ctx.restore();
    return;
  }

  if (G.state === "editor") { drawEditor(); ctx.restore(); return; }

  drawBG();
  drawChars();
  drawNotes();
  drawStrums();
  hellFx();
  drawHUD();
  drawPopups();

  if (G.state === "title") drawTitle();
  if (G.state === "binds") drawBinds();
  if (G.state === "count") drawCount();
  if (G.state === "pause") drawPause();
  if (G.state === "over") drawOver();
  if (G.state === "win") drawWin();

  ctx.restore();
}

// ---------- поехали ----------
loadAll().then(() => {
  G.state = "title";
});
requestAnimationFrame(frame);
})();
