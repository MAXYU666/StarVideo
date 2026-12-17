// 用 CDP 连上 WebView2，检查前端状态 / 模拟点击
const PORT = 9222;

async function targets() {
  for (let i = 0; i < 30; i++) {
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
      logs,
      close: () => ws.close(),
    });
    ws.onerror = (e) => rej(e);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && waiters.has(msg.id)) {
        const w = waiters.get(msg.id);
        waiters.delete(msg.id);
        msg.error ? w.no(new Error(JSON.stringify(msg.error))) : w.ok(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        logs.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        logs.push('EXCEPTION: ' + JSON.stringify(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
      }
    };
  });
}

const ev = async (c, expression) => {
  const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return 'ERR: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

const main = async () => {
  const list = await targets();
  const page = list.find(t => t.type === 'page') || list[0];
  console.log('target:', page.url);
  const c = await client(page.webSocketDebuggerUrl);
  await c.send('Runtime.enable');
  await c.send('Log.enable');

  console.log('viewport:', await ev(c, 'JSON.stringify({w:innerWidth,h:innerHeight,dpr:devicePixelRatio})'));
  console.log('tauri:', await ev(c, 'typeof window.__TAURI__'));
  console.log('appReady:', await ev(c, 'document.getElementById("app").className'));
  console.log('btnSettings:', await ev(c, '!!document.getElementById("btn-settings")'));

  console.log('state:', await ev(c, `JSON.stringify({
    sheet: document.getElementById('sheet').className,
    mask: document.getElementById('sheetMask').className,
    hudVol: document.getElementById('hud-vol').className,
    playing: document.body.className,
    vol: window.__dbg ? window.__dbg.vol() : null
  })`));

  console.log('rects:', await ev(c, `JSON.stringify(['btn-settings','w-min','w-max','w-close','hz-vol','hz-bright','btn-full','seek','plList'].map(id=>{
    const b=document.getElementById(id).getBoundingClientRect();
    return id+':'+Math.round(b.x)+','+Math.round(b.y)+','+Math.round(b.width)+','+Math.round(b.height);
  }))`));

  if (process.argv[2] !== 'state') {
    console.log('click gear ->', await ev(c, `
      (()=>{ const b=document.getElementById('btn-settings');
        const r=b.getBoundingClientRect();
        b.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.x+5,clientY:r.y+5}));
        return document.getElementById('sheet').className + ' | ' + document.getElementById('sheetMask').className;
      })()`));
  }

  await new Promise(r => setTimeout(r, 400));
  console.log('logs:', JSON.stringify(c.logs));
  c.close();
};

main().catch(e => { console.error(e); process.exit(1); });
