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
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.data, 'base64'));
};

await sleep(2500);
// 媒体键：切换播放
await ev(`window.__dbg.media('toggle')`);
await sleep(600);
console.log('playing=', await ev(`!document.getElementById('video').paused`));
await ev(`window.__dbg.media('toggle')`);
await sleep(400);
console.log('paused=', await ev(`document.getElementById('video').paused`));

// 亮度真实调光：60
await ev(`(()=>{const s=document.getElementById('s-bright');s.value=60;s.dispatchEvent(new Event('input'));})()`);
await sleep(500);
console.log('filter=', await ev(`document.getElementById('video').style.filter`));
await shot('f1-bright60');

// 恢复 100 并关掉设置
await ev(`(()=>{const s=document.getElementById('s-bright');s.value=100;s.dispatchEvent(new Event('input'));})()`);
await ev(`window.__dbg.media('stop')`);
await sleep(400);
console.log('t=', await ev(`document.getElementById('video').currentTime`));
await shot('f2-restore');
console.log('errors:', await ev(`document.getElementById('toast').textContent`));
ws.close();
