/* ============================================================
   ЛОББИ — комнаты, подключения, матчи (авторитетный сервер)
   ============================================================ */
'use strict';

const ECHO = require('../public/js/engine.js');
const crypto = require('crypto');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GRACE_MS = 60000;        // сколько ждём отключившегося
const ROOM_TTL_MS = 30 * 60000; // сколько живёт пустая комната

function makeCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

class Room {
  constructor(code, mode) {
    this.code = code;
    this.mode = mode || 'private';      // private | public
    this.players = [];                  // {id, ws, name, seat, ready, connected, deadAt}
    this.host = null;
    this.state = 'lobby';               // lobby | playing | over
    this.match = null;
    this.steps = [];
    this.chat = [];
    this.createdAt = Date.now();
    this.activity = Date.now();
    this.forfeitTimer = null;
  }

  get playerCount() { return this.players.filter(p => p.seat >= 0).length; }
  byId(id) { return this.players.find(p => p.id === id); }
  bySeat(s) { return this.players.find(p => p.seat === s); }

  publicInfo() {
    return {
      code: this.code,
      mode: this.mode,
      state: this.state,
      host: this.host,
      players: this.players.map(p => ({
        id: p.id, name: p.name, seat: p.seat,
        ready: !!p.ready, connected: !!p.connected,
      })),
    };
  }
}

class Lobby {
  constructor(send) {
    this.rooms = new Map();
    this.send = send; // (ws, obj) => void
    this.sweep = setInterval(() => this.cleanup(), 30000);
    if (this.sweep.unref) this.sweep.unref();
  }

  /* ---------- служебное ---------- */
  touch(room) { room.activity = Date.now(); }

  broadcast(room, msg) {
    for (const p of room.players) if (p.ws) this.send(p.ws, msg);
  }

  stats() {
    let players = 0, playing = 0;
    for (const r of this.rooms.values()) {
      players += r.players.length;
      if (r.state === 'playing') playing++;
    }
    return { rooms: this.rooms.size, players, playing };
  }

