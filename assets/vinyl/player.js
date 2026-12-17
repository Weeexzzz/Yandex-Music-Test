(() => {
  'use strict';
  const app = window.__volnaApp;
  const { state, $ } = app;
  const player = $('#fullscreen-player');
  const cover = $('#view-cover');
  const models = [...player.querySelectorAll('[data-model]')];
  const toolbar = cover.closest('.vinyl-toolbar');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.id = 'model-toggle';
  toggle.setAttribute('aria-controls','model-options');
  const options = document.createElement('div');
  options.id = 'model-options';
  for (const button of [cover,...models]) {
    const label=document.createElement('span');
    label.textContent=button.textContent.trim();
    button.replaceChildren(button.querySelector('svg'),label);
    options.append(button);
  }
  toolbar.prepend(toggle,options);
  function expand(open) {
    options.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
  }
  expand(false);
  toggle.onclick = () => expand(options.hidden);
  options.addEventListener('click', e => {
    if (e.target.closest('button')) { expand(false); toggle.focus(); }
  });
  document.addEventListener('pointerdown', e => {
    if (!options.hidden && !toolbar.contains(e.target)) expand(false);
  },true);
  toolbar.addEventListener('focusout', e => {
    if (e.relatedTarget && !toolbar.contains(e.relatedTarget)) expand(false);
  });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !options.hidden) {
      e.preventDefault(); e.stopImmediatePropagation(); expand(false); toggle.focus();
    }
  },true);
  function refreshToggle() {
    const active = models.find(b=>b.dataset.model===mode()) || cover;
    if (toggle.textContent !== active.textContent) {
      toggle.replaceChildren(active.querySelector('svg').cloneNode(true),active.textContent);
      toggle.setAttribute('aria-label','Вид плеера, '+active.textContent);
    }
    if (!state.fullscreenOpen) expand(false);
  }
  let currentMode;
  let fallback=false;
  const mode = () => !fallback && models.some(b=>b.dataset.model===state.settings.fullscreenStyle) ? state.settings.fullscreenStyle : 'cover';
  let scene, loading, releaseTimer;
  function select(mode) {
    fallback=false;
    state.settings.fullscreenStyle = mode;
    app.flushSettings();
    sync();
  }
  function release() {
    scene?.destroy();
    scene = null;
  }
  function unavailable(error) {
    console.warn('3D player unavailable',error);
    release();
    if (mode() !== 'cover') {
      fallback=true;
      sync();
      app.toast('Не удалось запустить 3D. Проверьте поддержку WebGL и аппаратное ускорение.');
    }
  }
  function sync() {
    refreshToggle();
    const selected = mode() !== 'cover';
    const visible = selected && state.fullscreenOpen;
    player.classList.toggle('vinyl-mode', selected);
    cover.setAttribute('aria-pressed',String(!selected));
    for (const button of models) button.setAttribute('aria-pressed',String(button.dataset.model===mode()));
    if (!visible) {
      scene?.sync(false);
      if (scene && !releaseTimer) releaseTimer = setTimeout(() => {
        releaseTimer = null;
        release();
      }, 20000);
      return;
    }
    clearTimeout(releaseTimer);
    releaseTimer = null;
    if (scene && currentMode!==mode()) release();
    if (scene) return scene.sync(true);
    if (!loading) {
      loading = import('./scene.mjs').then(module => {
        if (!state.fullscreenOpen || mode() === 'cover') return;
        currentMode = mode();
        scene = module.createPlayer($('#vinyl-view'),app,unavailable,currentMode);
        scene.sync(true);
      }).catch(unavailable).finally(() => { loading = null; });
    }
  }
  cover.addEventListener('click',() => select('cover'));
  for (const button of models) button.addEventListener('click',() => select(button.dataset.model));
  $('#vinyl-reset').addEventListener('click',() => scene?.reset());
  app.hooks.syncVinyl = sync;
})();

