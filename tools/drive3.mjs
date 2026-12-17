import fs from 'node:fs';
const OUT = 'C:/Users/Administrator/Doubao/chats/2026-12-14/new-chat/StarVideo/tools/shots';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const list = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const waiters = new Map();
const events = [];
const send = (m, p = {}) => new Promise((ok, no) => { const i = ++id; waiters.set(i, { ok, no }); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
await new Promise(r => (ws.onopen = r));
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && waiters.has(m.id)) { const x = waiters.get(m.id); waiters.delete(m.id); m.error ? x.no(new Error(JSON.stringify(m.error))) : x.ok(m.result); }
  else if (m.method === 'Runtime.consoleAPICalled' || m.method === 'Runtime.exceptionThrown') events.push(JSON.stringify(m.params).slice(0, 300));
};
const ev = async (x) => {
  const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true });
  return r.exceptionDetails ? 'ERR ' + (r.exceptionDetails.exception?.description || '') : r.result.value;
};
const shot = async (n) => {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.data, 'base64'));
};
const rc = async (sel) => JSON.parse(await ev(`(()=>{const e=document.querySelector('${sel}');if(!e)return 'null';const b=e.getBoundingClientRect();return JSON.stringify({x:b.x+b.width/2,y:b.y+b.height/2,left:b.left,top:b.top,w:b.width,h:b.height})})()`));
const click = async (sel) => { const r = await rc(sel); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 }); };

await send('Runtime.enable');
console.log('startup files:', await ev('JSON.stringify(window.__dbg ? 1 : 0)'));
await sleep(1500);

// 打开测试视频（含同名字幕）
await ev(`window.__dbg.files(['C:\\\\Users\\\\Administrator\\\\Videos\\\\st-test\\\\demo.mp4'])`);
await sleep(2500);
console.log('idx=', await ev('window.__dbg.idx()'), 'cues=', await ev('window.__dbg.cues()'));
await ev(`document.getElementById('video').currentTime = 1.2`);
await sleep(600);
console.log('subtext=', JSON.stringify(await ev('window.__dbg.sub()')));
await shot('c1-sub');

// 倍速
await click('#btn-rate');
await sleep(400);
await shot('c2-rate-menu');
await ev(`[...document.querySelectorAll('#popMenu .mi')].find(b=>b.textContent.includes('1.5'))?.click()`);
await sleep(500);
console.log('rate=', await ev('window.__dbg.rate()'), 'btn=', await ev(`document.getElementById('btn-rate').textContent`));

// 循环
await click('#btn-loop');
await sleep(300);
await ev(`[...document.querySelectorAll('#popMenu .mi')].find(b=>b.textContent.includes('单集'))?.click()`);
await sleep(300);
console.log('loop=', await ev('window.__dbg.loop()'));

// 设置面板
await ev(`document.getElementById('btn-settings').click()`);
await sleep(900);
await shot('c3-settings');
console.log('sheet scrollH=', await ev(`document.getElementById('sheetBody').scrollHeight`), 'client=', await ev(`document.getElementById('sheetBody').clientHeight`));
await ev(`document.getElementById('sheetBody').scrollTop = 420`);
await sleep(400);
await shot('c4-settings2');
await ev(`document.getElementById('btn-done').click()`);
await sleep(400);

// 截图快捷键
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS', modifiers: 2, windowsVirtualKeyCode: 83 });
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS', modifiers: 2, windowsVirtualKeyCode: 83 });
await sleep(1200);
console.log('toast=', await ev(`document.getElementById('toast').textContent`));

// 逐帧
const t0 = await ev('window.__dbg.v()');
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: '.', code: 'Period', windowsVirtualKeyCode: 190 });
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: '.', code: 'Period', windowsVirtualKeyCode: 190 });
await sleep(300);
console.log('frame step:', t0, '->', await ev('window.__dbg.v()'));

// 缩略图是否生成
await sleep(2500);
console.log('thumb=', await ev(`JSON.stringify(window.__dbg.S().playlist[0].thumb)`));
await shot('c5-final');
console.log('console events:', events.slice(0, 6));
ws.close();