  cleanup() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      for (const p of room.players.slice()) {
        if (!p.connected && p.deadAt && now - p.deadAt > GRACE_MS) {
          room.players = room.players.filter(x => x !== p);
          this.broadcast(room, { t: 'sys', text: `${p.name} покинул лобби` });
          this.broadcast(room, { t: 'room', room: room.publicInfo() });
        }
      }
      if (!room.players.length && now - room.activity > ROOM_TTL_MS) this.rooms.delete(code);
    }
  }

  /* ---------- подключение ---------- */
  connect(ws) {
    ws.id = crypto.randomUUID().slice(0, 8);
    ws.room = null;
    ws.session = null;
    ws.name = null;
    this.send(ws, { t: 'welcome', you: ws.id, stats: this.stats() });
  }

  /* переподключение по сессии: возвращаем игрока в его комнату и матч */
  tryRestore(ws, session) {
    if (!session) return false;
    for (const room of this.rooms.values()) {
      const p = room.players.find(x => x.session === session && !x.connected);
      if (!p) continue;
      p.ws = ws; p.connected = true; p.deadAt = null;
      ws.room = room; ws.session = session; ws.name = p.name;
      this.touch(room);
      clearTimeout(room.forfeitTimer);
      this.send(ws, { t: 'rejoined', room: room.publicInfo(), code: room.code });
      if (room.match && !room.match.over) {
        const seat = p.seat < 0 ? 0 : p.seat;
        this.send(ws, {
          t: 'start', seat: p.seat, view: ECHO.view(room.match, seat),
          steps: [{ t: 'turn', p: room.match.turn, turnNo: room.match.turnNo }],
          names: room.match.names,
        });
      }
      this.broadcast(room, { t: 'room', room: room.publicInfo() });
      this.broadcast(room, { t: 'sys', text: `${p.name} вернулся` });
      return true;
    }
    return false;
  }

  disconnect(ws) {
    const room = ws.room;
    if (!room) return;
    const p = room.byId(ws.id);
    if (!p) return;
    p.ws = null;
    p.connected = false;
    p.deadAt = Date.now();
    this.broadcast(room, { t: 'room', room: room.publicInfo() });
    if (room.state === 'playing' && !room.match.over) {
      this.broadcast(room, { t: 'sys', text: `${p.name} отключился. Ждём 60 секунд…` });
      clearTimeout(room.forfeitTimer);
      room.forfeitTimer = setTimeout(() => {
        const still = room.byId(p.id);
        if (room.state === 'playing' && still && !still.connected) {
          this.broadcast(room, { t: 'sys', text: `${p.name} не вернулся — победа отдана сопернику.` });
          this.endGame(room, 1 - p.seat, true);
        }
      }, GRACE_MS);
      if (room.forfeitTimer.unref) room.forfeitTimer.unref();
    }
  }

  /* ---------- комнаты ---------- */
  createRoom(ws, mode, name) {
    this.leaveCurrent(ws);
    ws.session = ws.session || null;
    let code;
    do { code = makeCode(); } while (this.rooms.has(code));
    const room = new Room(code, mode);
    this.rooms.set(code, room);
    room.host = ws.id;
    this.joinRoom(ws, code, name);
    return room;
  }

  joinRoom(ws, code, name) {
    code = String(code || '').toUpperCase().trim();
    const room = this.rooms.get(code);
    if (!room) { this.send(ws, { t: 'err', text: 'Комната не найдена' }); return null; }
    if (room.state === 'playing' && room.playerCount >= 2) {
      this.send(ws, { t: 'err', text: 'В этой комнате уже играют' }); return null;
    }
    this.leaveCurrent(ws);
    const taken = room.players.filter(p => p.seat >= 0).map(p => p.seat);
    let seat = 0;
    while (taken.includes(seat) && seat < 2) seat++;
    const p = {
      id: ws.id, ws, name: name || 'ИГРОК', seat: seat < 2 ? seat : -1,
      ready: false, connected: true, deadAt: null, session: ws.session || null,
    };
    room.players.push(p);
    ws.room = room;
    this.touch(room);
    this.broadcast(room, { t: 'room', room: room.publicInfo() });
    this.broadcast(room, { t: 'sys', text: `${p.name} зашёл в лобби` });
    return room;
  }

  quickJoin(ws, name) {
    for (const room of this.rooms.values()) {
      if (room.mode === 'public' && room.state === 'lobby' && room.playerCount === 1) {
        return this.joinRoom(ws, room.code, name);
      }
    }
    return this.createRoom(ws, 'public', name);
  }

  leaveCurrent(ws) {
    const room = ws.room;
    if (!room) return;
    this.leaveRoom(ws);
  }

  leaveRoom(ws) {
    const room = ws.room;
    if (!room) return;
    let p = room.byId(ws.id);
    if (!p) { ws.room = null; return; }
    room.players = room.players.filter(x => x.id !== ws.id);
    ws.room = null;
    if (room.players.length) {
      if (room.host === ws.id) room.host = room.players[0].id;
      // если ушёл игрок с местом — вернуть комнату в лобби
      if (p.seat >= 0 && room.state !== 'lobby') {
        room.state = 'lobby';
        room.match = null;
        this.broadcast(room, { t: 'sys', text: 'Игрок покинул матч — возврат в лобби' });
        this.broadcast(room, { t: 'lobby' });
      }
      this.broadcast(room, { t: 'room', room: room.publicInfo() });
      this.broadcast(room, { t: 'sys', text: `${p.name} вышел` });
    } else {
      this.rooms.delete(room.code);
    }
    clearTimeout(room.forfeitTimer);
  }

  /* ---------- игра ---------- */
  startGame(room) {
    const seats = [0, 1].map(s => room.bySeat(s));
    if (!seats[0] || !seats[1]) { return; }
    const { state, steps } = ECHO.createMatch({ names: [seats[0].name, seats[1].name] });
    room.match = state;
    room.steps = steps;
    room.state = 'playing';
    // руки раздаются первому ходу
    for (const s of [0, 1]) {
      const pl = seats[s];
      if (!pl || !pl.ws) continue;
      this.send(pl.ws, { t: 'start', seat: s, view: ECHO.view(state, s), steps, names: [seats[0].name, seats[1].name] });
    }
    for (const p of room.players) if (p.seat < 0 && p.ws) {
      this.send(p.ws, { t: 'start', seat: -1, view: ECHO.view(state, 0), steps, names: [seats[0].name, seats[1].name] });
    }
    this.broadcast(room, { t: 'room', room: room.publicInfo() });
  }

  applyPlay(room, ws, msg) {
    const p = room.byId(ws.id);
    if (!p || p.seat < 0 || !room.match || room.match.over) return;
    const st = room.match;
    if (st.turn !== p.seat) { this.send(ws, { t: 'err', text: 'Сейчас не твой ход' }); return; }
    const res = ECHO.playCard(st, p.seat, msg.uid, msg.cell);
    if (!res.ok) { this.send(ws, { t: 'err', text: res.error }); return; }
    this.touch(room);
    for (const pl of room.players) {
      if (!pl.ws) continue;
      const seat = pl.seat < 0 ? 0 : pl.seat;
      this.send(pl.ws, { t: 'steps', steps: res.steps, view: ECHO.view(st, seat) });
    }
    if (st.over) this.endGame(room, st.winner, false);
  }

  endGame(room, winner, bye) {
    const st = room.match;
    if (!st) return;
    st.over = true;
    st.winner = winner;
    room.state = 'over';
    clearTimeout(room.forfeitTimer);
    const seats = [0, 1].map(s => room.bySeat(s));
    const names = seats.map(s => (s ? s.name : '—'));
    this.broadcast(room, {
      t: 'gameover',
      winner, names,
      score: st.score.slice(),
      control: st.control.slice(),
      bye: !!bye,
      room: room.publicInfo(),
    });
  }

  /* ---------- роутер сообщений ---------- */
  handle(ws, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.session) ws.session = msg.session;
    if (msg.name) ws.name = msg.name;
    const room = ws.room;

    switch (msg.t) {
      case 'ping':
        this.send(ws, { t: 'pong', stats: this.stats() });
        return;

      case 'hello':
        ws.name = msg.name || ws.name;
        ws.session = msg.session || ws.session;
        if (!this.tryRestore(ws, msg.session)) this.send(ws, { t: 'hello-ok' });
        return;

      case 'public': {
        if (!room || room.host !== ws.id) return;
        room.mode = msg.v ? 'public' : 'private';
        this.broadcast(room, { t: 'room', room: room.publicInfo() });
        return;
      }

      case 'create':
        this.createRoom(ws, msg.mode === 'public' ? 'public' : 'private', msg.name);
        return;

      case 'join': {
        const r = this.joinRoom(ws, msg.code, msg.name);
        if (!r) this.send(ws, { t: 'nojoin' });
        return;
      }

      case 'quick':
        this.quickJoin(ws, msg.name);
        return;

      case 'leave':
        this.leaveRoom(ws);
        this.send(ws, { t: 'left' });
        return;

      case 'ready': {
        if (!room) return;
        const p = room.byId(ws.id);
        if (!p || p.seat < 0) return;
        p.ready = !!msg.v;
        this.touch(room);
        this.broadcast(room, { t: 'room', room: room.publicInfo() });
        return;
      }

      case 'start': {
        if (!room || room.host !== ws.id || room.state === 'playing') return;
        if (room.playerCount < 2) { this.send(ws, { t: 'err', text: 'Нужен второй игрок' }); return; }
        this.startGame(room);
        return;
      }

      case 'play':
        if (!room) return;
        this.applyPlay(room, ws, msg);
        return;

      case 'chat': {
        if (!room) return;
        const p = room.byId(ws.id);
        if (!p) return;
        const text = String(msg.text || '').slice(0, 120);
        if (!text) return;
        this.broadcast(room, { t: 'chat', from: p.name, text, seat: p.seat });
        return;
      }

      case 'rematch': {
        if (!room || !room.match || !room.match.over) return;
        room.state = 'lobby';
        room.match = null;
        for (const p of room.players) p.ready = false;
        this.touch(room);
        this.broadcast(room, { t: 'lobby', room: room.publicInfo() });
        this.broadcast(room, { t: 'room', room: room.publicInfo() });
        return;
      }
    }
  }
}

module.exports = { Lobby, Room };
