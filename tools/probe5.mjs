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
    const ws = new WebSocket(url); let id = 0; const w = new Map(); const logs = [];
    ws.onopen = () => res({
      send: (method, params = {}) => new Promise((ok, no) => { const mid = ++id; w.set(mid, { ok, no }); ws.send(JSON.stringify({ id: mid, method, params })); }),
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
  console.log('probe:', await ev(`(()=>{
    const pts=[[930,150],[900,165],[935,175],[880,150]];
    return JSON.stringify(pts.map(([x,y])=>{
      const el=document.elementFromPoint(x,y);
      return x+','+y+' -> '+(el?el.tagName+'.'+el.className+'#'+el.id:'null');
    }));
  })()`));
  console.log('ghosts:', await ev(`document.querySelectorAll('.flip-ghost').length`));
  console.log('theme:', await ev(`document.documentElement.dataset.theme`));
  console.log('sheetgeom:', await ev(`(()=>{
    const rows=[...document.querySelectorAll('.sheet .row')].slice(0,5).map(r=>{
      const s=r.querySelector('span');
      const cs=s?getComputedStyle(s):null;
      return {h:Math.round(r.getBoundingClientRect().height), spanW: s?Math.round(s.getBoundingClientRect().width):0, color: cs?cs.color:'', txt:s?s.textContent.slice(0,8):''};
    });
    return JSON.stringify(rows);
  })()`));
  console.log('logs:', JSON.stringify(c.logs.slice(-8)));
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
