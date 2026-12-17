import fs from 'node:fs';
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
  console.log(await ev(`(()=>{
    const img = document.elementFromPoint(930,150);
    const r = img.getBoundingClientRect();
    const p = img.parentElement, pr = p.getBoundingClientRect();
    const cs = getComputedStyle(p);
    return JSON.stringify({
      img: {tag: img.tagName, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y), src: (img.getAttribute('src')||'').slice(0,40)},
      parent: {cls: p.className, w: Math.round(pr.width), h: Math.round(pr.height), overflow: cs.overflow, display: cs.display},
      chain: (()=>{ let n=img, out=[]; while(n && out.length<4){ out.push(n.tagName+'.'+(n.className||'')+' '+Math.round(n.getBoundingClientRect().width)+'x'+Math.round(n.getBoundingClientRect().height)); n=n.parentElement; } return out; })()
    });
  })()`));
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
