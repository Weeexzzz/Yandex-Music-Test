'use strict';

(function () {
  const bridge = window.mini;
  const $ = (selector) => document.querySelector(selector);
  const MINI_ICONS = {
    prev: '<rect x="5" y="5" width="2.7" height="14" rx="1.35" fill="currentColor" stroke="none"/><path d="M19 5.7c0-.8-.9-1.3-1.6-.9l-8.1 5.4c-.6.4-.6 1.3 0 1.7l8.1 5.4c.7.4 1.6-.1 1.6-.9V5.7Z" fill="currentColor" stroke="none"/>',
    next: '<rect x="16.3" y="5" width="2.7" height="14" rx="1.35" fill="currentColor" stroke="none"/><path d="M5 5.7c0-.8.9-1.3 1.6-.9l8.1 5.4c.6.4.6 1.3 0 1.7l-8.1 5.4c-.7.4-1.6-.1-1.6-.9V5.7Z" fill="currentColor" stroke="none"/>',
    play: '<path d="M8 5.3c0-1 1.1-1.6 1.9-1.1l10 6.7c.8.5.8 1.7 0 2.2l-10 6.7c-.8.5-1.9-.1-1.9-1.1V5.3Z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="7.3" y="5" width="3.4" height="14" rx="1.7" fill="currentColor" stroke="none"/><rect x="13.3" y="5" width="3.4" height="14" rx="1.7" fill="currentColor" stroke="none"/>',
  };
  const playIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + MINI_ICONS.play + '</svg>';
  const pauseIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + MINI_ICONS.pause + '</svg>';
  document.querySelectorAll('svg[data-icon]').forEach((node) => {
    const name = node.getAttribute('data-icon');
    if (!MINI_ICONS[name]) return;
    node.setAttribute('viewBox', '0 0 24 24');
    node.setAttribute('fill', 'none');
    node.setAttribute('stroke', 'currentColor');
    node.setAttribute('stroke-width', '2');
    node.setAttribute('stroke-linecap', 'round');
    node.setAttribute('stroke-linejoin', 'round');
    node.innerHTML = MINI_ICONS[name];
  });

  document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', () => bridge && bridge.command(button.dataset.action));
  });

  if (!bridge) return;

  bridge.onState((payload) => {
    const track = payload && payload.track;
    const cover = $('#cover');
    const title = $('#title');
    const artist = $('#artist');
    const bar = $('#bar');
    const shell = $('#shell');
    const play = $('#play');
    if (!shell) return;

    const colors = (payload && payload.colors) || {};
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--accent', (payload && payload.accent) || colors.accent || '#a9a4ff');
    rootStyle.setProperty('--color-text', colors.text || '#f8f4f7');
    rootStyle.setProperty('--color-text-muted', colors.textMuted || '#aaa3b6');
    rootStyle.setProperty('--color-player', colors.player || 'rgba(32, 28, 42, .92)');
    const family = (payload && payload.fontFamily)
      ? '"' + payload.fontFamily + '", ' + (payload.textFontFamily || '')
      : (payload && payload.textFontFamily || '"Segoe UI Variable Display", "Segoe UI", sans-serif');
    rootStyle.setProperty('--font', family);
    if (payload && payload.fontFace) {
      let style = document.getElementById('mini-user-font');
      if (!style) {
        style = document.createElement('style');
        style.id = 'mini-user-font';
        document.head.appendChild(style);
      }
      style.textContent = payload.fontFace;
    }
    document.body.classList.toggle('no-animations', payload && payload.animations === false);

    const layout = (payload && payload.layout) || {};
    shell.classList.toggle('hide-cover', layout.cover === false);
    shell.classList.toggle('hide-title', layout.title === false);
    shell.classList.toggle('hide-artist', layout.artist === false);
    shell.classList.toggle('hide-controls', layout.controls === false);
    shell.classList.toggle('hide-progress', layout.progress === false);

    if (cover) {
      cover.style.backgroundImage = track && track.cover ? 'url("' + String(track.cover).replace(/"/g, '%22') + '")' : '';
      cover.textContent = track && track.cover ? '' : '♪';
    }
    if (title) title.textContent = track ? track.title : 'Ничего не играет';
    if (artist) artist.textContent = track ? (track.artist || 'Неизвестный исполнитель') : 'Включи трек в Волне';
    if (bar) {
      const duration = Number(payload && payload.duration) || 0;
      const percent = duration ? Math.min(100, Math.max(0, ((Number(payload.position) || 0) / duration) * 100)) : 0;
      bar.style.width = percent + '%';
    }
    if (play) play.innerHTML = payload && payload.playing ? pauseIcon : playIcon;
  });
})();
