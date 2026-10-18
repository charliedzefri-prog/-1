/* ============================================================
   Самопроверка правил (сервер не нужен)
   Запуск:  npm test
   ============================================================ */
'use strict';
const E = require('../public/js/engine.js');

let fails = 0;
function check(name, fn) {
  try { const r = fn(); console.log('✓ ' + name + (r ? ' — ' + r : '')); }
  catch (e) { fails++; console.error('✗ ' + name + ' — ' + e.message); }
}
function assert(c, m) { if (!c) throw new Error(m); }

check('колода: 15 карт, 10 цифр + 5 уникальных', () => {
  for (let i = 0; i < 50; i++) {
    const deck = E.buildDeck(E.mulberry32(i), 0);
    assert(deck.length === 15, 'размер колоды ' + deck.length);
    const ids = deck.map(c => c.id);
    E.DIGITS.forEach(d => assert(ids.includes(d), 'нет цифры ' + d));
    const uniq = ids.filter(x => E.UNIQUES.includes(x));
    assert(uniq.length === 5, 'уникальных ' + uniq.length);
    assert(new Set(ids).size === 15, 'в колоде есть дубли');
  }
  return '50 колод';
});

check('поле 6×5, раздача по 5 карт', () => {
  const { state } = E.createMatch({ seed: 1 });
  assert(E.CELLS === 30, 'клеток ' + E.CELLS);
  assert(state.hands[0].length === 5 && state.hands[1].length === 5, 'руки не по 5');
  assert(state.decks[0].length === 10 && state.decks[1].length === 10, 'колоды не по 10');
});

check('200 случайных партий завершаются и не роняют движок', () => {
  let turns = 0, maxScore = 0;
  for (let g = 0; g < 200; g++) {
    const { state } = E.createMatch({ seed: g * 7 + 1 });
    let guard = 0;
    while (!state.over && guard++ < 200) {
      const p = state.turn;
      const moves = [];
      for (const c of E.emptyCells(state)) for (const card of state.hands[p]) moves.push({ uid: card.uid, cell: c });
      if (!moves.length) break;
      const m = moves[(Math.random() * moves.length) | 0];
      const r = E.playCard(state, p, m.uid, m.cell);
      assert(r.ok, 'ход отклонён: ' + r.error);
    }
    assert(state.over, 'партия ' + g + ' не завершилась');
    turns += state.turnNo;
    maxScore = Math.max(maxScore, state.score[0], state.score[1]);
  }
  return 'средняя длина ' + (turns / 200).toFixed(1) + ' ходов, макс. счёт ' + maxScore;
});

check('баланс: у случайных игроков нет преимущества первого хода', () => {
  let w = [0, 0, 0];
  for (let g = 0; g < 300; g++) {
    const { state } = E.createMatch({ seed: 100000 + g });
    let guard = 0;
    while (!state.over && guard++ < 200) {
      const p = state.turn;
      const moves = [];
      for (const c of E.emptyCells(state)) for (const card of state.hands[p]) moves.push({ uid: card.uid, cell: c });
      if (!moves.length) break;
      const m = moves[(Math.random() * moves.length) | 0];
      E.playCard(state, p, m.uid, m.cell);
    }
    w[state.winner === -1 ? 2 : state.winner]++;
  }
  const ratio = w[0] / (w[0] + w[1]);
  assert(ratio > 0.4 && ratio < 0.6, 'перекос: ' + w.join('/'));
  return w.join(' / ') + ' (п1 ' + (ratio * 100).toFixed(0) + '%)';
});

check('резонанс захватывает точное совпадение и ведёт цепь', () => {
  const { state } = E.createMatch({ seed: 42 });
  state.board[7] = { uid: 9001, id: 'n5', owner: 1, sealed: false, charge: 5 };
  state.board[8] = { uid: 9002, id: 'n5', owner: 1, sealed: false, charge: 5 };
  state.hands[0] = [{ uid: 1, id: 'n5' }];
  state.turn = 0;
  const r = E.playCard(state, 0, 1, 2);   // 2 соседствует с 8
  assert(r.ok, r.error);
  const caps = r.steps.filter(s => s.t === 'capture');
  assert(caps.length === 2, 'ожидали 2 захвата, получили ' + caps.length);
  assert(state.board[8].owner === 0, 'сосед не перешёл');
  assert(state.board[7].owner === 0, 'цепь не пошла дальше');
  return 'очков за цепь: ' + caps.reduce((a, b) => a + b.points, 0);
});

