const PORT = 9222;
async function targets() {
  for (let i = 0; i < 20; i++) {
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
  await c.send('Runtime.enable');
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

  // 迷你态
  await ev(`__dbg.mini(true)`);
  await sleep(1400);
  await shot('m1-mini');
  console.log('mini shot ok');

  // 还原
  await ev(`__dbg.mini(false)`);
  await sleep(1200);
  console.log('restore:', await ev(`JSON.stringify({w:innerWidth,h:innerHeight,body:document.body.className})`));

  // 队列位置
  await ev(`__dbg.qadd(0)`);
  await sleep(300);
  console.log('queue:', await ev(`JSON.stringify((()=>{
    const q=document.getElementById('queue'), ct=document.querySelector('.controls');
    const qr=q.getBoundingClientRect(), cr=ct.getBoundingClientRect();
    return {qBottom:Math.round(qr.bottom), controlsTop:Math.round(cr.top), gap:Math.round(cr.top-qr.bottom)};
  })())`));
  await shot('m2-queue');
  await ev(`__dbg.qadd(0); document.getElementById('queue').classList.remove('on')`);

  // 悬停进度条预览 + 倒计时卡 z 序
  await ev(`(()=>{ const s=document.getElementById('seek'); const r=s.getBoundingClientRect();
    s.dispatchEvent(new PointerEvent('pointerenter',{bubbles:true,clientX:r.left+r.width*0.4,clientY:r.top+6}));
    s.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:r.left+r.width*0.4,clientY:r.top+6})); return 1; })()`);
  await sleep(700);
  console.log('pv/next:', await ev(`JSON.stringify((()=>{
    const pv=document.getElementById('pv'), nc=document.getElementById('nextCard');
    return {pvOn:pv.classList.contains('on'), pvDisp:getComputedStyle(pv).display, ncOp:getComputedStyle(nc).opacity, scrub:document.getElementById('app').className};
  })())`));
  await shot('m3-pv-over-next');
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
