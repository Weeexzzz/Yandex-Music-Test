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

    document.documentElement.style.setProperty('--accent', (payload && payload.accent) || '#a9a4ff');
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
