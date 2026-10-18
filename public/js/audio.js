/* ============================================================
   Звуки — синтезируются на лету (WebAudio), файлов не нужно
   ============================================================ */
window.SFX = (function () {
  let ctx = null, master = null;
  let on = localStorage.getItem('echo_sound') !== '0';

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.42;
      master.connect(ctx.destination);
      noiseBuf = makeNoise();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  let noiseBuf = null;
  function makeNoise() {
    const len = ctx.sampleRate * 0.7;
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    return b;
  }

  function tone(o) {
    if (!on) return;
    const c = ensure(); if (!c) return;
    const t0 = c.currentTime + (o.delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(30, o.to), t0 + (o.dur || 0.2));
    const v = (o.vol == null ? 0.2 : o.vol);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + (o.atk || 0.012));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.2));
    let node = osc;
    if (o.filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = o.filter;
      osc.connect(f); node = f;
    }
    node.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + (o.dur || 0.2) + 0.05);
  }

  function noise(o) {
    if (!on) return;
    const c = ensure(); if (!c) return;
    const t0 = c.currentTime + (o.delay || 0);
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f || 900, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(60, o.to), t0 + (o.dur || 0.25));
    f.Q.value = o.q || 1.1;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol == null ? 0.16 : o.vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.25));
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + (o.dur || 0.25) + 0.05);
  }

  const API = {
    get on() { return on; },
    toggle() {
      on = !on;
      localStorage.setItem('echo_sound', on ? '1' : '0');
      if (on) { ensure(); API.click(); }
      return on;
    },
    wake() { ensure(); },

    click() { tone({ f: 620, to: 780, dur: 0.07, vol: 0.12, type: 'triangle' }); },
    select() { tone({ f: 880, to: 1180, dur: 0.09, vol: 0.14, type: 'triangle' }); },
    deny() { tone({ f: 150, to: 90, dur: 0.18, vol: 0.16, type: 'sawtooth', filter: 700 }); },

    place() {
      noise({ f: 2200, to: 300, dur: 0.16, vol: 0.14, q: 0.8 });
      tone({ f: 170, to: 90, dur: 0.2, vol: 0.22, type: 'sine' });
    },
    draw() { noise({ f: 1600, to: 700, dur: 0.12, vol: 0.09, q: 1.4 }); },

    res(link) {
      const base = 520 * Math.pow(1.18, Math.min(link || 1, 8) - 1);
      tone({ f: base, to: base * 1.5, dur: 0.26, vol: 0.16, type: 'triangle' });
      tone({ f: base * 1.5, dur: 0.3, vol: 0.1, type: 'sine', delay: 0.02 });
    },
    half(link) {
      const base = 380 * Math.pow(1.1, Math.min(link || 1, 6) - 1);
      tone({ f: base, dur: 0.16, vol: 0.11, type: 'sine' });
    },
    block() { tone({ f: 240, to: 180, dur: 0.14, vol: 0.12, type: 'square', filter: 900 }); },
    seal() {
      tone({ f: 1400, to: 2400, dur: 0.35, vol: 0.1, type: 'sine' });
      tone({ f: 2100, to: 3200, dur: 0.4, vol: 0.06, type: 'sine', delay: 0.05 });
    },
    rune() {
      [0, 0.07, 0.14].forEach((d, i) => tone({ f: 700 + i * 260, dur: 0.22, vol: 0.11, type: 'triangle', delay: d }));
    },
    steal() { noise({ f: 400, to: 2600, dur: 0.26, vol: 0.13, q: 2 }); },
    chaos() { noise({ f: 2600, to: 220, dur: 0.4, vol: 0.14, q: 1.6 }); tone({ f: 300, to: 700, dur: 0.4, vol: 0.1, type: 'sawtooth', filter: 1200 }); },
    score(n) {
      const steps = [660, 880, 1170];
      steps.forEach((f, i) => tone({ f, dur: 0.18, vol: 0.12, type: 'triangle', delay: i * 0.06 }));
    },
    turn() { tone({ f: 420, to: 630, dur: 0.2, vol: 0.13, type: 'triangle' }); },
    combo(n) {
      for (let i = 0; i < Math.min(n, 6); i++) tone({ f: 520 * Math.pow(1.16, i), dur: 0.28, vol: 0.13, type: 'square', filter: 2400, delay: i * 0.055 });
    },
    win() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ f, dur: 0.55, vol: 0.16, type: 'triangle', delay: i * 0.11 }));
    },
    lose() {
      [440, 392, 330, 262].forEach((f, i) => tone({ f, dur: 0.5, vol: 0.14, type: 'sine', delay: i * 0.14 }));
    },
  };
  return API;
})();
