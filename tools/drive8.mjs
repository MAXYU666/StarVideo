// 5.0 功能回归：环境取色 / 队列 / 海报墙 / 倒计时 / 预览帧 / 主题
import fs from 'node:fs';
const PORT = 9222;
const OUT = 'C:/Users/Administrator/Doubao/chats/2026-12-14/new-chat/StarVideo/tools/shots';

async function targets() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json`);
      const list = await r.json();
      if (list.length) return list;
    } catch (_) {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('no cdp');
}
function client(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    let id = 0;
    const waiters = new Map();
    const logs = [];
    ws.onopen = () => res({
      send: (method, params = {}) => new Promise((ok, no) => {
        const mid = ++id;
        waiters.set(mid, { ok, no });
        ws.send(JSON.stringify({ id: mid, method, params }));
      }),
      logs, close: () => ws.close(),
    });
    ws.onerror = (e) => rej(e);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && waiters.has(msg.id)) {
        const w = waiters.get(msg.id); waiters.delete(msg.id);
        msg.error ? w.no(new Error(JSON.stringify(msg.error))) : w.ok(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        logs.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        logs.push('EXCEPTION: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
      }
    };
  });
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const main = async () => {
  const list = await targets();
  const page = list.find(t => t.type === 'page') || list[0];
  const c = await client(page.webSocketDebuggerUrl);
  await c.send('Runtime.enable');
  await c.send('Log.enable');
  const ev = async (expression) => {
    const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return 'ERR: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async (name) => {
    const r = await c.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.data, 'base64'));
    console.log('shot ->', name);
  };

  console.log('boot class:', await ev(`document.getElementById('app').className`));

  // 1) 装两个片子
  console.log('files:', await ev(`window.__dbg.files(["C:\\\\Users\\\\Administrator\\\\Videos\\\\st-test\\\\深海demo.mp4","C:\\\\Users\\\\Administrator\\\\Videos\\\\st-test\\\\第二集.mp4"])`));
  await sleep(4500);
  console.log('after play:', await ev(`JSON.stringify({n:__dbg.S().playlist.length,idx:__dbg.idx(),dur:document.getElementById('video').duration,accent:__dbg.accent()})`));
  await shot('i1-main-5.0');

  // 2) 队列
  console.log('qadd:', await ev(`(()=>{__dbg.qadd(__dbg.S().playlist[1].path);return __dbg.S().queue.length})()`));
  console.log('queue open:', await ev(`(()=>{__dbg.queue(true);return document.getElementById('queue').className})()`));
  await sleep(700);
  await shot('i2-queue');

  // 3) 海报墙
  console.log('lib open:', await ev(`(()=>{__dbg.queue(false);__dbg.lib(true);return document.getElementById('library').className})()`));
  await sleep(900);
  console.log('lib cards:', await ev(`document.querySelectorAll('#libGrid .lib-card').length`));
  await shot('i3-library');

  // 4) 浅色主题 + 设置
  await ev(`__dbg.lib(false)`);
  console.log('theme:', await ev(`__dbg.theme('light')`));
  await sleep(600);
  await ev(`document.getElementById('btn-settings').click()`);
  await sleep(700);
  await shot('i4-light-settings');

  // 5) EQ 面板（浅色下）
  await ev(`document.getElementById('s-eq').click()`);
  await sleep(500);
  await shot('i5-eq');
  console.log('eq:', await ev(`JSON.stringify(__dbg.eq())`));
  await ev(`document.getElementById('s-eq').click()`);
  await ev(`document.getElementById('sheetX').click()`);
  await ev(`__dbg.theme('dark')`);
  await sleep(600);

  // 6) 片尾倒计时卡（片子只有 11.7s，nextCd 20 会一直触发）
  console.log('nc:', await ev(`JSON.stringify(__dbg.nc())`));
  await shot('i6-nextcard');

  // 7) 预览帧（暂停后抽帧）
  await ev(`__dbg.soft('pause')`);
  await sleep(1200);
  console.log('pv files:', await ev(`__dbg.pv()`));
  await sleep(6000);
  console.log('pv after wait:', await ev(`__dbg.pv()`));
  console.log('pv sample:', await ev(`JSON.stringify(Object.values(__dbg.S().pv)[0]||[])`));

  // 8) 进度记忆
  console.log('prog:', await ev(`JSON.stringify(__dbg.prog())`));

  // 9) 文件信息
  await ev(`__dbg.info()`);
  await sleep(600);
  await shot('i7-info');
  await ev(`document.getElementById('infoX').click()`);

  // 10) 全屏信息层
  await ev(`document.getElementById('btn-full').click()`);
  await sleep(1500);
  await ev(`document.getElementById('stage').dispatchEvent(new MouseEvent('mousemove',{bubbles:true}))`);
  await sleep(700);
  await shot('i8-full-np');
  await ev(`document.getElementById('btn-full').click()`);
  await sleep(900);

  console.log('logs:', JSON.stringify(c.logs.slice(-25)));
  c.close();
};
main().catch(e => { console.error(e); process.exit(1); });
