/* ============================================================
   星星视频 · 线条拼装字标  v2
   思路：先把文字画进一张固定的"逻辑画布"（2 倍超采样，避免
   任何测量/裁剪误差），再按行扫出连续的横线段，让每段线从
   四周飞入并伸展到位；全部落位后叠一层 1px 级描边把字形勾清，
   于是得到"用线条一点点拼出来的字"。
   ============================================================ */
(function () {
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const FAMILY = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", system-ui, sans-serif';

  /* 在逻辑坐标系里排版并扫描出横线段 */
  function layout(text, W, H, vertical) {
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const oc = off.getContext('2d', { willReadFrequently: true });
    oc.textAlign = 'center';
    oc.textBaseline = 'middle';
    oc.fillStyle = '#fff';

    const chars = Array.from(text);
    let size;
    const setFont = (s) => { oc.font = `700 ${s}px ${FAMILY}`; };

    if (vertical) {
      size = Math.min(H / chars.length * 0.9, W * 0.86);
      setFont(size);
      const maxW = Math.max.apply(null, chars.map((c) => oc.measureText(c).width));
      if (maxW > W * 0.94) { size *= W * 0.94 / maxW; setFont(size); }
      chars.forEach((c, i) => oc.fillText(c, W / 2, (i + 0.5) * H / chars.length + size * 0.02));
    } else {
      size = H * 0.84;
      setFont(size);
      let tw = oc.measureText(text).width;
      if (tw > W * 0.94) { size *= W * 0.94 / tw; setFont(size); tw = oc.measureText(text).width; }
      oc.fillText(text, W / 2, H / 2 + size * 0.02);
    }

    const data = oc.getImageData(0, 0, W, H).data;
    const rowStep = Math.max(4, Math.round(H / 56));
    const segs = [];
    for (let y = Math.floor(rowStep * 0.5); y < H; y += rowStep) {
      let run = -1;
      for (let x = 0; x <= W; x++) {
        const solid = x < W && data[(y * W + x) * 4 + 3] > 110;
        if (solid && run < 0) run = x;
        else if (!solid && run >= 0) {
          const len = x - run;
          if (len >= 3) segs.push(run, y, len);
          run = -1;
        }
      }
    }
    return { segs, size };
  }

  function prepare(canvas, opt) {
    const text = opt.text || '星星视频';
    const vertical = !!opt.vertical;
    const W = opt.W || (vertical ? 300 : 1040);
    const H = opt.H || (vertical ? 940 : 264);

    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    const { segs } = layout(text, W, H, vertical);
    const n = segs.length / 3;
    if (!n) return null;

    const tx = new Float32Array(n), ty = new Float32Array(n), ln = new Float32Array(n);
    const sx = new Float32Array(n), sy = new Float32Array(n), dl = new Float32Array(n);
    const th = new Float32Array(n);
    const spread = Math.max(W, H);
    for (let i = 0; i < n; i++) {
      const x = segs[i * 3], y = segs[i * 3 + 1], len = segs[i * 3 + 2];
      tx[i] = x; ty[i] = y; ln[i] = len; th[i] = 3.2;
      const a = Math.random() * Math.PI * 2;
      const r = spread * (0.06 + Math.random() * 0.22);
      sx[i] = x + Math.cos(a) * r;
      sy[i] = y + Math.sin(a) * r * (vertical ? 0.18 : 0.34);
      /* 左→右（或上→下）逐段拼装 */
      dl[i] = (vertical ? y / H : x / W) * (opt.stagger == null ? 300 : opt.stagger) + Math.random() * 90;
    }
    let gx0 = 1e9, gx1 = -1e9, gy0 = 1e9, gy1 = -1e9;
    for (let i = 0; i < n; i++) {
      if (tx[i] < gx0) gx0 = tx[i];
      if (tx[i] + ln[i] > gx1) gx1 = tx[i] + ln[i];
      if (ty[i] < gy0) gy0 = ty[i];
      if (ty[i] > gy1) gy1 = ty[i];
    }
    return { ctx, W, H, n, tx, ty, ln, th, sx, sy, dl, gx0, gx1, gy0, gy1, dur: opt.dur || 520, vertical, text, canvas };
  }

  /* 字形的锐利描边（让"线"有骨架，不像纯网点）——一次性算好边缘图 */
  function makeEdge(b) {
    const { W, H, vertical, text } = b;
    const oc = document.createElement('canvas');
    oc.width = W; oc.height = H;
    const c = oc.getContext('2d');
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const chars = Array.from(text);
    let size;
    const setFont = (s) => { c.font = `700 ${s}px ${FAMILY}`; };
    if (vertical) {
      size = Math.min(H / chars.length * 0.9, W * 0.86);
      setFont(size);
      const maxW = Math.max.apply(null, chars.map((ch) => c.measureText(ch).width));
      if (maxW > W * 0.94) { size *= W * 0.94 / maxW; setFont(size); }
      chars.forEach((ch, i) => c.fillText(ch, W / 2, (i + 0.5) * H / chars.length + size * 0.02));
    } else {
      size = H * 0.84;
      setFont(size);
      let tw = c.measureText(text).width;
      if (tw > W * 0.94) { size *= W * 0.94 / tw; setFont(size); }
      c.fillText(text, W / 2, H / 2 + size * 0.02);
    }
    const mask = c.getImageData(0, 0, W, H);
    const src = mask.data;
    const out = c.createImageData(W, H);
    const d = out.data;
    /* 4 邻域边缘检测 → 只留轮廓 */
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = (y * W + x) * 4 + 3;
        if (src[i] < 90) continue;
        const edge = src[i - 4] < 90 || src[i + 4] < 90 || src[i - W * 4] < 90 || src[i + W * 4] < 90;
        if (!edge) continue;
        const o = (y * W + x) * 4;
        const g = vertical ? (y / H) : (x / W);
        d[o] = Math.round(150 + 55 * g);
        d[o + 1] = Math.round(236 - 38 * g);
        d[o + 2] = 255;
        d[o + 3] = 255;
      }
    }
    c.putImageData(out, 0, 0);
    return oc;
  }

  function frame(b, elapsed, done) {
    const { ctx, W, H } = b;
    ctx.clearRect(0, 0, W, H);

    const far = [], mid = [], set = [];
    for (let i = 0; i < b.n; i++) {
      const t = done ? 1 : clamp01((elapsed - b.dl[i]) / b.dur);
      if (t >= 1) { set.push(i); continue; }
      const e = easeOutCubic(t);
      (t > 0.45 ? mid : far).push(i,
        b.sx[i] + (b.tx[i] - b.sx[i]) * e,
        b.sy[i] + (b.ty[i] - b.sy[i]) * e, e);
    }

    /* 远处：极淡拖影 */
    if (far.length) {
      ctx.beginPath();
      for (let k = 0; k < far.length; k += 4) {
        ctx.rect(far[k + 1], far[k + 2], 2.2, 2.2);
      }
      ctx.fillStyle = 'rgba(150,225,255,.13)';
      ctx.fill();
    }
    /* 途中：线在伸长 */
    if (mid.length) {
      ctx.beginPath();
      for (let k = 0; k < mid.length; k += 4) {
        const e = mid[k + 3];
        ctx.rect(mid[k + 1], mid[k + 2], Math.max(2, b.ln[mid[k]] * (0.22 + 0.78 * e)), b.th[mid[k]] * 0.8);
      }
      ctx.fillStyle = 'rgba(226,248,255,.72)';
      ctx.fill();
    }
    /* 落位：整字一次渐变填充 */
    if (set.length) {
      const g = b.vertical
        ? ctx.createLinearGradient(0, b.gy0, 0, b.gy1)
        : ctx.createLinearGradient(b.gx0, 0, b.gx1, 0);
      g.addColorStop(0, '#6cedff');
      g.addColorStop(0.55, '#e6f2ff');
      g.addColorStop(1, '#9b7bff');
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      for (const i of set) ctx.rect(b.tx[i], b.ty[i], b.ln[i], b.th[i]);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    }

    /* 后半程把轮廓勾出来 */
    const total = (b.staggerTotal || 300) + b.dur;
    const p = done ? 1 : clamp01((elapsed - total * 0.55) / (total * 0.45));
    if (b.edge && p > 0.01) {
      ctx.save();
      ctx.globalAlpha = p * 0.24;
      ctx.drawImage(b.edge, 0, 0);
      ctx.restore();
    }
  }

  /* 拼装完成后，一道高光从左到右扫过字形（只在有笔画的地方亮） */
  function sweep(b, p) {
    const { ctx, W, H } = b;
    const cx = -0.4 * W + 1.8 * W * p;
    const g = ctx.createLinearGradient(cx - W * 0.16, 0, cx + W * 0.16, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function play(canvas, opt) {
    if (!canvas) return;
    opt = opt || {};
    let b;
    try { b = prepare(canvas, opt); } catch (e) { return; }
    if (!b) return;
    b.staggerTotal = opt.stagger == null ? 300 : opt.stagger;
    try { b.edge = makeEdge(b); } catch (e) { b.edge = null; }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      frame(b, 1e6, true);
      canvas.classList.add('done');
      return;
    }
    const total = b.staggerTotal + b.dur + 120;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now) => {
      const el = now - t0;
      if (el >= total) {
        frame(b, total, true);
        canvas.classList.add('done');
        sweepOnce();
        return;
      }
      frame(b, el, false);
      raf = requestAnimationFrame(tick);
    };
    /* 完成后扫一道光 */
    function sweepOnce() {
      const s0 = performance.now();
      const dur = 780;
      (function s() {
        const p = (performance.now() - s0) / dur;
        if (p >= 1) return;
        sweep(b, p);
        requestAnimationFrame(s);
      })();
    }
    raf = requestAnimationFrame(tick);
    canvas._lineWordStop = () => cancelAnimationFrame(raf);
  }

  window.LineWord = { play };
})();
