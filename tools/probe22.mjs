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
  const ev = async (e) => {
    const r = await c.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return 'ERR: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async (name) => {
    const r = await c.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`tools/shots/${name}.png`, Buffer.from(r.data, 'base64'));
  };
  await ev(`(()=>{
    const h=document.querySelector('.hud[data-kind="vol"]');
    h.classList.add('on');
    h.style.left=(innerWidth-260)+'px'; h.style.top=(innerHeight-300)+'px';
    const cap=h.querySelector('.capsule'); cap.style.setProperty('--v','50%');
    h.querySelector('.hud-val').textContent='50%';
    return 1;
  })()`);
  await sleep(700);
  const r = JSON.parse(await ev(`JSON.stringify(document.querySelector('.hud[data-kind="vol"]').getBoundingClientRect())`));
  const clip = { x: Math.max(0, r.x - 40), y: Math.max(0, r.y - 30), width: 180, height: 220, scale: 3 };
  const png = await c.send('Page.captureScreenshot', { format: 'png', clip });
  fs.writeFileSync('tools/shots/aa-light-hud.png', Buffer.from(png.data, 'base64'));
  console.log('hud rect', r);
  await ev(`document.querySelector('.hud[data-kind="vol"]').classList.remove('on')`);
  await sleep(300);
  await shot('ab-light-main');
  console.log('ok');
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
