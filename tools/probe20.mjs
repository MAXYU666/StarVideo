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
  console.log('perf:', await ev(`JSON.stringify((()=>{
    const n = performance.getEntriesByType('navigation')[0]||{};
    const p = performance.getEntriesByType('paint').map(x=>x.name+':'+Math.round(x.startTime));
    return {domContentLoaded: Math.round(n.domContentLoadedEventEnd||0), load: Math.round(n.loadEventEnd||0), paint: p};
  })())`));
  console.log('theme:', await ev(`document.documentElement.dataset.theme`));
  console.log('bg:', await ev(`JSON.stringify({html:getComputedStyle(document.documentElement).backgroundColor, body:getComputedStyle(document.body).backgroundColor, app:getComputedStyle(document.getElementById('app')).backgroundColor})`));
  console.log('splash:', await ev(`JSON.stringify({vis:getComputedStyle(document.getElementById('splash')).visibility, op:getComputedStyle(document.getElementById('splash')).opacity, bg:getComputedStyle(document.getElementById('splash')).backgroundColor})`));

  await shot('y1-light-before');
  // 隐藏 splash 看看角落是否还在
  await ev(`document.getElementById('splash').style.display='none'`);
  await sleep(300);
  await shot('y2-light-nosplash');
  // 把根元素背景强制透明
  await ev(`document.documentElement.style.background='transparent'; document.body.style.background='transparent'`);
  await sleep(300);
  await shot('y3-light-nobg');
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
