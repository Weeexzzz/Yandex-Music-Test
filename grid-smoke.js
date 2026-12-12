'use strict';

const port = Number(process.argv[2] || 9224);

async function main() {
  let targets = [];
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      targets = await response.json();
      if (targets.some((target) => target.type === 'page')) break;
    } catch (_) {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const target = targets.find((item) => item.type === 'page' && /meoWWave/i.test(item.title || ''))
    || targets.find((item) => item.type === 'page');
  if (!target) throw new Error('No page target found');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const consoleErrors = [];
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
      return;
    }
    if (message.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(String(message.params.exceptionDetails.text || 'exception'));
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      consoleErrors.push(String(message.params.entry.text || 'error'));
    }
  });
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });

  await send('Runtime.enable');
  await send('Log.enable');
  await new Promise((resolve) => setTimeout(resolve, 6500));

  const expression = `(async () => {
    const app = window.__volnaApp;
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const css = (selector, prop) => {
      const node = document.querySelector(selector);
      return node ? getComputedStyle(node)[prop] : null;
    };
    const rect = (selector) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const uniqueRounded = (values) => Array.from(new Set(values.map((value) => Math.round(value))));
    const rootStyle = getComputedStyle(document.documentElement);
    const previousView = app && app.state ? app.state.view : 'home';
    const originalTrack = app && app.state ? app.state.current : null;
    const settingsState = app && app.state ? app.state.settings : {};

    app.switchView('settings');
    await sleep(700);
    const hasSoundEntry = Boolean(document.querySelector('[data-extra-action="open-sound"]'));
    const interfacePanel = Array.from(document.querySelectorAll('.panel')).find(
      (panel) => panel.querySelector('.panel-title') && panel.querySelector('.panel-title').textContent.trim() === 'Интерфейс');
    const panelSliders = interfacePanel ? Array.from(interfacePanel.querySelectorAll('.setting-control .slider')) : [];
    const panelValues = interfacePanel ? Array.from(interfacePanel.querySelectorAll('.setting-control .setting-value')) : [];
    const sliderLefts = uniqueRounded(panelSliders.map((node) => node.getBoundingClientRect().left));
    const valueRights = uniqueRounded(panelValues.map((node) => node.getBoundingClientRect().right));
    if (previousView !== 'settings') app.switchView(previousView);
    await sleep(150);

    const coverHook = app && app.state && app.state.hooks ? app.state.hooks.coverPalette : null;
    if (coverHook) {
      coverHook({ derivedColors: { accent: '#e63946', average: '#e63946', waveText: '#ffffff' } });
      await sleep(250);
    }
    const coverRgbOn = rootStyle.getPropertyValue('--cover-rgb').trim();
    const accentRgbOn = rootStyle.getPropertyValue('--accent-rgb').trim();
    const colorTextOn = rootStyle.getPropertyValue('--color-text').trim();
    const colorBgOn = rootStyle.getPropertyValue('--color-bg').trim();
    if (coverHook) {
      app.state.current = null;
      coverHook({});
      await sleep(150);
    }
    const coverRgbOff = rootStyle.getPropertyValue('--cover-rgb').trim();
    app.state.current = originalTrack;
    if (coverHook) coverHook(originalTrack);

    const controls = document.querySelector('.player-controls');
    const order = controls ? Array.from(controls.querySelectorAll('button')).map((node) => node.id || node.dataset.playerAction || node.getAttribute('aria-label')) : [];
    const dislikeButton = document.querySelector('#dislike-button');
    const shuffleButton = document.querySelector('#shuffle-button');
    const dislikeX = dislikeButton ? Math.round(dislikeButton.getBoundingClientRect().x) : null;
    const shuffleX = shuffleButton ? Math.round(shuffleButton.getBoundingClientRect().x) : null;
    const filerAncestors = [];
    let node = document.querySelector('#player-title');
    while (node && node !== document.documentElement) {
      const style = getComputedStyle(node);
      if ((style.filter && style.filter !== 'none') || (style.backdropFilter && style.backdropFilter !== 'none')) {
        filerAncestors.push({ tag: node.tagName, cls: String(node.className || ''), filter: style.filter, backdrop: style.backdropFilter });
      }
      node = node.parentElement;
    }

    const homeVolume = document.querySelector('#mobile-volume');
    const homePlay = document.querySelector('#mobile-play');
    const volumePlayDelta = homeVolume && homePlay
      ? Math.round((homeVolume.getBoundingClientRect().left + homeVolume.getBoundingClientRect().width / 2)
        - (homePlay.getBoundingClientRect().left + homePlay.getBoundingClientRect().width / 2))
      : null;

    const eqButton = document.querySelector('#player-eq');
    const actionHost = document.querySelector('#player-actions-controls');
    const actionOrder = actionHost ? Array.from(actionHost.querySelectorAll('[data-player-action]')).map((node) => node.dataset.playerAction) : [];
    const navActive = document.querySelector('.nav-item.is-active');
    const visibleToasts = Array.from(document.querySelectorAll('.toast')).filter((node) => {
      const style = getComputedStyle(node);
      return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0;
    }).length;

    if (app && app.state && app.state.hooks && app.state.hooks.openSoundModal) app.state.hooks.openSoundModal();
    await sleep(250);
    const sound = {
      open: Boolean(document.querySelector('.sound-modal')),
      bands: document.querySelectorAll('.eq-band').length,
      presets: document.querySelectorAll('.eq-preset').length,
      sliders: document.querySelectorAll('.eq-slider').length,
      vertical: /matrix/.test(css('.eq-slider', 'transform') || ''),
      modalFilter: css('.sound-modal', 'backdropFilter'),
      narrowRow: (rect('.sound-modal .setting-row') || {}).w <= 800,
    };
    if (document.querySelector('.sound-modal') && app.state.hooks.closeSoundModal) app.state.hooks.closeSoundModal();
    await sleep(150);

    return {
      title: document.title,
      version: app && app.state ? app.state.version : null,
      appReady: Boolean(app && app.state && app.state.booted),
      bridgeError: document.body.innerText.includes('Не удалось загрузить bridge приложения'),
      coverRgbOn,
      accentRgbOn,
      colorTextOn,
      colorBgOn,
      coverRgbOff,
      coverThemeEnabled: settingsState.coverTheme,
      eqInPlayerRight: Boolean(eqButton && eqButton.closest('.player-right')),
      eqVisible: css('#player-eq', 'display') !== 'none',
      expandButtonPresent: Boolean(document.querySelector('#expand-player')),
      likeInControls: order.includes('like'),
      soundEntry: hasSoundEntry,
      dislikeX,
      shuffleX,
      volumePlayDelta,
      actionOrder,
      filerAncestors,
      sound,
      panelSliderCount: panelSliders.length,
      sliderLefts,
      valueRights,
      shellBackground: css('.app-shell', 'backgroundImage'),
      shellColor: css('.app-shell', 'backgroundColor'),
      shellFilter: css('.app-shell', 'backdropFilter'),
      titlebarFilter: css('.titlebar', 'backdropFilter'),
      sidebarFilter: css('.sidebar', 'backdropFilter'),
      playerFilter: css('.player', 'backdropFilter'),
      playerRadius: css('.player', 'borderTopLeftRadius'),
      playerRect: rect('.player'),
      playerCenterRect: rect('.player-center'),
      wallpaperFilter: css('#wallpaper', 'filter'),
      materialShell: rootStyle.getPropertyValue('--material-shell').trim(),
      playRadius: css('.play-button', 'borderTopLeftRadius'),
      navActiveBackground: navActive ? getComputedStyle(navActive).backgroundColor : null,
      playerRightJustify: css('.player-right', 'justifyContent'),
      playerRightWrap: css('.player-right', 'flexWrap'),
      toastHostDisplay: css('#toast-host', 'display'),
      visibleToasts,
      visualizerPresent: Boolean(document.querySelector('#visualizer')),
      glassOpacity: settingsState.glassOpacity,
      glassBlur: settingsState.glassBlur,
      glassTint: settingsState.glassTint,
    };
  })()`;
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  const value = result.result && result.result.value;
  console.log(JSON.stringify({ smoke: value, consoleErrors }, null, 2));
  ws.close();

  const failures = [];
  const relLum = (text) => {
    const match = String(text || '').match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (!match) return 0;
    const channels = [match[1], match[2], match[3]].map((value) => {
      const channel = Number(value) / 255;
      return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const contrastOf = (first, second) => {
    const a = relLum(first);
    const b = relLum(second);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  if (!value || !value.appReady || value.bridgeError) failures.push('app not ready');
  if (consoleErrors.length) failures.push('console errors');
  if (value.version !== '1.7.3') failures.push('version is not 1.7.3');
  // Тема по обложке может быть выключена — тогда палитру не проверяем.\n  if (value.coverThemeEnabled !== 'off' && (!/^\d+,\s*\d+,\s*\d+$/.test(value.coverRgbOn || '') || /^255,\s*255,\s*255$/.test(value.coverRgbOn || ''))) failures.push('cover palette not applied');
  if (value.colorTextOn && value.colorBgOn && contrastOf(value.colorTextOn, value.colorBgOn) < 4.5) failures.push('cover theme text is not readable');
  if (value.coverRgbOff && !/^255,\s*255,\s*255/.test(value.coverRgbOff)) failures.push('cover palette not cleared');
  if (!value.eqInPlayerRight || !value.eqVisible) failures.push('EQ not in right player group');
  if (value.expandButtonPresent) failures.push('fullscreen expand button still present');
  if (!value.likeInControls) failures.push('like not in center controls');
  if (!value.soundEntry) failures.push('sound entry missing in settings');
  if (!(value.dislikeX != null && value.shuffleX != null && value.dislikeX < value.shuffleX)) failures.push('dislike is not left of shuffle');
  if (value.volumePlayDelta != null && Math.abs(value.volumePlayDelta) > 1) failures.push('volume slider is not centered above play');
  if (value.panelSliderCount < 1 || value.sliderLefts.length !== 1 || value.valueRights.length !== 1) failures.push('settings sliders not aligned');
  if ((!/gradient/.test(value.shellBackground || '') && !/^rgb/.test(value.shellColor || '')) || /^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/.test(value.shellColor || '')) failures.push('shell has no readable surface');
  const shellAlpha = (value.shellColor || '').match(/rgba\\([^)]*,\\s*([\\d.]+)\\s*\\)$/);
  if (shellAlpha && Number(shellAlpha[1]) < 0.2) failures.push('shell surface too transparent');
  if (!/^none$/.test(value.shellFilter || '') || !/^none$/.test(value.titlebarFilter || '')
    || !/^none$/.test(value.playerFilter || '')) failures.push('text layers still use backdrop-filter');
  if (!/blur/.test(value.sidebarFilter || '')) failures.push('sidebar blur not active');
  if (value.filerAncestors.length) failures.push('filter on text ancestors');
  if (!/blur/.test(value.wallpaperFilter || '')) failures.push('wallpaper does not follow blur setting');
  if (value.playerRadius !== '0px') failures.push('player still has tray radius');
  if (value.playerRect && value.playerRect.x !== 0) failures.push('player is not full-width');
  if (value.playRadius !== '50%') failures.push('play button not circular');
  if (value.toastHostDisplay !== 'none' || value.visibleToasts !== 0) failures.push('toast visible');
  if (value.playerRightJustify !== 'flex-end' || !/nowrap/.test(value.playerRightWrap || '')) failures.push('player right cluster broken');
  if (value.visualizerPresent) failures.push('removed visualizer still present');
  if (!value.sound.open || value.sound.bands !== 10 || value.sound.presets !== 8 || value.sound.sliders !== 10) failures.push('sound modal incomplete');
  if (!value.sound.vertical) failures.push('equalizer bands are not vertical');
  if (!value.sound.narrowRow) failures.push('sound modal rows overflow');
  if (!/^none$/.test(value.sound.modalFilter || '')) failures.push('sound modal blurs text');
  if (failures.length) {
    console.error('SMOKE FAILURES:', failures.join('; '));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('SMOKE FAILED:', error.message);
  process.exitCode = 1;
});
