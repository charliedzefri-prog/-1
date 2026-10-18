/* ============================================================
   Эффекты: живой фон + частицы над полем
   ============================================================ */

/* ---------------------- фон ---------------------- */
window.BG = (function () {
  let cv, ctx, w = 0, h = 0, dpr = 1, parts = [], orbs = [], raf = 0, t = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = cv.clientWidth; h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(120, (w * h) / 16000));
    parts = [];
    for (let i = 0; i < n; i++) {
      parts.push({
        x: Math.random() * w, y: Math.random() * h,
        r: Math.random() * 1.9 + 0.5,
        vx: (Math.random() - 0.5) * 0.16,
        vy: -Math.random() * 0.32 - 0.06,
        a: Math.random() * 0.5 + 0.15,
        ph: Math.random() * 6.28,
        c: Math.random() < 0.3 ? '53,230,255' : (Math.random() < 0.5 ? '255,62,165' : '190,160,255'),
      });
    }
    orbs = [
      { x: w * 0.2, y: h * 0.25, r: Math.max(w, h) * 0.35, c: '123,57,255', sp: 0.00021, dx: 0.22, dy: 0.14 },
      { x: w * 0.8, y: h * 0.75, r: Math.max(w, h) * 0.30, c: '255,62,165', sp: 0.00027, dx: -0.18, dy: -0.2 },
      { x: w * 0.55, y: h * 0.15, r: Math.max(w, h) * 0.22, c: '53,230,255', sp: 0.00033, dx: 0.3, dy: 0.1 },
    ];
  }

  function loop() {
    t++;
    ctx.clearRect(0, 0, w, h);
    // фон-градиент
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0b0619');
    g.addColorStop(0.55, '#120a24');
    g.addColorStop(1, '#080512');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'lighter';
    for (const o of orbs) {
      const x = o.x + Math.sin(t * o.sp * 6 + o.dx * 6) * w * 0.12;
      const y = o.y + Math.cos(t * o.sp * 5 + o.dy * 6) * h * 0.12;
      const rg = ctx.createRadialGradient(x, y, 0, x, y, o.r);
      rg.addColorStop(0, `rgba(${o.c},0.16)`);
      rg.addColorStop(1, `rgba(${o.c},0)`);
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, o.r, 0, 6.2832); ctx.fill();
    }

    for (const p of parts) {
      p.x += p.vx + Math.sin(t * 0.006 + p.ph) * 0.14;
      p.y += p.vy;
      if (p.y < -8) { p.y = h + 8; p.x = Math.random() * w; }
      if (p.x < -8) p.x = w + 8; if (p.x > w + 8) p.x = -8;
      const a = p.a * (0.55 + 0.45 * Math.sin(t * 0.03 + p.ph));
      ctx.fillStyle = `rgba(${p.c},${a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    raf = requestAnimationFrame(loop);
  }

  return {
    init(canvas) {
      cv = canvas; ctx = cv.getContext('2d');
      resize();
      window.addEventListener('resize', resize);
      cancelAnimationFrame(raf); loop();
    },
  };
})();

/* ---------------------- эффекты над доской ---------------------- */
window.FX = (function () {
  let cv, ctx, wrap, w = 0, h = 0, dpr = 1, items = [], raf = 0;

  function resize() {
    if (!cv || !wrap) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = wrap.getBoundingClientRect();
    w = r.width; h = r.height;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function loop() {
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.t++;
      const k = it.t / it.life;
      if (k >= 1) { items.splice(i, 1); continue; }
      const e = 1 - Math.pow(1 - k, 3);

      if (it.kind === 'ripple') {
        const r = it.r0 + (it.r1 - it.r0) * e;
        ctx.strokeStyle = `rgba(${it.c},${(1 - k) * it.a})`;
        ctx.lineWidth = it.w * (1 - k * 0.7);
        ctx.beginPath(); ctx.arc(it.x, it.y, r, 0, 6.2832); ctx.stroke();
        if (it.inner) {
          ctx.fillStyle = `rgba(${it.c},${(1 - k) * 0.10})`;
          ctx.beginPath(); ctx.arc(it.x, it.y, r, 0, 6.2832); ctx.fill();
        }
      }

      else if (it.kind === 'beam') {
        const x1 = it.x1, y1 = it.y1;
        const x2 = it.x1 + (it.x2 - it.x1) * Math.min(1, e * 1.6);
        const y2 = it.y1 + (it.y2 - it.y1) * Math.min(1, e * 1.6);
        const a = (1 - k) * it.a;
        ctx.strokeStyle = `rgba(${it.c},${a})`;
        ctx.lineWidth = it.w;
        ctx.lineCap = 'round';
        ctx.shadowBlur = 16; ctx.shadowColor = `rgba(${it.c},${a})`;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.shadowBlur = 0;
        // головная искра
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.beginPath(); ctx.arc(x2, y2, it.w * 0.8, 0, 6.2832); ctx.fill();
      }

      else if (it.kind === 'burst') {
        for (const p of it.ps) {
          const px = it.x + p.vx * it.t;
          const py = it.y + p.vy * it.t + 0.035 * it.t * it.t;
          const a = (1 - k) * p.a;
          ctx.fillStyle = `rgba(${p.c || it.c},${a})`;
          ctx.beginPath(); ctx.arc(px, py, p.r * (1 - k * 0.6), 0, 6.2832); ctx.fill();
        }
      }

      else if (it.kind === 'text') {
        const y = it.y - 52 * e;
        const a = k < 0.12 ? k / 0.12 : (1 - k) / 0.88;
        const sc = k < 0.16 ? 0.6 + (k / 0.16) * 0.55 : 1.15 - (k - 0.16) * 0.18;
        ctx.globalCompositeOperation = 'source-over';
        ctx.font = `900 ${it.size * sc}px 'Arial Black', system-ui`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 5; ctx.strokeStyle = `rgba(0,0,0,${0.65 * a})`;
        ctx.strokeText(it.text, it.x, y);
        ctx.fillStyle = `rgba(${it.c},${a})`;
        ctx.shadowBlur = 18; ctx.shadowColor = `rgba(${it.c},${a})`;
        ctx.fillText(it.text, it.x, y);
        ctx.shadowBlur = 0;
        ctx.globalCompositeOperation = 'lighter';
      }

      else if (it.kind === 'ring') {
        const r = it.r0 + (it.r1 - it.r0) * e;
        ctx.save();
        ctx.translate(it.x, it.y); ctx.rotate(it.rot + e * it.spin);
        ctx.strokeStyle = `rgba(${it.c},${(1 - k) * it.a})`;
        ctx.lineWidth = it.w;
        ctx.beginPath();
        for (let s = 0; s < it.sides; s++) {
          const ang = (s / it.sides) * 6.2832;
          const rr = r * (s % 2 ? 0.62 : 1);
          const px = Math.cos(ang) * rr, py = Math.sin(ang) * rr;
          s ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.closePath(); ctx.stroke();
        ctx.restore();
      }

      else if (it.kind === 'confetti') {
        for (const p of it.ps) {
          const px = p.x + p.vx * it.t;
          const py = p.y + p.vy * it.t + 0.06 * it.t * it.t;
          const a = (1 - k) * 0.95;
          ctx.save();
          ctx.translate(px, py); ctx.rotate(p.rot + it.t * p.vr);
          ctx.fillStyle = `rgba(${p.c},${a})`;
          ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 1.6);
          ctx.restore();
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    raf = requestAnimationFrame(loop);
  }

  const C = {
    cyan: '53,230,255', mag: '255,62,165', gold: '255,207,74',
    green: '77,255,158', violet: '160,107,255', white: '255,255,255', red: '255,90,122',
  };

  return {
    C,
    init(canvas, wrapEl) { cv = canvas; wrap = wrapEl; ctx = cv.getContext('2d'); resize(); window.addEventListener('resize', resize); cancelAnimationFrame(raf); loop(); },
    resize,
    clear() { items.length = 0; },

    ripple(x, y, o) {
      o = o || {};
      items.push({ kind: 'ripple', t: 0, life: o.life || 34, x, y, r0: o.r0 || 6, r1: o.r1 || 70, w: o.w || 3, a: o.a == null ? 0.9 : o.a, c: o.c || C.cyan, inner: o.inner });
    },
    beam(x1, y1, x2, y2, o) {
      o = o || {};
      items.push({ kind: 'beam', t: 0, life: o.life || 20, x1, y1, x2, y2, w: o.w || 4, a: o.a == null ? 0.95 : o.a, c: o.c || C.cyan });
    },
    burst(x, y, o) {
      o = o || {};
      const n = o.n || 16, ps = [];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.2832, sp = (o.speed || 2.2) * (0.4 + Math.random());
        ps.push({ vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.lift || 0.4), r: (o.r || 2.6) * (0.5 + Math.random()), a: 0.5 + Math.random() * 0.5, c: o.c2 && Math.random() < 0.35 ? o.c2 : null });
      }
      items.push({ kind: 'burst', t: 0, life: o.life || 38, x, y, ps, c: o.c || C.gold });
    },
    text(x, y, text, o) {
      o = o || {};
      items.push({ kind: 'text', t: 0, life: o.life || 52, x, y, text: String(text), size: o.size || 22, c: o.c || C.gold });
    },
    ring(x, y, o) {
      o = o || {};
      items.push({ kind: 'ring', t: 0, life: o.life || 40, x, y, r0: o.r0 || 8, r1: o.r1 || 60, w: o.w || 2, a: o.a == null ? 0.8 : o.a, c: o.c || C.violet, sides: o.sides || 6, rot: Math.random() * 6.28, spin: o.spin || 1.6 });
    },
    confetti(o) {
      o = o || {};
      const ps = [], n = o.n || 130;
      for (let i = 0; i < n; i++) {
        const cols = [C.cyan, C.mag, C.gold, C.green, C.violet, C.white];
        ps.push({
          x: (o.x != null ? o.x : w / 2) + (Math.random() - 0.5) * (o.spread || 120),
          y: (o.y != null ? o.y : h * 0.3) + (Math.random() - 0.5) * 40,
          vx: (Math.random() - 0.5) * 6.5, vy: -Math.random() * 7 - 1.5,
          s: 5 + Math.random() * 7, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3,
          c: cols[(Math.random() * cols.length) | 0],
        });
      }
      items.push({ kind: 'confetti', t: 0, life: o.life || 150, ps });
    },
  };
})();
