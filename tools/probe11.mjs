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
  const rect = JSON.parse(await ev(`JSON.stringify(document.getElementById('seek').getBoundingClientRect())`));
  const x = rect.left + rect.width * 0.42, y = rect.top + rect.height / 2;
  console.log('seek rect', rect, 'hover at', Math.round(x), Math.round(y));
  console.log('pv cache count:', await ev(`__dbg.pv()`));

  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x), y: Math.round(y), buttons: 0 });
  await sleep(200);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x) + 4, y: Math.round(y), buttons: 0 });
  await sleep(900);
  console.log('pv:', await ev(`JSON.stringify((()=>{const p=document.getElementById('pv');const r=p.getBoundingClientRect();
    return {on:p.classList.contains('on'), left:Math.round(r.left), top:Math.round(r.top), w:Math.round(r.width), h:Math.round(r.height),
      scrub:document.getElementById('app').classList.contains('scrubbing'), t:document.getElementById('pvTime').textContent};})())`));
  await shot('r1-pv');
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 300, buttons: 0 });
  await sleep(400);
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
