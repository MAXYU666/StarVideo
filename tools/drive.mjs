// 用 CDP 驱动界面：悬停 / 滚轮 / 点击 / 播放，并截图
import fs from 'node:fs';

const PORT = 9222;
const OUT = 'C:/Users/Administrator/Doubao/chats/2026-12-14/new-chat/StarVideo/tools/shots';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function targets() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      if (list.length) return list;
    } catch (_) {}
    await sleep(400);
  }
  throw new Error('no cdp');
}

function client(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    let id = 0; const waiters = new Map(); const logs = [];
    ws.onopen = () => res({
      send: (method, params = {}) => new Promise((ok, no) => {
        const mid = ++id; waiters.set(mid, { ok, no });
        ws.send(JSON.stringify({ id: mid, method, params }));
      }), logs, close: () => ws.close(),
    });
    ws.onerror = rej;
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waiters.has(m.id)) {
        const w = waiters.get(m.id); waiters.delete(m.id);
        m.error ? w.no(new Error(JSON.stringify(m.error))) : w.ok(m.result);
      } else if (m.method === 'Runtime.consoleAPICalled') {
        logs.push('log: ' + m.params.args.map(a => a.value ?? a.description).join(' '));
      } else if (m.method === 'Runtime.exceptionThrown') {
        logs.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      }
    };
  });
}

const run = async () => {
  const page = (await targets()).find(t => t.type === 'page');
  const c = await client(page.webSocketDebuggerUrl);
  await c.send('Runtime.enable');
  await c.send('Page.enable');

  const ev2 = async (expr) => {
    const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.exceptionDetails ? 'ERR ' + (r.exceptionDetails.exception?.description || '') : r.result.value;
  };
  const shot = async (name) => {
    const r = await c.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.data, 'base64'));
  };
  const rect = async (id) => JSON.parse(await ev2(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return JSON.stringify({x:b.x+b.width/2,y:b.y+b.height/2})})()`));
  const move = (x, y) => c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0, pointerType: 'mouse' });
  const wheel = async (x, y, dy) => {
    await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy, pointerType: 'mouse' });
  };
  const click = async (x, y) => {
    await move(x, y);
    await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, pointerType: 'mouse' });
    await sleep(60);
    await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, pointerType: 'mouse' });
  };

  console.log('ready:', await ev2('document.getElementById("app").className'));
  await shot('a1-main');

  // 音量：滚轮加回到 60
  const vol = await rect('hz-vol');
  await move(vol.x, vol.y);
  await sleep(700);
  for (let i = 0; i < 15; i++) { await wheel(vol.x, vol.y, -120); await sleep(40); }
  await sleep(600);
  console.log('vol after wheel:', await ev2('window.__dbg.vol()'));
  await shot('a2-vol');

  // 亮度
  const br = await rect('hz-bright');
  await move(br.x, br.y);
  await sleep(700);
  await wheel(br.x, br.y, 240);
  await sleep(600);
  console.log('bright:', await ev2('window.__dbg.bright()'));
  await shot('a3-bright');

  // 打开测试视频
  console.log('play:', await ev2(`window.__dbg.files(["C:\\\\Users\\\\Administrator\\\\Videos\\\\SnowShot_Video_2026-12-15_00-39-46.mp4"])`));
  await sleep(1800);
  console.log('dur/cur:', await ev2('JSON.stringify({d:document.getElementById("video").duration,c:document.getElementById("video").currentTime,p:document.getElementById("video").paused})'));
  await move(500, 300);
  await sleep(500);
  await shot('a4-playing');

  // 设置
  const gear = await rect('btn-settings');
  await click(gear.x, gear.y);
  await sleep(900);
  console.log('sheet:', await ev2('document.getElementById("sheet").className'));
  await shot('a5-settings');

  // 关设置
  await click(500, 600);
  await sleep(600);

  // 最大化
  await ev2(`document.getElementById('w-max').click()`);
  await sleep(900);
  console.log('app class:', await ev2('document.getElementById("app").className'));

  console.log('logs:', JSON.stringify(c.logs));
  c.close();
};

run().catch(e => { console.error(e); process.exit(1); });
