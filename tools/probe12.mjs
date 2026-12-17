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
const main = async () => {
  const list = await targets();
  const c = await client((list.find(t => t.type === 'page') || list[0]).webSocketDebuggerUrl);
  await c.send('Runtime.enable');
  const ev = async (e) => {
    const r = await c.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return 'ERR: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await ev(`window.__mm=0; document.getElementById('seek').addEventListener('mousemove',()=>window.__mm++);`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 687, buttons: 0 });
  await sleep(300);
  console.log('mousemove count:', await ev(`window.__mm`));
  console.log('keys:', await ev(`JSON.stringify(Object.keys(__dbg))`));
  console.log('paths:', await ev(`JSON.stringify(__dbg.paths ? __dbg.paths() : null)`));
  console.log('pv keys:', await ev(`JSON.stringify(__dbg.pvKeys ? __dbg.pvKeys() : 'n/a')`));
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
