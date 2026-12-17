import fs from 'node:fs';
import { spawn } from 'node:child_process';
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

await sleep(2200);
console.log('bright=', await ev('window.__dbg.bright()'), 'vol=', await ev('window.__dbg.vol()'));

// 文件夹递归
await ev(`window.__dbg.files(['C:\\\\Users\\\\Administrator\\\\Videos\\\\st-test'])`);
await sleep(2200);
console.log('list len=', await ev('window.__dbg.S().playlist.length'), 'idx=', await ev('window.__dbg.idx()'));

// 暂停 + 定位到第 2 条字幕
await ev(`document.getElementById('video').pause()`);
await ev(`document.getElementById('video').currentTime = 5`);
await sleep(900);
console.log('cues=', await ev('window.__dbg.cues()'), 'sub=', JSON.stringify(await ev('window.__dbg.sub()')));
await shot('d1-paused-sub');

// 单实例：再开一次程序并带上另一个文件
const child = spawn('C:/Users/Administrator/Doubao/chats/2026-12-14/new-chat/StarVideo/src-tauri/target/release/xingxing-video.exe',
  ['C:/Users/Administrator/Videos/SnowShot_Video_2026-12-15_00-39-46.mp4'], { detached: true, stdio: 'ignore' });
child.unref();
await sleep(3000);
console.log('after 2nd instance: len=', await ev('window.__dbg.S().playlist.length'), 'toast=', await ev(`document.getElementById('toast').textContent`));
await shot('d2-single-instance');
ws.close();
