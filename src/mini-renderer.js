'use strict';

(function () {
  const bridge = window.mini;
  const $ = (selector) => document.querySelector(selector);
  const playIcon = '<svg viewBox="0 0 24 24"><path d="m9 5 11 7-11 7V5Z" fill="currentColor"/></svg>';
  const pauseIcon = '<svg viewBox="0 0 24 24"><path d="M8 5h3v14H8zM14 5h3v14h-3z" fill="currentColor"/></svg>';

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