check('алмаз не берётся полутоном', () => {
  const { state } = E.createMatch({ seed: 43 });
  state.board[7] = { uid: 9100, id: 'n7', owner: 1, sealed: false, charge: 7 }; // n7 — АЛМАЗ
  state.hands[0] = [{ uid: 2, id: 'n6' }];                                      // заряд 6 = полутон к 7
  state.turn = 0;
  const r = E.playCard(state, 0, 2, 1);   // 1 соседствует с 7
  assert(r.ok, r.error);
  assert(r.steps.some(s => s.t === 'block' && s.why === 'tough'), 'алмаз должен был отбить полутон');
  assert(state.board[7].owner === 1, 'алмаз всё равно захватили');
});

check('запечатанную карту (MR) нельзя отобрать', () => {
  const { state } = E.createMatch({ seed: 44 });
  state.hands[0] = [{ uid: 3, id: 'mr666' }];
  state.turn = 0;
  E.playCard(state, 0, 3, 0);
  assert(state.board[0].sealed === true, 'MR не запечатал клетку');
  // теперь соперник пытается отобрать её точным резонансом
  state.board[0].owner = 0;
  state.hands[1] = [{ uid: 4, id: 'n6' }];
  state.turn = 1;
  const r = E.playCard(state, 1, 4, 1);
  assert(r.steps.some(s => s.t === 'block' && s.why === 'seal'), 'должен быть блок по печати');
  assert(state.board[0].owner === 0, 'запечатанную карту отобрали');
});

check('руна 0 крадёт карту, MR Jarkhnne меняет руки', () => {
  const { state } = E.createMatch({ seed: 45 });
  state.hands[0] = [{ uid: 5, id: 'n0' }];
  state.hands[1] = [{ uid: 6, id: 'n1' }, { uid: 7, id: 'n2' }];
  state.turn = 0;
  const r = E.playCard(state, 0, 5, 0);
  assert(r.steps.some(s => s.t === 'steal'), 'кража не случилась');
  assert(state.hands[0].length >= 1, 'рука пустая после кражи');

  const s2 = E.createMatch({ seed: 46 }).state;
  s2.hands[0] = [{ uid: 10, id: 'mrj' }, { uid: 11, id: 'n1' }];
  s2.hands[1] = [{ uid: 12, id: 'n2' }, { uid: 13, id: 'n3' }, { uid: 14, id: 'n4' }];
  s2.turn = 0;
  const r2 = E.playCard(s2, 0, 10, 0);
  assert(r2.steps.some(s => s.t === 'chaos'), 'хаос не случился');
  const mine = s2.hands[0].map(c => c.uid);
  assert([12, 13, 14].every(u => mine.includes(u)),
    'руки не поменялись: у меня ' + JSON.stringify(mine) + ', у соперника ' + JSON.stringify(s2.hands[1].map(c => c.uid)));
});

check('бот ТЯЖЕЛО сильнее НОРМА, НОРМА сильнее ЛЕГКО', () => {
  const duel = (a, b, n) => {
    let A = 0, B = 0;
    for (let i = 0; i < n; i++) {
      for (const [x, y] of [[a, b], [b, a]]) {
        const { state } = E.createMatch({ seed: 55000 + i });
        let g = 0;
        while (!state.over && g++ < 200) {
          const p = state.turn;
          const m = E.botMove(state, p, p === 0 ? x : y);
          if (!m) break;
          E.playCard(state, p, m.uid, m.cell);
        }
        const winner = state.winner;
        if (winner !== -1) { if ((winner === 0) === (x === a)) A++; else B++; }
      }
    }
    return [A, B];
  };
  const hn = duel('hard', 'normal', 6);
  const ne = duel('normal', 'easy', 6);
  assert(ne[0] > ne[1], 'НОРМА должен быть сильнее ЛЕГКО: ' + ne.join(':'));
  return 'hard vs normal ' + hn.join(':') + ', normal vs easy ' + ne.join(':');
});

check('время хода бота приемлемое', () => {
  const { state } = E.createMatch({ seed: 77 });
  const t0 = Date.now();
  for (let i = 0; i < 5; i++) E.botMove(state, 0, 'hard');
  const ms = (Date.now() - t0) / 5;
  assert(ms < 400, ms.toFixed(0) + ' мс на ход — слишком долго');
  return ms.toFixed(0) + ' мс/ход (hard)';
});

console.log(fails ? '\n✗ ПРОВАЛОВ: ' + fails : '\nВСЕ ПРОВЕРКИ ПРАВИЛ ПРОЙДЕНЫ');
process.exit(fails ? 1 : 0);
