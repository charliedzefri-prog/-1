/* ============================================================
   Тест протокола: два клиента создают комнату и играют матч
   Запуск:  node test/protocol.js   (сервер должен быть поднят)
   ============================================================ */
'use strict';
const WebSocket = require('ws');
const URL = process.env.URL || 'ws://127.0.0.1:3000/ws';

function client(name) {
  const ws = new WebSocket(URL);
  const c = { ws, name, seat: null, view: null, msgs: [], over: null, room: null };
  ws.on('message', raw => {
    const m = JSON.parse(raw);
    c.msgs.push(m);
    if (m.t === 'room') c.room = m.room;
    if (m.t === 'start') { c.seat = m.seat; c.view = m.view; c.names = m.names; }
    if (m.t === 'steps') c.view = m.view;
    if (m.t === 'gameover') c.over = m;
  });
  c.send = o => ws.send(JSON.stringify(o));
  c.waitFor = (t, timeout = 6000) => new Promise((res, rej) => {
    const found = c.msgs.find(m => m.t === t);
    if (found) return res(found);
    const iv = setInterval(() => {
      const f = c.msgs.find(m => m.t === t);
      if (f) { clearInterval(iv); clearTimeout(to); res(f); }
    }, 25);
    const to = setTimeout(() => { clearInterval(iv); rej(new Error(name + ': ждали "' + t + '" — не дождались')); }, timeout);
  });
  c.open = new Promise(r => ws.on('open', r));
  return c;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const A = client('A'), B = client('B');
  await Promise.all([A.open, B.open]);
  await A.waitFor('welcome'); await B.waitFor('welcome');

  A.send({ t: 'create', mode: 'public', name: 'АЛИСА', session: 'sessA' });
  const room = await A.waitFor('room');
  const code = room.room.code;
  console.log('✓ комната создана:', code, '| режим', room.room.mode);

  B.send({ t: 'join', code, name: 'БОБ', session: 'sessB' });
  await B.waitFor('room');
  await sleep(120);
  const r2 = A.room;
  if (r2.players.length !== 2) throw new Error('в комнате должно быть 2 игрока, а их ' + r2.players.length);
  console.log('✓ оба игрока в лобби:', r2.players.map(p => p.name + '(seat ' + p.seat + ')').join(', '));

  A.send({ t: 'ready', v: true });
  B.send({ t: 'ready', v: true });
  await sleep(150);
  if (!A.room.players.every(p => p.ready)) throw new Error('ready не отметился');
  console.log('✓ оба нажали ГОТОВ');

  A.send({ t: 'start' });
  const st = await A.waitFor('start');
  await B.waitFor('start');
  console.log('✓ матч стартовал, seats:', A.seat, B.seat, '| имена:', A.names.join(' vs '));

  // играем случайными ходами
  let guard = 0;
  while (!A.over && !B.over && guard++ < 200) {
    const me = A.view.turn === A.seat ? A : B;
    if (!me.view || me.view.over) break;
    const empties = [];
    me.view.board.forEach((c, i) => { if (!c) empties.push(i); });
    if (!empties.length || !me.view.hand.length) break;
    const card = me.view.hand[(Math.random() * me.view.hand.length) | 0];
    const cell = empties[(Math.random() * empties.length) | 0];
    me.msgs.length = 0;
    me.send({ t: 'play', uid: card.uid, cell });
    try { await me.waitFor('steps', 4000); } catch (e) { throw new Error('нет ответа на ход: ' + e.message); }
    if (me.view.turn !== me.seat && !me.view.over) {
      // ход перешёл — ждём, что второй игрок тоже получил шаги
      await sleep(60);
    }
  }

  if (!A.over || !B.over) throw new Error('матч не завершился (шагов: ' + guard + ')');
  console.log('✓ матч завершён за', guard, 'обменов | счёт', A.over.score.join(':'), '| победитель seat', A.over.winner);

  // реванш → возврат в лобби
  A.send({ t: 'rematch' });
  await B.waitFor('lobby');
  console.log('✓ реванш возвращает обоих в лобби');

  // чат
  B.send({ t: 'chat', text: 'го ещё' });
  await A.waitFor('chat');
  console.log('✓ чат доставлен');

  const stats = await new Promise((res, rej) => {
    const http = require('http');
    http.get('http://127.0.0.1:3000/api/stats', r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
  console.log('✓ статистика сервера:', JSON.stringify(stats));

  A.ws.close(); B.ws.close();
  console.log('\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ');
  process.exit(0);
})().catch(e => { console.error('✗ ПРОВАЛ:', e.message); process.exit(1); });
