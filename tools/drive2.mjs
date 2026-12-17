import fs from 'node:fs';
const OUT = 'C:/Users/Administrator/Doubao/chats/2026-12-14/new-chat/StarVideo/tools/shots';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const list = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const waiters = new Map();
const send = (m, p = {}) => new Promise((ok, no) => { const i = ++id; waiters.set(i, { ok, no }); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
await new Promise(r => (ws.onopen = r));
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && waiters.has(m.id)) { const x = waiters.get(m.id); waiters.delete(m.id); m.error ? x.no(new Error(JSON.stringify(m.error))) : x.ok(m.result); }
};
const ev = async (x) => {
  const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true });
  return r.exceptionDetails ? 'ERR ' + (r.exceptionDetails.exception?.description || '') : r.result.value;
};
const shot = async (n) => {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.data, 'base64'));
};
const rc = async (sel) => JSON.parse(await ev(`(()=>{const b=document.querySelector('${sel}').getBoundingClientRect();return JSON.stringify({x:b.x+b.width/2,y:b.y+b.height/2,left:b.left,top:b.top,w:b.width,h:b.height})})()`));
const move = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0, pointerType: 'mouse' });
const wheel = (x, y, dy) => send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy, pointerType: 'mouse' });
const down = (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, pointerType: 'mouse' });
const up = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, pointerType: 'mouse' });

// 关闭设置
await ev(`document.getElementById('sheetX').click()`);
await sleep(500);

// 音量 55%
const vol = await rc('#hz-vol');
await move(vol.x, vol.y);
await sleep(700);
await ev(`window.__dbg.S().volume`);
for (let i = 0; i < 12; i++) { await wheel(vol.x, vol.y, 120); await sleep(45); }
await sleep(500);
console.log('vol=', await ev('window.__dbg.vol()'));
await shot('b1-vol-55');

// 拖动分隔条
const sp = await rc('#splitter');
await down(sp.x, sp.y);
for (let i = 1; i <= 10; i++) { await move(sp.x - i * 12, sp.y); await sleep(30); }
await up(sp.x - 120, sp.y);
await sleep(600);
console.log('panel w=', await ev(`getComputedStyle(document.getElementById('panel')).width`));
await shot('b2-splitter');

// 设置
await ev(`document.getElementById('btn-settings').click()`);
await sleep(800);
await shot('b3-settings');

// 关设置，鼠标移开，稳态截图
await ev(`document.getElementById('btn-done').click()`);
await move(600, 300);
await sleep(900);
await shot('b4-clean');
console.log('done');
ws.close();
