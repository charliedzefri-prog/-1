/* ============================================================
   UI — доска, карты, анимация шагов
   ============================================================ */
window.UI = (function () {
  const E = window.ECHO;
  const $ = s => document.querySelector(s);
  const wait = ms => new Promise(r => setTimeout(r, ms));

  let dom = {}, cw = 84, ch = 112, GAP = 7;
  let cellPos = [];
  let boxHandMe = null, boxHandOpp = null, posDeckMe = null, posDeckOpp = null;
  const cards = new Map();      // uid -> element
  let V = null;                 // текущее состояние (view)
  let O = {};                   // настройки отображения
  let selected = null;
  let oppHand = [];             // известные карты руки соперника [{uid,id}]

  /* ---------------------- инициализация ---------------------- */
  function init() {
    dom = {
      wrap: $('#game-wrap'), stage: $('#stage'), cells: $('#cells'),
      cards: $('#cards'), fx: $('#fx'), banner: $('#banner'),
      handMe: $('#hand-me'), handOpp: $('#hand-opp'),
      deckMe: $('#deck-me'), deckOpp: $('#deck-opp'),
      deckMeN: $('#deck-me-n'), deckOppN: $('#deck-opp-n'),
      pc0: $('#pc0'), pc1: $('#pc1'), score0: $('#score0'), score1: $('#score1'),
      bar0: $('#bar0'), bar1: $('#bar1'), ctrl0: $('#ctrl0'), ctrl1: $('#ctrl1'),
      name0: $('#name0'), name1: $('#name1'),
      turnNo: $('#turn-no'), turnWho: $('#turn-who'),
      log: $('#log'), hint: $('#hand-hint'), toast: $('#toast'),
      fly: $('#banner-fly'),
    };
    for (let i = 0; i < E.CELLS; i++) {
      const c = document.createElement('div');
      c.className = 'cell';
      c.dataset.i = i;
      c.addEventListener('click', () => onCell && onCell(i));
      c.addEventListener('mouseenter', () => { if (selected != null) hintZone(i); });
      dom.cells.appendChild(c);
    }
    window.addEventListener('resize', () => { layout(); render(); });
    layout();
    FX.init(dom.fx, dom.wrap);
  }

  let onCell = null;
  function setCellHandler(fn) { onCell = fn; }

  /* ---------------------- размеры ---------------------- */
  function relRect(el) {
    const r = el.getBoundingClientRect(), w = dom.wrap.getBoundingClientRect();
    return { x: r.left - w.left, y: r.top - w.top, w: r.width, h: r.height };
  }

  function layout() {
    // два прохода: размер карты влияет на высоту руки и наоборот
    for (let pass = 0; pass < 2; pass++) {
      const s = relRect(dom.stage);
      const byW = (s.w - 5 * GAP) / 6;
      const byH = (s.h - 4 * GAP) / 5 / 1.34;
      cw = Math.max(46, Math.min(98, Math.floor(Math.min(byW, byH))));
      ch = Math.round(cw * 1.34);
      document.documentElement.style.setProperty('--cw', cw + 'px');
      document.documentElement.style.setProperty('--ch', ch + 'px');
    }
    cellPos = [].map.call(dom.cells.children, c => { const p = relRect(c); return { x: p.x, y: p.y }; });
    boxHandMe = relRect(dom.handMe);
    boxHandOpp = relRect(dom.handOpp);
    posDeckMe = relRect(dom.deckMe);
    posDeckOpp = relRect(dom.deckOpp);
    FX.resize();
  }

  /* ---------------------- позиции ---------------------- */
  function handPos(which, i, n) {
    const box = which === 'me' ? boxHandMe : boxHandOpp;
    const sc = which === 'me' ? 1 : 0.72;
    const step = Math.min(cw * 0.94, (box.w - cw) / Math.max(n - 1, 1));
    const total = (n - 1) * step;
    const x = box.x + (box.w - total - cw) / 2 + i * step;
    const y = box.y + (box.h - ch) / 2;
    const rot = (i - (n - 1) / 2) * (which === 'me' ? 3.4 : 2.4);
    return { x, y, rot, scale: sc };
  }
  function deckPos(which) {
    const p = which === 'me' ? posDeckMe : posDeckOpp;
    return { x: p.x + (p.w - cw) / 2, y: p.y + (p.h - ch) / 2, rot: 0, scale: 0.8 };
  }
  function cellCenter(i) {
    const p = cellPos[i] || { x: 0, y: 0 };
    return { x: p.x + cw / 2, y: p.y + ch / 2 };
  }

  function setTf(el, p, anim) {
    if (!anim) el.style.transition = 'none';
    el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) rotate(${(p.rot || 0).toFixed(2)}deg) scale(${p.scale == null ? 1 : p.scale})`;
    if (!anim) { void el.offsetWidth; el.style.transition = ''; }
  }

  /* ---------------------- создание карты ---------------------- */
  function mkCard(id, faceUp) {
    const def = E.BY_ID[id];
    const elc = E.ELEMENTS[def.el].color;
    const el = document.createElement('div');
    el.className = 'card' + (faceUp ? '' : ' down');
    el.style.setProperty('--elc', elc);
    el.dataset.id = id;
    const r = def.rune ? E.RUNES[def.rune] : null;
    el.title = `${def.name} · заряд ${def.label === '?' ? 'дикий' : def.label}` + (r ? ` · ${r.name}: ${r.text}` : '');
    el.innerHTML =
      `<div class="inner">
         <div class="face">
           <div class="glow"></div>
           <img class="art" src="assets/cards/${def.art}" alt="" draggable="false">
           <div class="top">
             <div class="charge">${def.label}</div>
             <div class="el">${E.ELEMENTS[def.el].name}</div>
             ${r ? `<div class="rbadge" data-rune="${def.rune}">${r.icon}</div>` : ''}
           </div>
           <div class="bot"><div class="cname">${def.name}</div></div>
         </div>
         <div class="back"></div>
       </div>`;
    return el;
  }

  function elFor(uid, id, faceUp) {
    let el = cards.get(uid);
    if (!el) {
      el = mkCard(id, faceUp);
      el.dataset.uid = uid;
      cards.set(uid, el);
      dom.cards.appendChild(el);
    } else if (el.dataset.id !== id) {
      el.dataset.id = id;
    }
    return el;
  }

  function setOwner(el, owner, sealed) {
    el.classList.toggle('o0', owner === 0);
    el.classList.toggle('o1', owner === 1);
    el.classList.toggle('sealed', !!sealed);
    let ic = el.querySelector('.sealic');
    if (sealed && !ic) {
      ic = document.createElement('div');
      ic.className = 'sealic'; ic.textContent = '🔒';
      el.querySelector('.face').appendChild(ic);
    } else if (!sealed && ic) ic.remove();
  }

  function killCard(uid) {
    const el = cards.get(uid);
    if (!el) return;
    cards.delete(uid);
    el.style.transition = 'opacity .3s, transform .35s';
    el.style.opacity = '0';
    el.style.transform += ' scale(.7)';
    setTimeout(() => el.remove(), 380);
  }

  function reset() {
    cards.forEach(el => el.remove());
    cards.clear();
    dom.cards.innerHTML = '';
    dom.log.innerHTML = '';
    selected = null;
    oppHand = [];
    FX.clear();
  }

  /* руки соперника больше не известны (смена игрока в хот-сите) */
  function forgetHands() { oppHand = []; }

  /* ---------------------- отрисовка состояния ---------------------- */
  function render(view, opts) {
    if (view) V = view;
    if (opts) O = Object.assign(O, opts);
    if (!V) return;

    const alive = new Set();

    // карты на поле
    V.board.forEach((c, i) => {
      if (!c) return;
      const el = elFor(c.uid, c.id, true);
      alive.add(c.uid);
      setOwner(el, c.owner, c.sealed);
      el.classList.remove('inhand', 'selected', 'flying');
      setTf(el, { x: cellPos[i].x, y: cellPos[i].y, rot: 0, scale: 1 });
    });

    // моя рука
    const mySide = O.seat === 0 ? 'me' : 'me';
    V.hand.forEach((c, i) => {
      const el = elFor(c.uid, c.id, true);
      alive.add(c.uid);
      el.classList.add('inhand');
      el.classList.remove('o0', 'o1', 'sealed', 'flying');
      setTf(el, handPos('me', i, V.hand.length));
      if (O.interactive) {
        el.style.pointerEvents = 'auto';
        if (!el._bound) {
          el._bound = true;
          el.addEventListener('click', ev => { ev.stopPropagation(); pick(c.uid); });
        }
      } else el.style.pointerEvents = 'none';
      el.classList.toggle('dim', !O.interactive);
    });

    // рука соперника — рубашкой вверх (если настоящие карты известны — показываем их)
    const nOpp = V.oppHand || 0;
    while (oppHand.length > nOpp) oppHand.pop();
    for (let i = 0; i < nOpp; i++) {
      const known = oppHand[i];
      const uid = known ? known.uid : 'opp_' + i;
      const el = elFor(uid, known ? known.id : 'n0', false);
      alive.add(uid);
      el.classList.remove('inhand', 'o0', 'o1', 'sealed');
      el.style.pointerEvents = 'none';
      setTf(el, handPos('opp', i, nOpp));
    }

    // лишнее убрать
    for (const [uid, el] of Array.from(cards)) {
      if (!alive.has(uid) && !el.dataset.keep) killCard(uid);
    }

    // счёт и панели
    setScore(0, V.score[0], false);
    setScore(1, V.score[1], false);
    dom.ctrl0.textContent = V.control ? V.control[0] : countOwner(0);
    dom.ctrl1.textContent = V.control ? V.control[1] : countOwner(1);
    dom.deckMeN.textContent = V.decks[O.seat == null ? 0 : O.seat];
    dom.deckOppN.textContent = V.decks[O.seat == null ? 1 : 1 - O.seat];
    dom.turnNo.textContent = V.turnNo;
    dom.turnWho.textContent = (O.names && O.names[V.turn]) || '—';
    dom.pc0.classList.toggle('active', V.turn === 0 && !V.over);
    dom.pc1.classList.toggle('active', V.turn === 1 && !V.over);

    const total = Math.max(20, V.score[0] + V.score[1]);
    dom.bar0.style.width = (V.score[0] / total * 100) + '%';
    dom.bar1.style.width = (V.score[1] / total * 100) + '%';

    // клетки
    [].forEach.call(dom.cells.children, (c, i) => {
      c.classList.toggle('free', !V.board[i] && O.interactive && !V.over);
    });
    if (selected != null) applyZones();
    updateHint();
  }

  function updateHint() {
    if (!V) return;
    if (V.over) { dom.hint.classList.remove('show'); return; }
    if (selected != null) {
      dom.hint.textContent = 'теперь кликни по свободной клетке';
      dom.hint.classList.add('show');
    } else if (!O.interactive) {
      dom.hint.textContent = 'ходит соперник…';
      dom.hint.classList.add('show');
    } else if (G_turnMine()) {
      dom.hint.textContent = 'выбери карту → клетку';
      dom.hint.classList.add('show');
    } else dom.hint.classList.remove('show');
  }
  function G_turnMine() { return O.interactive && V && V.turn === O.seat; }

  function countOwner(p) {
    let n = 0;
    V.board.forEach(c => { if (c && c.owner === p) n++; });
    return n;
  }

  function setScore(p, v, bump) {
    const el = p === 0 ? dom.score0 : dom.score1;
    if (el.textContent !== String(v)) {
      el.textContent = v;
      if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    }
  }

  /* ---------------------- выбор карты ---------------------- */
  function pick(uid) {
    if (!O.interactive) { SFX.deny(); return; }
    selected = selected === uid ? null : uid;
    cards.forEach((el, u) => el.classList.toggle('selected', u === selected));
    SFX.select();
    updateHint();
    applyZones();
  }

  function getSelected() { return selected; }
  function clearSelection() {
    selected = null;
    cards.forEach(el => el.classList.remove('selected'));
    dom.hint.classList.remove('show');
    clearZones();
    updateHint();
  }

  function hintZone(i) { /* подсветка при наведении */ }

  function applyZones() {
    clearZones();
    if (selected == null || !V) return;
    [].forEach.call(dom.cells.children, c => {
      if (!V.board[+c.dataset.i]) c.classList.add('hint');
    });
  }
  function clearZones() {
    [].forEach.call(dom.cells.children, c => c.classList.remove('hint', 'zone'));
  }

  /* ---------------------- баннеры / тосты / лог ---------------------- */
  let bannerT = null;
  function banner(text, color) {
    dom.banner.textContent = text;
    dom.banner.style.color = color || '#fff';
    dom.banner.classList.remove('show'); void dom.banner.offsetWidth;
    dom.banner.classList.add('show');
  }
  function fly(text, color) {
    dom.fly.textContent = text;
    dom.fly.style.color = color || '#fff';
    dom.fly.classList.remove('show'); void dom.fly.offsetWidth;
    dom.fly.classList.add('show');
  }
  let toastT = null;
  function toast(text, bad) {
    dom.toast.textContent = text;
    dom.toast.classList.toggle('bad', !!bad);
    dom.toast.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => dom.toast.classList.remove('show'), 2200);
  }
  function log(text, p, pts) {
        const row = document.createElement('div');
    row.className = 'log-row' + (p == null ? '' : ' p' + p);
    row.innerHTML = `<i class="who"></i><span>${text}</span>${pts ? `<span class="pts">+${pts}</span>` : ''}`;
    dom.log.appendChild(row);
    while (dom.log.children.length > 40) dom.log.removeChild(dom.log.firstChild);
    dom.log.scrollTop = dom.log.scrollHeight;
  }

  function shake() {
    dom.wrap.classList.remove('shake'); void dom.wrap.offsetWidth;
    dom.wrap.classList.add('shake');
    setTimeout(() => dom.wrap.classList.remove('shake'), 500);
  }

  /* ---------------------- проигрывание шагов ---------------------- */
  async function animate(steps, ctx) {
    ctx = ctx || {};
    const seat = O.seat == null ? 0 : O.seat;
    const names = O.names || ['ИГРОК 1', 'ИГРОК 2'];

    // заранее считаем, сколько карт раздаётся — чтобы раскрывать веер в окончательные позиции
    const dealTotal = [0, 0];
    steps.forEach(s => { if (s.t === 'deal') dealTotal[s.p]++; });
    const dealt = [0, 0];

    for (let s = 0; s < steps.length; s++) {
      const st = steps[s];

      if (st.t === 'deal' || st.t === 'draw') {
        const mine = st.p === seat;
        const id = st.id, uid = st.uid;
        const el = elFor(uid, id, mine);
        el.classList.remove('o0', 'o1', 'sealed', 'inhand');
        if (!mine) { el.classList.add('down'); oppHand.push({ uid, id }); }
        setTf(el, deckPos(mine ? 'me' : 'opp'), false);
        await wait(18);
        if (st.t === 'deal') {
          const k = dealt[st.p]++;
          setTf(el, handPos(mine ? 'me' : 'opp', k, Math.max(dealTotal[st.p], k + 1)));
        } else {
          const n = mine ? (V.hand.length || 0) : (V.oppHand || 0);
          setTf(el, handPos(mine ? 'me' : 'opp', n, n + 1));
        }
        if (mine) el.classList.remove('down');
        SFX.draw();
        await wait(mine ? 85 : 55);
      }

      else if (st.t === 'play') {
        const mine = st.p === seat;
        if (!mine) oppHand = oppHand.filter(c => c.uid !== st.uid);
        const el = cards.get(st.uid);
        const tgt = { x: cellPos[st.cell].x, y: cellPos[st.cell].y, rot: 0, scale: 1 };
        if (el) {
          el.classList.add('flying');
          el.classList.remove('inhand');
          setTf(el, tgt);
          if (!mine) { el.classList.remove('down'); SFX.place(); }
          else SFX.place();
        } else {
          // карта соперника, которой ещё не было в DOM
          const n = mkCard(st.id, false);
          n.dataset.uid = st.uid;
          cards.set(st.uid, n);
          dom.cards.appendChild(n);
          setTf(n, handPos('opp', 0, Math.max(1, V.oppHand || 1)), false);
          await wait(30);
          n.classList.add('flying');
          setTf(n, tgt);
          n.classList.remove('down');
          SFX.place();
        }
        const c = cellCenter(st.cell);
        FX.ripple(c.x, c.y, { c: st.p === 0 ? FX.C.cyan : FX.C.mag, r1: cw * 0.9, life: 30, w: 3 });
        FX.burst(c.x, c.y, { c: FX.C.white, n: 10, speed: 2.2, r: 2.2, life: 26 });
        log(`<b>${names[st.p]}</b> ставит ${E.BY_ID[st.id].name}`, st.p);
        await wait(300);
        const el2 = cards.get(st.uid);
        if (el2) el2.classList.remove('flying');
      }

      else if (st.t === 'mimic') {
        const c = cellCenter(st.cell);
        FX.text(c.x, c.y, `КОПИРУЕТ ${st.n}`, { c: FX.C.violet, size: 15, life: 44 });
        SFX.rune();
        await wait(260);
      }

      else if (st.t === 'impulse') {
        const c = cellCenter(st.cell);
        const col = st.by === 0 ? FX.C.cyan : FX.C.mag;
        FX.ripple(c.x, c.y, { c: col, r0: cw * 0.3, r1: cw * (0.75 + st.link * 0.22), life: 26, w: 2.4, a: 0.7 });
        await wait(90);
      }

      else if (st.t === 'capture') {
        const a = cellCenter(st.from), b = cellCenter(st.cell);
        const col = st.kind === 'res' ? FX.C.cyan : (st.kind === 'storm' ? FX.C.green : FX.C.gold);
        FX.beam(a.x, a.y, b.x, b.y, { c: col, w: 3.5 + Math.min(st.link, 5), life: 18, a: 0.9 });
        const cur = V.board[st.cell];
        if (cur) {
          const e = cards.get(cur.uid);
          if (e) {
            setOwner(e, st.by, cur.sealed);
            const inner = e.querySelector('.inner');
            inner.classList.remove('spin'); void inner.offsetWidth; inner.classList.add('spin');
            e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop');
          }
        }
        FX.ring(b.x, b.y, { c: col, r0: cw * 0.2, r1: cw * 0.95, sides: st.kind === 'res' ? 6 : 3, life: 34, w: 2, spin: st.kind === 'res' ? 2.4 : -2 });
        FX.burst(b.x, b.y, { c: col, c2: FX.C.white, n: st.kind === 'res' ? 18 : 10, speed: 2.6, life: 34 });
        FX.text(b.x, b.y, `+${st.points}${st.link > 1 ? ' ×' + Math.min(st.link, 5) : ''}`, { c: col, size: 20 + Math.min(st.link, 5) * 2, life: 46 });
        if (st.kind === 'res') SFX.res(st.link); else SFX.half(st.link);
        log(`${E.BY_ID[cur ? cur.id : 'n0'].name} → <b>${names[st.by]}</b>`, st.by, st.points);
        await wait(st.kind === 'storm' ? 150 : 230);
      }

      else if (st.t === 'block') {
        const b = cellCenter(st.cell);
        FX.ring(b.x, b.y, { c: FX.C.violet, r0: cw * 0.25, r1: cw * 0.8, sides: 6, life: 26, w: 3, a: 0.9, spin: -3 });
        FX.text(b.x, b.y - 6, st.why === 'seal' ? '🔒' : '♦', { c: FX.C.violet, size: 20, life: 34 });
        SFX.block();
        await wait(110);
      }

      else if (st.t === 'rune') {
        const r = E.RUNES[st.rune];
        const c = cellCenter(st.cell);
        banner(r.name, '#ffcf4a');
        FX.ring(c.x, c.y, { c: FX.C.gold, r0: cw * 0.2, r1: cw * 1.5, sides: 8, life: 44, w: 2.5, spin: 1.4 });
        SFX.rune();
        log(`руна <b>${r.name}</b>`, st.by);
        await wait(340);
      }

      else if (st.t === 'steal') {
        oppHand = oppHand.filter(c => c.uid !== st.card);
        const el = elFor(st.card, st.id, true);
        el.classList.remove('down');
        setTf(el, handPos('me', V.hand.length, V.hand.length + 1));
        SFX.steal();
        fly('УКРАДЕНО!', '#ffcf4a');
        log(`<b>${names[st.by]}</b> крадёт карту`, st.by);
        await wait(320);
      }

      else if (st.t === 'chaos') {
        oppHand = [];
        SFX.chaos();
        fly('ХАОС — РУКИ ПОМЕНЯЛИСЬ', '#ff7a3d');
        const a = cellCenter(7), b = cellCenter(22);
        FX.ripple(a.x, a.y, { c: FX.C.mag, r1: 300, life: 46, w: 4 });
        FX.ripple(b.x, b.y, { c: FX.C.cyan, r1: 300, life: 46, w: 4 });
        shake();
        await wait(420);
      }

      else if (st.t === 'swap') {
        // в локальном снимке состояния тоже меняем клетки местами
        const tmp = V.board[st.a];
        V.board[st.a] = V.board[st.b];
        V.board[st.b] = tmp;
        const ea = V.board[st.a], eb = V.board[st.b];
        const A = ea && cards.get(ea.uid), B = eb && cards.get(eb.uid);
        const pa = cellCenter(st.a), pb = cellCenter(st.b);
        FX.beam(pa.x, pa.y, pb.x, pb.y, { c: FX.C.violet, w: 5, life: 22 });
        if (A) setTf(A, { x: cellPos[st.b].x, y: cellPos[st.b].y, rot: 0, scale: 1 });
        if (B) setTf(B, { x: cellPos[st.a].x, y: cellPos[st.a].y, rot: 0, scale: 1 });
        fly('ПАРАДОКС', '#4dff9e');
        await wait(360);
      }

      else if (st.t === 'seal') {
        st.cells.forEach(i => {
          const c = cellCenter(i);
          FX.ring(c.x, c.y, { c: FX.C.white, r0: cw * 0.2, r1: cw * 1.1, sides: 6, life: 40, w: 2, spin: 3 });
          FX.burst(c.x, c.y, { c: FX.C.violet, c2: FX.C.white, n: 12, speed: 1.8, life: 40 });
          const cc = V.board[i];
          if (cc) { const e = cards.get(cc.uid); if (e) setOwner(e, cc.owner, true); }
        });
        SFX.seal();
        fly('ЗАПЕЧАТАНО', '#dbf4ff');
        await wait(300);
      }

      else if (st.t === 'fizzle') {
        toast('руна не сработала');
        await wait(200);
      }

      else if (st.t === 'score') {
        setScore(st.p, st.total, true);
        SFX.score();
        await wait(60);
      }

      else if (st.t === 'combo') {
        banner(`КОМБО ×${st.n}  +${st.add}`, '#ff3ea5');
        shake();
        SFX.combo(st.n);
        log(`<b>цепь ${st.n}</b> — бонус +${st.add}`, st.p, st.add);
        await wait(520);
      }

      else if (st.t === 'board') {
        // просто обновляем счёт/контроль без перерисовки
        dom.ctrl0.textContent = st.control[0];
        dom.ctrl1.textContent = st.control[1];
      }

      else if (st.t === 'turn') {
        fly(`ХОД ${st.turnNo} — ${names[st.p]}`, st.p === 0 ? '#35e6ff' : '#ff5a7a');
        SFX.turn();
        await wait(120);
      }

      else if (st.t === 'pass') {
        toast(`${names[st.p]} пасует — карт больше нет`);
        await wait(300);
      }

      else if (st.t === 'bonus') {
        banner(`+${st.control[0]} : +${st.control[1]} ЗА КОНТРОЛЬ`, '#4dff9e');
        SFX.score();
        await wait(700);
      }

      else if (st.t === 'over') {
        await wait(200);
      }
    }
  }

  return {
    init, layout, render, reset, animate, setCellHandler, forgetHands,
    pick, getSelected, clearSelection, setOwner,
    banner, fly, toast, log, shake, cellCenter, handPos, deckPos,
    cardEl: uid => cards.get(uid),
    setNames(n) { O.names = n; },
    setInteractive(v) { O.interactive = v; if (V) render(); },
    setSeat(s) { O.seat = s; },
    setView(v) { V = v; },
    getView() { return V; },
    dom: () => dom,
    sizes: () => ({ cw, ch }),
  };
})();
