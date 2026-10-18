/* ============================================================
   APP — экраны, лобби, режимы игры
   ============================================================ */
(function () {
  'use strict';
  const E = window.ECHO;
  const $ = s => document.querySelector(s);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const G = {
    mode: null, seat: 0, state: null, view: null,
    busy: false, names: ['ИГРОК 1', 'ИГРОК 2'],
    room: null, myId: null, ready: false, session: null,
    lastView: null,
  };

  /* ---------------------- экраны ---------------------- */
  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    if (id === 'screen-game') {
      // пересчитываем геометрию сразу и ещё раз после анимации появления
      requestAnimationFrame(() => { UI.layout(); UI.render(); });
      setTimeout(() => { UI.layout(); UI.render(); }, 560);
    }
  }
  function overlay(id, on) { $(id).classList.toggle('show', on); }
  function setView(v) { G.view = v; UI.setView(v); }

  /* ---------------------- ник ---------------------- */
  const nickEl = $('#nick');
  try { nickEl.value = localStorage.getItem('echo_nick') || 'ИГРОК'; } catch (e) {}
  nickEl.addEventListener('change', () => {
    localStorage.setItem('echo_nick', nickEl.value.trim() || 'ИГРОК');
    if (G.room) Net.send({ t: 'ready', v: G.ready });
  });
  const nick = () => (nickEl.value.trim() || 'ИГРОК').toUpperCase().slice(0, 14);

  /* ---------------------- звук ---------------------- */
  const soundBtn = $('#btn-sound');
  function syncSound() { soundBtn.textContent = SFX.on ? '🔊' : '🔇'; }
  soundBtn.addEventListener('click', () => { SFX.toggle(); syncSound(); });
  syncSound();

  /* ---------------------- сложность бота ---------------------- */
  let botLevel = 'normal';
  try { botLevel = localStorage.getItem('echo_bot') || 'normal'; } catch (e) {}
  const lvlBtns = Array.from(document.querySelectorAll('#bot-level button'));
  lvlBtns.forEach(b => {
    b.classList.toggle('on', b.dataset.lv === botLevel);
    b.addEventListener('click', () => {
      botLevel = b.dataset.lv;
      try { localStorage.setItem('echo_bot', botLevel); } catch (e) {}
      lvlBtns.forEach(x => x.classList.toggle('on', x === b));
      SFX.wake(); SFX.click();
    });
  });

  /* ---------------------- правила ---------------------- */
  $('#btn-rules').addEventListener('click', () => { SFX.click(); overlay('#rules', true); });
  $('#btn-rules2').addEventListener('click', () => { SFX.click(); overlay('#rules', true); });
  $('#rules-close').addEventListener('click', () => { SFX.click(); overlay('#rules', false); });
  $('#rules').addEventListener('click', e => { if (e.target.id === 'rules') overlay('#rules', false); });

  /* ============================================================
     ЛОКАЛЬНАЯ ИГРА (горячий стул / бот)
     ============================================================ */
  async function startLocal(mode) {
    G.mode = mode;
    G.names = mode === 'bot' ? [nick(), 'БОТ 666'] : [nick(), 'ИГРОК 2'];
    G.local = E.createMatch({ names: G.names });
    G.state = G.local.state;
    G.seat = 0;
    G.busy = true;
    UI.reset();
    UI.setNames(G.names); UI.setSeat(0); UI.setInteractive(false);
    setView(E.view(G.state, 0));
    show('screen-game');
    UI.layout(); UI.render();
    UI.log('партия началась — 15 карт у каждого');
    await UI.animate(G.local.steps, {});
    G.busy = false;
    setView(E.view(G.state, 0));
    UI.render();
    afterLocalTurn();
  }

  function afterLocalTurn() {
    if (G.state.over) { showResult(G.state.winner, G.state.score, G.state.control, G.names); return; }
    if (G.mode === 'hotseat') {
      G.seat = G.state.turn;
      UI.setSeat(G.seat);
      UI.forgetHands();
      UI.setInteractive(false);
      setView(E.view(G.state, G.seat));
      UI.render();
      UI.clearSelection();
      $('#pass-sub').textContent = `${G.names[G.seat]}, закрой экран от соперника`;
      $('#pass-veil').classList.add('show');
    } else if (G.mode === 'bot' && G.state.turn === 1) {
      UI.setInteractive(false);
      setTimeout(botTurn, 620);
    } else {
      UI.setInteractive(true);
    }
  }

  $('#pass-ok').addEventListener('click', () => {
    SFX.click();
    $('#pass-veil').classList.remove('show');
    UI.setInteractive(true);
    UI.render();
  });

  async function botTurn() {
    if (!G.state || G.state.over || G.state.turn !== 1) return;
    G.busy = true;
    const t0 = Date.now();
    const mv = E.botMove(G.state, 1, botLevel);
    const think = Math.max(280, 620 - (Date.now() - t0));
    await wait(think);
    if (!mv) { G.busy = false; return; }
    const before = E.view(G.state, 0);
    const res = E.playCard(G.state, 1, mv.uid, mv.cell);
    if (!res.ok) { G.busy = false; return; }
    setView(before);
    await UI.animate(res.steps, {});
    G.busy = false;
    setView(E.view(G.state, 0));
    UI.render();
    afterLocalTurn();
  }

  /* ============================================================
     КЛИК ПО КЛЕТКЕ
     ============================================================ */
  UI.setCellHandler(async i => {
    SFX.wake();
    if (G.busy) return;
    const uid = UI.getSelected();
    if (uid == null) { UI.toast('сначала выбери карту в руке'); SFX.deny(); return; }
    if (G.view && G.view.board && G.view.board[i]) { UI.toast('клетка занята', true); SFX.deny(); return; }

    if (G.mode === 'online') {
      G.busy = true; UI.setInteractive(false); UI.clearSelection();
      Net.send({ t: 'play', uid, cell: i });
      return;
    }

    if (!G.state || G.state.turn !== G.seat) { UI.toast('сейчас не твой ход', true); SFX.deny(); return; }
    G.busy = true; UI.setInteractive(false); UI.clearSelection();
    const before = E.view(G.state, G.seat);
    const res = E.playCard(G.state, G.seat, uid, i);
    if (!res.ok) { UI.toast(res.error, true); SFX.deny(); G.busy = false; UI.setInteractive(true); return; }
    setView(before);
    await UI.animate(res.steps, {});
    G.busy = false;
    setView(E.view(G.state, G.seat));
    UI.render();
    afterLocalTurn();
  });

  /* ============================================================
     КЛАВИАТУРА
     ============================================================ */
  let cursor = 12; // индекс клетки под курсором (центр поля)
  addEventListener('keydown', e => {
    if ($('#rules').classList.contains('show')) { if (e.key === 'Escape') overlay('#rules', false); return; }
    if (!$('#screen-game').classList.contains('active')) return;
    if (G.busy || !G.view) return;

    if (/^[1-9]$/.test(e.key)) {
      const idx = +e.key - 1;
      const hand = (G.view && G.view.hand) || [];
      if (hand[idx]) UI.pick(hand[idx].uid);
      e.preventDefault(); return;
    }
    const C = E.COLS, R = E.ROWS, CE = E.CELLS;
    if (e.key === 'ArrowLeft') { cursor = Math.max(0, cursor - 1); markCursor(); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { cursor = Math.min(CE - 1, cursor + 1); markCursor(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { cursor = (cursor - C + CE) % CE; markCursor(); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { cursor = (cursor + C) % CE; markCursor(); e.preventDefault(); }
    else if (e.key === 'Enter') {
      if (UI.getSelected() != null && !(G.view.board && G.view.board[cursor])) {
        const cells = UI.dom().cells.children[cursor];
        if (cells) cells.click();
      }
      e.preventDefault();
    } else if (e.key === 'Escape') { UI.clearSelection(); }
  });

  function markCursor() {
    const cells = UI.dom().cells;
    [].forEach.call(cells.children, (c, i) => c.classList.toggle('zone', i === cursor));
  }

  /* ============================================================
     РЕЗУЛЬТАТ
     ============================================================ */
  function showResult(winner, score, control, names) {
    const mine = G.mode === 'online' ? G.seat : 0;
    const iWon = winner === mine;
    $('#result-title').textContent = winner === -1 ? 'НИЧЬЯ' : (iWon ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ');
    $('#result-name').textContent = winner === -1 ? 'равный счёт' : names[winner];
    $('#rs-name0').textContent = names[0];
    $('#rs-name1').textContent = names[1];
    $('#rs-0').textContent = score[0];
    $('#rs-1').textContent = score[1];
    $('#result-sub').textContent = `контроль поля ${control[0]} : ${control[1]}`;
    $('#res-lobby').style.display = G.mode === 'online' ? '' : 'none';
    overlay('#result', true);
    if (winner === -1) SFX.score();
    else if (iWon) { SFX.win(); FX.confetti({ y: 260, spread: 420, n: 180 }); }
    else SFX.lose();
  }

  $('#res-again').addEventListener('click', () => {
    SFX.click();
    overlay('#result', false);
    if (G.mode === 'online') {
      Net.send({ t: 'rematch' });
      show('screen-lobby');
    } else startLocal(G.mode);
  });
  $('#res-menu').addEventListener('click', () => {
    SFX.click(); overlay('#result', false);
    if (G.mode === 'online') Net.send({ t: 'leave' });
    UI.reset(); show('screen-menu');
  });
  $('#res-lobby').addEventListener('click', () => {
    SFX.click(); overlay('#result', false);
    if (G.mode === 'online') { Net.send({ t: 'rematch' }); show('screen-lobby'); }
  });

  /* ============================================================
     ОНЛАЙН
     ============================================================ */
  function mySession() {
    if (G.session) return G.session;
    try {
      G.session = localStorage.getItem('echo_session');
      if (!G.session) { G.session = 's' + Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('echo_session', G.session); }
    } catch (e) { G.session = 's' + Math.random().toString(36).slice(2); }
    return G.session;
  }

  Net.on('status', s => {
    const dot = $('#net-dot'), tx = $('#net-text');
    dot.className = 'dot' + (s === 'online' ? ' on' : (s === 'offline' ? ' off' : ''));
    tx.textContent = s === 'online' ? 'сервер на связи' : (s === 'offline' ? 'нет связи — играем локально' : 'подключение…');
  });

  Net.on('welcome', m => {
    G.myId = m.you;
    updateStats(m.stats);
    Net.send({ t: 'hello', name: nick(), session: mySession() });
  });
  Net.on('pong', m => updateStats(m.stats));

  function updateStats(s) {
    if (!s) return;
    $('#stat-players').textContent = s.players || 0;
    $('#stat-rooms').textContent = s.rooms || 0;
  }

  Net.on('room', m => { G.room = m.room; renderLobby(); });
  Net.on('lobby', m => {
    overlay('#result', false);
    G.busy = false;
    if (m && m.room) G.room = m.room;
    show('screen-lobby'); renderLobby();
  });
  Net.on('rejoined', m => {
    G.room = m.room;
    if (G.room.state === 'playing') show('screen-game'); else show('screen-lobby');
    renderLobby();
    UI.toast('ты вернулся в игру');
  });

  Net.on('err', m => { UI.toast(m.text || 'ошибка', true); SFX.deny(); G.busy = false; UI.setInteractive(true); });
  Net.on('nojoin', () => UI.toast('комната не найдена', true));
  Net.on('left', () => { show('screen-menu'); G.room = null; });

  Net.on('sys', m => chatSys(m.text));
  Net.on('chat', m => chatMsg(m.from, m.text, m.seat));

  Net.on('start', m => {
    G.mode = 'online';
    G.seat = m.seat;
    G.names = m.names || ['ИГРОК 1', 'ИГРОК 2'];
    G.busy = true;
    UI.reset();
    UI.setNames(G.names);
    UI.setSeat(Math.max(m.seat, 0));
    UI.setInteractive(false);
    setView(m.view);
    overlay('#result', false);
    show('screen-game');
    UI.layout();
    UI.render();
    UI.log(m.seat < 0 ? 'ты смотришь матч' : 'партия началась — 15 карт у каждого');
    UI.animate(m.steps || [], {}).then(() => {
      G.busy = false;
      setView(m.view);
      UI.render();
      UI.setInteractive(m.seat >= 0 && m.view.turn === m.seat && !m.view.over);
    });
  });

  Net.on('steps', m => {
    const prev = G.view;
    G.lastView = m.view;
    setView(prev || m.view);
    UI.animate(m.steps, {}).then(() => {
      G.view = m.view;
      setView(m.view);
      UI.render();
      G.busy = false;
      UI.setInteractive(G.seat >= 0 && m.view.turn === G.seat && !m.view.over);
    });
  });

  Net.on('gameover', m => {
    G.busy = false;
    UI.setInteractive(false);
    setTimeout(() => showResult(m.winner, m.score, m.control, m.names), 700);
  });

  /* ---------------------- отрисовка лобби ---------------------- */
  function renderLobby() {
    const room = G.room;
    if (!room) return;
    $('#room-code').textContent = room.code;
    $('#public-toggle').checked = room.mode === 'public';
    const me = room.players.find(p => p.id === G.myId);
    const seatsEl = $('#seats');
    seatsEl.innerHTML = '';
    for (const s of [0, 1]) {
      const p = room.players.find(x => x.seat === s);
      const d = document.createElement('div');
      d.className = 'seat s' + s + (p ? ' filled' : '') + (p && p.ready ? ' ready' : '');
      d.innerHTML = p
        ? `<div class="seat-ava">${s === 0 ? '💀' : '👹'}</div>
           <div class="seat-info">
             <div class="seat-name">${esc(p.name)}${p.id === G.myId ? ' <small style="color:#35e6ff">← ты</small>' : ''}</div>
             <div class="seat-sub">${p.connected ? 'В СЕТИ' : 'ОТКЛЮЧЁН'} · ${s === 0 ? 'ХОДИТ ПЕРВЫМ' : 'ХОДИТ ВТОРЫМ'}</div>
           </div>
           <div class="seat-badge ${p.ready ? 'on' : ''}">${p.ready ? 'ГОТОВ' : 'ЖДЁМ'}</div>`
        : `<div class="seat-empty-dash">СВОБОДНО · ЖДЁМ ИГРОКА</div>`;
      seatsEl.appendChild(d);
    }
    const isHost = room.host === G.myId;
    const full = room.players.filter(p => p.seat >= 0).length >= 2;
    const both = full && room.players.filter(p => p.seat >= 0).every(p => p.ready);
    $('#btn-start').disabled = !isHost || !full;
    $('#btn-ready').textContent = me && me.ready ? 'НЕ ГОТОВ' : 'Я ГОТОВ';
    $('#btn-ready').disabled = !me || me.seat < 0;
    $('#lobby-hint').textContent = !full ? 'Ждём второго игрока — скинь ему код комнаты'
      : (isHost ? (both ? 'Все готовы — жми «НАЧАТЬ ИГРУ»' : 'Ждём готовности соперника') : 'Ждём, пока хост начнёт игру');
    $('#public-toggle').disabled = !isHost;
  }

  function chatMsg(from, text, seat) {
    const c = $('#chat');
    const d = document.createElement('div');
    d.className = 'chat-msg';
    d.innerHTML = `<b style="color:${seat === 1 ? '#ff5a7a' : '#35e6ff'}">${esc(from)}:</b> ${esc(text)}`;
    c.appendChild(d); c.scrollTop = c.scrollHeight;
  }
  function chatSys(text) {
    const c = $('#chat');
    const d = document.createElement('div');
    d.className = 'chat-msg sys';
    d.textContent = text;
    c.appendChild(d); c.scrollTop = c.scrollHeight;
  }

  const PHRASES = ['го!', 'удачи 💀', 'эхо будет громким', 'не подглядывай', 'ещё раз?', 'красивый ход', '666'];
  PHRASES.forEach(p => {
    const b = document.createElement('button');
    b.textContent = p;
    b.addEventListener('click', () => { Net.send({ t: 'chat', text: p }); });
    $('#quick-phrases').appendChild(b);
  });

  $('#chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('#chat-input');
    const t = inp.value.trim();
    if (!t) return;
    Net.send({ t: 'chat', text: t });
    inp.value = '';
  });

  /* ---------------------- кнопки лобби ---------------------- */
  $('#btn-ready').addEventListener('click', () => {
    SFX.click();
    const me = G.room && G.room.players.find(p => p.id === G.myId);
    G.ready = !(me && me.ready);
    Net.send({ t: 'ready', v: G.ready });
  });
  $('#btn-start').addEventListener('click', () => { SFX.click(); Net.send({ t: 'start' }); });
  $('#btn-leave').addEventListener('click', () => { SFX.click(); Net.send({ t: 'leave' }); });
  $('#lobby-back').addEventListener('click', () => { SFX.click(); Net.send({ t: 'leave' }); });

  $('#code-box').addEventListener('click', () => {
    const code = G.room ? G.room.code : '';
    if (!code) return;
    const box = $('#code-box');
    box.classList.add('copied');
    setTimeout(() => box.classList.remove('copied'), 460);
    try {
      navigator.clipboard.writeText(location.origin + '/?room=' + code);
      UI.toast('ссылка-приглашение скопирована');
    } catch (e) { UI.toast('код комнаты: ' + code); }
    SFX.click();
  });

  $('#public-toggle').addEventListener('change', e => {
    Net.send({ t: 'public', v: e.target.checked });
    UI.toast(e.target.checked ? 'комната публичная — попадёт быстрый поиск' : 'комната приватная');
  });

  $('#btn-quit').addEventListener('click', () => {
    SFX.click();
    if (G.mode === 'online') { Net.send({ t: 'leave' }); show('screen-lobby'); }
    else { UI.reset(); show('screen-menu'); }
  });

  /* ============================================================
     МЕНЮ
     ============================================================ */
  function online(fn) {
    SFX.wake(); SFX.click();
    if (!Net.alive) { UI.toast('сервер недоступен — попробуй локальные режимы', true); return; }
    fn();
  }

  $('#btn-quick').addEventListener('click', () => online(() => {
    UI.toast('ищем соперника…');
    Net.send({ t: 'quick', name: nick(), session: mySession() });
  }));

  $('#btn-create').addEventListener('click', () => online(() => {
    Net.send({ t: 'create', mode: 'private', name: nick(), session: mySession() });
    show('screen-lobby');
  }));

  $('#btn-join').addEventListener('click', () => online(() => {
    const code = (prompt('КОД КОМНАТЫ (5 символов)') || '').toUpperCase().trim();
    if (!code) return;
    Net.send({ t: 'join', code, name: nick(), session: mySession() });
    show('screen-lobby');
  }));

  $('#btn-hotseat').addEventListener('click', () => { SFX.wake(); SFX.click(); startLocal('hotseat'); });
  $('#btn-bot').addEventListener('click', () => { SFX.wake(); SFX.click(); startLocal('bot'); });

  /* ============================================================
     СТАРТ
     ============================================================ */
  function boot() {
    UI.init();
    BG.init($('#bgfx'));
    mySession();
    Net.connect();

    // авто-вход по ссылке ?room=XXXXX
    const m = /[?&]room=([A-Z0-9]{4,8})/i.exec(location.search);
    if (m) {
      const code = m[1].toUpperCase();
      const tryJoin = () => {
        if (!Net.alive) { setTimeout(tryJoin, 400); return; }
        Net.send({ t: 'join', code, name: nick(), session: mySession() });
        show('screen-lobby');
        $('#chat').innerHTML = '';
      };
      tryJoin();
    }

    // первый клик будит аудио
    addEventListener('pointerdown', () => SFX.wake(), { once: true });
  }

  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot);
  else boot();
})();
