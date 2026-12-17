import fs from 'node:fs';
const PORT = 9222;
const OUT = 'C:/Users/Administrator/Doubao/chats/2026-12-14/new-chat/StarVideo/tools/shots';
async function targets() {
  for (let i = 0; i < 30; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json`); const l = await r.json(); if (l.length) return l; } catch (_) {}
    await new Promise(r => setTimeout(r, 400));
  }
  throw new Error('no cdp');
}
function client(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url); let id = 0; const w = new Map(); const logs = [];
    ws.onopen = () => res({
      send: (m, p = {}) => new Promise((ok, no) => { const mid = ++id; w.set(mid, { ok, no }); ws.send(JSON.stringify({ id: mid, method: m, params: p })); }),
      logs, close: () => ws.close(),
    });
    ws.onerror = rej;
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && w.has(m.id)) { const q = w.get(m.id); w.delete(m.id); m.error ? q.no(new Error(JSON.stringify(m.error))) : q.ok(m.result); }
      else if (m.method === 'Runtime.exceptionThrown') logs.push('EX: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    };
  });
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const main = async () => {
  const list = await targets();
  const page = list.find(t => t.type === 'page') || list[0];
  const c = await client(page.webSocketDebuggerUrl);
  await c.send('Runtime.enable');
  const ev = async (e) => {
    const r = await c.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return 'ERR: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async (n) => {
    const r = await c.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.data, 'base64'));
    console.log('shot ->', n);
  };

  console.log('theme:', await ev(`document.documentElement.dataset.theme`));
  console.log('layout:', await ev(`JSON.stringify({
    queue: document.getElementById('queue').getBoundingClientRect().bottom,
    controlsTop: document.querySelector('.controls').getBoundingClientRect().top,
    vh: innerHeight
  })`));

  // 全屏
  await ev(`document.getElementById('btn-full').click()`);
  await sleep(1800);
  console.log('fullscreen:', await ev(`JSON.stringify({full: !!window.__TAURI__ && true, w: innerWidth, h: innerHeight, cls: document.getElementById('app').className})`));
  await ev(`document.getElementById('stage').dispatchEvent(new MouseEvent('mousemove',{bubbles:true}))`);
  await sleep(600);
  await shot('j1-fullscreen');
  await ev(`document.getElementById('btn-full').click()`);
  await sleep(1200);
  console.log('restored:', await ev(`JSON.stringify({w: innerWidth, h: innerHeight, cls: document.getElementById('app').className})`));

  // 悬停预览帧
  await ev(`document.getElementById('video').pause()`);
  await sleep(900);
  const pvInfo = await ev(`(()=>{
    const s=document.getElementById('seek'); const r=s.getBoundingClientRect();
    s.dispatchEvent(new MouseEvent('mousemove',{bubbles:true, clientX:r.left+r.width*0.55, clientY:r.top+5}));
    const pv=document.getElementById('pv');
    return JSON.stringify({cls:pv.className, left:pv.style.left, top:pv.style.top, src:(document.getElementById('pvImg').getAttribute('src')||'').slice(0,60), frames: Object.keys(window.__dbg.S().pv).length});
  })()`);
  console.log('preview:', pvInfo);
  await sleep(400);
  await shot('j2-preview');
  await ev(`document.getElementById('seek').dispatchEvent(new MouseEvent('mouseleave',{bubbles:true}))`);

  // 浅色主题下的设置（滚到声音那组）
  await ev(`__dbg.theme('light')`);
  await ev(`document.getElementById('btn-settings').click()`);
  await sleep(700);
  await ev(`document.getElementById('s-eq').click()`);
  await sleep(300);
  await ev(`(()=>{const b=document.getElementById('sheetBody'); b.scrollTop = b.scrollHeight*0.62;})()`);
  await sleep(500);
  await shot('j3-light-eq');
  console.log('labels:', await ev(`(()=>{const s=[...document.querySelectorAll('.sheet .row > span')].slice(0,4);return JSON.stringify(s.map(x=>getComputedStyle(x).color));})()`));
  await ev(`document.getElementById('sheetX').click()`);
  await ev(`__dbg.theme('dark')`);
  await sleep(400);

  // 音频图
  console.log('audio:', await ev(`JSON.stringify({eq: __dbg.eq()})`));
  await ev(`__dbg.soft('play')`);
  await sleep(800);
  console.log('audio2:', await ev(`JSON.stringify(__dbg.eq())`));
  await ev(`__dbg.soft('pause')`);

  // 迷你
  await ev(`__dbg.mini(true)`);
  await sleep(1600);
  console.log('mini:', await ev(`JSON.stringify({cls: document.body.className, w: innerWidth, h: innerHeight, title: document.getElementById('mnTitle').textContent})`));
  await shot('j4-mini');
  await ev(`__dbg.mini(false)`);
  await sleep(1400);
  console.log('back:', await ev(`JSON.stringify({cls: document.body.className, w: innerWidth, h: innerHeight})`));

  console.log('logs:', JSON.stringify(c.logs.slice(-10)));
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
