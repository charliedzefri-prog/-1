/* ============================================================
   СЕРВЕР — Express + WebSocket-лобби
   Запуск:  npm start        (порт берётся из process.env.PORT)
   ============================================================ */
'use strict';

const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');
const { Lobby } = require('./rooms');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
app.disable('x-powered-by');

/* ---------- статика новой игры ---------- */
app.use(express.static(PUBLIC, { maxAge: '1h', index: 'index.html' }));

/* ---------- старый ритм-проект живёт по адресу /legacy ---------- */
app.get('/legacy', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/legacy/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/legacy/game.js', (req, res) => res.sendFile(path.join(ROOT, 'game.js')));
app.get('/legacy/chart.js', (req, res) => res.sendFile(path.join(ROOT, 'chart.js')));
app.get('/legacy/style.css', (req, res) => res.sendFile(path.join(ROOT, 'style.css')));
app.use('/legacy/assets', express.static(path.join(ROOT, 'assets')));

/* ---------- служебные роуты для Render ---------- */
app.get('/healthz', (req, res) => res.status(200).type('text/plain').send('ok'));
app.get('/health', (req, res) => res.status(200).type('text/plain').send('ok'));
app.get('/api/stats', (req, res) => res.json(Object.assign({ ok: true, uptime: process.uptime() }, lobby.stats())));

app.use((req, res) => res.status(404).sendFile(path.join(PUBLIC, 'index.html')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

const lobby = new Lobby((ws, obj) => {
  if (ws && ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ }
  }
});

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  lobby.connect(ws);
  ws.on('message', (raw) => {
    let msg = null;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    try { lobby.handle(ws, msg); } catch (e) { console.error('ws handle error', e); }
  });
  ws.on('close', () => lobby.disconnect(ws));
  ws.on('error', () => lobby.disconnect(ws));
});

// выкидываем мёртвые сокеты
const hb = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { try { ws.terminate(); } catch (e) {} continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (e) {}
  }
}, 30000);
hb.unref();

server.listen(PORT, HOST, () => {
  console.log(`ЭХО СКЕЛЕТОГРАДА — сервер слушает ${HOST}:${PORT}`);
});

module.exports = { app, server, lobby };
