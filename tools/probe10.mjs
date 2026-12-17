const PORT = 9222;
async function targets() {
  for (let i = 0; i < 25; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json`); const l = await r.json(); if (l.length) return l; } catch (_) {}
    await new Promise(r => setTimeout(r, 400));
  }
  throw new Error('no cdp');
}
function client(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url); let id = 0; const w = new Map();
    ws.onopen = () => res({
      send: (m, p = {}) => new Promise((ok, no) => { const mid = ++id; w.set(mid, { ok, no }); ws.send(JSON.stringify({ id: mid, method: m, params: p })); }),
      close: () => ws.close(),
    });
    ws.onerror = rej;
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && w.has(m.id)) { const q = w.get(m.id); w.delete(m.id); m.error ? q.no(new Error(JSON.stringify(m.error))) : q.ok(m.result); } };
  });
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const fs = await import('node:fs');
const main = async () => {
  const list = await targets();
  const c = await client((list.find(t => t.type === 'page') || list[0]).webSocketDebuggerUrl);
  const errs = [];
  await c.send('Runtime.enable');
  await c.send('Log.enable');
  await c.send('Page.enable');
  const ev = async (e) => {
    const r = await c.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return 'ERR: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async (name) => {
    const r = await c.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`tools/shots/${name}.png`, Buffer.from(r.data, 'base64'));
  };
  await ev(`window.__errs=[]; addEventListener('error',e=>__errs.push(String(e.message)));`);
  await sleep(600);
  console.log('ready:', await ev(`document.getElementById('app')?.className`));

  // 媒体库
  await ev(`document.getElementById('btn-lib').click()`);
  await sleep(900);
  console.log('lib:', await ev(`JSON.stringify((()=>{const l=document.getElementById('library');const r=l.getBoundingClientRect();
    return {on:l.classList.contains('on'), disp:getComputedStyle(l).display, rect:[Math.round(r.width),Math.round(r.height)], cards:document.querySelectorAll('.lib-card').length};})())`));
  await shot('q1-library');
  await ev(`document.getElementById('libClose').click()`);
  await sleep(400);

  // 队列
  await ev(`document.getElementById('btn-queue').click()`);
  await sleep(700);
  console.log('queue:', await ev(`JSON.stringify((()=>{const q=document.getElementById('queue');const r=q.getBoundingClientRect();
    const ctrl=document.querySelector('.controls').getBoundingClientRect();
    return {on:q.classList.contains('on'), top:Math.round(r.top), bottom:Math.round(r.bottom), h:Math.round(r.height), ctrlTop:Math.round(ctrl.top)};})())`));
  await shot('q2-queue');
  await ev(`document.getElementById('qClose').click()`);
  await sleep(300);

  // 设置
  await ev(`document.getElementById('btn-settings').click()`);
  await sleep(700);
  const hasSheet = await ev(`!!document.getElementById('sheet') && document.getElementById('sheet').classList.contains('on')`);
  console.log('sheet on:', hasSheet);
  await shot('q3-settings');
  await ev(`document.getElementById('sheet')?.classList.remove('on')`);

  // 进度条悬停预览（用真实 pointer 事件走 DOM）
  await ev(`(()=>{const s=document.getElementById('seek');const r=s.getBoundingClientRect();
    ['pointerenter','pointerover','pointermove'].forEach(t=>s.dispatchEvent(new PointerEvent(t,{bubbles:true,clientX:r.left+r.width*0.45,clientY:r.top+r.height/2})));
    return 1;})()`);
  await sleep(800);
  console.log('pv:', await ev(`JSON.stringify((()=>{const p=document.getElementById('pv');const r=p.getBoundingClientRect();
    return {on:p.classList.contains('on'), w:Math.round(r.width), scrub:document.getElementById('app').className.includes('scrubbing')};})())`));
  await shot('q4-pv');

  // 键盘：L 收藏 / 空格
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'l',bubbles:true}))`);
  await sleep(300);
  console.log('fav after L:', await ev(`JSON.stringify(__dbg.state().fav)`));
  console.log('errs:', await ev(`JSON.stringify(window.__errs||[])`));
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
