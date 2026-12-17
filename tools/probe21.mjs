const PORT = 9222;
async function targets() {
  for (let i = 0; i < 30; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json`); const l = await r.json(); if (l.length) return l; } catch (_) {}
    await new Promise(r => setTimeout(r, 300));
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
  console.log('theme/splash:', await ev(`JSON.stringify({t:document.documentElement.dataset.theme, splashDisp:getComputedStyle(document.getElementById('splash')).display})`));

  // 造出音量胶囊的悬停态
  console.log('hud:', await ev(`(()=>{
    const h=document.querySelector('.hud[data-kind="vol"]');
    if(!h) return 'no hud';
    h.classList.add('on');
    const cap=h.querySelector('.capsule'); if(cap) cap.style.setProperty('--v','50%');
    const val=h.querySelector('.hud-val'); if(val) val.textContent='50%';
    return 'ok';
  })()`));
  await sleep(600);
  await shot('aa-light-hud');
  console.log('hud rect:', await ev(`JSON.stringify(document.querySelector('.hud[data-kind="vol"]').getBoundingClientRect())`));

  await ev(`document.querySelector('.hud[data-kind="vol"]').classList.remove('on')`);
  await sleep(400);
  await shot('ab-light-main');
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
