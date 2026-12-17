/* =========================================================
   星星视频 4.0 · 前端
   ========================================================= */
(() => {
  'use strict';

  const T = window.__TAURI__ || null;
  const invoke = T?.core?.invoke ?? (async () => { throw new Error('no tauri'); });
  const appWindow = T?.window?.getCurrentWindow ? T.window.getCurrentWindow() : null;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ------------------------------------------------------------ 状态 */
  const DEFAULTS = {
    glass: 62, opacity: 100, radius: 20, motion: 100,
    volume: 75, brightness: 100, contrast: 100, saturate: 100,
    rate: 100, loop: 1,
    remember: true, autoplay: true, saveList: true,
    subSize: 22, subPos: 6, subOut: 3, subColor: '#ffffff', subDelay: 0,
    panelW: 272, lastPath: '', lastTime: 0, playlist: [],
    /* ---- 5.0 ---- */
    theme: 'dark', ambient: true, fade: 0.6, nextCd: 20,
    eq: false, eqPreset: 'flat',
    eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    progress: {}, fav: [], queue: [], pv: {}
  };
  let S = { ...DEFAULTS };

  const VIDEO_EXT = ['mp4', 'm4v', 'mov', 'mkv', 'webm', 'ogv', 'avi', 'flv', 'wmv', 'ts', 'm2ts', 'mts', 'mpg', 'mpeg', 'vob', '3gp', '3g2', 'rm', 'rmvb', 'asf', 'divx', 'f4v', 'ogm'];
  const AUDIO_EXT = ['mp3', 'm4a', 'flac', 'wav', 'aac', 'ogg', 'opus', 'wma', 'ape', 'aiff', 'ac3', 'dts', 'mka', 'wv'];
  const SUB_EXT = ['srt', 'ass', 'ssa', 'vtt'];

  const el = {
    app: $('#app'), stage: $('#stage'), video: $('#video'), dim: $('#stageDim'), subs: $('#subs'),
    empty: $('#empty'), tapPlay: $('#tapPlay'), flash: $('#flash'),
    list: $('#plList'), plCount: $('#plCount'), plSearch: $('#plSearch'),
    nowTitle: $('#nowTitle'), panel: $('#panel'), splitter: $('#splitter'),
    seek: $('#seek'), seekPlayed: $('#seekPlayed'), seekBuf: $('#seekBuf'),
    knob: $('#seekKnob'), tip: $('#seekTip'), tCur: $('#tCur'), tDur: $('#tDur'),
    sheet: $('#sheet'), mask: $('#sheetMask'), toast: $('#toast'),
    splash: $('#splash'), menu: $('#popMenu'),
    np: $('#np'), nextCard: $('#nextCard'), pv: $('#pv'),
    library: $('#library'), queue: $('#queue'), info: $('#info'), mini: $('#mini'),
    prep: $('#prep'), prepBar: $('#prepBar'), prepTtl: $('#prepTtl'), prepSub: $('#prepSub'),
    controls: $('.controls')
  };

  /* ------------------------------------------------------------ 小工具 */
  const fmt = (s) => {
    if (!isFinite(s) || s < 0) s = 0;
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = Math.floor(s % 60);
    const p = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
  };
  const baseName = (p) => p.split(/[\\/]/).pop() || p;
  const dirName = (p) => p.replace(/[\\/][^\\/]*$/, '');
  const stripExt = (n) => n.replace(/\.[^.]+$/, '');
  const extOf = (p) => (p.split('.').pop() || '').toLowerCase();
  const isAudio = (p) => AUDIO_EXT.includes(extOf(p));
  const isSub = (p) => SUB_EXT.includes(extOf(p));
  const isMedia = (p) => VIDEO_EXT.includes(extOf(p)) || AUDIO_EXT.includes(extOf(p));
  const mediaURL = (p) => `http://media.localhost/${encodeURIComponent(p)}`;
  const hashKey = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return 't' + h.toString(16);
  };

  /* ------------------------------------- 格式兼容：直通 / 转封装 / 转码 */
  let prepToken = 0;
  let prepHideTimer = null;
  const forcedSet = new Set();   // 直通失败过的文件，下次走转码
  let mediaTracks = { audios: [], subs: [] };   // 当前文件的音轨 / 内嵌字幕
  let audioOrd = 0;                              // 选中的音轨序号
  const BITMAP_SUB = ['hdmv_pgs_subtitle', 'dvd_subtitle', 'dvb_subtitle', 'xsub'];

  /* 探测音轨与内嵌字幕：多音轨才显示切轨按钮 */
  async function loadTracks(path) {
    mediaTracks = { audios: [], subs: [] };
    audioOrd = 0;
    const btn = $('#btn-audio');
    if (btn) btn.hidden = true;
    if (!path) return;
    try {
      const r = JSON.parse(await invoke('media_tracks', { path }));
      if (r && Array.isArray(r.audios)) mediaTracks = r;
    } catch (_) { return; }
    if (btn && mediaTracks.audios.length > 1) {
      btn.hidden = false;
      btn.dataset.tip = `音轨（${mediaTracks.audios.length} 条）`;
    }
  }

  function trackLabel(t, i) {
    const bits = [`音轨 ${i + 1}`];
    if (t.lang && t.lang !== 'und') bits.push(t.lang.toUpperCase());
    if (t.title) bits.push(t.title);
    if (t.codec) bits.push(t.codec.toUpperCase());
    return bits.join(' · ');
  }

  /* 换音轨：保留当前进度，重新取一次源 */
  function switchAudio(ord) {
    const it = S.playlist[listIndex];
    if (!it || ord === audioOrd) return;
    audioOrd = ord;
    const t = el.video.currentTime || 0;
    pendingSeek = t;
    const myToken = ++prepToken;
    resolveSource(it.path, myToken).then((url) => {
      if (myToken !== prepToken || !url) return;
      el.video.src = url;
      softPlay();
      toast(`已切到音轨 ${ord + 1}`, 1300);
    });
  }

  const fmtBytes = (b) => {
    if (!b) return '0 MB';
    const mb = b / 1048576;
    return mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : Math.round(mb) + ' MB';
  };

  async function refreshCacheInfo() {
    const box = $('#cacheInfo');
    if (!box) return;
    try {
      const c = JSON.parse(await invoke('cache_info'));
      box.textContent = c.count
        ? `已用 ${fmtBytes(c.bytes)} · ${c.count} 个文件，上限 ${fmtBytes(c.limit)}`
        : '还没有缓存';
    } catch (_) {
      box.textContent = '读取失败';
    }
  }

  function prepShow(on, pct, mode) {
    clearTimeout(prepHideTimer);
    if (on) {
      el.prep.classList.add('on');
      const p = clamp(Math.round(pct || 0), 2, 100);
      el.prepBar.style.width = p + '%';
      el.prepTtl.textContent = mode === 'remux' ? '正在转封装' : '正在转码';
      el.prepSub.textContent = (mode === 'remux' ? '不损画质 · ' : '首次播放，请稍候 · ') + p + '%';
    } else {
      prepHideTimer = setTimeout(() => el.prep.classList.remove('on'), 200);
    }
  }

  async function resolveSource(path, token) {
    let info = null;
    try {
      info = JSON.parse(await invoke('prepare_play', { path, force: forcedSet.has(path), audio: audioOrd }));
    } catch (e) {
      return mediaURL(path);          // 没有兼容层就按原样直通
    }
    /* 转换产物加个随机参数，避免 WebView 复用上一次没读完的媒体缓存 */
    const withV = (p) => mediaURL(p) + '?v=' + Math.random().toString(36).slice(2, 8);
    if (info.mode === 'direct') return mediaURL(info.out);
    if (info.mode === 'cached') return withV(info.out);
    prepShow(true, 0, info.mode);
    for (;;) {
      await new Promise((r) => setTimeout(r, 350));
      if (token !== prepToken) { prepShow(false); return null; }
      let st = null;
      try { st = JSON.parse(await invoke('prep_status', { key: info.key })); } catch (_) {}
      if (!st || st.state === 'none') { prepShow(false); return withV(info.out); }
      if (st.state === 'done') { prepShow(false); return withV(st.out || info.out); }
      if (st.state === 'error') {
        prepShow(false);
        toast('这个文件解不开，播放失败', 2800);
        return null;
      }
      prepShow(true, st.pct || 0, info.mode);
    }
  }

  let toastTimer = null;
  function toast(msg, ms = 1900) {    el.toast.textContent = msg;
    el.toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('on'), ms);
  }

  /* ------------------------------------------------------------ 状态读写 */
  const num = (v, d, lo, hi) => (typeof v === 'number' && isFinite(v)) ? clamp(v, lo, hi) : d;

  function sanitize(o) {
    o = (o && typeof o === 'object') ? o : {};
    const out = { ...DEFAULTS };
    out.glass = num(o.glass, DEFAULTS.glass, 0, 100);
    out.opacity = num(o.opacity, DEFAULTS.opacity, 40, 100);
    out.radius = num(o.radius, DEFAULTS.radius, 0, 28);
    out.motion = num(o.motion, DEFAULTS.motion, 0, 100);
    out.volume = num(o.volume, DEFAULTS.volume, 0, 100);
    out.brightness = num(o.brightness, DEFAULTS.brightness, 25, 150);
    out.contrast = num(o.contrast, DEFAULTS.contrast, 50, 160);
    out.saturate = num(o.saturate, DEFAULTS.saturate, 0, 200);
    out.rate = num(o.rate, DEFAULTS.rate, 50, 300);
    out.loop = num(o.loop, DEFAULTS.loop, 0, 2);
    out.remember = typeof o.remember === 'boolean' ? o.remember : DEFAULTS.remember;
    out.autoplay = typeof o.autoplay === 'boolean' ? o.autoplay : DEFAULTS.autoplay;
    out.saveList = typeof o.saveList === 'boolean' ? o.saveList : DEFAULTS.saveList;
    out.subSize = num(o.subSize, DEFAULTS.subSize, 14, 40);
    out.subPos = num(o.subPos, DEFAULTS.subPos, 1, 22);
    out.subOut = num(o.subOut, DEFAULTS.subOut, 0, 5);
    out.subColor = typeof o.subColor === 'string' && /^#[0-9a-f]{6}$/i.test(o.subColor) ? o.subColor : DEFAULTS.subColor;
    out.subDelay = num(o.subDelay, DEFAULTS.subDelay, -5, 5);
    out.panelW = num(o.panelW, DEFAULTS.panelW, 180, 520);
    out.lastPath = typeof o.lastPath === 'string' ? o.lastPath : '';
    out.lastTime = num(o.lastTime, 0, 0, 1e9);
    out.playlist = Array.isArray(o.playlist)
      ? o.playlist
          .filter((x) => x && typeof x.path === 'string' && x.path)
          .map((x) => ({
            path: x.path,
            title: (typeof x.title === 'string' && x.title) ? x.title : stripExt(baseName(x.path)),
            thumb: (typeof x.thumb === 'string' && x.thumb) ? x.thumb : '',
          }))
      : [];
    /* ---- 5.0 ---- */
    out.theme = ['auto', 'dark', 'light'].includes(o.theme) ? o.theme : 'dark';
    out.ambient = typeof o.ambient === 'boolean' ? o.ambient : true;
    out.fade = num(o.fade, 0.6, 0, 8);
    out.nextCd = num(o.nextCd, 20, 0, 40);
    out.eq = !!o.eq;
    out.eqPreset = typeof o.eqPreset === 'string' ? o.eqPreset : 'flat';
    out.eqBands = (Array.isArray(o.eqBands) && o.eqBands.length === 10)
      ? o.eqBands.map((v) => num(v, 0, -12, 12))
      : DEFAULTS.eqBands.slice();
    out.progress = (o.progress && typeof o.progress === 'object' && !Array.isArray(o.progress)) ? o.progress : {};
    out.fav = Array.isArray(o.fav) ? o.fav.filter((x) => typeof x === 'string') : [];
    out.queue = Array.isArray(o.queue) ? o.queue.filter((x) => typeof x === 'string') : [];
    out.pv = (o.pv && typeof o.pv === 'object' && !Array.isArray(o.pv)) ? o.pv : {};
    return out;
  }

  let saveTimer = null;
  function persist(now = false) {
    const doSave = () => {
      S.lastTime = pendingSeek > 3 ? S.lastTime : (el.video.currentTime || 0);
      S.panelW = parseFloat(getComputedStyle(el.panel).width) || S.panelW;
      const body = { v: 3, ...S };
      if (!S.saveList) body.playlist = [];
      invoke('save_state', { data: JSON.stringify(body) }).catch(() => {});
    };
    if (now) { clearTimeout(saveTimer); doSave(); return; }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(doSave, 600);
  }

  async function loadState() {
    try {
      const raw = await invoke('load_state');
      if (raw && raw.trim() && raw.trim() !== '{}') {
        S = sanitize(JSON.parse(raw));
      }
    } catch (_) { /* 首次运行 */ }
  }

  /* ------------------------------------------------------------ 外观应用 */
  function applyLook() {
    const r = document.documentElement;
    r.style.setProperty('--glass', (S.glass / 100).toFixed(2));
    r.style.setProperty('--stage-op', (S.opacity / 100).toFixed(2));
    r.style.setProperty('--radius', S.radius + 'px');
    r.style.setProperty('--motion', (S.motion / 100).toFixed(2));
    r.style.setProperty('--sub-size', S.subSize + 'px');
    r.style.setProperty('--sub-pos', S.subPos + '%');
    r.style.setProperty('--sub-out', S.subOut);
    r.style.setProperty('--sub-color', S.subColor);
    document.body.classList.toggle('calm', S.motion < 8);
    el.panel.style.flexBasis = clamp(S.panelW, 180, 520) + 'px';
    el.video.volume = clamp(S.volume, 0, 100) / 100;
    applyFilter();
    applyTheme();
    if (S.ambient) ambientFor(listIndex, true); else resetAccent();
    applyEq();
  }

  function applyFilter() {
    const b = S.brightness / 100, c = S.contrast / 100, s = S.saturate / 100;
    const plain = Math.abs(b - 1) < 0.002 && Math.abs(c - 1) < 0.002 && Math.abs(s - 1) < 0.002;
    el.video.style.filter = plain ? 'none' : `brightness(${b.toFixed(3)}) contrast(${c.toFixed(3)}) saturate(${s.toFixed(3)})`;
    el.subs.style.filter = '';
  }

  /* ------------------------------------------------------------ 窗口 */
  async function syncMax() {
    let m = false;
    try { m = await appWindow.isMaximized(); } catch (_) {}
    el.app.classList.toggle('is-max', m);
  }

  function wireWindow() {
    $('#w-min').addEventListener('click', () => appWindow?.minimize());
    $('#w-max').addEventListener('click', async () => {
      if (!appWindow) return;
      await appWindow.toggleMaximize();
      setTimeout(syncMax, 30);
    });
    $('#w-close').addEventListener('click', () => { persist(true); setTimeout(() => appWindow?.close(), 80); });

    if (appWindow) {
      appWindow.onResized?.(() => { syncMax(); positionHud(); });
      appWindow.onDragDropEvent?.((e) => {
        if (e.payload?.type === 'drop' && e.payload.paths?.length) handlePaths(e.payload.paths);
      });
      syncMax();
    }

    const tb = $('#titlebar');
    tb.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button')) return;
      appWindow?.startDragging();
    });
    tb.addEventListener('dblclick', async (e) => {
      if (e.target.closest('button')) return;
      await appWindow?.toggleMaximize();
      setTimeout(syncMax, 30);
    });

    const head = $('.sheet-head');
    head.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      dragSheet(e);
    });

    $$('#resizeLayer i').forEach((h) => {
      h.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        try { appWindow.startResizeDragging(h.dataset.dir); } catch (_) {}
      });
    });
  }

  let sheetPos = null;
  function dragSheet(e) {
    const rect = el.sheet.getBoundingClientRect();
    const offX = e.clientX - rect.left, offY = e.clientY - rect.top;
    el.sheet.style.transition = 'opacity .26s var(--ease)';
    const move = (ev) => {
      const x = clamp(ev.clientX - offX, 8, innerWidth - rect.width - 8);
      const y = clamp(ev.clientY - offY, 8, innerHeight - rect.height - 8);
      el.sheet.style.left = x + rect.width / 2 + 'px';
      el.sheet.style.top = y + rect.height / 2 + 'px';
      el.sheet.style.transform = 'translate(-50%,-50%)';
      sheetPos = { left: el.sheet.style.left, top: el.sheet.style.top, transform: 'translate(-50%,-50%)' };
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  /* ------------------------------------------------------------ 开屏 */
  function playSplash() {
    const slow = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (slow || S.motion < 8) { finishSplash(true); return; }
    el.app.classList.add('ready');
    if (window.LineWord) {
      window.LineWord.play($('#splashWord'), { text: '星星视频', dur: 400, stagger: 165 });
    }
    setTimeout(flySplash, 1240);
    setTimeout(() => el.splash.classList.add('out'), 1320);
    setTimeout(() => { el.splash.style.visibility = 'hidden'; el.splash.style.display = 'none'; }, 1900);
  }

  function flySplash() {
    el.splash.classList.add('fly');
  }

  function finishSplash(instant) {
    el.app.classList.add('ready');
    el.splash.classList.add('out');
    el.splash.style.visibility = 'hidden';
    if (!instant) el.splash.style.transition = 'none';
  }

  /* ------------------------------------------------------------ 弹出菜单 */
  let menuOpenFor = null;
  function closeMenu() {
    el.menu.classList.remove('on');
    menuOpenFor = null;
  }
  function showMenu(anchor, items) {
    if (menuOpenFor === anchor) { closeMenu(); return; }
    menuOpenFor = anchor;
    el.menu.innerHTML = '';
    for (const it of items) {
      if (it.sep) { const d = document.createElement('div'); d.className = 'sep'; el.menu.appendChild(d); continue; }
      const b = document.createElement('button');
      b.className = 'mi';
      b.dataset.on = it.on ? '1' : '0';
      b.innerHTML = `<span>${it.label}</span>${it.k ? `<span class="k">${it.k}</span>` : ''}`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        closeMenu();
        it.fn && it.fn();
      });
      el.menu.appendChild(b);
    }
    // 先显示再量尺寸，保证定位准确
    el.menu.style.left = '-999px'; el.menu.style.top = '-999px';
    el.menu.classList.add('on');
    const r = anchor.getBoundingClientRect();
    const appR = el.app.getBoundingClientRect();
    const mw = el.menu.offsetWidth, mh = el.menu.offsetHeight;
    let left = r.left - appR.left + r.width / 2 - mw / 2;
    left = clamp(left, 8, appR.width - mw - 8);
    let top = r.top - appR.top - mh - 10;
    if (top < 8) top = r.bottom - appR.top + 10;
    el.menu.style.left = left + 'px';
    el.menu.style.top = top + 'px';
  }
  document.addEventListener('mousedown', (e) => {
    if (!menuOpenFor) return;
    if (e.target.closest('#popMenu') || e.target.closest('#btn-rate') || e.target.closest('#btn-sub') || e.target.closest('#btn-audio') || e.target.closest('#btn-loop')) return;
    closeMenu();
  });

  /* ------------------------------------------------------------ 播放列表 */
  let listIndex = -1;

  function renderList() {
    const q = (el.plSearch.value || '').trim().toLowerCase();
    const rows = S.playlist
      .map((it, i) => ({ it, i }))
      .filter(({ it }) => !q || it.title.toLowerCase().includes(q));

    el.plCount.textContent = String(S.playlist.length);
    el.list.innerHTML = '';

    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'item';
      li.style.cursor = 'default';
      li.style.opacity = '.5';
      li.innerHTML = `<span class="idx">·</span><div class="meta"><div class="tt">${q ? '没有匹配的文件' : '列表还是空的'}</div><div class="st">${q ? '换个词试试' : '点下方「添加文件」或拖进来'}</div></div>`;
      el.list.appendChild(li);
      return;
    }

    for (const { it, i } of rows) {
      const li = document.createElement('li');
      const pr = S.progress[it.path];
      const pct = pr && pr.d ? clamp(pr.t / pr.d, 0, 1) : 0;
      const unfinished = pct > 0.02 && pct < 0.97;
      li.className = 'item'
        + (i === listIndex ? ' playing' : '')
        + (unfinished ? ' has-prog' : '');
      li.dataset.index = String(i);
      li.tabIndex = 0;
      const audio = isAudio(it.path);
      const thumb = it.thumb
        ? `<div class="thumb"><img src="${mediaURL(it.thumb)}" alt="" loading="lazy"></div>`
        : `<div class="thumb"><span>${audio ? 'AUDIO' : (extOf(it.path) || 'VID').toUpperCase().slice(0, 4)}</span></div>`;
      const restTxt = unfinished && pr.d
        ? ((pr.d - pr.t) >= 90
          ? `剩 ${Math.round((pr.d - pr.t) / 60)} 分`
          : `剩 ${Math.max(1, Math.round(pr.d - pr.t))} 秒`)
        : '';
      li.innerHTML = `
        <span class="idx">${i === listIndex ? '▸' : String(i + 1).padStart(2, '0')}</span>
        ${thumb}
        <div class="meta">
          <div class="tt">${escapeHTML(it.title)}</div>
          <div class="st">${audio ? '音频' : (extOf(it.path) || 'video').toUpperCase()}${restTxt ? `<span class="rest">· ${restTxt}</span>` : ''}</div>
        </div>
        <button class="heart${S.fav.includes(it.path) ? ' on' : ''}" data-tip="收藏"><svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 20.3l-1.1-1C6 15 3.5 12.6 3.5 9.4A4.4 4.4 0 0112 7.2a4.4 4.4 0 018.5 2.2c0 3.2-2.5 5.6-7.4 9.9l-1.1 1z"/></svg></button>
        <button class="del" data-tip="从列表移除"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <div class="prog"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>`;
      li.addEventListener('click', (e) => {
        if (e.target.closest('.del')) { e.stopPropagation(); removeAt(i); return; }
        if (e.target.closest('.heart')) {
          e.stopPropagation(); toggleFav(it.path); return;
        }
        playAt(i, { from: li.getBoundingClientRect(), thumb: it.thumb });
      });
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); playAt(i, { from: li.getBoundingClientRect(), thumb: it.thumb }); }
      });
      li.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        showMenu(li, [
          { label: '加入播放队列', fn: () => queueAdd(it.path) },
          { label: S.fav.includes(it.path) ? '取消收藏' : '收藏', fn: () => toggleFav(it.path) },
          { sep: true },
          { label: '文件信息', fn: () => showInfoAt(i) },
          { label: '在资源管理器中显示', fn: () => invoke('reveal', { path: it.path }).catch(() => {}) },
          { sep: true },
          { label: '从列表移除', fn: () => removeAt(i) },
        ]);
      });
      el.list.appendChild(li);
    }
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function removeAt(i) {
    S.playlist.splice(i, 1);
    if (i === listIndex) { listIndex = -1; stopVideo(); }
    else if (i < listIndex) listIndex--;
    renderList(); persist();
  }

  /** 统一入口：可能是文件、文件夹、字幕 */
  async function handlePaths(paths, autoPlay = false) {
    const files = [];
    let subFile = '';
    for (const p of paths) {
      if (isSub(p)) { subFile = p; continue; }
      if (isMedia(p)) { files.push(p); continue; }
      // 没有扩展名或目录 → 让 Rust 扫一遍
      if (!/\.[a-z0-9]{1,5}$/i.test(p)) {
        try {
          const inside = await invoke('scan_dir', { path: p });
          if (inside?.length) { files.push(...inside); continue; }
        } catch (_) {}
      }
      files.push(p);
    }
    if (subFile) await setSubtitle(subFile, true);
    if (files.length) await addFiles(files, autoPlay || (!!subFile && false));
    else if (!subFile) toast('没有可添加的文件');
  }

  async function addFiles(paths, autoPlay = false) {
    const fresh = [];
    for (const p of paths) {
      if (!isMedia(p)) continue;
      if (S.playlist.some((x) => x.path === p)) continue;
      let ok = true;
      try { ok = await invoke('exists', { path: p }); } catch { ok = true; }
      if (!ok) { toast(`文件不见了：${baseName(p)}`); continue; }
      S.playlist.push({ path: p, title: stripExt(baseName(p)), thumb: '' });
      fresh.push(S.playlist.length - 1);
    }
    if (!fresh.length) { if (paths.length) toast('没有可添加的文件'); return; }
    renderList(); persist();
    if (autoPlay || listIndex < 0) playAt(fresh[0]);
    else toast(`已加入 ${fresh.length} 个`);
  }

  async function openDialog() {
    try {
      const picked = await invoke('pick_media');
      if (picked?.length) handlePaths(picked, true);
    } catch (err) {
      $('#fileInput').click();
    }
  }

  async function openFolderDialog() {
    try {
      const dir = await invoke('pick_folder');
      if (dir) handlePaths([dir], true);
    } catch (_) { toast('打开文件夹失败'); }
  }

  $('#fileInput').addEventListener('change', (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const sub = files.find((f) => isSub(f.name));
    if (sub) { readSubFromBrowser(sub); e.target.value = ''; return; }
    const url = URL.createObjectURL(files[0]);
    playURL(url, stripExt(files[0].name));
    e.target.value = '';
  });

  function readSubFromBrowser(file) {
    const fr = new FileReader();
    fr.onload = () => {
      const buf = new Uint8Array(fr.result);
      const text = decodeText(buf);
      applySubText(text, file.name);
    };
    fr.readAsArrayBuffer(file);
  }

  /* ------------------------------------------------------------ 字幕 */
  let cues = [];
  let subPath = '';
  let lastSubText = '';

  function decodeText(buf) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch (_) {
      try { return new TextDecoder('gbk').decode(buf); }
      catch (__) { return new TextDecoder('utf-8').decode(buf); }
    }
  }

  const tsec = (h, m, s, ms) => (+h) * 3600 + (+m) * 60 + (+s) + (+String(ms || 0).padEnd(3, '0').slice(0, 3)) / 1000;

  function parseSubs(text, name) {
    const ext = extOf(name);
    const out = [];
    const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

    if (ext === 'ass' || ext === 'ssa') {
      for (const line of src.split('\n')) {
        const m = line.match(/^Dialogue:\s*(.*)$/i);
        if (!m) continue;
        const parts = m[1].split(',');
        if (parts.length < 10) continue;
        const a = parts[1].trim().match(/(\d+):(\d+):(\d+)[.:](\d+)/);
        const b = parts[2].trim().match(/(\d+):(\d+):(\d+)[.:](\d+)/);
        if (!a || !b) continue;
        let body = parts.slice(9).join(',');
        body = body.replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n').replace(/\\h/gi, ' ').trim();
        if (!body) continue;
        out.push({ a: tsec(a[1], a[2], a[3], (+a[4]) * 10), b: tsec(b[1], b[2], b[3], (+b[4]) * 10), text: body });
      }
    } else {
      // srt / vtt
      const blocks = src.split(/\n{2,}/);
      for (const block of blocks) {
        const lines = block.split('\n').filter((l) => l.trim() !== '');
        if (!lines.length) continue;
        const ti = lines.findIndex((l) => l.includes('-->'));
        if (ti < 0) continue;
        const m = lines[ti].match(/(\d+):(\d+):(\d+)[.,](\d+)\s*-->\s*(\d+):(\d+):(\d+)[.,](\d+)/);
        if (!m) continue;
        const body = lines.slice(ti + 1).join('\n')
          .replace(/<[^>]+>/g, '')
          .replace(/\{\\[^}]*\}/g, '')
          .trim();
        if (!body) continue;
        out.push({
          a: tsec(m[1], m[2], m[3], m[4]),
          b: tsec(m[5], m[6], m[7], m[8]),
          text: body,
        });
      }
    }
    out.sort((x, y) => x.a - y.a);
    return out;
  }

  function applySubText(text, name) {
    cues = parseSubs(text, name);
    lastSubText = '';
    const label = name || '字幕';
    $('#nowSub').textContent = cues.length ? `${label}（${cues.length} 条）` : `${label}：没解析出字幕`;
    $('#btn-sub').classList.toggle('cc-on', cues.length > 0);
    if (cues.length) toast(`字幕已加载：${baseName(label)}`, 1600);
    else toast('这个字幕文件没解析出内容');
    updateSubs(el.video.currentTime || 0, true);
  }

  async function setSubtitle(path, notify = false) {
    try {
      const b64 = await invoke('read_file_b64', { path });
      const bin = atob(b64);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const text = decodeText(buf);
      subPath = path;
      applySubText(text, path);
      if (notify) persist();
      return true;
    } catch (e) {
      toast('读取字幕失败');
      return false;
    }
  }

  function clearSubtitle() {
    cues = []; subPath = ''; lastSubText = '';
    el.subs.textContent = '';
    el.subs.classList.remove('on');
    $('#btn-sub').classList.remove('cc-on');
    $('#nowSub').textContent = '未加载';
  }

  function updateSubs(t, force = false) {
    if (!cues.length) { if (el.subs.textContent) el.subs.textContent = ''; return; }
    const tt = t + (S.subDelay || 0);
    let lo = 0, hi = cues.length - 1, hit = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const c = cues[mid];
      if (tt < c.a) hi = mid - 1;
      else if (tt > c.b) lo = mid + 1;
      else { hit = c; break; }
    }
    const txt = hit ? hit.text : '';
    if (txt !== lastSubText || force) {
      lastSubText = txt;
      el.subs.textContent = txt;
      el.subs.classList.toggle('on', !!txt);
    }
  }

  async function findSubFor(path) {
    try {
      const found = await invoke('find_sub', { path });
      if (found) { await setSubtitle(found); return true; }
    } catch (_) {}
    return false;
  }

  /* ------------------------------------------------------------ 播放内核 */
  let currentIsAudio = false;
  let pendingSeek = 0;

  function playURL(url, title) {
    el.video.src = url;
    el.nowTitle.textContent = title || '正在播放';
    el.empty.classList.add('hide');
    el.video.play().catch(() => showTapPlay(true));
  }

  function playAt(i, { autoplay = true, resume = false, from = null, thumb = '' } = {}) {
    const it = S.playlist[i];
    if (!it) return;
    /* 记下上一个的播放位置，切走也不丢 */
    saveProgress(true);
    listIndex = i;
    currentIsAudio = isAudio(it.path);

    const pr = S.progress[it.path] || null;
    const canResume = S.remember && pr && pr.t > 3 && pr.d && (pr.t / pr.d) < 0.97;
    const restart = resume ? (S.lastTime || 0) : 0;
    pendingSeek = Math.max(restart, canResume ? pr.t : 0);
    if (pr) pr.at = Date.now(); else S.progress[it.path] = { t: 0, d: 0, at: Date.now() };

    const myToken = ++prepToken;
    el.empty.classList.add('hide');
    el.nowTitle.textContent = it.title;
    el.video.volume = clamp(S.volume, 0, 100) / 100;
    el.video.muted = S.volume <= 0;
    el.video.playbackRate = clamp(S.rate, 50, 300) / 100;
    clearSubtitle();
    findSubFor(it.path);
    loadTracks(it.path);

    /* 5.0：转场 / 取色 / 队列 / 倒计时归零 */
    flipFrom(from, thumb);
    ambientFor(i, true);
    hideNextCard();
    npPaint();

    /* 兼容层：必要时先转封装 / 转码，拿到能喂给 <video> 的地址再挂源 */
    resolveSource(it.path, myToken).then((url) => {
      if (myToken !== prepToken) return;
      if (!url) {
        el.video.removeAttribute('src');
        el.video.load();
        showTapPlay(true);
        return;
      }
      el.video.src = url;
      if (autoplay) {
        softPlay();
      } else {
        el.video.pause();
        showTapPlay(true);
      }
    });
    S.lastPath = it.path;
    if (autoplay) S.lastTime = 0;
    renderList();
    if (autoplay) flash();
    persist(true);
    clearTimeout(thumbTimer);
    thumbTimer = setTimeout(() => { grabThumb(i); schedulePreview(); }, 4200);
    if (document.body.classList.contains('is-mini')) miniSync();
  }

  let thumbTimer = null;
  function grabThumb(i) {
    const v = el.video;
    if (!v.videoWidth || !v.duration) return;
    try {
      const c = document.createElement('canvas');
      c.width = 240; c.height = 135;
      const g = c.getContext('2d');
      g.drawImage(v, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', 0.72).split(',')[1];
      const key = hashKey(S.playlist[i].path);
      invoke('save_thumb', { key, data }).then((p) => {
        if (p && S.playlist[i]) {
          S.playlist[i].thumb = p;
          renderList(); persist();
          if (i === listIndex) ambientFor(i, true);
          if (el.library.classList.contains('on')) renderLibrary();
        }
      }).catch(() => {});
    } catch (_) {}
  }

  let emptyWordDone = false;
  function playEmptyWord(force) {
    if (!window.LineWord) return;
    const c = $('#emptyWord');
    if (!c) return;
    if (emptyWordDone && !force) return;
    if (!c.clientWidth) return;
    window.LineWord.play(c, { text: '星星视频', dur: 460, stagger: 200 });
    emptyWordDone = true;
  }

  function stopVideo() {
    el.video.pause();
    el.video.removeAttribute('src');
    el.video.load();
    el.nowTitle.textContent = '没有正在播放的文件';
    el.empty.classList.remove('hide');
    playEmptyWord();
    el.stage.classList.remove('paused');
    document.body.classList.remove('playing');
    el.tCur.textContent = '00:00';
    el.tDur.textContent = '00:00';
    el.seekPlayed.style.width = '0%';
    el.seekBuf.style.width = '0%';
    updateKnob(0);
    clearSubtitle();
  }

  function togglePlay() {
    if (!el.video.src) {
      if (listIndex >= 0) playAt(listIndex);
      else if (S.playlist.length) playAt(0);
      else openDialog();
      return;
    }
    if (el.video.paused) softPlay();
    else softPause();
  }

  function step(n) {
    if (S.playlist.length === 0) return;
    let i = listIndex + n;
    if (i < 0) i = S.playlist.length - 1;
    if (i >= S.playlist.length) i = 0;
    playAt(i);
  }

  function flash() {
    el.flash.classList.remove('go');
    void el.flash.offsetWidth;
    el.flash.classList.add('go');
  }

  /* ---- 倍速 ---- */
  function setRate(pct, silent) {
    S.rate = clamp(Math.round(pct), 50, 300);
    el.video.playbackRate = S.rate / 100;
    const btn = $('#btn-rate');
    btn.textContent = (S.rate / 100).toFixed(S.rate % 10 === 0 ? 1 : 2) + '×';
    btn.classList.toggle('on', S.rate !== 100);
    if (!silent) toast('速度 ' + (S.rate / 100).toFixed(2).replace(/0$/, '') + '×', 900);
    persist();
  }

  function nudgeRate(d) { setRate(S.rate + d); }

  /* ---- 循环 ---- */
  function setLoop(mode) {
    S.loop = clamp(mode | 0, 0, 2);
    $('#btn-loop').dataset.mode = String(S.loop);
    $$('#s-loop button').forEach((b) => { b.dataset.on = Number(b.dataset.v) === S.loop ? '1' : '0'; });
    persist();
  }

  /* ---- 逐帧 ---- */
  function frameStep(dir) {
    if (!el.video.duration) return;
    el.video.pause();
    const dt = 1 / 25;
    el.video.currentTime = clamp(el.video.currentTime + dir * dt, 0, el.video.duration);
    updateSubs(el.video.currentTime, true);
  }

  /* ---- 截图 ---- */
  async function shot() {
    const v = el.video;
    if (!v.videoWidth) { toast('还没有画面可以截'); return; }
    try {
      const c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight;
      const g = c.getContext('2d');
      g.drawImage(v, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/png').split(',')[1];
      const p = await invoke('save_shot', { data });
      toast(p ? `截图已保存：${baseName(p)}` : '截图保存失败', 2400);
    } catch (e) {
      toast('截图失败');
    }
  }

  el.video.addEventListener('loadedmetadata', () => {
    el.tDur.textContent = fmt(el.video.duration);
    el.video.playbackRate = clamp(S.rate, 50, 300) / 100;
    if (pendingSeek > 3) {
      el.video.currentTime = Math.min(pendingSeek, Math.max(0, el.video.duration - 1));
      if (pendingSeek > 10) toast(`从 ${fmt(pendingSeek)} 继续`);
      pendingSeek = 0;
    }
    updateKnob(el.video.currentTime / (el.video.duration || 1));
    npPaint(); miniSync();
    if (el.video.paused) schedulePreview();
    if (S.ambient && !S.playlist[listIndex]?.thumb) setTimeout(() => ambientFromVideo(), 900);
  });

  el.video.addEventListener('timeupdate', () => {
    const d = el.video.duration || 0;
    const p = d ? el.video.currentTime / d : 0;
    el.seekPlayed.style.width = (p * 100) + '%';
    el.tCur.textContent = fmt(el.video.currentTime);
    updateKnob(p);
    updateSubs(el.video.currentTime);
    onTick(el.video.currentTime, d);
    if (Math.random() < 0.12) persistTimer();
  });

  let pTimer = null;
  function persistTimer() { clearTimeout(pTimer); pTimer = setTimeout(() => persist(), 3000); }

  el.video.addEventListener('progress', () => {
    const d = el.video.duration || 0;
    if (!d || !el.video.buffered.length) return;
    const end = el.video.buffered.end(el.video.buffered.length - 1);
    el.seekBuf.style.width = (end / d * 100) + '%';
  });

  el.video.addEventListener('play', () => {
    document.body.classList.add('playing');
    el.stage.classList.remove('paused');
    showTapPlay(false);
    updateSubs(el.video.currentTime, true);
    npPaint();
  });
  el.video.addEventListener('pause', () => {
    document.body.classList.remove('playing');
    el.stage.classList.add('paused');
    showTapPlay(true);
    saveProgress(true);
    persist();
    schedulePreview();
  });
  el.video.addEventListener('ended', () => {
    saveProgress(true);
    if (S.loop === 2) { el.video.currentTime = 0; softPlay(); return; }
    if (S.queue.length) { playNextFromQueue(); return; }
    if (listIndex >= 0 && listIndex < S.playlist.length - 1) {
      if (S.autoplay || S.loop === 1) { playAt(listIndex + 1); return; }
    } else if (S.loop === 1 && S.playlist.length) {
      playAt(0); return;
    }
    el.stage.classList.add('paused'); showTapPlay(true);
    hideNextCard();
  });
  let errRetry = false;
  el.video.addEventListener('error', () => {
    if (!el.video.src) return;
    const it = S.playlist[listIndex];
    /* 直通失败 → 交给解码引擎转一次码再播 */
    if (it && !errRetry && !forcedSet.has(it.path)) {
      errRetry = true;
      forcedSet.add(it.path);
      const keep = el.video.currentTime || pendingSeek || 0;
      toast('这个格式需要先处理一下…', 2000);
      const myToken = ++prepToken;
      resolveSource(it.path, myToken).then((url) => {
        errRetry = false;
        if (myToken !== prepToken || !url) return;
        pendingSeek = keep;
        el.video.src = url;
        softPlay();
      });
      return;
    }
    errRetry = false;
    toast('播放出错：' + (currentIsAudio ? '音频编码不受支持' : '编码不受支持'), 2600);
  });

  let tapTimer = null;
  function showTapPlay(show) {
    clearTimeout(tapTimer);
    if (show) {
      el.stage.classList.add('paused');
      el.tapPlay.classList.add('show');
    } else {
      el.stage.classList.remove('paused');
      el.tapPlay.classList.remove('show');
    }
  }
  el.stage.addEventListener('mousemove', () => {
    if (el.video.paused || !el.video.src) return;
    el.tapPlay.classList.remove('show');
  });

  /* ------------------------------------------------------------ 进度条 */
  let dragging = false;
  function updateKnob(p) {
    const w = el.seek.clientWidth;
    el.knob.style.left = (clamp(p, 0, 1) * w) + 'px';
  }
  function seekTo(clientX) {
    const r = el.seek.getBoundingClientRect();
    const p = clamp((clientX - r.left) / r.width, 0, 1);
    const d = el.video.duration;
    if (d) el.video.currentTime = p * d;
    el.seekPlayed.style.width = (p * 100) + '%';
    updateKnob(p);
    el.tCur.textContent = fmt(p * (d || 0));
    updateSubs(p * (d || 0), true);
    return p;
  }
  el.seek.addEventListener('mousedown', (e) => {
    if (!el.video.duration) return;
    dragging = true; el.seek.classList.add('on');
    seekTo(e.clientX);
    const move = (ev) => seekTo(ev.clientX);
    const up = () => {
      dragging = false; el.seek.classList.remove('on');
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      persist();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
  el.seek.addEventListener('mouseenter', () => { schedulePreview(60); });
  el.seek.addEventListener('mousemove', (e) => {
    const r = el.seek.getBoundingClientRect();
    const p = clamp((e.clientX - r.left) / r.width, 0, 1);
    el.tip.textContent = fmt(p * (el.video.duration || 0));
    el.tip.style.left = (p * 100) + '%';
    showPreview(p, r);
  });
  el.seek.addEventListener('mouseleave', hidePreview);

  /* ------------------------------------------------------------ 悬浮胶囊 */
  const HUD = { vol: 75, bright: 100 };
  const BR_MIN = 25, BR_MAX = 150;
  const brightPct = (v) => clamp((v - BR_MIN) / (BR_MAX - BR_MIN) * 100, 0, 100);
  const pctBright = (p) => Math.round(BR_MIN + p / 100 * (BR_MAX - BR_MIN));

  function buildSparks(capsule) {
    const box = capsule.querySelector('.sparks');
    box.innerHTML = '';
    for (let i = 0; i < 6; i++) {
      const s = document.createElement('i');
      s.style.setProperty('--x', (14 + Math.random() * 72).toFixed(1) + '%');
      s.style.setProperty('--y', (4 + Math.random() * 26).toFixed(1) + '%');
      s.style.setProperty('--d', (2.8 + Math.random() * 3).toFixed(2) + 's');
      s.style.setProperty('--dl', (Math.random() * 3).toFixed(2) + 's');
      if (i < 2) s.className = 'big';
      box.appendChild(s);
    }
  }

  function setupHud(kind) {
    const btn = kind === 'vol' ? $('#hz-vol') : $('#hz-bright');
    const hud = kind === 'vol' ? $('#hud-vol') : $('#hud-bright');
    const capsule = hud.querySelector('.capsule');
    buildSparks(capsule);

    let hideT = null, isOpen = false, lastStep = 0;

    const cur = () => (kind === 'vol' ? HUD.vol : HUD.bright);
    const paint = () => {
      const v = cur();
      capsule.style.setProperty('--v', (kind === 'vol' ? v : brightPct(v)) + '%');
      hud.querySelector('.hud-val').textContent = Math.round(v) + '%';
      if (kind === 'vol') hud.classList.toggle('muted', HUD.vol <= 0);
      capsule.classList.toggle('empty', (kind === 'vol' ? v : brightPct(v)) < 6);
    };

    const apply = (v, { pop = true } = {}) => {
      if (kind === 'vol') {
        v = clamp(Math.round(v), 0, 100);
        HUD.vol = v; S.volume = v;
        el.video.volume = v / 100;
        el.video.muted = v === 0;
        const sv = $('#s-volume'); if (sv) { sv.value = v; paintRange(sv); }
      } else {
        v = clamp(Math.round(v), BR_MIN, BR_MAX);
        HUD.bright = v; S.brightness = v;
        applyFilter();
        const sb = $('#s-bright'); if (sb) { sb.value = v; paintRange(sb); }
        const lb = $('#v-bright'); if (lb) lb.textContent = v;
      }
      paint();
      if (pop && S.motion > 8) {
        capsule.classList.add('pop');
        setTimeout(() => capsule.classList.remove('pop'), 190);
      }
      persist();
    };

    const position = () => {
      const r = btn.getBoundingClientRect();
      const appR = el.app.getBoundingClientRect();
      const w = hud.offsetWidth || 64;
      let left = r.left - appR.left + r.width / 2 - w / 2;
      left = clamp(left, 6, appR.width - w - 6);
      hud.style.left = left + 'px';
      hud.style.bottom = (appR.bottom - r.top + 12) + 'px';
    };

    const open = () => {
      clearTimeout(hideT);
      paint(); position();
      requestAnimationFrame(() => hud.classList.add('on'));
      isOpen = true;
    };
    const close = (delay = 780) => {
      clearTimeout(hideT);
      hideT = setTimeout(() => { hud.classList.remove('on'); isOpen = false; }, delay);
    };

    btn.addEventListener('mouseenter', open);
    btn.addEventListener('mouseleave', () => close());
    hud.addEventListener('mouseenter', () => clearTimeout(hideT));
    hud.addEventListener('mouseleave', () => close());
    btn.addEventListener('click', () => { isOpen ? close(0) : open(); });

    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!isOpen) open();
      const now = performance.now();
      if (now - lastStep < 30) return;
      lastStep = now;
      const dir = (e.deltaY ?? 0) < 0 ? 1 : -1;
      const step = e.shiftKey ? 1 : 4;
      apply(cur() + dir * step);
    };
    btn.addEventListener('wheel', onWheel, { passive: false });
    hud.addEventListener('wheel', onWheel, { passive: false });

    capsule.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const r = capsule.getBoundingClientRect();
      const set = (clientY) => {
        const p = (1 - clamp((clientY - r.top) / r.height, 0, 1)) * 100;
        apply(kind === 'vol' ? p : pctBright(p), { pop: false });
      };
      hud.classList.add('dragging');
      set(e.clientY);
      const move = (ev) => set(ev.clientY);
      const up = () => {
        hud.classList.remove('dragging');
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    });

    paint();
    return { open, close, position, apply, paint };
  }
  let hudVol, hudBright;
  function positionHud() {
    if (hudVol) hudVol.position();
    if (hudBright) hudBright.position();
  }

  /* ------------------------------------------------------------ 分界线 */
  function wireSplitter() {
    el.splitter.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = el.panel.getBoundingClientRect().width;
      el.splitter.classList.add('on');
      document.body.style.cursor = 'col-resize';
      el.video.style.pointerEvents = 'none';
      const move = (ev) => {
        const w = clamp(startW - (ev.clientX - startX), 180, Math.min(520, innerWidth - 460));
        el.panel.style.flexBasis = w + 'px';
      };
      const up = () => {
        el.splitter.classList.remove('on');
        document.body.style.cursor = '';
        el.video.style.pointerEvents = '';
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        S.panelW = parseFloat(getComputedStyle(el.panel).width) || S.panelW;
        persist();
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    });
  }

  /* ------------------------------------------------------------ 设置面板 */
  let sheetOpen = false;
  function openSheet() {
    if (sheetOpen) return;
    sheetOpen = true;
    el.mask.classList.add('on');
    el.sheet.classList.add('on');
    $('#s-glass').value = S.glass;
    $('#s-opacity').value = S.opacity;
    $('#s-radius').value = S.radius;
    $('#s-motion').value = S.motion;
    $('#s-bright').value = S.brightness;
    $('#s-contrast').value = S.contrast;
    $('#s-sat').value = S.saturate;
    $('#s-volume').value = S.volume;
    $('#s-rate').value = S.rate;
    $('#s-subsize').value = S.subSize;
    $('#s-subpos').value = S.subPos;
    $('#s-subout').value = S.subOut;
    $('#s-subdelay').value = S.subDelay;
    $('#s-fade').value = S.fade;
    $('#s-nextcd').value = S.nextCd;
    $('#s-ambient').dataset.on = S.ambient ? '1' : '0';
    syncLabels();
    refreshCacheInfo();
  }
  function closeSheet() {
    sheetOpen = false;
    el.mask.classList.remove('on');
    el.sheet.classList.remove('on');
    persist();
  }
  function syncLabels() {
    $('#v-glass').textContent = S.glass;
    $('#v-opacity').textContent = S.opacity;
    $('#v-radius').textContent = S.radius;
    $('#v-motion').textContent = S.motion;
    $('#v-bright').textContent = S.brightness;
    $('#v-contrast').textContent = S.contrast;
    $('#v-sat').textContent = S.saturate;
    $('#v-volume').textContent = S.volume;
    $('#v-rate').textContent = (S.rate / 100).toFixed(1) + '×';
    $('#v-subsize').textContent = S.subSize;
    $('#v-subpos').textContent = S.subPos;
    $('#v-subout').textContent = S.subOut;
    $('#v-subdelay').textContent = (S.subDelay > 0 ? '+' : '') + S.subDelay.toFixed(1) + 's';
    $('#v-fade').textContent = S.fade.toFixed(1) + 's';
    $('#v-nextcd').textContent = S.nextCd + 's';
    $('#s-remember').dataset.on = S.remember ? '1' : '0';
    $('#s-autoplay').dataset.on = S.autoplay ? '1' : '0';
    $('#s-savelist').dataset.on = S.saveList ? '1' : '0';
    $$('#s-loop button').forEach((b) => { b.dataset.on = Number(b.dataset.v) === S.loop ? '1' : '0'; });
    $$('#s-subcolor button').forEach((b) => { b.dataset.on = b.dataset.v.toLowerCase() === S.subColor.toLowerCase() ? '1' : '0'; });
    $$('.sheet input[type=range]').forEach(paintRange);
  }

  function paintRange(input) {
    const min = parseFloat(input.min) || 0;
    const max = parseFloat(input.max) || 100;
    const p = ((parseFloat(input.value) - min) / (max - min)) * 100;
    input.style.setProperty('--p', p.toFixed(1));
  }

  function wireSheet() {
    $('#btn-settings').addEventListener('click', openSheet);
    $('#sheetX').addEventListener('click', closeSheet);
    el.mask.addEventListener('click', closeSheet);
    $('#btn-done').addEventListener('click', closeSheet);

    /* 缓存与默认播放器 */
    $('#cacheClear').addEventListener('click', async () => {
      try {
        await invoke('cache_clear');
        await refreshCacheInfo();
        toast('解码缓存已清理');
      } catch (_) { toast('清理失败'); }
    });
    $('#cacheOpen').addEventListener('click', async () => {
      try {
        const p = await invoke('cache_reveal');
        await invoke('reveal', { path: p });
      } catch (_) {}
    });
    $('#setDefault').addEventListener('click', async () => {
      try {
        await invoke('open_default_apps');
        toast('在「默认应用」里选星星视频即可', 3400);
      } catch (_) { toast('打不开系统设置'); }
    });

    const bindRange = (id, key, after) => {
      const input = $('#' + id);
      if (!input) return;
      input.addEventListener('input', () => {
        S[key] = parseFloat(input.value);
        paintRange(input);
        applyLook(); syncLabels(); after && after();
      });
      input.addEventListener('change', () => persist());
    };
    bindRange('s-glass', 'glass');
    bindRange('s-opacity', 'opacity');
    bindRange('s-radius', 'radius');
    bindRange('s-motion', 'motion');
    bindRange('s-contrast', 'contrast');
    bindRange('s-sat', 'saturate');
    bindRange('s-bright', 'brightness', () => { HUD.bright = S.brightness; hudBright && hudBright.paint(); });
    bindRange('s-volume', 'volume', () => {
      HUD.vol = S.volume;
      el.video.volume = S.volume / 100;
      hudVol && hudVol.paint();
    });
    bindRange('s-rate', 'rate', () => { el.video.playbackRate = S.rate / 100; setRate(S.rate, true); });
    bindRange('s-subsize', 'subSize');
    bindRange('s-subpos', 'subPos');
    bindRange('s-subout', 'subOut');
    bindRange('s-subdelay', 'subDelay', () => updateSubs(el.video.currentTime, true));

    const bindSwitch = (id, key) => {
      const b = $('#' + id);
      if (!b) return;
      b.addEventListener('click', () => {
        S[key] = !S[key];
        syncLabels(); persist();
      });
    };
    bindSwitch('s-remember', 'remember');
    bindSwitch('s-autoplay', 'autoplay');
    bindSwitch('s-savelist', 'saveList');

    $$('#s-loop button').forEach((b) => b.addEventListener('click', () => setLoop(Number(b.dataset.v))));
    $$('#s-subcolor button').forEach((b) => b.addEventListener('click', () => {
      S.subColor = b.dataset.v;
      applyLook(); syncLabels(); persist();
    }));

    $('#s-subload').addEventListener('click', async () => {
      try {
        const p = await invoke('pick_subtitle');
        if (p) { await setSubtitle(p, true); }
      } catch (_) { toast('载入字幕失败'); }
    });
    $('#s-subclear').addEventListener('click', () => { clearSubtitle(); persist(); });

    $('#btn-reset').addEventListener('click', () => {
      const pl = S.playlist, lp = S.lastPath, lt = S.lastTime;
      S = { ...DEFAULTS, playlist: pl, lastPath: lp, lastTime: lt };
      applyLook(); syncLabels(); setLoop(S.loop); setRate(S.rate, true);
      HUD.vol = S.volume; HUD.bright = S.brightness;
      hudVol && hudVol.paint(); hudBright && hudBright.paint();
      ['glass', 'opacity', 'radius', 'motion', 'bright', 'contrast', 'sat', 'volume', 'rate', 'subsize', 'subpos', 'subout', 'subdelay']
        .forEach((k) => { const e = $('#s-' + k); if (e) e.value = S[({ bright: 'brightness', sat: 'saturate', subsize: 'subSize', subpos: 'subPos', subout: 'subOut', subdelay: 'subDelay' })[k] || k]; });
      $$('.sheet input[type=range]').forEach(paintRange);
      toast('已恢复默认');
      persist();
    });
  }

  /* ------------------------------------------------------------ 全屏 */
  let isFull = false;
  async function toggleFull() {
    isFull = !isFull;
    let ok = false;
    try {
      await appWindow.setFullscreen(isFull);
      ok = await appWindow.isFullscreen();
    } catch (_) { ok = false; }
    if (!isFull && ok === false) { /* 已经退出，无需处理 */ }
    if (isFull && !ok) {
      try { await document.documentElement.requestFullscreen(); } catch (_) {}
    }
    el.app.classList.toggle('is-full', isFull);
    if (isFull) { npShow(); fsPoke(); }
    else {
      el.np.classList.remove('on');
      clearTimeout(fsIdleT);
      el.app.classList.remove('idle');
    }
    setTimeout(syncMax, 60);
  }

  /* 全屏闲置 2.6s 后控制条淡出，鼠标一动就回来 */
  let fsIdleT = null;
  function fsPoke() {
    el.app.classList.remove('idle');
    clearTimeout(fsIdleT);
    if (!isFull) return;
    fsIdleT = setTimeout(() => {
      if (!isFull) return;
      if (menuOpenFor || sheetOpen || el.controls.contains(document.querySelector('.seek.on'))) { fsPoke(); return; }
      if (el.controls.matches(':hover')) { fsPoke(); return; }
      el.app.classList.add('idle');
    }, 2600);
  }

  /* ------------------------------------------------------------ 快捷键 */
  function wireKeys() {
    document.addEventListener('keydown', (e) => {
      const _t = e.target; if (_t && _t.matches && _t.matches('input, textarea')) return;
      const onBtn = !!(_t && _t.closest && _t.closest('button'));
      if (e.key === 'Escape') {
        if (menuOpenFor) { closeMenu(); return; }
        if (el.pv.classList.contains('on')) { hidePreview(); return; }
        if (el.info.classList.contains('on')) { closeInfo(); return; }
        if (el.queue.classList.contains('on')) { toggleQueue(false); return; }
        if (el.library.classList.contains('on')) { toggleLibrary(false); return; }
        if (sheetOpen) { closeSheet(); return; }
        if (isFull) { toggleFull(); return; }
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'o') { e.preventDefault(); openDialog(); return; }
      if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); shot(); return; }
      if (e.ctrlKey && e.key === 'ArrowLeft') { step(-1); return; }
      if (e.ctrlKey && e.key === 'ArrowRight') { step(1); return; }
      switch (e.code) {
        case 'Space':
          if (onBtn) return; /* 交给按钮自己 */
          e.preventDefault(); togglePlay(); break;
        case 'ArrowLeft': if (el.video.duration) el.video.currentTime -= 5; break;
        case 'ArrowRight': if (el.video.duration) el.video.currentTime += 5; break;
        case 'ArrowUp': e.preventDefault(); hudVol.apply(HUD.vol + 5); hudVol.open(); break;
        case 'ArrowDown': e.preventDefault(); hudVol.apply(HUD.vol - 5); hudVol.open(); break;
        case 'BracketLeft': nudgeRate(-10); break;
        case 'BracketRight': nudgeRate(10); break;
        case 'Comma': frameStep(-1); break;
        case 'Period': frameStep(1); break;
        case 'KeyF': toggleFull(); break;
        case 'KeyV':
          if (cues.length) { clearSubtitle(); toast('字幕已关闭'); }
          else if (S.playlist[listIndex]) findSubFor(S.playlist[listIndex].path).then((ok) => { if (!ok) toast('没找到同名字幕，拖一个字幕进来吧'); });
          break;
        case 'KeyM':
          el.video.muted = !el.video.muted;
          toast(el.video.muted ? '已静音' : '取消静音');
          break;
        case 'KeyL': toggleLibrary(); break;
        case 'KeyQ': toggleQueue(); break;
        case 'KeyP': togglePip(); break;
        case 'KeyT': toggleMini(); break;
        case 'KeyD': toggleFav(); break;
        case 'KeyI': showInfo(); break;
        case 'Tab':
          /* 焦点在列表里时让 Tab 正常走 */
          break;
      }
    });
  }

  /* ------------------------------------------------------------ 多媒体键 */
  function onMediaKey(a) {
    if (a === 'toggle') { togglePlay(); flash(); }
    else if (a === 'next') step(1);
    else if (a === 'prev') step(-1);
    else if (a === 'stop') { if (el.video.src) { el.video.pause(); el.video.currentTime = 0; } }
  }

  /* ------------------------------------------------------------ 彩蛋 */
  function wireEggs() {
    let clicks = 0, t = null;
    $('#brandName').addEventListener('click', () => {
      clicks++;
      clearTimeout(t);
      t = setTimeout(() => (clicks = 0), 1200);
      if (clicks >= 5) {
        clicks = 0;
        toast('✨ 星光不灭 · ZCY 4.0', 2600);
        document.body.classList.add('egg');
        setTimeout(() => document.body.classList.remove('egg'), 2400);
      }
    });
    let buf = '';
    document.addEventListener('keypress', (e) => {
      const _t = e.target; if (_t && _t.matches && _t.matches('input, textarea')) return;
      buf = (buf + e.key.toLowerCase()).slice(-6);
      if (buf.includes('zcy')) {
        buf = '';
        toast('找彩蛋的人，通常都挺会玩 ✨', 2800);
        flash();
      }
    });
  }

  /* ------------------------------------------------------------ 绑定 */
  function wireControls() {
    $('#btn-open').addEventListener('click', openDialog);
    $('#btn-open-empty').addEventListener('click', openDialog);
    $('#btn-add').addEventListener('click', openDialog);
    $('#btn-adddir').addEventListener('click', openFolderDialog);
    $('#btn-play').addEventListener('click', togglePlay);
    $('#tapPlay').addEventListener('click', togglePlay);
    el.stage.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      if (!isFull) { toggleFull(); return; }
      /* 全屏里：左右侧双击 → 快退/快进，中间双击 → 退出全屏 */
      const r = el.stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      if (x > 0.28 && x < 0.72) { toggleFull(); return; }
      if (!el.video.duration) return;
      const d = x <= 0.28 ? -15 : 15;
      el.video.currentTime = clamp(el.video.currentTime + d, 0, el.video.duration);
      toast(d < 0 ? '−15 秒' : '+15 秒', 700);
    });
    $('#btn-prev').addEventListener('click', () => step(-1));
    $('#btn-next').addEventListener('click', () => step(1));
    $('#btn-full').addEventListener('click', toggleFull);
    $('#btn-shot').addEventListener('click', shot);

    $('#btn-rate').addEventListener('click', (e) => {
      e.stopPropagation();
      const opts = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
      showMenu($('#btn-rate'), opts.map((r) => ({
        label: (r === 1 ? '正常速度' : r + '×'),
        k: r === 1 ? '' : '',
        on: Math.abs(S.rate - r * 100) < 1,
        fn: () => setRate(r * 100),
      })).concat([{ sep: true }, { label: '更慢一点', k: '[', fn: () => nudgeRate(-10) }, { label: '更快一点', k: ']', fn: () => nudgeRate(10) }]));
    });

    $('#btn-loop').addEventListener('click', (e) => {
      e.stopPropagation();
      const names = ['不循环', '列表循环', '单集循环'];
      showMenu($('#btn-loop'), names.map((n, i) => ({
        label: n, on: S.loop === i, fn: () => { setLoop(i); toast(n, 1100); },
      })));
    });

    $('#btn-audio').addEventListener('click', (e) => {
      e.stopPropagation();
      const list = mediaTracks.audios || [];
      if (list.length < 2) return;
      showMenu($('#btn-audio'), list.map((t, i) => ({
        label: trackLabel(t, i),
        on: i === audioOrd,
        fn: () => switchAudio(i),
      })));
    });

    $('#btn-sub').addEventListener('click', (e) => {
      e.stopPropagation();
      const emb = (mediaTracks.subs || [])
        .filter((t) => !BITMAP_SUB.includes((t.codec || '').toLowerCase()))
        .map((t) => ({
          label: `内嵌 · ${trackLabel(t, t.ord).replace(/^音轨 /, '')}`,
          fn: async () => {
            const it = S.playlist[listIndex];
            if (!it) return;
            try {
              const p = await invoke('extract_sub', { path: it.path, ord: t.ord });
              await setSubtitle(p, true);
            } catch (err) {
              toast(typeof err === 'string' ? err : '这条字幕抽不出来', 2600);
            }
          },
        }));
      showMenu($('#btn-sub'), [
        { label: '载入字幕…', k: 'V', fn: async () => { try { const p = await invoke('pick_subtitle'); if (p) await setSubtitle(p, true); } catch (_) {} } },
        { label: '用同名文件', fn: () => { if (S.playlist[listIndex]) findSubFor(S.playlist[listIndex].path).then((ok) => { if (!ok) toast('同目录下没找到字幕'); }); } },
        ...emb,
        { label: '关闭字幕', on: !cues.length, fn: clearSubtitle },
        { sep: true },
        { label: '延迟 −0.5s', fn: () => { S.subDelay = clamp(S.subDelay - 0.5, -5, 5); updateSubs(el.video.currentTime, true); toast('字幕延迟 ' + S.subDelay.toFixed(1) + 's'); persist(); } },
        { label: '延迟 +0.5s', fn: () => { S.subDelay = clamp(S.subDelay + 0.5, -5, 5); updateSubs(el.video.currentTime, true); toast('字幕延迟 ' + S.subDelay.toFixed(1) + 's'); persist(); } },
        { sep: true },
        { label: '字号 +', fn: () => { S.subSize = clamp(S.subSize + 2, 14, 40); applyLook(); syncLabels(); persist(); } },
        { label: '字号 −', fn: () => { S.subSize = clamp(S.subSize - 2, 14, 40); applyLook(); syncLabels(); persist(); } },
      ]);
    });

    $('#btn-clear').addEventListener('click', () => {
      if (!S.playlist.length) return;
      S.playlist = [];
      stopVideo();
      listIndex = -1;
      renderList(); persist();
      toast('列表已清空');
    });
    el.plSearch.addEventListener('input', renderList);
    window.addEventListener('beforeunload', () => persist(true));
  }

  function initHud() {
    hudVol = setupHud('vol');
    hudBright = setupHud('bright');
    HUD.vol = S.volume; HUD.bright = S.brightness;
    hudVol.paint(); hudBright.paint();
    el.dim.style.display = 'none';
  }

  /* ============================================================
     5.0 —— 环境取色 / 进度记忆 / 预览帧 / 队列 / 倒计时 /
            全屏信息层 / 迷你 / 信息 / EQ / 海报墙 / 主题 / FLIP
     ============================================================ */

  /* ---------- 主题 ---------- */
  const themeMql = matchMedia('(prefers-color-scheme: light)');
  function applyTheme() {
    const t = S.theme === 'auto' ? (themeMql.matches ? 'light' : 'dark') : S.theme;
    document.documentElement.dataset.theme = t;
    $$('#s-theme button').forEach((b) => { b.dataset.on = b.dataset.v === S.theme ? '1' : '0'; });
  }
  themeMql.addEventListener('change', () => { if (S.theme === 'auto') applyTheme(); });

  /* ---------- 环境取色 ---------- */
  const rgbOf = (hex) => {
    const h = String(hex).trim().replace('#', '');
    if (h.length < 6) return [143, 246, 255];
    const n = parseInt(h.slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const toHex = (c) => '#' + c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  let accentCur = null, accRaf = null, ambientKey = null;

  function readAccent() {
    const cs = getComputedStyle(document.documentElement);
    const g = (k) => rgbOf(cs.getPropertyValue(k) || '#8ff6ff');
    return { a1: g('--a1'), a2: g('--a2'), a3: g('--a3') };
  }

  function setAccent(next, smooth = true) {
    const root = document.documentElement;
    if (!accentCur) accentCur = readAccent();
    const from = { a1: accentCur.a1.slice(), a2: accentCur.a2.slice(), a3: accentCur.a3.slice() };
    cancelAnimationFrame(accRaf);
    if (!smooth || S.motion < 8) {
      accentCur = { a1: next.a1.slice(), a2: next.a2.slice(), a3: next.a3.slice() };
      root.style.setProperty('--a1', toHex(accentCur.a1));
      root.style.setProperty('--a2', toHex(accentCur.a2));
      root.style.setProperty('--a3', toHex(accentCur.a3));
      return;
    }
    const t0 = performance.now(), dur = 640;
    const step = (now) => {
      const k = clamp((now - t0) / dur, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * e);
      accentCur = { a1: mix(from.a1, next.a1), a2: mix(from.a2, next.a2), a3: mix(from.a3, next.a3) };
      root.style.setProperty('--a1', toHex(accentCur.a1));
      root.style.setProperty('--a2', toHex(accentCur.a2));
      root.style.setProperty('--a3', toHex(accentCur.a3));
      if (k < 1) accRaf = requestAnimationFrame(step);
    };
    accRaf = requestAnimationFrame(step);
  }

  function resetAccent() {
    const root = document.documentElement;
    cancelAnimationFrame(accRaf);
    ['--a1', '--a2', '--a3'].forEach((k) => root.style.removeProperty(k));
    accentCur = null; ambientKey = null;
  }

  function rgb2hsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    let h = 0, s = 0;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0));
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }

  function samplePixels(d) {
    const buckets = new Map();
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], G = d[i + 1], B = d[i + 2];
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      if (mx < 36 || mx > 246) continue;
      const sat = mx ? (mx - mn) / mx : 0;
      if (sat < 0.16) continue;
      const key = ((R >> 4) << 8) | ((G >> 4) << 4) | (B >> 4);
      buckets.set(key, (buckets.get(key) || 0) + 1 + sat * 3);
      n++;
    }
    if (n < 22) return null;
    let bk = 0, bv = -1;
    for (const [k, v] of buckets) if (v > bv) { bv = v; bk = k; }
    return [((bk >> 8) & 15) * 16 + 8, ((bk >> 4) & 15) * 16 + 8, (bk & 15) * 16 + 8];
  }

  function paletteFrom(rgb) {
    const [h, s] = rgb2hsl(rgb);
    const S1 = clamp(Math.max(s, 0.52), 0, 0.9);
    return {
      a1: hsl2rgb(h + 18, clamp(S1 * 0.96, 0, 0.95), 0.78),
      a2: hsl2rgb(h - 8, S1, 0.66),
      a3: hsl2rgb(h - 48, clamp(S1 * 0.9, 0, 0.9), 0.62),
    };
  }

  function ambientFor(i, smooth = true) {
    if (!S.ambient) { resetAccent(); return; }
    const it = S.playlist[i];
    if (!it || !it.thumb) return;
    if (ambientKey === it.path) return;
    ambientKey = it.path;
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 26; c.height = 15;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, 26, 15);
        const rgb = samplePixels(g.getImageData(0, 0, 26, 15).data);
        if (rgb) setAccent(paletteFrom(rgb), smooth);
      } catch (_) {}
    };
    img.src = mediaURL(it.thumb);
  }

  function ambientFromVideo() {
    if (!S.ambient) return;
    const v = el.video;
    if (!v.videoWidth) return;
    try {
      const c = document.createElement('canvas');
      c.width = 26; c.height = 15;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(v, 0, 0, 26, 15);
      const rgb = samplePixels(g.getImageData(0, 0, 26, 15).data);
      if (rgb) setAccent(paletteFrom(rgb), true);
    } catch (_) {}
  }

  /* ---------- 每项进度 / 心跳 ---------- */
  function saveProgress() {
    if (listIndex < 0) return;
    const it = S.playlist[listIndex];
    const d = el.video.duration || 0;
    if (!it || !d) return;
    const pr = S.progress[it.path] || (S.progress[it.path] = { t: 0, d, at: Date.now() });
    pr.t = el.video.currentTime; pr.d = d; pr.at = Date.now();
  }

  let lastTickSave = 0;
  function onTick(t, d) {
    if (d && listIndex >= 0) {
      const it = S.playlist[listIndex];
      if (it) {
        const pr = S.progress[it.path] || (S.progress[it.path] = { t: 0, d, at: Date.now() });
        if (el.video.ended || (d - t) > 0.6) { pr.t = t; pr.d = d; pr.at = Date.now(); }
      }
      const cur = el.list.querySelector('.item.playing .prog i');
      if (cur && d) cur.style.width = ((t / d) * 100).toFixed(1) + '%';
    }
    npPaint(t, d);
    miniSync(t, d);
    nextTick(t, d);
    const now = Date.now();
    if (now - lastTickSave > 5000) { lastTickSave = now; persistTimer(); }
  }

  /* ---------- 全屏信息层 ---------- */
  let npHideT = null;
  function npPaint(t, d) {
    const it = S.playlist[listIndex];
    if (!it) return;
    t = t === undefined ? el.video.currentTime : t;
    d = d || el.video.duration || 0;
    $('#npKicker').textContent = currentIsAudio ? '正在播放 · 音频' : '正在播放';
    $('#npTitle').textContent = it.title;
    $('#npBar').style.width = d ? ((t / d) * 100).toFixed(2) + '%' : '0%';
    $('#npCur').textContent = fmt(t);
    $('#npDur').textContent = fmt(d);
  }
  function npShow() {
    if (!isFull) return;
    el.np.classList.add('on');
    clearTimeout(npHideT);
    npHideT = setTimeout(() => el.np.classList.remove('on'), 3200);
  }

  /* ---------- 片尾倒计时 ---------- */
  const ncDismissed = new Set();
  let ncOn = false;
  function nextCandidate() {
    if (S.queue.length) {
      const i = S.playlist.findIndex((x) => x.path === S.queue[0]);
      if (i >= 0) return i;
    }
    if (listIndex >= 0 && listIndex < S.playlist.length - 1) return listIndex + 1;
    if (S.loop === 1 && S.playlist.length && listIndex === S.playlist.length - 1) return 0;
    return -1;
  }
  function nextTick(t, d) {
    if (!S.nextCd || !d || listIndex < 0) return;
    const cur = S.playlist[listIndex];
    if (!cur || ncDismissed.has(cur.path)) return;
    const left = d - t;
    const ni = nextCandidate();
    if (ni < 0) return;
    if (left <= S.nextCd && left > 0.5) {
      if (!ncOn) {
        ncOn = true;
        $('#ncName').textContent = S.playlist[ni].title;
        el.nextCard.classList.add('on');
      }
      const k = clamp(left / S.nextCd, 0, 1);
      $('#ncRing').style.strokeDashoffset = (119.4 * (1 - k)).toFixed(1);
      $('#ncNum').textContent = String(Math.max(1, Math.ceil(left)));
    } else if (left > S.nextCd + 2 && ncOn) {
      hideNextCard();
    }
  }
  function hideNextCard() { ncOn = false; el.nextCard.classList.remove('on'); }

  /* ---------- 悬停预览帧 ---------- */
  let previewBusy = false;
  function seekTo_(v, t) {
    return new Promise((res) => {
      let done = false;
      const fin = () => { if (done) return; done = true; v.removeEventListener('seeked', fin); res(); };
      v.addEventListener('seeked', fin);
      try { v.currentTime = t; } catch (_) { fin(); }
      setTimeout(fin, 1400);
    });
  }
  /* 预览帧是个「重活」（要来回 seek 十次），启动时先不抢 CPU，
     等界面空下来再慢慢抽；鼠标一悬到进度条上则立刻开始。 */
  let pvTimer = null;
  function schedulePreview(delay) {
    if (pvTimer) return;
    const run = () => { pvTimer = null; if (el.video.paused) ensurePreview(); };
    if (delay) { pvTimer = setTimeout(run, delay); return; }
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
    pvTimer = idle(run, { timeout: 8000 });
  }
  async function ensurePreview() {
    const it = S.playlist[listIndex];
    if (!it || !it.path || isAudio(it.path)) return;
    if (S.pv[it.path] && S.pv[it.path].length) return;
    if (previewBusy) return;
    const v = el.video;
    if (!v.duration || !v.videoWidth || !v.paused) return;
    previewBusy = true;
    const wasTime = v.currentTime;
    try {
      const N = 10;
      const c = document.createElement('canvas');
      c.width = 176; c.height = 99;
      const g = c.getContext('2d', { willReadFrequently: true });
      const out = [];
      for (let k = 1; k <= N; k++) {
        await seekTo_(v, v.duration * k / (N + 1));
        g.drawImage(v, 0, 0, c.width, c.height);
        out.push(c.toDataURL('image/jpeg', 0.6).split(',')[1]);
      }
      const paths = await invoke('save_frames', { key: hashKey(it.path), frames: out });
      if (Array.isArray(paths) && paths.length) { S.pv[it.path] = paths; persistTimer(); }
    } catch (_) {}
    try { v.currentTime = wasTime; } catch (_) {}
    previewBusy = false;
  }
  function showPreview(p, rect) {
    const it = S.playlist[listIndex];
    if (!it) return;
    const frames = S.pv[it.path];
    if (!frames || !frames.length) return;
    const idx = clamp(Math.floor(p * frames.length), 0, frames.length - 1);
    const img = $('#pvImg');
    const src = mediaURL(frames[idx]);
    if (img.dataset.src !== src) { img.dataset.src = src; img.src = src; }
    $('#pvTime').textContent = fmt(p * (el.video.duration || 0));
    const w = 168;
    el.pv.style.left = clamp(rect.left + p * rect.width - w / 2, 8, innerWidth - w - 8) + 'px';
    el.pv.style.top = (rect.top - (el.pv.offsetHeight || 112) - 10) + 'px';
    el.pv.classList.add('on');
    el.app.classList.add('scrubbing');
  }
  function hidePreview() {
    el.pv.classList.remove('on');
    el.app.classList.remove('scrubbing');
  }

  /* ---------- 队列 ---------- */
  let dragK = -1;
  function queueAdd(path) {
    if (!path) path = S.playlist[listIndex] && S.playlist[listIndex].path;
    if (!path) { toast('先放点东西进来'); return; }
    if (S.queue.includes(path)) { toast('已经在队列里了', 1100); return; }
    S.queue.push(path);
    renderQueue(); persist();
    toast('已加入「接下来播放」');
  }
  function renderQueue() {
    const list = $('#qList');
    const badge = $('#qBadge');
    badge.textContent = String(S.queue.length);
    badge.classList.toggle('on', S.queue.length > 0);
    list.innerHTML = '';
    if (!S.queue.length) {
      list.innerHTML = '<li class="q-empty">队列是空的<br>右键列表项 →「加入播放队列」</li>';
      return;
    }
    S.queue.forEach((p, k) => {
      const i = S.playlist.findIndex((x) => x.path === p);
      const title = i >= 0 ? S.playlist[i].title : baseName(p);
      const li = document.createElement('li');
      li.className = 'q-item';
      li.draggable = true;
      li.dataset.k = String(k);
      li.innerHTML = `<span class="qi-grip">⠿</span><span class="qi-t">${escapeHTML(title)}</span>`
        + `<button class="qi-x" data-tip="移出队列"><svg viewBox="0 0 12 12"><path d="M3.4 3.4l5.2 5.2M8.6 3.4L3.4 8.6"/></svg></button>`;
      li.addEventListener('click', (e) => {
        if (e.target.closest('.qi-x')) { e.stopPropagation(); S.queue.splice(k, 1); renderQueue(); persist(); return; }
        S.queue.splice(k, 1); renderQueue(); persist();
        if (i >= 0) playAt(i);
      });
      li.addEventListener('dragstart', (e) => {
        dragK = k; li.classList.add('drag');
        try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(k)); } catch (_) {}
      });
      li.addEventListener('dragend', () => {
        li.classList.remove('drag');
        $$('#qList .q-item').forEach((x) => x.classList.remove('over'));
      });
      li.addEventListener('dragover', (e) => { e.preventDefault(); li.classList.add('over'); });
      li.addEventListener('dragleave', () => li.classList.remove('over'));
      li.addEventListener('drop', (e) => {
        e.preventDefault(); li.classList.remove('over');
        const from = dragK; dragK = -1;
        if (from < 0 || from === k) return;
        const [m] = S.queue.splice(from, 1);
        S.queue.splice(k, 0, m);
        renderQueue(); persist();
      });
      list.appendChild(li);
    });
  }
  function playNextFromQueue() {
    while (S.queue.length) {
      const p = S.queue.shift();
      const i = S.playlist.findIndex((x) => x.path === p);
      renderQueue(); persist();
      if (i >= 0) { playAt(i); return true; }
    }
    return false;
  }
  function toggleQueue(force) {
    const on = force === undefined ? !el.queue.classList.contains('on') : force;
    el.queue.classList.toggle('on', on);
    if (on) { renderQueue(); if (el.library.classList.contains('on')) toggleLibrary(false); }
  }

  /* ---------- 媒体库 ---------- */
  let libTab = 'all';
  function renderLibrary() {
    const grid = $('#libGrid');
    let rows = S.playlist.map((it, i) => ({ it, i }));
    if (libTab === 'fav') rows = rows.filter(({ it }) => S.fav.includes(it.path));
    if (libTab === 'unfinished') rows = rows.filter(({ it }) => {
      const pr = S.progress[it.path];
      return pr && pr.d > 0 && pr.t / pr.d > 0.02 && pr.t / pr.d < 0.97;
    });
    if (libTab === 'recent') rows = rows.slice().sort((a, b) => (S.progress[b.it.path] ? S.progress[b.it.path].at || 0 : 0) - (S.progress[a.it.path] ? S.progress[a.it.path].at || 0 : 0));
    $('#libCount').textContent = rows.length + ' 个';
    grid.innerHTML = '';
    const empty = $('#libEmpty');
    empty.classList.toggle('on', rows.length === 0);
    empty.textContent = libTab === 'fav' ? '还没有收藏，列表里点 ♥' : libTab === 'unfinished' ? '没有看到一半的' : '这里还没有内容';
    for (const { it, i } of rows) {
      const pr = S.progress[it.path];
      const pct = pr && pr.d ? clamp(pr.t / pr.d, 0, 1) : 0;
      const card = document.createElement('div');
      card.className = 'lib-card';
      card.tabIndex = 0;
      card.innerHTML = `
        <div class="lib-shot"${it.thumb ? ` style="background-image:url('${mediaURL(it.thumb)}')"` : ''}>
          ${it.thumb ? '' : '<div class="lib-fallback">暂无预览</div>'}
          <div class="lib-play"><i><svg viewBox="0 0 24 24"><path d="M8 5.5v13L19 12Z"/></svg></i></div>
          <button class="lib-fav${S.fav.includes(it.path) ? ' on' : ''}" data-tip="收藏"><svg viewBox="0 0 24 24"><path d="M12 20.3l-1.1-1C6 15 3.5 12.6 3.5 9.4A4.4 4.4 0 0112 7.2a4.4 4.4 0 018.5 2.2c0 3.2-2.5 5.6-7.4 9.9l-1.1 1z"/></svg></button>
          ${pct > 0.01 ? `<div class="lib-bar"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>` : ''}
        </div>
        <div class="lib-meta">
          <div class="lib-name">${escapeHTML(it.title)}</div>
          <div class="lib-sub">${isAudio(it.path) ? '音频' : (extOf(it.path) || 'video').toUpperCase()}${pr && pr.d ? ` · ${fmt(pr.d)}` : ''}</div>
        </div>`;
      card.addEventListener('click', (e) => {
        if (e.target.closest('.lib-fav')) { e.stopPropagation(); toggleFav(it.path); return; }
        playAt(i, { from: card.querySelector('.lib-shot').getBoundingClientRect(), thumb: it.thumb });
        toggleLibrary(false);
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); playAt(i, { from: card.getBoundingClientRect(), thumb: it.thumb }); toggleLibrary(false); }
      });
      grid.appendChild(card);
    }
  }
  function toggleLibrary(force) {
    const on = force === undefined ? !el.library.classList.contains('on') : force;
    el.library.classList.toggle('on', on);
    if (on) { renderLibrary(); if (el.queue.classList.contains('on')) toggleQueue(false); }
  }

  /* ---------- 收藏 ---------- */
  function toggleFav(path) {
    if (!path) path = S.playlist[listIndex] && S.playlist[listIndex].path;
    if (!path) { toast('还没有播放文件'); return; }
    const i = S.fav.indexOf(path);
    if (i >= 0) { S.fav.splice(i, 1); toast('已取消收藏', 1000); }
    else { S.fav.push(path); toast('已收藏 ♥', 1000); }
    renderList(); persist();
    if (el.library.classList.contains('on')) renderLibrary();
  }

  /* ---------- 文件信息 ---------- */
  const fmtSize = (n) => n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB'
    : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  async function showInfoAt(i) {
    if (i === undefined) i = listIndex;
    const it = S.playlist[i];
    if (!it) { toast('还没有播放文件'); return; }
    let size = 0;
    try { size = await invoke('file_size', { path: it.path }); } catch (_) {}
    const live = i === listIndex;
    const dur = live ? (el.video.duration || 0) : ((S.progress[it.path] || {}).d || 0);
    const rows = [
      ['文件名', baseName(it.path)],
      ['位置', dirName(it.path)],
      ['大小', size ? fmtSize(size) : '—'],
      ['时长', dur ? fmt(dur) : '—'],
      ['分辨率', (live && el.video.videoWidth) ? `${el.video.videoWidth} × ${el.video.videoHeight}` : '—'],
      ['平均码率', (size && dur) ? Math.round(size * 8 / dur / 1000) + ' kbps' : '—'],
      ['格式', (extOf(it.path) || '—').toUpperCase()],
      ['当前速度', (S.rate / 100).toFixed(2) + '×'],
      ['字幕', (live && cues.length) ? cues.length + ' 条' : '无'],
    ];
    $('#infoBody').innerHTML = rows
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHTML(String(v))}</dd></div>`)
      .join('');
    el.info.dataset.path = it.path;
    el.info.classList.add('on');
    if (el.queue.classList.contains('on')) toggleQueue(false);
  }
  function showInfo() { showInfoAt(listIndex); }
  function closeInfo() { el.info.classList.remove('on'); }

  /* ---------- 迷你播放器 ---------- */
  let miniPrev = null;
  async function toggleMini(force) {
    if (!appWindow) return;
    const on = force === undefined ? !document.body.classList.contains('is-mini') : force;
    if (on) {
      try {
        const s = await appWindow.innerSize();
        const dpr = window.devicePixelRatio || 1;
        miniPrev = { w: Math.round(s.width / dpr), h: Math.round(s.height / dpr) };
      } catch (_) { miniPrev = { w: 1000, h: 620 }; }
      if (sheetOpen) closeSheet();
      toggleLibrary(false); toggleQueue(false); closeInfo(); hidePreview();
      document.body.classList.add('is-mini');
      try {
        const { LogicalSize } = T.window;
        await appWindow.setSize(new LogicalSize(430, 112));
        await appWindow.setAlwaysOnTop(true);
      } catch (_) {}
      miniSync();
    } else {
      document.body.classList.remove('is-mini');
      try {
        const { LogicalSize } = T.window;
        if (miniPrev) await appWindow.setSize(new LogicalSize(Math.max(820, miniPrev.w), Math.max(500, miniPrev.h)));
        await appWindow.setAlwaysOnTop(false);
        await appWindow.show(); await appWindow.setFocus();
      } catch (_) {}
    }
  }
  function miniSync(t, d) {
    if (!document.body.classList.contains('is-mini')) return;
    const it = S.playlist[listIndex];
    $('#mnTitle').textContent = it ? it.title : '没有正在播放的文件';
    t = t === undefined ? el.video.currentTime : t;
    d = d || el.video.duration || 0;
    $('#mnProg').style.width = d ? ((t / d) * 100).toFixed(2) + '%' : '0%';
    $('#mnCover').style.backgroundImage = it && it.thumb ? `url('${mediaURL(it.thumb)}')` : 'none';
  }

  /* ---------- 画中画 ---------- */
  async function togglePip() {
    const v = el.video;
    if (!v.videoWidth) { toast('还没有画面'); return; }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch (_) { toast('这个格式不支持画中画'); }
  }

  /* ---------- 声音：淡入淡出 + 10 段 EQ ---------- */
  let actx = null, gainNode = null, eqNodes = [], audioBroken = false, hadGesture = false;
  const markGesture = () => {
    hadGesture = true;
    if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
  };
  window.addEventListener('pointerdown', markGesture);
  window.addEventListener('keydown', markGesture);
  const EQ_FREQS = [60, 120, 250, 500, 1000, 2000, 4000, 8000, 12000, 16000];
  const EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    pop: [3, 2, 1, 0, -1, -1, 0, 2, 3, 3],
    rock: [5, 4, 3, 1, -1, -2, 0, 3, 5, 5],
    vocal: [-2, -1, 2, 4, 5, 4, 2, 0, -1, -2],
    bass: [7, 6, 5, 3, 1, 0, 0, 0, 0, 0],
  };
  function audioGraph() {
    if (actx || audioBroken) return actx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC();
      const src = actx.createMediaElementSource(el.video);
      gainNode = actx.createGain();
      eqNodes = EQ_FREQS.map((f) => {
        const n = actx.createBiquadFilter();
        n.type = 'peaking'; n.frequency.value = f; n.Q.value = 1.0; n.gain.value = 0;
        return n;
      });
      let node = src;
      eqNodes.forEach((n) => { node.connect(n); node = n; });
      node.connect(gainNode);
      gainNode.connect(actx.destination);
      applyEq();
    } catch (_) { audioBroken = true; actx = null; gainNode = null; eqNodes = []; }
    return actx;
  }
  function applyEq() {
    if (!eqNodes.length) return;
    eqNodes.forEach((n, i) => { n.gain.value = S.eq ? (S.eqBands[i] || 0) : 0; });
  }
  function softPlay() {
    /* 只在用户真的点过之后才建音频图，否则自动播放会被浏览器策略静音 */
    if (hadGesture && (S.fade > 0 || S.eq)) audioGraph();
    if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
    if (gainNode && actx) {
      const now = actx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      if (S.fade > 0) {
        gainNode.gain.setValueAtTime(0.0001, now);
        gainNode.gain.exponentialRampToValueAtTime(1, now + Math.max(0.06, S.fade));
      } else {
        gainNode.gain.setValueAtTime(1, now);
      }
    }
    el.video.play().catch(() => showTapPlay(true));
  }
  function softPause() {
    const v = el.video;
    if (!v.src) return;
    if (gainNode && actx && S.fade > 0) {
      const now = actx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(Math.max(gainNode.gain.value, 0.0001), now);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.06, S.fade));
      setTimeout(() => { if (!v.paused) v.pause(); }, S.fade * 1000 + 40);
    } else {
      v.pause();
    }
  }

  /* ---------- 共享元素转场 ---------- */
  function flipFrom(rect, thumb) {
    if (!rect || S.motion < 8) return;
    const stage = el.stage.getBoundingClientRect();
    if (!stage.width || !stage.height) return;
    const ghost = document.createElement('div');
    ghost.className = 'flip-ghost';
    if (thumb) ghost.style.backgroundImage = `url('${mediaURL(thumb)}')`;
    ghost.style.left = rect.left + 'px';
    ghost.style.top = rect.top + 'px';
    ghost.style.width = rect.width + 'px';
    ghost.style.height = rect.height + 'px';
    document.body.appendChild(ghost);
    const dx = (stage.left + stage.width / 2) - (rect.left + rect.width / 2);
    const dy = (stage.top + stage.height / 2) - (rect.top + rect.height / 2);
    const sx = Math.max(1, stage.width / rect.width);
    const sy = Math.max(1, stage.height / rect.height);
    const anim = ghost.animate([
      { transform: 'translate(0,0) scale(1,1)', opacity: 0.92, borderRadius: '12px' },
      { transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})`, opacity: 0, borderRadius: '4px' },
    ], { duration: 430, easing: 'cubic-bezier(.32,0,.18,1)' });
    anim.onfinish = () => ghost.remove();
    setTimeout(() => ghost.remove(), 800);
  }

  /* ---------- 5.0 绑定 ---------- */
  function wireV5() {
    /* 顶栏 */
    $('#btn-lib').addEventListener('click', (e) => { e.stopPropagation(); toggleLibrary(); });
    $('#btn-queue').addEventListener('click', (e) => { e.stopPropagation(); toggleQueue(); });
    $('#libClose').addEventListener('click', () => toggleLibrary(false));
    $('#qClose').addEventListener('click', () => toggleQueue(false));
    $('#qClear').addEventListener('click', () => { S.queue = []; renderQueue(); persist(); });
    $$('#libTabs button').forEach((b) => b.addEventListener('click', () => {
      libTab = b.dataset.t;
      $$('#libTabs button').forEach((x) => { x.dataset.on = x === b ? '1' : '0'; });
      renderLibrary();
    }));

    /* 更多 */
    $('#btn-more').addEventListener('click', (e) => {
      e.stopPropagation();
      showMenu($('#btn-more'), [
        { label: '画中画', k: 'P', fn: togglePip },
        { label: '迷你播放器', k: 'T', fn: () => toggleMini() },
        { sep: true },
        { label: '播放队列', k: 'Q', fn: () => toggleQueue() },
        { label: '媒体库', k: 'L', fn: () => toggleLibrary() },
        { label: '文件信息', k: 'I', fn: showInfo },
        { sep: true },
        { label: errFav(), k: 'D', fn: () => toggleFav() },
        { label: '截图保存', k: 'Ctrl+S', fn: shot },
      ]);
    });

    /* 倒计时卡 */
    $('#ncPlay').addEventListener('click', () => {
      const ni = nextCandidate();
      hideNextCard();
      if (ni >= 0) playAt(ni);
    });
    $('#ncCancel').addEventListener('click', () => {
      const cur = S.playlist[listIndex];
      if (cur) ncDismissed.add(cur.path);
      hideNextCard();
    });

    /* 信息 */
    $('#infoX').addEventListener('click', closeInfo);
    $('#infoCopy').addEventListener('click', async () => {
      const p = el.info.dataset.path || '';
      try { await navigator.clipboard.writeText(p); toast('路径已复制'); }
      catch (_) { toast('复制失败'); }
    });
    $('#infoReveal').addEventListener('click', () => {
      const p = el.info.dataset.path || '';
      if (p) invoke('reveal', { path: p }).catch(() => {});
    });

    /* 迷你 */
    $('#mnPlay').addEventListener('click', togglePlay);
    $('#mnPrev').addEventListener('click', () => step(-1));
    $('#mnNext').addEventListener('click', () => step(1));
    $('#mnRestore').addEventListener('click', () => toggleMini(false));

    /* 主题 */
    $$('#s-theme button').forEach((b) => b.addEventListener('click', () => {
      S.theme = b.dataset.v;
      applyTheme(); persist();
      $$('#s-theme button').forEach((x) => { x.dataset.on = x === b ? '1' : '0'; });
    }));

    /* 环境取色 */
    $('#s-ambient').addEventListener('click', () => {
      S.ambient = !S.ambient;
      $('#s-ambient').dataset.on = S.ambient ? '1' : '0';
      if (S.ambient) { ambientKey = null; ambientFor(listIndex, true); } else resetAccent();
      persist();
    });

    /* 淡入淡出 / 片尾倒计时 */
    const bindRange2 = (id, key, after) => {
      const input = $('#' + id);
      if (!input) return;
      input.addEventListener('input', () => {
        S[key] = parseFloat(input.value);
        paintRange(input); after && after(); persistTimer();
      });
    };
    bindRange2('s-fade', 'fade', () => { const v = $('#v-fade'); if (v) v.textContent = S.fade.toFixed(1) + 's'; });
    bindRange2('s-nextcd', 'nextCd', () => { const v = $('#v-nextcd'); if (v) v.textContent = S.nextCd + 's'; });

    /* EQ */
    function buildEq() {
      const box = $('#eqBands');
      if (!box || box.dataset.built) return;
      box.innerHTML = '';
      EQ_FREQS.forEach((f, i) => {
        const d = document.createElement('div');
        d.className = 'eq-band';
        const lab = f >= 1000 ? (f / 1000) + 'k' : String(f);
        d.innerHTML = `<input type="range" min="-12" max="12" step="1" data-i="${i}" value="${S.eqBands[i] || 0}"><b>${lab}</b>`;
        const inp = d.querySelector('input');
        inp.addEventListener('input', () => {
          S.eqBands[i] = parseFloat(inp.value);
          S.eqPreset = 'custom';
          if (!S.eq) { S.eq = true; $('#s-eq').dataset.on = '1'; $('#eqWrap').classList.add('on'); }
          applyEq(); syncEq(); persistTimer();
        });
        box.appendChild(d);
      });
      box.dataset.built = '1';
      syncEq();
    }
    function syncEq() {
      const wrap = $('#eqWrap');
      if (wrap) wrap.classList.toggle('on', !!S.eq);
      const sw = $('#s-eq');
      if (sw) sw.dataset.on = S.eq ? '1' : '0';
      $$('#eqPresets button').forEach((b) => { b.dataset.on = b.dataset.p === S.eqPreset ? '1' : '0'; });
      $$('#eqBands input').forEach((inp) => {
        const i = Number(inp.dataset.i);
        inp.value = S.eqBands[i] || 0;
      });
    }
    $$('#eqPresets button').forEach((b) => b.addEventListener('click', () => {
      const p = b.dataset.p;
      S.eqPreset = p;
      S.eqBands = (EQ_PRESETS[p] || EQ_PRESETS.flat).slice();
      S.eq = true;
      audioGraph(); applyEq(); syncEq(); persist();
    }));
    $('#s-eq').addEventListener('click', () => {
      S.eq = !S.eq;
      if (S.eq) audioGraph();
      applyEq(); syncEq(); persist();
    });

    /* 全屏时动一下鼠标，信息层冒出来，控制条也从"隐去"状态回来 */
    el.app.addEventListener('mousemove', () => { fsPoke(); if (isFull) npShow(); });
    el.app.addEventListener('pointerdown', fsPoke);
    window.addEventListener('wheel', () => { if (isFull) fsPoke(); }, { passive: true });
    window.addEventListener('keydown', () => { if (isFull) fsPoke(); });

    buildEq();
    syncEq();
    applyTheme();
    $('#s-ambient').dataset.on = S.ambient ? '1' : '0';
    const fv = $('#v-fade'); if (fv) fv.textContent = S.fade.toFixed(1) + 's';
    const nv = $('#v-nextcd'); if (nv) nv.textContent = S.nextCd + 's';
    const sf = $('#s-fade'); if (sf) sf.value = S.fade;
    const sn = $('#s-nextcd'); if (sn) sn.value = S.nextCd;
    $$('#s-fade, #s-nextcd').forEach(paintRange);
    renderQueue();
    renderLibrary();
    miniSync();
  }
  function errFav() {
    const cur = S.playlist[listIndex];
    return cur && S.fav.includes(cur.path) ? '取消收藏' : '收藏';
  }

  /* ------------------------------------------------------------ 光标跟随光晕 */
  function wireGlow() {
    const R = 132;               /* 光照半径（越大，影响范围越广） */
    const zones = [el.controls, $('.titlebar')].filter(Boolean);
    zones.forEach((z) => {
      let rects = [];
      const items = () => $$('button', z).filter((b) => b.offsetParent !== null);
      const measure = () => {
        rects = items().map((b) => ({ el: b, r: b.getBoundingClientRect() }));
      };
      const clear = () => items().forEach((b) => b.style.removeProperty('--lit'));

      z.addEventListener('pointerenter', () => { measure(); z.classList.add('spot'); });
      z.addEventListener('pointerleave', () => { z.classList.remove('spot'); clear(); });
      z.addEventListener('pointermove', (e) => {
        if (!rects.length) measure();
        const row = z.querySelector('.btn-row') || z;
        const rr = row.getBoundingClientRect();
        row.style.setProperty('--mx', (e.clientX - rr.left).toFixed(1) + 'px');
        row.style.setProperty('--my', (e.clientY - rr.top).toFixed(1) + 'px');
        for (const it of rects) {
          const cx = it.r.left + it.r.width / 2;
          const cy = it.r.top + it.r.height / 2;
          const d = Math.hypot(e.clientX - cx, e.clientY - cy);
          const t = Math.max(0, 1 - d / R);
          it.el.style.setProperty('--lit', (t * t * (3 - 2 * t)).toFixed(3));
        }
      });
      window.addEventListener('resize', measure);
      setInterval(measure, 1500);   /* 面板开合/窗口变化后重新量一遍 */
    });
  }

  /* ------------------------------------------------------------ 启动 */
  async function boot() {
    await loadState();
    applyLook();
    wireWindow();
    wireControls();
    wireSplitter();
    wireSheet();
    wireV5();
    wireGlow();
    wireKeys();
    wireEggs();
    initHud();
    setLoop(S.loop);
    setRate(S.rate, true);
    renderList();
    playSplash();

    try {
      const argv = await invoke('startup_files');
      if (argv?.length) await handlePaths(argv, true);
    } catch (_) {}

    // 第二个实例把文件递过来
    try {
      T?.event?.listen?.('open-files', (e) => {
        const files = e.payload || [];
        if (files.length) { handlePaths(files, true); toast('已从另一个窗口接收文件'); }
      });
      T?.event?.listen?.('media-key', (e) => onMediaKey(e.payload));
    } catch (_) {}

    // 开屏先把界面画干净，恢复上一部片子放到开屏末尾再做，避免解码抢帧
    setTimeout(() => {
      if (!S.playlist.length) { setTimeout(playEmptyWord, 1600); return; }
      if (S.lastPath) {
        const i = S.playlist.findIndex((x) => x.path === S.lastPath);
        if (i >= 0) { playAt(i, { autoplay: false, resume: !!S.remember }); return; }
      }
      playAt(0, { autoplay: false });
    }, 620);

    try { await appWindow.show(); await appWindow.setFocus(); } catch (_) {}

    window.__dbg = {
      S: () => S, vol: () => HUD.vol, bright: () => HUD.bright,
      idx: () => listIndex, v: () => el.video.currentTime,
      rate: () => el.video.playbackRate, cues: () => cues.length,
      sub: () => el.subs.textContent, loop: () => S.loop,
      files: (arr) => handlePaths(arr, true),
      playIdx: (i) => playAt(i),
      play: () => togglePlay(),
      menu: (id) => document.getElementById(id).click(),
      media: (a) => onMediaKey(a),
      /* 5.0 */
      lib: (f) => toggleLibrary(f),
      queue: (f) => toggleQueue(f),
      qadd: (p) => queueAdd(p),
      fav: (p) => toggleFav(p),
      info: (i) => showInfoAt(i),
      mini: (f) => toggleMini(f),
      pip: () => togglePip(),
      theme: (t) => { if (t) S.theme = t; applyTheme(); return document.documentElement.dataset.theme; },
      accent: () => ({ cur: accentCur, key: ambientKey }),
      next: () => nextCandidate(),
      nc: () => ({ on: ncOn, off: $('#ncRing').style.strokeDashoffset, num: $('#ncNum').textContent }),
      pv: () => Object.keys(S.pv).length,
      prog: () => S.progress,
      eq: () => ({ on: S.eq, preset: S.eqPreset, bands: S.eqBands.slice(), actx: actx ? actx.state : null }),
      eqBand: (i, v) => { S.eqBands[i] = v; S.eq = true; audioGraph(); applyEq(); },
      fade: (v) => { S.fade = v; return S.fade; },
      soft: (which) => (which === 'pause' ? softPause() : softPlay()),
    };
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
