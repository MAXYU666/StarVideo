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

// 重新播放，触发重新找同名文件
await ev(`window.__dbg.playIdx(0)`);
await sleep(1800);
await ev(`document.getElementById('video').currentTime = 2`);
await sleep(700);
console.log('cues=', await ev('window.__dbg.cues()'), 'sub=', JSON.stringify(await ev('window.__dbg.sub()')));
await shot('e1-format');
ws.close();
