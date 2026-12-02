'use strict';

const port = Number(process.argv[2] || 9224);

async function main() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.type === 'page');
  if (!target) throw new Error('No page target');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let id = 1;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    }
  });
  const send = (method, params) => new Promise((resolve, reject) => {
    const current = id++;
    pending.set(current, { resolve, reject });
    ws.send(JSON.stringify({ id: current, method, params: params || {} }));
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Закрываем возможное модальное окно, чтобы оно не мешало геометрии.
  // С флагом --keep-overlay проверяем кнопки внутри открытого окна.
  const keepOverlay = process.argv.includes('--keep-overlay');
  if (!keepOverlay) {
    await evaluate(`(() => {
      const hooks = window.__volnaApp && window.__volnaApp.state.hooks;
      if (hooks && hooks.closeSoundModal) hooks.closeSoundModal();
      return true;
    })()`);
    await wait(150);
  }

  const geometry = (selector) => `(() => {
    const targets = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
    return targets.map((node) => {
      const r = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return {
        tag: node.tagName,
        cls: node.className && String(node.className).slice(0, 60),
        text: (node.textContent || '').trim().slice(0, 24),
        x: Math.round(r.x * 100) / 100,
        y: Math.round(r.y * 100) / 100,
        w: Math.round(r.width * 100) / 100,
        h: Math.round(r.height * 100) / 100,
        transform: style.transform,
        filter: style.filter,
      };
    });
  })()`;

  const candidates = [
    '.home-stage .fs-play',
    '.home-stage .fs-controls button:not(.fs-play)',
    '.home-stage .fs-actions button',
    '.player-controls .play-button',
    '.player-controls button:not(.play-button)',
    '.player-right button',
    '.player-actions button',
    '.nav-item',
    '.small-button',
    '.icon-button',
    '.action-button',
    '.row-actions button',
    '.track-card-play',
    '.chip-toggle',
    '.settings-tab',
    '.fs-text-button',
    '.mobile-actions .mobile-pill',
    '.login-pill',
    '.eq-preset',
    '.eq-power',
    '.eq-reset',
  ];

  const report = [];
  for (const selector of candidates) {
    const before = await evaluate(geometry(selector));
    if (!before.length) { report.push({ selector, missing: true }); continue; }
    const center = await evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!center) { report.push({ selector, missing: true }); continue; }
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: center.x, y: center.y, button: 'none', buttons: 0 });
    await wait(260);
    const after = await evaluate(geometry(selector));
    let maxDelta = 0;
    const moved = [];
    before.forEach((item, index) => {
      const next = after[index];
      if (!next) return;
      const delta = Math.max(Math.abs(item.x - next.x), Math.abs(item.y - next.y), Math.abs(item.w - next.w), Math.abs(item.h - next.h));
      maxDelta = Math.max(maxDelta, delta);
      if (delta > 0.5) moved.push({ before: item, after: next, delta });
    });
    report.push({
      selector,
      count: before.length,
      maxDelta: Math.round(maxDelta * 100) / 100,
      moved: moved.slice(0, 4),
      hoverTransform: after[0] && after[0].transform,
      hoverFilter: after[0] && after[0].filter,
    });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0, button: 'none', buttons: 0 });
    await wait(120);
  }

  console.log(JSON.stringify(report, null, 2));
  const bad = report.filter((item) => item.moved && item.moved.length);
  if (bad.length) process.exitCode = 1;
  ws.close();
}

main().catch((error) => { console.error('HOVER CHECK FAILED:', error.message); process.exitCode = 1; });
