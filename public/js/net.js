/* ============================================================
   Сеть — WebSocket с авто-переподключением
   ============================================================ */
window.Net = (function () {
  let ws = null, handlers = {}, retry = 0, timer = null, alive = false, hb = null;
  let state = 'connecting';

  function url() {
    const p = location.protocol === 'https:' ? 'wss://' : 'ws://';
    return p + location.host + '/ws';
  }
  function on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); }
  function emit(type, data) { (handlers[type] || []).slice().forEach(f => f(data)); }

  function connect() {
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    try { ws = new WebSocket(url()); } catch (e) { schedule(); return; }

    ws.onopen = () => {
      alive = true; retry = 0; state = 'online';
      emit('status', state);
      hb = setInterval(() => send({ t: 'ping' }), 20000);
    };
    ws.onmessage = ev => {
      let m = null;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || !m.t) return;
      emit(m.t, m);
      emit('*', m);
    };
    ws.onclose = () => { clearInterval(hb); alive = false; state = 'offline'; emit('status', state); schedule(); };
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
  }

  function schedule() {
    clearTimeout(timer);
    retry = Math.min(retry + 1, 6);
    const d = Math.min(1000 * Math.pow(1.6, retry - 1), 12000);
    state = 'connecting'; emit('status', state);
    timer = setTimeout(connect, d);
  }

  function send(obj) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
    else return false;
    return true;
  }

  return { connect, send, on, get state() { return state; }, get alive() { return alive; } };
})();
