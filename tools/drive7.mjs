import fs from 'node:fs';
const OUT = 'C:/Users/Administrator/Doubao/chats/2026-12-14/new-chat/StarVideo/tools/shots';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const list = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const waiters = new Map();
const send = (m, p = {}) => new Promise((ok, no) => { const i = ++id; waiters.set(i, { ok, no }); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
await new Promise(r => (ws.onopen = r));
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiters.has(m.id)) { const x = waiters.get(m.id); waiters.delete(m.id); m.error ? x.no(new Error(JSON.stringify(m.error))) : x.ok(m.result); } };
const ev = async (x) => {
  const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true });
  return r.exceptionDetails ? 'ERR ' + (r.exceptionDetails.exception?.description || '') : r.result.value;
};
const shot = async (n) => {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.data, 'base64'));
};
// 真·鼠标事件（走浏览器输入管线）：mousedown -> mouseup
const realClick = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};

await sleep(1000);
const rect = await ev(`(()=>{const g=document.getElementById('btn-settings').getBoundingClientRect();return {x:g.x+g.width/2,y:g.y+g.height/2,w:innerWidth,h:innerHeight,dpr:devicePixelRatio};})()`);
console.log('gear rect', JSON.stringify(rect));
await realClick(rect.x, rect.y);
await sleep(900);
console.log('sheet open =', await ev(`document.getElementById('sheet').classList.contains('on')`));
// 鼠标移到窗口下方，避免悬停影响观感
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 700, button: 'none' });
await sleep(600);
await shot('h4-settings-real');
ws.close();
