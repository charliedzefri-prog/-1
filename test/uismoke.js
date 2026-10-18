/* ============================================================
   Дымовой тест интерфейса (jsdom):
   жмём «ПРОТИВ БОТА», разыгрываем партию кликами, ловим ошибки.
   Запуск: node test/uismoke.js
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
const errors = [];

function mockCtx() {
  const noop = () => {};
  return new Proxy({
    setTransform: noop, clearRect: noop, fillRect: noop, beginPath: noop, arc: noop,
    fill: noop, stroke: noop, save: noop, restore: noop, translate: noop, rotate: noop,
    moveTo: noop, lineTo: noop, closePath: noop, strokeText: noop, fillText: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    measureText: () => ({ width: 10 }),
  }, { get: (t, k) => (k in t ? t[k] : undefined), set: () => true });
}

const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push('jsdomError: ' + (e.message || e)));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

const dom = new JSDOM(html, {
  url: 'http://127.0.0.1:3000/',
  runScripts: 'dangerously',
  resources: 'usable',
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(window) {
    window.HTMLCanvasElement.prototype.getContext = mockCtx;
    window.HTMLMediaElement.prototype.play = () => Promise.resolve();
    window.onerror = (msg, src, l, c, err) => errors.push('window.onerror: ' + msg + ' @' + l + ':' + c);
    window.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + (e.reason && e.reason.message || e.reason)));
  },
});

const win = dom.window;
const doc = win.document;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = s => doc.querySelector(s);
const $$ = s => Array.from(doc.querySelectorAll(s));

function click(el) {
  if (!el) throw new Error('нет элемента для клика');
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
}
function assert(cond, msg) { if (!cond) throw new Error(msg); console.log('✓ ' + msg); }

(async () => {
  // ждём загрузки скриптов
  for (let i = 0; i < 100 && !win.ECHO; i++) await sleep(50);
  assert(!!win.ECHO, 'движок загрузился');
  assert(!!win.UI && !!win.Net && !!win.SFX && !!win.FX, 'все модули на месте');
  await sleep(300);

  // ---- запуск игры против бота
  click($('#btn-bot'));
  await sleep(1500);
  assert($('#screen-game').classList.contains('active'), 'экран игры открыт');
  const hand = $$('#cards .card.inhand');
  assert(hand.length === 5, 'в руке 5 карт (получили ' + hand.length + ')');
  assert($$('#cells .cell').length === 30, 'поле 6×5 = 30 клеток');

  // ---- играем, пока не закончится
  let moves = 0;
  for (let turn = 0; turn < 260; turn++) {
    if ($('#result').classList.contains('show')) break;
    if ($('#pass-veil').classList.contains('show')) { click($('#pass-ok')); await sleep(120); }
    const my = $$('#cards .card.inhand').filter(c => !c.classList.contains('dim'));
    if (!my.length) { await sleep(300); continue; }
    click(my[0]);
    await sleep(60);
    const free = $$('#cells .cell.free');
    if (!free.length) { await sleep(300); continue; }
    click(free[(Math.random() * free.length) | 0]);
    moves++;
    await sleep(1300);            // анимация хода + ответ бота
  }

  console.log('  сделано ходов:', moves);
  const cellsFilled = $$('#cells .cell').filter(c => !c.classList.contains('free')).length;
  console.log('  занято клеток:', cellsFilled);
  assert(moves > 5, 'партия реально играется (ходили ' + moves + ' раз)');
  assert($('#result').classList.contains('show'), 'партия дошла до экрана результатов');
  const s0 = $('#rs-0').textContent, s1 = $('#rs-1').textContent;
  console.log('  итоговый счёт:', s0, ':', s1, '|', $('#result-title').textContent);
  assert(cellsFilled > 10, 'поле заполнялось (' + cellsFilled + ' клеток)');
  assert(errors.length === 0, 'ошибок в консоли нет' + (errors.length ? ':\n     ' + errors.slice(0, 6).join('\n     ') : ''));

  // ---- правила открываются
  click($('#btn-rules2'));
  await sleep(120);
  assert($('#rules').classList.contains('show'), 'правила открываются');
  click($('#rules-close'));

  // ---- возврат в меню и горячий стул
  click($('#res-menu'));
  await sleep(200);
  assert($('#screen-menu').classList.contains('active'), 'возврат в меню работает');

  click($('#btn-hotseat'));
  await sleep(1600);
  assert($('#screen-game').classList.contains('active'), 'горячий стул запустился');
  let hotMoves = 0;
  for (let t = 0; t < 30 && hotMoves < 4; t++) {
    if ($('#pass-veil').classList.contains('show')) { click($('#pass-ok')); await sleep(150); }
    const my = $$('#cards .card.inhand').filter(c => !c.classList.contains('dim'));
    if (!my.length) { await sleep(200); continue; }
    click(my[0]); await sleep(60);
    const free = $$('#cells .cell.free');
    if (!free.length) break;
    click(free[0]); hotMoves++;
    await sleep(1200);
  }
  assert(hotMoves >= 3, 'в горячем стуле ходят оба игрока (' + hotMoves + ' ходов)');
  console.log('  хот-сит ходов:', hotMoves);

  // ---- онлайн-лобби (сервер должен быть поднят)
  click($('#btn-quit'));
  await sleep(200);
  for (let i = 0; i < 60 && !win.Net.alive; i++) await sleep(100);
  if (win.Net.alive) {
    click($('#btn-create'));
    await sleep(800);
    assert($('#screen-lobby').classList.contains('active'), 'лобби открывается');
    const seats = $$('#seats .seat');
    assert(seats.length === 2, 'в лобби два места');
    assert(/^[A-Z0-9]{5}$/.test($('#room-code').textContent), 'код комнаты показан: ' + $('#room-code').textContent);
    console.log('  код комнаты:', $('#room-code').textContent);
  } else {
    console.log('  (сервер недоступен — лобби не проверяем)');
  }

  assert(errors.length === 0, 'ошибок в консоли нет' + (errors.length ? ':\n     ' + errors.slice(0, 6).join('\n     ') : ''));

  console.log('\nИНТЕРФЕЙС: ВСЁ РАБОТАЕТ');
  dom.window.close();
  process.exit(0);
})().catch(e => {
  console.error('\n✗ ПРОВАЛ:', e.message);
  if (errors.length) console.error('Ошибки страницы:\n  ' + errors.slice(0, 12).join('\n  '));
  process.exit(1);
});
