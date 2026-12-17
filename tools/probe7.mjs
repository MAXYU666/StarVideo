import fs from 'node:fs';
const PORT = 9222;
const OUT = 'C:/Users/Administrator/Doubao/chats/2026-12-14/new-chat/StarVideo/tools/shots';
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
  console.log('to mini:', await ev(`__dbg.mini(true)`));
  for (const t of [600, 1500, 3000]) {
    await sleep(t);
    console.log('t+' + t, await ev(`JSON.stringify((()=>{
      const m=document.getElementById('mini'), a=document.getElementById('app'), b=document.body;
      const mr=m.getBoundingClientRect(), ar=a.getBoundingClientRect();
      return {body:b.className, w:innerWidth, h:innerHeight, miniDisp:getComputedStyle(m).display, mini:[Math.round(mr.width),Math.round(mr.height)], app:[Math.round(ar.width),Math.round(ar.height)], appBg:getComputedStyle(a).backgroundImage.slice(0,40), title:document.getElementById('mnTitle').textContent};
    })())`));
    const r = await c.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(`${OUT}/k-mini-${t}.png`, Buffer.from(r.data, 'base64'));
  }
  console.log('restore:', await ev(`__dbg.mini(false)`));
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
