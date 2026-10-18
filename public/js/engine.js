/* ============================================================
   ЭХО СКЕЛЕТОГРАДА — движок правил
   Один файл работает и в Node (require) и в браузере (<script>),
   поэтому сервер всегда авторитетен, а клиент просто проигрывает
   присланную им цепочку событий.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ECHO = factory();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  /* ---------- геометрия поля ---------- */
  const COLS = 6, ROWS = 5, CELLS = COLS * ROWS;
  const HAND_SIZE = 5;      // размер руки
  const UNIQUE_PICK = 5;    // сколько уникальных карт в колоде
  const MAX_MULT = 5;       // потолок множителя цепи

  /* ---------- стихии (визуал + одно маленькое правило) ---------- */
  const ELEMENTS = {
    bone:    { name: 'КОСТЬ',   color: '#a06bff' },
    neon:    { name: 'НЕОН',    color: '#35e6ff' },
    diamond: { name: 'АЛМАЗ',   color: '#dbf4ff', tough: true }, // алмаз не берётся полутоном
    ether:   { name: 'ЭФИР',    color: '#4dff9e' },
    plasma:  { name: 'ПЛАЗМА',  color: '#ff4fd8' },
    gold:    { name: 'ЗОЛОТО',  color: '#ffcf4a' },
    chaos:   { name: 'ХАОС',    color: '#ff7a3d' },
  };

  /* ---------- карты ---------- */
  const C = (id, art, label, name, charge, el, rune) =>
    ({ id, art, label, name, charge, el, rune: rune || null });

  const CARDS = [
    C('n0', '0.png',  '0',  'ЧЕРЕП',              0,  'bone',    'steal'),
    C('n1', '1.png',  '1',  'ЕДИНИЦА',            1,  'neon',    null),
    C('n2', '2.png',  '2',  'ДВОЙКА',             2,  'diamond', null),
    C('n3', '3.png',  '3',  'ЭМОДЗИ-ШТОРМ',       3,  'ether',   'storm'),
    C('n4', '4.png',  '4',  'ЧЕТВЁРКА',           4,  'plasma',  null),
    C('n5', '5.png',  '5',  'ПЯТЁРКА',            5,  'bone',    null),
    C('n6', '6.png',  '6',  'ШЕСТЁРКА',           6,  'neon',    null),
    C('n7', '7.png',  '7',  'СЕМЁРКА',            7,  'diamond', null),
    C('n8', '8.png',  '8',  'ПАРАДОКС',           8,  'ether',   'paradox'),
    C('n9', '9.png',  '9',  'ДЕВЯТКА',            9,  'plasma',  null),

    C('mr111', 'mr111.png', '1',  'MR 111',        1, 'gold', 'seal'),
    C('mr222', 'mr222.png', '2',  'MR 222',        2, 'gold', 'seal'),
    C('mr333', 'mr333.png', '3',  'MR 333',        3, 'gold', 'seal'),
    C('mr444', 'mr444.png', '4',  'MR 444',        4, 'gold', 'seal'),
    C('mr555', 'mr555.png', '5',  'MR 555',        5, 'gold', 'seal'),
    C('mr666', 'mr666.png', '6',  'MR 666',        6, 'gold', 'seal'),
    C('mr777', 'mr777.png', '7',  'MR 777',        7, 'gold', 'seal'),
    C('mr999', 'mr999.png', '9',  'MR 999',        9, 'gold', 'seal'),

    C('mrj',   'mr-jarkhnne.png', '?',  'MR JARKHNNE',   -1, 'chaos', 'chaos'), // дикий заряд
    C('golem', 'golem.png',       '10', 'АЛМАЗНЫЙ ГОЛЕМ', 10, 'diamond', 'crystal'),
  ];

  const BY_ID = {};
  CARDS.forEach(c => (BY_ID[c.id] = c));

  const RUNES = {
    steal:   { name: 'КРАЖА',        icon: '💀', text: 'Укради случайную карту из руки соперника.' },
    storm:   { name: 'ЭМОДЗИ-ШТОРМ', icon: '🌪', text: 'Захвати все соседние карты с зарядом 2, 3 или 4 (+1 за штуку).' },
    paradox: { name: 'ПАРАДОКС',     icon: '⚛', text: 'Поменяй карту с зеркальной клеткой поля — эхо ударит заново.' },
    seal:    { name: 'РУНА МАСТЕРА', icon: '🔒', text: 'Клетка запечатана: эту карту нельзя отобрать.' },
    chaos:   { name: 'ХАОС',         icon: '🎭', text: 'Поменяйтесь руками с соперником.' },
    crystal: { name: 'КРИСТАЛЛ',     icon: '♦',  text: 'Эта карта и всё, что она захватила, запечатаны навсегда.' },
  };

  const DIGITS = ['n0','n1','n2','n3','n4','n5','n6','n7','n8','n9'];
  const UNIQUES = ['mr111','mr222','mr333','mr444','mr555','mr666','mr777','mr999','mrj','golem'];

  /* ---------- случайность (детерминированная от сида) ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* ---------- сборка колоды ---------- */
  function buildDeck(rng, player) {
    const pool = shuffle(UNIQUES.slice(), rng).slice(0, UNIQUE_PICK);
    const ids = DIGITS.concat(pool);
    const deck = ids.map((id, i) => ({ uid: player * 1000 + i, id }));
    return shuffle(deck, rng);
  }

  /* ---------- создание матча ---------- */
  function createMatch(opts) {
    opts = opts || {};
    const seed = (opts.seed != null ? opts.seed : (Math.random() * 1e9)) | 0;
    const rng = mulberry32(seed);
    const st = {
      seed,
      board: new Array(CELLS).fill(null),
      hands: [[], []],
      decks: [buildDeck(rng, 0), buildDeck(rng, 1)],
      score: [0, 0],
      control: [0, 0],
      turn: 0,
      turnNo: 1,
      passes: 0,
      over: false,
      winner: null,        // 0 | 1 | -1 (ничья)
      startedAt: Date.now(),
      rngState: 0,
      names: opts.names || ['ИГРОК 1', 'ИГРОК 2'],
    };
    st._rng = rng;
    // раздача
    const steps = [];
    for (let i = 0; i < HAND_SIZE; i++) {
      for (let p = 0; p < 2; p++) {
        const c = st.decks[p].pop();
        if (c) { st.hands[p].push(c); steps.push({ t: 'deal', p, uid: c.uid, id: c.id }); }
      }
    }
    steps.push({ t: 'turn', p: 0, turnNo: 1 });
    return { state: st, steps };
  }

  /* ---------- помощники ---------- */
  const rc = i => [Math.floor(i / COLS), i % COLS];
  function neighbours(i) {
    const [r, c] = rc(i), out = [];
    if (r > 0) out.push(i - COLS);
    if (r < ROWS - 1) out.push(i + COLS);
    if (c > 0) out.push(i - 1);
    if (c < COLS - 1) out.push(i + 1);
    return out;
  }
  function neighbours8(i) {
    const [r, c] = rc(i), out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
      out.push(nr * COLS + nc);
    }
    return out;
  }
  const emptyCells = st => {
    const a = [];
    for (let i = 0; i < CELLS; i++) if (!st.board[i]) a.push(i);
    return a;
  };
  const mirror = i => CELLS - 1 - i;

  function drawUp(st, p, steps) {
    while (st.hands[p].length < HAND_SIZE && st.decks[p].length) {
      const c = st.decks[p].pop();
      st.hands[p].push(c);
      steps.push({ t: 'draw', p, uid: c.uid, id: c.id });
    }
  }

  /* ---------- ЭХО: цепная реакция ---------- */
  function runEcho(st, startCell, player, steps, captured) {
    const queue = [{ cell: startCell, n: st.board[startCell].charge, link: 1 }];
    const visited = new Set([startCell]);
    let guard = 0;

    while (queue.length && guard++ < 400) {
      const { cell, n, link } = queue.shift();
      steps.push({ t: 'impulse', cell, n, link, by: player });

      for (const nb of neighbours(cell)) {
        const c = st.board[nb];
        if (!c || visited.has(nb)) continue;
        const def = BY_ID[c.id];

        if (c.sealed) { steps.push({ t: 'block', cell: nb, from: cell, why: 'seal' }); continue; }

        const wild = def.charge < 0;                 // MR Jarkhnne подстраивается под любой импульс
        const diff = wild ? 0 : Math.abs(def.charge - n);

        if (diff === 0) {
          if (c.owner === player) { visited.add(nb); continue; }
          const pts = 2 * Math.min(link, MAX_MULT);
          c.owner = player;
          visited.add(nb); captured.push(nb);
          steps.push({ t: 'capture', cell: nb, from: cell, by: player, points: pts, link, kind: 'res' });
          queue.push({ cell: nb, n: wild ? n : def.charge, link: link + 1 });
        } else if (diff === 1) {
          if (def.el === 'diamond') { steps.push({ t: 'block', cell: nb, from: cell, why: 'tough' }); continue; }
          if (c.owner === player) { visited.add(nb); continue; }
          const pts = 1 * Math.min(link, MAX_MULT);
          c.owner = player;
          visited.add(nb); captured.push(nb);
          steps.push({ t: 'capture', cell: nb, from: cell, by: player, points: pts, link, kind: 'half' });
          // полутон цепь не продолжает
        }
      }
    }
    return visited;
  }

  /* ---------- эффекты рун ---------- */
  function applyRune(st, player, cellIdx, def, steps, captured) {
    const r = def.rune;
    if (!r) return;
    const opp = 1 - player;
    steps.push({ t: 'rune', rune: r, cell: cellIdx, by: player, id: def.id });

    if (r === 'steal') {
      if (st.hands[opp].length) {
        const k = Math.floor(st._rng() * st.hands[opp].length);
        const card = st.hands[opp].splice(k, 1)[0];
        st.hands[player].push(card);
        steps.push({ t: 'steal', card: card.uid, id: card.id, by: player, from: opp });
      } else if (st.decks[player].length) {
        const c = st.decks[player].pop();
        st.hands[player].push(c);
        steps.push({ t: 'draw', p: player, uid: c.uid, id: c.id });
      }
    }

    else if (r === 'storm') {
      for (const nb of neighbours8(cellIdx)) {
        const c = st.board[nb];
        if (!c || c.sealed || c.owner === player) continue;
        if (captured.indexOf(nb) >= 0) continue;
        const ch = BY_ID[c.id].charge;
        if (ch === 2 || ch === 3 || ch === 4) {
          c.owner = player; captured.push(nb);
          steps.push({ t: 'capture', cell: nb, from: cellIdx, by: player, points: 1, link: 1, kind: 'storm' });
        }
      }
    }

    else if (r === 'paradox') {
      const m = mirror(cellIdx);
      if (m !== cellIdx && st.board[m] && !st.board[m].sealed && !st.board[cellIdx].sealed) {
        const a = st.board[cellIdx], b = st.board[m];
        st.board[cellIdx] = b; st.board[m] = a;
        steps.push({ t: 'swap', a: cellIdx, b: m });
        // эхо бьёт заново с новой позиции
        const visited = new Set([m].concat(captured));
        runEchoFrom(st, m, player, steps, captured, visited);
      } else {
        steps.push({ t: 'fizzle', rune: r, cell: cellIdx });
      }
    }

    else if (r === 'chaos') {
      const a = st.hands[player], b = st.hands[opp];
      st.hands[player] = b; st.hands[opp] = a;
      steps.push({ t: 'chaos', by: player });
    }

    else if (r === 'seal') {
      st.board[cellIdx].sealed = true;
      steps.push({ t: 'seal', cells: [cellIdx], by: player });
    }

    else if (r === 'crystal') {
      const cells = [cellIdx].concat(captured.slice());
      cells.forEach(i => { if (st.board[i]) st.board[i].sealed = true; });
      steps.push({ t: 'seal', cells, by: player });
    }
  }

  function runEchoFrom(st, cell, player, steps, captured, visited) {
    const queue = [{ cell, n: st.board[cell].charge, link: 1 }];
    visited.add(cell);
    let guard = 0;
    while (queue.length && guard++ < 400) {
      const { cell: cur, n, link } = queue.shift();
      steps.push({ t: 'impulse', cell: cur, n, link, by: player, again: true });
      for (const nb of neighbours(cur)) {
        const c = st.board[nb];
        if (!c || visited.has(nb)) continue;
        const def = BY_ID[c.id];
        if (c.sealed) { steps.push({ t: 'block', cell: nb, from: cur, why: 'seal' }); continue; }
        const wild = def.charge < 0;
        const diff = wild ? 0 : Math.abs(def.charge - n);
        if (diff === 0) {
          if (c.owner === player) { visited.add(nb); continue; }
          const pts = 2 * Math.min(link, MAX_MULT);
          c.owner = player; visited.add(nb); captured.push(nb);
          steps.push({ t: 'capture', cell: nb, from: cur, by: player, points: pts, link, kind: 'res' });
          queue.push({ cell: nb, n: wild ? n : def.charge, link: link + 1 });
        } else if (diff === 1) {
          if (def.el === 'diamond') { steps.push({ t: 'block', cell: nb, from: cur, why: 'tough' }); continue; }
          if (c.owner === player) { visited.add(nb); continue; }
          const pts = 1 * Math.min(link, MAX_MULT);
          c.owner = player; visited.add(nb); captured.push(nb);
          steps.push({ t: 'capture', cell: nb, from: cur, by: player, points: pts, link, kind: 'half' });
        }
      }
    }
  }

  /* ---------- подсчёт контроля ---------- */
  function recount(st) {
    st.control = [0, 0];
    for (const c of st.board) if (c) st.control[c.owner]++;
  }

  function finish(st, steps) {
    recount(st);
    st.over = true;
    st.score[0] += st.control[0];
    st.score[1] += st.control[1];
    steps.push({ t: 'bonus', control: st.control.slice() });
    st.winner = st.score[0] === st.score[1] ? -1 : (st.score[0] > st.score[1] ? 0 : 1);
    steps.push({ t: 'over', winner: st.winner, score: st.score.slice() });
  }

  function endTurn(st, steps) {
    recount(st);
    if (!emptyCells(st).length) { finish(st, steps); return; }
    const opp = 1 - st.turn;
    const oppCan = st.hands[opp].length > 0 || st.decks[opp].length > 0;
    const meCan = st.hands[st.turn].length > 0 || st.decks[st.turn].length > 0;
    if (!oppCan && !meCan) { finish(st, steps); return; }

    st.turn = opp;
    st.turnNo++;
    steps.push({ t: 'turn', p: st.turn, turnNo: st.turnNo });
    drawUp(st, st.turn, steps);

    // если ходить нечем — пас
    if (!st.hands[st.turn].length) {
      st.passes++;
      steps.push({ t: 'pass', p: st.turn });
      if (st.passes >= 2) { finish(st, steps); return; }
      endTurn(st, steps);
    } else {
      st.passes = 0;
    }
  }

  /* ---------- СЫГРАТЬ КАРТУ ---------- */
  function playCard(st, player, uid, cellIdx) {
    if (st.over) return { ok: false, error: 'Игра уже закончена' };
    if (st.turn !== player) return { ok: false, error: 'Сейчас не твой ход' };
    if (!(cellIdx >= 0 && cellIdx < CELLS)) return { ok: false, error: 'Нет такой клетки' };
    if (st.board[cellIdx]) return { ok: false, error: 'Клетка занята' };
    const hi = st.hands[player].findIndex(c => c.uid === uid);
    if (hi < 0) return { ok: false, error: 'Нет такой карты в руке' };

    const card = st.hands[player].splice(hi, 1)[0];
    const def = BY_ID[card.id];
    const steps = [];

    st.board[cellIdx] = {
      uid: card.uid, id: card.id, owner: player,
      sealed: false, charge: def.charge,
    };
    steps.push({ t: 'play', p: player, uid: card.uid, id: card.id, cell: cellIdx });

    // Мастера рун запечатывают клетку сразу, до эха
    if (def.rune === 'seal') st.board[cellIdx].sealed = true;
    // Голем из алмаза — тоже бронирован с рождения
    if (def.id === 'golem') st.board[cellIdx].sealed = true;

    // Шут (Jarkhnne) излучает самый частый заряд поля
    if (def.charge < 0) {
      const counts = {};
      let best = 5, bestN = 0;
      for (const c of st.board) {
        if (!c) continue;
        const ch = BY_ID[c.id].charge;
        if (ch < 0) continue;
        counts[ch] = (counts[ch] || 0) + 1;
        if (counts[ch] > bestN || (counts[ch] === bestN && ch < best)) { bestN = counts[ch]; best = ch; }
      }
      st.board[cellIdx].charge = best;
      steps.push({ t: 'mimic', cell: cellIdx, n: best });
    }

    const captured = [];
    runEcho(st, cellIdx, player, steps, captured);
    applyRune(st, player, cellIdx, def, steps, captured);

    // очки за захваты
    let gained = 0;
    for (const s of steps) if (s.t === 'capture' && s.by === player) gained += s.points;
    if (gained) {
      st.score[player] += gained;
      steps.push({ t: 'score', p: player, add: gained, total: st.score[player] });
    }
    // бонус за длинную цепь
    const chain = steps.filter(s => s.t === 'capture').length;
    if (chain >= 4) {
      st.score[player] += 5;
      steps.push({ t: 'combo', p: player, n: chain, add: 5, total: st.score[player] });
    }

    recount(st);
    steps.push({ t: 'board', control: st.control.slice(), score: st.score.slice() });
    endTurn(st, steps);

    return { ok: true, steps };
  }

  /* ---------- публичное состояние для игрока ---------- */
  function view(st, seat) {
    const opp = 1 - seat;
    return {
      board: st.board.map(c => (c ? { uid: c.uid, id: c.id, owner: c.owner, sealed: !!c.sealed, charge: c.charge } : null)),
      hand: st.hands[seat].map(c => ({ uid: c.uid, id: c.id })),
      oppHand: st.hands[opp].length,
      decks: [st.decks[0].length, st.decks[1].length],
      score: st.score.slice(),
      control: st.control.slice(),
      turn: st.turn,
      turnNo: st.turnNo,
      over: st.over,
      winner: st.winner,
    };
  }

  /* ---------- бот ---------- */
  function cloneState(st) {
    const c = Object.assign({}, st);
    c.board = st.board.map(x => (x ? Object.assign({}, x) : null));
    c.hands = [st.hands[0].map(x => ({ uid: x.uid, id: x.id })), st.hands[1].map(x => ({ uid: x.uid, id: x.id }))];
    c.decks = [st.decks[0].map(x => ({ uid: x.uid, id: x.id })), st.decks[1].map(x => ({ uid: x.uid, id: x.id }))];
    c.score = st.score.slice();
    c.control = st.control.slice();
    c._rng = mulberry32((Math.random() * 1e9) | 0);
    return c;
  }

  const CENTER = (() => {
    const w = [];
    for (let i = 0; i < CELLS; i++) {
      const [r, c] = rc(i);
      const dr = Math.abs(r - (ROWS - 1) / 2), dc = Math.abs(c - (COLS - 1) / 2);
      w.push(1.6 - (dr / ROWS + dc / COLS) * 1.6);
    }
    return w;
  })();

  function evalMove(st, player, uid, cellIdx, cfg) {
    const sim = cloneState(st);
    const res = playCard(sim, player, uid, cellIdx);
    if (!res.ok) return -1e9;
    const opp = 1 - player;
    let v = (sim.score[player] - st.score[player]) - (sim.score[opp] - st.score[opp]) * 1.15;
    v += (sim.control[player] - sim.control[opp]) * 0.55;
    v += CENTER[cellIdx] * 0.6;

    const def = BY_ID[st.hands[player].find(c => c.uid === uid).id];
    if (def.rune === 'seal' || def.rune === 'crystal') v += 1.2;
    if (def.rune === 'chaos' && st.hands[opp].length > st.hands[player].length) v += 2.0;
    if (def.charge < 0) v += 0.5;
    // запечатанную карту потом не отобрать — она ценнее в центре поля
    if (def.rune === 'seal') v += 0.4;

    // «угроза»: сколько вражеских карт станет моими соседями (их можно забрать следующим ходом)
    if (cfg.threat) {
      let t = 0;
      for (const n of neighbours(cellIdx)) {
        const c = sim.board[n];
        if (c && c.owner === opp && !c.sealed) t++;
      }
      v += t * cfg.threat;
    }

    // насколько мой ход подставляется под ответ соперника
    if (cfg.reply && !sim.over && sim.hands[opp].length) {
      let worst = 0;
      const cells = (cfg.reply === 2 ? [cellIdx].concat(neighbours8(cellIdx)) : neighbours(cellIdx))
        .filter(i => !sim.board[i]);
      for (const nc of cells) {
        for (const oc of sim.hands[opp]) {
          const s2 = cloneState(sim);
          const r2 = playCard(s2, opp, oc.uid, nc);
          if (!r2.ok) continue;
          const d = (s2.score[opp] - sim.score[opp]) - (s2.score[player] - sim.score[player]);
          if (d > worst) worst = d;
        }
      }
      v -= worst * cfg.replyW;
    }

    // глубокий режим: настоящий просчёт на 2 полухода —
    // ищем лучший ответ соперника тем же самым эвристическим взглядом
    if (cfg.deep && !sim.over && sim.hands[opp].length) {
      let worst = -Infinity;
      const flat = { threat: 0.3, reply: 0 };
      for (const nc of emptyCells(sim)) {
        for (const oc of sim.hands[opp]) {
          const e = evalMove(sim, opp, oc.uid, nc, flat);
          if (e > worst) worst = e;
        }
      }
      if (worst > -Infinity) v -= worst * 0.6;
    }
    return v;
  }

  const BOT_CFG = {
    easy:   { noise: 4.2,  reply: 0, replyW: 0,    threat: 0,    chaos: 0.35, deep: false },
    normal: { noise: 0.65, reply: 1, replyW: 0.45, threat: 0.15, chaos: 0.04, deep: false },
    hard:   { noise: 0.22, reply: 2, replyW: 0.6,  threat: 0.3,  chaos: 0,    deep: true },
  };

  function botMove(st, player, level) {
    const lv = BOT_CFG[level] ? level : 'normal';
    const cfg = BOT_CFG[lv];
    const moves = [];
    for (const cell of emptyCells(st)) {
      for (const card of st.hands[player]) moves.push({ cell, uid: card.uid });
    }
    if (!moves.length) return null;

    // иногда лёгкий бот просто ошибается — так с ним интереснее
    if (cfg.chaos && st._rng() < cfg.chaos) return moves[Math.floor(st._rng() * moves.length)];

    let best = null, bestV = -Infinity;
    for (const m of moves) {
      const v = evalMove(st, player, m.uid, m.cell, cfg) + st._rng() * cfg.noise;
      if (v > bestV) { bestV = v; best = m; }
    }
    return best;
  }

  return {
    COLS, ROWS, CELLS, HAND_SIZE, UNIQUE_PICK, MAX_MULT,
    ELEMENTS, CARDS, BY_ID, RUNES, DIGITS, UNIQUES,
    createMatch, playCard, view, botMove, buildDeck, mulberry32, shuffle,
    neighbours, neighbours8, emptyCells, mirror, rc, recount, cloneState,
  };
});
