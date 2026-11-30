'use strict';

(function () {
  const app = window.__volnaApp;
  if (!app) return;

  const {
    state, api, audio, $, $$, icon, escapeHtml, escapeAttr, toast, formatTime, formatBytes, coverStyle,
    emptyState, trackRow, applyAppearance, switchView, playTrack, playNext, findTrack,
    toggleFavorite, toggleDislike, scheduleSettingsSave, renderCurrentView, renderSearch, closeDeviceModal,
    applyTranslations, setCustomLanguage, isDisliked,
  } = app;

  const view = $('#view');
  const overlay = $('#overlay-host');

  state.catalogTracks = [];
  state.catalogItem = null;
  state.library = { tracks: [], dislikes: [], albums: [], artists: [] };
  state.playlists = [];
  state.libraryTab = 'tracks';
  state.libraryMenuOpen = false;
  state.libraryLoaded = false;
  state.searchExtra = { albums: [], artists: [], playlists: [] };
  state.together = { status: null, logs: [] };
  state.lyrics = null;
  state.lyricsTrack = null;
  state.geniusSong = null;
  state.audioGraph = null;
  state.visualizer = { active: false, frame: null, analyser: null };
  state.waveBars = { frame: null, levels: [], bass: 0, pulse: 0, beatAt: 0 };
  state.fullscreenOpen = false;
  state.fullscreenLyrics = false;
  state.fsSwitchTimer = null;
  state.censorReady = false;
  state.aiCache = new Map();
  state.lastMiniSync = 0;
  state.lastTogetherSync = 0;

  /* ------------------------------------------------------------------ */
  /* Утилиты                                                             */
  /* ------------------------------------------------------------------ */

  function head(eyebrow, title, subtitle, actions) {
    return '<div class="section-head"><div><div class="eyebrow">' + escapeHtml(eyebrow) + '</div>' +
      '<h1 class="page-title">' + escapeHtml(title) + '</h1>' +
      (subtitle ? '<p class="page-subtitle">' + escapeHtml(subtitle) + '</p>' : '') +
      '</div>' + (actions ? '<div class="action-row" style="margin-top:0">' + actions + '</div>' : '') + '</div>';
  }

  function panel(title, body, wide, category) {
    return '<section class="panel' + (wide ? ' panel-wide' : '') + '" data-category="' + escapeAttr(category || 'system') + '">' +
      '<h2 class="panel-title">' + escapeHtml(title) + '</h2>' + body + '</section>';
  }

  function rows(tracks, listName) {
    if (!tracks || !tracks.length) return emptyState({ icon: icon('note'), title: 'Пока пусто', text: 'Здесь появятся треки.' });
    return '<div class="track-list">' + tracks.slice(0, 300).map((track, index) => trackRow(track, index, listName)).join('') + '</div>';
  }

  /* Палитра обложки: картинка приходит из main через data URL, поэтому
     canvas в renderer не загрязняется и getImageData работает без CORS. */
  let paletteToken = 0;
  let lastPaletteCover = '';

  async function extractPalette(dataUrl) {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, 32, 32);
    const pixels = context.getImageData(0, 0, 32, 32).data;
    const buckets = new Map();
    for (let index = 0; index < pixels.length; index += 4) {
      const red = pixels[index];
      const green = pixels[index + 1];
      const blue = pixels[index + 2];
      if (pixels[index + 3] < 128) continue;
      const max = Math.max(red, green, blue);
      const min = Math.min(red, green, blue);
      if (max < 24 || min > 235 || max - min < 12) continue;
      const key = (red >> 4) + ',' + (green >> 4) + ',' + (blue >> 4);
      const slot = buckets.get(key) || { count: 0, red: 0, green: 0, blue: 0 };
      slot.count++; slot.red += red; slot.green += green; slot.blue += blue;
      buckets.set(key, slot);
    }
    const ranked = Array.from(buckets.values()).sort((a, b) => b.count - a.count)
      .map((slot) => [Math.round(slot.red / slot.count), Math.round(slot.green / slot.count), Math.round(slot.blue / slot.count)]);
    const distinct = [];
    ranked.forEach((color) => {
      if (distinct.length >= 3) return;
      const isFar = distinct.every((other) =>
        Math.abs(other[0] - color[0]) + Math.abs(other[1] - color[1]) + Math.abs(other[2] - color[2]) > 80);
      if (isFar) distinct.push(color);
    });
    while (distinct.length < 3) distinct.push(distinct[0] || [169, 164, 255]);
    return distinct;
  }

  async function applyCoverPalette(track) {
    const root = document.documentElement;
    const cover = track && !track.localPath ? track.cover : '';
    if (!cover) {
      paletteToken++;
      lastPaletteCover = '';
      state.coverThemeColors = null;
      root.style.removeProperty('--cover-rgb');
      root.style.removeProperty('--cover-2-rgb');
      root.style.removeProperty('--cover-3-rgb');
      app.applyAppearance();
      return;
    }
    if (cover === lastPaletteCover && state.coverThemeColors) return;
    const token = ++paletteToken;
    lastPaletteCover = cover;
    try {
      const result = await api.fetchImageDataUrl(cover);
      if (!result || !result.ok || token !== paletteToken) return;
      const colors = await extractPalette(result.dataUrl);
      if (token !== paletteToken) return;
      const [main, second, third] = colors;
      const rgb = (value) => value.join(', ');
      root.style.setProperty('--cover-rgb', rgb(main));
      root.style.setProperty('--cover-2-rgb', rgb(second));
      root.style.setProperty('--cover-3-rgb', rgb(third));
      state.coverThemeColors = {
        accent: 'rgb(' + rgb(main) + ')',
        sidebarButtonActive: 'rgb(' + rgb(main) + ')',
        backgroundAlt: 'rgba(' + rgb(second) + ', 0.16)',
        surface: 'rgba(' + rgb(main) + ', 0.16)',
        surfaceAlt: 'rgba(' + rgb(second) + ', 0.22)',
        player: 'rgba(' + rgb(second) + ', 0.2)',
        playerText: '#f8f4f7',
        lyricsBg: 'rgba(' + rgb(third) + ', 0.2)',
        lyricsText: 'rgba(248, 244, 247, 0.44)',
        lyricsActive: 'rgb(' + rgb(main) + ')',
      };
      if (state.settings.coverTheme) app.applyAppearance();
    } catch (_) {}
  }

  function smallButton(action, label, extra) {
    return '<button type="button" class="small-button" data-extra-action="' + escapeAttr(action) + '"' + (extra || '') + '>' + label + '</button>';
  }

  function gate(title, iconName, text) {
    return head('Коллекция', title, '') + emptyState({
      icon: icon(iconName || 'note'),
      title: 'Войдите в аккаунт',
      text: text || 'После входа здесь появятся ваши данные.',
      action: 'login',
      actionLabel: 'Войти через Яндекс',
    });
  }

  function setCatalog(tracks, name) {
    state.catalogTracks = Array.isArray(tracks) ? tracks : [];
    state.catalogListName = name || 'catalog';
  }

  // Аудиограф нужен только визуализатору: эквалайзер удалён.
  function applyAudioGraph() {
    if (state.audioGraph) return state.audioGraph;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      const context = new AudioContextClass();
      const source = context.createMediaElementSource(audio);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.8;
      source.connect(analyser);
      analyser.connect(context.destination);
      state.audioGraph = { context, source, analyser };
      state.visualizer.analyser = analyser;
      if (context.state === 'suspended') context.resume().catch(() => {});
      return state.audioGraph;
    } catch (error) {
      toast('Не удалось включить визуализатор: ' + error.message, true);
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Страница: Коллекция                                                 */
  /* ------------------------------------------------------------------ */

  async function ensureLibrary() {
    if (state.libraryLoaded || !state.authed) return;
    try {
      const [library, playlists] = await Promise.all([api.getLibrary(), api.getPlaylists()]);
      if (library && library.ok) state.library = library.value;
      if (playlists && playlists.ok) state.playlists = playlists.value;
      state.libraryLoaded = true;
    } catch (_) {}
  }

  function renderLibrary() {
    if (!state.authed) return gate('Коллекция', 'note', 'Треки, альбомы и плейлисты вашего аккаунта.');
    const tabs = [
      ['tracks', 'Треки'], ['albums', 'Альбомы'], ['artists', 'Артисты'],
      ['playlists', 'Плейлисты'], ['dislikes', 'Дизлайки'],
    ];
    const tabBar = '<div class="tab-bar">' + tabs.map(([key, label]) =>
      '<button type="button" class="tab-button' + (state.libraryTab === key ? ' is-active' : '') +
      '" data-extra-action="library-tab" data-tab="' + key + '">' + label + '</button>').join('') + '</div>';
    let body = '';
    if (state.libraryTab === 'tracks' || state.libraryTab === 'dislikes') {
      const tracks = state.libraryTab === 'tracks' ? state.library.tracks : state.library.dislikes;
      setCatalog(tracks, 'catalog');
      body = rows(tracks, 'catalog') +
        '<div class="action-row">' +
        smallButton('export-likes', 'Экспорт лайков') +
        smallButton('export-dislikes', 'Экспорт дизлайков') +
        smallButton('import-likes', 'Импорт из txt/csv') + '</div>';
    } else if (state.libraryTab === 'albums') {
      body = state.library.albums.length
        ? '<div class="card-grid">' + state.library.albums.map((item) =>
          '<button type="button" class="mood-card" data-extra-action="open-album" data-id="' + escapeAttr(item.id) + '" style="' + coverStyle(item.cover) + '">' +
          '<span class="mood-title">' + escapeHtml(item.title) + '</span><span class="mood-sub">' + escapeHtml(item.artist || 'Альбом') + '</span></button>').join('') + '</div>'
        : emptyState({ icon: icon('note'), title: 'Нет альбомов', text: 'Ставьте лайки альбомам — они появятся здесь.' });
    } else if (state.libraryTab === 'artists') {
      body = state.library.artists.length
        ? '<div class="card-grid">' + state.library.artists.map((item) =>
          '<button type="button" class="mood-card" data-extra-action="open-artist" data-id="' + escapeAttr(item.id) + '" style="' + coverStyle(item.cover) + '">' +
          '<span class="mood-title">' + escapeHtml(item.name) + '</span><span class="mood-sub">Исполнитель</span></button>').join('') + '</div>'
        : emptyState({ icon: icon('note'), title: 'Нет исполнителей', text: 'Лайкайте артистов, чтобы увидеть их здесь.' });
    } else {
      const hidden = new Set(state.settings.hiddenPlaylists || []);
      const visible = state.playlists.filter((item) => !hidden.has(item.kind));
      body = (visible.length
        ? '<div class="library-list">' + visible.map((item) =>
          '<div class="library-item">' +
          '<button type="button" class="library-cover" style="' + coverStyle(item.cover) + '" data-extra-action="open-playlist" data-kind="' + escapeAttr(item.kind) + '"></button>' +
          '<div class="library-copy"><strong>' + escapeHtml(item.title) + '</strong><small>' + item.trackCount + ' треков · ' +
          (item.visibility === 'public' ? 'публичный' : 'приватный') + '</small></div>' +
          '<div class="library-actions">' +
          smallButton('playlist-play', '▶', ' data-kind="' + escapeAttr(item.kind) + '"') +
          smallButton('playlist-hide', 'Скрыть', ' data-kind="' + escapeAttr(item.kind) + '"') +
          smallButton('playlist-rename', 'Название', ' data-kind="' + escapeAttr(item.kind) + '"') +
          smallButton('playlist-visibility', 'Видимость', ' data-kind="' + escapeAttr(item.kind) + '" data-visibility="' + escapeAttr(item.visibility || 'private') + '"') +
          smallButton('playlist-export', 'Экспорт', ' data-kind="' + escapeAttr(item.kind) + '"') +
          smallButton('playlist-delete', 'Удалить', ' data-kind="' + escapeAttr(item.kind) + '" class="small-button danger"') +
          '</div></div>').join('') + '</div>'
        : emptyState({ icon: icon('note'), title: 'Плейлистов пока нет', text: 'Создайте первый плейлист прямо здесь.' })) +
        '<div class="action-row">' + smallButton('playlist-create', 'Создать плейлист') +
        smallButton('playlist-import', 'Импорт лайков') +
        (hidden.size ? smallButton('playlist-show-hidden', 'Показать скрытые (' + hidden.size + ')') : '') + '</div>';
    }
    const sections = [
      ['tracks', 'Треки', (state.library.tracks || []).length],
      ['albums', 'Альбомы', (state.library.albums || []).length],
      ['artists', 'Артисты', (state.library.artists || []).length],
      ['dislikes', 'Дизлайки', (state.library.dislikes || []).length],
      ['playlists', 'Плейлисты', state.playlists.length],
    ];
    const menu = state.libraryMenuOpen
      ? '<div class="library-menu">' +
        '<div class="library-menu-group"><h3>Всё сохранённое</h3><div class="library-menu-chips">' +
        sections.map(([key, label, count]) =>
          '<button type="button" class="library-menu-chip' + (state.libraryTab === key ? ' is-active' : '') +
          '" data-extra-action="library-menu-section" data-tab="' + key + '">' + label + ' <span>' + count + '</span></button>').join('') +
        '</div></div>' +
        '<div class="library-menu-group"><h3>Все плейлисты (' + state.playlists.length + ')</h3><div class="library-menu-list">' +
        (state.playlists.length
          ? state.playlists.map((item) =>
            '<button type="button" class="library-menu-item" data-extra-action="library-menu-playlist" data-kind="' + escapeAttr(item.kind) + '">' +
            '<span class="library-menu-cover" style="' + coverStyle(item.cover) + '"></span><span>' + escapeHtml(item.title) + '</span>' +
            '<small>' + (item.trackCount || 0) + ' треков</small></button>').join('')
          : '<p class="panel-text">Плейлистов пока нет.</p>') +
        '</div></div></div>'
      : '';
    return head('Моя коллекция', 'Коллекция', 'Всё, что вы сохранили в Яндексе и Волне',
      smallButton('library-menu', state.libraryMenuOpen ? 'Скрыть меню' : 'Всё сохранённое') +
      smallButton('refresh-library', 'Обновить')) + menu + tabBar + body;
  }

  async function openAlbum(id) {
    const result = await api.getAlbum(id);
    if (!result || !result.ok) { toast((result && result.error) || 'Не удалось открыть альбом', true); return; }
    state.catalogItem = result.value.album;
    setCatalog(result.value.tracks, 'album');
    state.view = 'album';
    app.setActiveNav('');
    renderCurrentView();
  }

  async function openArtist(id) {
    const result = await api.getArtist(id);
    if (!result || !result.ok) { toast((result && result.error) || 'Не удалось открыть исполнителя', true); return; }
    state.catalogItem = result.value.artist;
    setCatalog(result.value.tracks, 'artist');
    state.view = 'artist';
    app.setActiveNav('');
    renderCurrentView();
    api.aiArtist(id).then((ai) => {
      if (!ai || !ai.ok || !ai.value.ai) return;
      state.catalogTracks.forEach((track) => {
        state.aiCache.set(String(track.id), true);
        track.ai = true;
      });
      renderCurrentView();
    }).catch(() => {});
  }

  async function openPlaylist(kind) {
    const result = await api.getPlaylist(kind);
    if (!result || !result.ok) { toast((result && result.error) || 'Не удалось открыть плейлист', true); return; }
    state.catalogItem = result.value.playlist;
    setCatalog(result.value.tracks, 'playlist');
    state.view = 'playlist';
    app.setActiveNav('');
    renderCurrentView();
  }

  function renderCatalogPage(kind) {
    const item = state.catalogItem || {};
    const title = item.title || item.name || 'Каталог';
    let actions = smallButton('back-home', 'Назад');
    if (kind === 'playlist') {
      actions += smallButton('playlist-recommend', 'Рекомендации') +
        smallButton('playlist-add-current', 'Добавить текущий') +
        smallButton('playlist-export', 'Экспорт', ' data-kind="' + escapeAttr(item.kind || '') + '"');
    }
    const meta = item.artist ? 'Исполнитель: ' + item.artist : kind === 'album' ? 'Альбом' : kind === 'artist' ? 'Исполнитель' : 'Плейлист';
    return head('Каталог', title, meta + ' · ' + state.catalogTracks.length + ' треков', actions) +
      (item.cover || item.image ? '<div class="catalog-cover" style="' + coverStyle(item.cover || item.image) + '"></div>' : '') +
      (item.description ? '<p class="panel-text">' + escapeHtml(item.description) + '</p>' : '') +
      rows(state.catalogTracks, state.catalogListName || 'catalog');
  }

  /* ------------------------------------------------------------------ */
  /* Страница: Тексты и Genius                                           */
  /* ------------------------------------------------------------------ */

  function lyricsLines() {
    return (state.lyrics && state.lyrics.lines) || [];
  }

  function renderLyricsPage() {
    const track = state.current;
    const lines = lyricsLines();
    const sources = ['auto', 'lrclib', 'yandex', 'genius'];
    const sourceButtons = sources.map((source) =>
      '<button type="button" class="tab-button' + ((state.settings.lyricsSource || 'auto') === source ? ' is-active' : '') +
      '" data-extra-action="lyrics-source" data-source="' + source + '">' +
      ({ auto: 'Авто', lrclib: 'LRCLIB', yandex: 'Яндекс', genius: 'Genius' }[source]) + '</button>').join('');
    const body = !track
      ? emptyState({ icon: icon('note'), title: 'Включите трек', text: 'Текст появится для текущей песни.' })
      : '<div class="lyrics-head"><div class="lyrics-cover" style="' + coverStyle(track.cover) + '"></div><div><strong>' + escapeHtml(track.title) + '</strong><small>' + escapeHtml(track.artist) + '</small></div></div>' +
        '<div class="tab-bar">' + sourceButtons + '</div>' +
        (state.lyricsLoading ? '<p class="page-subtitle">Ищу текст…</p>' : '') +
        (state.lyricsError ? '<p class="error-text">' + escapeHtml(state.lyricsError) + '</p>' : '') +
        (lines.length
          ? '<div class="lyrics-lines" id="lyrics-lines">' + lines.map((line, index) =>
            '<button type="button" class="lyric-line" data-index="' + index + '"' + (line.time != null ? ' data-time="' + line.time + '"' : '') + '>' +
            escapeHtml(line.text) + '</button>').join('') + '</div>'
          : emptyState({ icon: icon('note'), title: 'Текст не найден', text: 'Попробуйте другой источник или проверьте токен Genius.' })) +
        '<div class="action-row">' + smallButton('lyrics-reload', 'Обновить текст') +
        smallButton('genius-search-current', 'Найти на Genius') +
        (state.settings.geniusToken ? smallButton('genius-clear-cache', 'Очистить кэш Genius') : '') + '</div>' +
        (state.geniusSong ? renderGeniusSong(state.geniusSong) : '') +
        (state.geniusResults ? '<div class="section"><h3 class="panel-title">Genius: результаты</h3><div class="library-list">' +
          state.geniusResults.map((hit) => '<div class="library-item"><div class="library-copy"><strong>' + escapeHtml(hit.title) + '</strong><small>' + escapeHtml(hit.artist) + '</small></div>' +
          '<div class="library-actions">' + smallButton('genius-open-song', 'Открыть', ' data-id="' + escapeAttr(hit.id) + '"') +
          smallButton('genius-open-artist', 'Артист', ' data-id="' + escapeAttr(hit.artistId) + '"') + '</div></div>').join('') + '</div></div>' : '');
    return head('Тексты', 'Слова и аннотации', 'Синхронизация с воспроизведением') + body;
  }

  function renderGeniusSong(song) {
    const credits = (song.credits || []).map((group) =>
      '<div class="credit-group"><strong>' + escapeHtml(group.label || 'Участники') + '</strong><span>' +
      group.people.map((person) => escapeHtml(person.name)).join(', ') + '</span></div>').join('');
    const referents = (song.referents || []).map((item) =>
      '<div class="annotation"><em>' + escapeHtml(item.fragment) + '</em><p>' + escapeHtml(item.body) + '</p></div>').join('');
    return '<div class="section"><h3 class="panel-title">Genius: ' + escapeHtml(song.title) + '</h3>' +
      '<p class="panel-text">' + escapeHtml(song.artist || '') + '</p>' +
      (song.description ? '<p class="panel-text">' + escapeHtml(song.description) + '</p>' : '') +
      (credits ? '<div class="credits">' + credits + '</div>' : '') +
      (referents ? '<h4 class="panel-title">Аннотации</h4>' + referents : '') +
      '<div class="action-row">' + smallButton('open-url', 'Открыть на Genius', ' data-url="' + escapeAttr(song.url) + '"') + '</div></div>';
  }

  async function loadLyrics(force) {
    const track = state.current;
    if (!track || track.localPath || state.lyricsLoading) return;
    if (state.lyricsTrack === track.id && state.lyrics && !force) return;
    const requestedId = track.id;
    if (state.settings.lyricsSource === 'genius') {
      await geniusSearchCurrent();
      return;
    }
    state.lyricsLoading = true;
    state.lyricsError = '';
    if (state.view === 'lyrics') renderCurrentView();
    const result = await api.getLyrics({ track, source: state.settings.lyricsSource || 'lrclib' });
    state.lyricsLoading = false;
    if (!state.current || String(state.current.id) !== String(requestedId)) return;
    if (result && result.ok) {
      state.lyrics = result.value;
      state.lyricsTrack = requestedId;
    } else {
      state.lyrics = null;
      state.lyricsTrack = null;
      state.lyricsError = (result && result.error) || 'Текст недоступен';
    }
    if (state.view === 'lyrics') renderCurrentView();
    if (state.fullscreenOpen) renderLyricsOverlay();
    syncLyrics(audio.currentTime * 1000);
  }

  function syncLyrics(positionMs) {
    const lines = lyricsLines();
    if (!lines.length) return;
    const seconds = positionMs / 1000;
    let active = -1;
    lines.forEach((line, index) => {
      if (line.time != null && line.time <= seconds + 0.15) active = index;
    });
    [$('#lyrics-lines'), $('#fs-lyrics-lines')].forEach((host) => {
      if (!host) return;
      const buttons = Array.from(host.querySelectorAll('.lyric-line, .fs-lyric-line'));
      buttons.forEach((button, index) => button.classList.toggle('is-active', index === active));
      if (host.dataset.activeIndex === String(active)) return;
      host.dataset.activeIndex = String(active);
      if (active >= 0 && buttons[active] && !host.dataset.userScrolling) {
        const node = buttons[active];
        const top = node.offsetTop - host.clientHeight / 2 + node.clientHeight / 2;
        host.scrollTo({ top: Math.max(0, top), behavior: state.settings.animations === false ? 'auto' : 'smooth' });
      }
    });
  }

  async function geniusSearchCurrent() {
    const track = state.current;
    if (!track) return;
    if (!state.settings.geniusToken) {
      toast('Укажите Genius client access token в настройках', true);
      return;
    }
    const query = track.title + ' ' + String(track.artist || '').split(',')[0];
    const result = await api.geniusSearch(query);
    if (!result || !result.ok) { toast((result && result.error) || 'Genius недоступен', true); return; }
    state.geniusResults = (result.value || []).slice(0, 8);
    if (state.view === 'lyrics') renderCurrentView();
  }

  async function geniusOpenSong(id) {
    const result = await api.geniusSong(id);
    if (!result || !result.ok) { toast((result && result.error) || 'Не удалось открыть песню Genius', true); return; }
    state.geniusSong = result.value;
    if (result.value.lines && result.value.lines.length) {
      state.lyrics = { source: 'genius', lines: result.value.lines, trackId: state.current && state.current.id };
      state.lyricsTrack = state.current && state.current.id;
      state.lyricsError = '';
    }
    if (state.view === 'lyrics') renderCurrentView();
    if (state.fullscreenOpen) renderLyricsOverlay();
  }

  /* ------------------------------------------------------------------ */
  /* Визуализатор                                                        */
  /* ------------------------------------------------------------------ */

  function toggleVisualizer(force) {
    const canvas = $('#visualizer');
    if (!canvas) return;
    const should = force === undefined ? !state.visualizer.active : Boolean(force);
    if (state.visualizer.frame) {
      cancelAnimationFrame(state.visualizer.frame);
      state.visualizer.frame = null;
    }
    state.visualizer.active = should;
    canvas.classList.toggle('visualizer-hidden', !should);
    document.body.classList.toggle('visualizer-open', should);
    if (should) {
      applyAudioGraph();
      resizeVisualizer();
      let last = 0;
      const draw = (now) => {
        if (!state.visualizer.active) return;
        if (now - last > 28) {
          last = now;
          drawVisualizer(canvas);
        }
        state.visualizer.frame = requestAnimationFrame(draw);
      };
      state.visualizer.frame = requestAnimationFrame(draw);
    } else if (state.visualizer.frame) {
      cancelAnimationFrame(state.visualizer.frame);
      state.visualizer.frame = null;
    }
  }

  function resizeVisualizer() {
    const canvas = $('#visualizer');
    if (!canvas) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(window.innerWidth * ratio);
    canvas.height = Math.floor(window.innerHeight * ratio);
  }

  function drawVisualizer(canvas) {
    const context = canvas.getContext('2d');
    if (!context) return;
    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim() || '169, 164, 255';
    const analyser = state.visualizer.analyser;
    const mode = state.settings.visualizerMode || 'bars';
    if (!analyser) {
      context.fillStyle = 'rgba(' + accent + ', 0.18)';
      context.fillRect(width * 0.1, height * 0.48, width * 0.8, height * 0.04);
      return;
    }
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    if (mode === 'wave') {
      const timeData = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(timeData);
      context.beginPath();
      context.lineWidth = Math.max(2, width / 500);
      context.strokeStyle = 'rgba(' + accent + ', 0.85)';
      timeData.forEach((value, index) => {
        const x = (index / (timeData.length - 1)) * width;
        const y = (value / 255) * height;
        if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
      });
      context.stroke();
      return;
    }
    const count = Math.min(96, data.length);
    const barWidth = width / count;
    for (let i = 0; i < count; i += 1) {
      const value = data[i] / 255;
      const barHeight = value * height * 0.62;
      const gradient = context.createLinearGradient(0, height - barHeight, 0, height);
      gradient.addColorStop(0, 'rgba(' + accent + ', 0.92)');
      gradient.addColorStop(1, 'rgba(' + accent + ', 0.16)');
      context.fillStyle = gradient;
      context.fillRect(i * barWidth + 1, height - barHeight, Math.max(1, barWidth - 2), barHeight);
    }
  }

  window.addEventListener('resize', () => { if (state.visualizer.active) resizeVisualizer(); });

  /* ------------------------------------------------------------------ */
  /* Маленький визуализатор в такт музыке                                */
  /* ------------------------------------------------------------------ */

  function updateWaveBars() {
    const host = $('.wave-bars');
    if (!host) return;
    const bars = Array.from(host.querySelectorAll('i'));
    if (!bars.length) return;
    const analyser = state.visualizer.analyser;
    if (!analyser) { host.classList.remove('is-live'); return; }
    host.classList.add('is-live');
    if (audio.paused) {
      bars.forEach((bar) => { bar.style.height = '22%'; bar.style.opacity = '0.42'; });
      return;
    }

    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    const tracker = state.waveBars;
    const now = performance.now();
    const bassBins = Math.max(2, Math.floor(data.length * 0.055));
    let bass = 0;
    for (let i = 0; i < bassBins; i += 1) bass += data[i] || 0;
    bass = bass / bassBins / 255;
    if (bass > tracker.bass * 1.18 && bass > 0.16 && now - tracker.beatAt > 180) {
      tracker.pulse = 1;
      tracker.beatAt = now;
    }
    tracker.bass = tracker.bass * 0.9 + bass * 0.1;
    tracker.pulse *= 0.86;

    const levels = tracker.levels.length === bars.length ? tracker.levels : new Array(bars.length).fill(0.2);
    bars.forEach((bar, index) => {
      const from = Math.floor(Math.pow(index / bars.length, 1.55) * (data.length - 4)) + 1;
      const to = Math.max(from + 1, Math.floor(Math.pow((index + 1) / bars.length, 1.55) * (data.length - 4)) + 2);
      let sum = 0;
      for (let i = from; i < to; i += 1) sum += data[i] || 0;
      const value = sum / (to - from) / 255;
      const accent = tracker.pulse * (index < 4 ? 0.26 : 0.1);
      const target = Math.min(1, 0.07 + value * 0.92 + accent);
      levels[index] += (target - levels[index]) * 0.34;
      bar.style.height = Math.round(10 + levels[index] * 90) + '%';
      bar.style.opacity = String(0.48 + levels[index] * 0.5);
    });
    tracker.levels = levels;
  }

  function waveBarLoop() {
    if (audio.paused || document.hidden) { state.waveBars.frame = null; return; }
    updateWaveBars();
    state.waveBars.frame = requestAnimationFrame(waveBarLoop);
  }

  function startWaveBars() {
    applyAudioGraph();
    if (!state.waveBars.frame && !audio.paused && !document.hidden) {
      state.waveBars.frame = requestAnimationFrame(waveBarLoop);
    }
  }

  audio.addEventListener('play', startWaveBars);
  audio.addEventListener('pause', () => {
    if (state.waveBars.frame) cancelAnimationFrame(state.waveBars.frame);
    state.waveBars.frame = null;
    updateWaveBars();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !audio.paused) startWaveBars();
  });

  /* ------------------------------------------------------------------ */
  /* Слушать вместе                                                      */
  /* ------------------------------------------------------------------ */

  async function refreshTogether() {
    const result = await api.togetherStatus();
    if (result && result.ok) {
      state.together.status = result.value;
      state.together.logs = result.value.logs || [];
      updateTogetherBadge();
      if (state.view === 'together') renderCurrentView();
    }
  }

  function updateTogetherBadge() {
    const badge = $('#together-badge');
    if (!badge) return;
    const status = state.together.status;
    const connected = status && status.connected;
    badge.classList.toggle('is-hidden', !connected);
    if (connected) {
      $('#together-badge-text').textContent = (status.mode === 'host' ? 'Хост · ' : 'Вместе · ') +
        (status.peers ? status.peers.length + ' уч.' : status.address);
    }
  }

  function renderTogether() {
    const status = state.together.status || { mode: 'off', peers: [], logs: [] };
    const connected = Boolean(status.connected);
    const peers = status.peers || [];
    const controls = connected
      ? '<div class="action-row">' + smallButton('together-leave', 'Выйти из комнаты') +
        (status.mode === 'host' && peers.length > 1
          ? '<select class="select" id="handoff-target">' + peers.filter((peer) => !peer.host).map((peer) =>
            '<option value="' + peer.id + '">' + escapeHtml(peer.nick) + '</option>').join('') + '</select>' + smallButton('together-handoff', 'Передать ведущего')
          : '') + '</div>'
      : '<div class="together-controls">' +
        '<label>Ник <input id="together-nick" class="text-input" value="' + escapeAttr(state.settings.togetherNick || '') + '" placeholder="слушатель"></label>' +
        '<label>Порт <input id="together-port" class="text-input" type="number" value="7331"></label>' +
        smallButton('together-host-action', 'Создать комнату') +
        '<label>Адрес <input id="together-address" class="text-input" placeholder="192.168.1.10:7331"></label>' +
        smallButton('together-join-action', 'Подключиться') + '</div>';
    const roster = peers.length
      ? '<div class="library-list">' + peers.map((peer) => '<div class="library-item"><div class="library-copy"><strong>' +
        escapeHtml(peer.nick || 'слушатель') + '</strong><small>' + (peer.host ? 'ведущий' : 'участник #' + peer.id) + '</small></div></div>').join('') + '</div>'
      : '<p class="panel-text">Пока никто не подключён.</p>';
    const logText = (state.together.logs || []).slice(-40).join('\n');
    return head('Совместно', 'Слушать вместе', 'Синхронизация трека, паузы и позиции по локальной сети') +
      panel('Комната', '<p class="panel-text">Участники должны быть в одной сети, а порт должен быть разрешён в брандмауэре.</p>' +
        controls + (status.lastError ? '<p class="panel-text is-error">' + escapeHtml(status.lastError) + '</p>' : '') +
        (connected ? '<div class="address-pill">' + escapeHtml(status.address || '') + (status.port ? ':' + status.port : '') + '</div>' : ''), true) +
      panel('Участники', roster, true) +
      panel('Журнал', '<pre class="together-log">' + escapeHtml(logText || 'Событий пока нет') + '</pre>' +
        '<div class="action-row">' + smallButton('together-open-log', 'Открыть файл журнала') + '</div>', true);
  }

  function broadcastTogether(payload) {
    if (!state.together.status || !state.together.status.connected) return;
    api.togetherSend(payload).catch(() => {});
  }

  function applyTogetherState(message) {
    const payload = message && message.payload ? message.payload : message;
    if (!payload || !payload.track) return;
    const incoming = payload.track;
    if (state.current && String(state.current.id) === String(incoming.id)) {
      audio.currentTime = Math.max(0, Number(payload.position || 0) / 1000);
      if (payload.playing && audio.paused) audio.play().catch(() => {});
      if (!payload.playing && !audio.paused) audio.pause();
      return;
    }
    const known = [].concat(state.queue, state.myWave, state.likes, state.searchResults, state.catalogTracks)
      .find((track) => track && String(track.id) === String(incoming.id));
    const track = known || {
      id: String(incoming.id), title: incoming.title || 'Трек', artist: incoming.artist || '',
      cover: incoming.cover || '', duration: Number(incoming.duration) || 0,
    };
    const list = Array.isArray(payload.queueIds) && payload.queueIds.length
      ? payload.queueIds.map((id) => [].concat(state.queue, state.myWave, state.likes, state.catalogTracks).find((item) => item && String(item.id) === String(id))).filter(Boolean)
      : null;
    playTrack(track, list && list.length ? list : [track], { silent: true }).then(() => {
      if (payload.position) audio.currentTime = Math.max(0, Number(payload.position) / 1000);
      if (payload.playing && audio.paused) audio.play().catch(() => {});
      if (!payload.playing && !audio.paused) audio.pause();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Статистика                                                          */
  /* ------------------------------------------------------------------ */

  function renderStats() {
    let stats = {};
    try { stats = JSON.parse(localStorage.getItem('volna:stats') || '{}'); } catch (_) {}
    const days = Object.keys(stats).filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key)).sort().reverse();
    const totalSeconds = days.reduce((sum, key) => sum + (Number(stats[key].seconds) || 0), 0);
    const totalTracks = days.reduce((sum, key) => sum + (Number(stats[key].tracks) || 0), 0);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const rowsHtml = days.slice(0, 30).map((key) =>
      '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + escapeHtml(key) + '</div></div>' +
      '<span class="setting-value">' + formatTime((Number(stats[key].seconds) || 0) * 1000) + ' · ' +
      (Number(stats[key].tracks) || 0) + ' треков</span></div>').join('');
    const collectTop = (field) => {
      const totals = {};
      days.forEach((key) => {
        const block = stats[key] && stats[key][field];
        Object.keys(block || {}).forEach((name) => { totals[name] = (totals[name] || 0) + Number(block[name] || 0); });
      });
      return Object.keys(totals).sort((a, b) => totals[b] - totals[a]).slice(0, 10);
    };
    const topList = (field) => {
      const names = collectTop(field);
      return names.length ? names.map((name, index) =>
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + (index + 1) + '. ' + escapeHtml(name) + '</div></div></div>').join('')
        : '<p class="panel-text">Пока нет данных.</p>';
    };
    return head('Статистика', 'Ваше прослушивание', 'Время, треки и любимые исполнители') +
      panel('Всего', '<div class="stat-grid"><div><strong>' + hours + ' ч ' + minutes + ' мин</strong><span>прослушано</span></div>' +
        '<div><strong>' + totalTracks + '</strong><span>треков</span></div><div><strong>' + days.length + '</strong><span>дней</span></div></div>', true) +
      panel('Топ треков', topList('topTracks'), true) +
      panel('Топ исполнителей', topList('topArtists'), true) +
      panel('По дням', rowsHtml || '<p class="panel-text">Статистика появится после первого прослушивания.</p>', true) +
      '<div class="action-row">' + smallButton('stats-reset', 'Сбросить статистику') + '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* Дополнительные панели настроек                                      */
  /* ------------------------------------------------------------------ */

  function settingsExtra() {
    const s = state.settings;
    const toggle = (name, key, hint) => '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name +
      '</div><div class="setting-hint">' + hint + '</div></div><input type="checkbox" class="switch" data-setting="' + key + '"' +
      (s[key] ? ' checked' : '') + '></div>';
    const select = (name, key, options) => '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name +
      '</div></div><select class="select" data-setting="' + key + '">' + options + '</select></div>';
    const slider = (name, key, min, max, value, label) => '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name +
      '</div></div><div class="setting-control"><input class="slider" type="range" min="' + min + '" max="' + max +
      '" value="' + value + '" data-setting="' + key + '"><span class="setting-value" data-value-for="' + key + '">' + label + '</span></div></div>';

    const colorRow = (name, key, hint) => '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name +
      '</div><div class="setting-hint">' + (hint || 'HEX или rgba — меняется мгновенно') + '</div></div>' +
      '<input class="text-input color-text-input" data-color-group="themeColors" data-color-key="' + key + '" value="' +
      escapeAttr((s.themeColors && s.themeColors[key]) || '#a9a4ff') + '"></div>';
    const presetList = app.allThemePresets ? app.allThemePresets() : {};
    const presetOptions = Object.keys(presetList).map((id) =>
      '<option value="' + escapeAttr(id) + '"' + (s.themePreset === id ? ' selected' : '') + '>' +
      escapeHtml(presetList[id].label || id) + '</option>').join('');
    const layoutKeys = [['cover', 'Обложка'], ['title', 'Название'], ['artist', 'Исполнитель'], ['progress', 'Прогресс'],
      ['shuffle', 'Перемешивание'], ['repeat', 'Повтор'], ['volume', 'Громкость'], ['like', 'Лайк'], ['dislike', 'Дизлайк']];
    const layoutToggles = layoutKeys.map(([key, label]) => '<label class="chip-toggle"><input type="checkbox" data-layout="' + key + '"' +
      (s.playerLayout && s.playerLayout[key] !== false ? ' checked' : '') + '> ' + label + '</label>').join('');

    return panel('Темы и пресеты',
      '<p class="panel-text">Выберите готовую тему или соберите свою — каждый цвет настраивается отдельно и сохраняется в пресете.</p>' +
      select('Пресет темы', 'themePreset', presetOptions) +
      '<div class="action-row">' + smallButton('theme-apply', 'Применить') +
      smallButton('theme-save', 'Сохранить как…') + smallButton('theme-delete', 'Удалить') + '</div>' +
      toggle('Тема по обложке трека', 'coverTheme', 'Палитра и фон берутся из текущей обложки') +
      toggle('Анимация запуска', 'startupAnimation', 'Логотип плавно улетает в верхний угол') +
      colorRow('Текст', 'text') +
      colorRow('Дополнительный текст', 'textMuted') +
      colorRow('Фон', 'background') +
      colorRow('Фон второго плана', 'backgroundAlt') +
      colorRow('Панели', 'surface') +
      colorRow('Панели (плотные)', 'surfaceAlt') +
      colorRow('Границы', 'border') +
      colorRow('Боковая панель', 'sidebar') +
      colorRow('Кнопки меню', 'sidebarButton') +
      colorRow('Кнопки меню при наведении', 'sidebarButtonHover') +
      colorRow('Активная кнопка меню', 'sidebarButtonActive') +
      colorRow('Плеер', 'player') +
      colorRow('Текст плеера', 'playerText') +
      colorRow('Фон текста песни', 'lyricsBg') +
      colorRow('Текст песни', 'lyricsText') +
      colorRow('Активная строка текста', 'lyricsActive'), true, 'appearance') +

      panel('Интерфейс',
      toggle('Плавные анимации', 'animations', 'Отключите для максимальной отзывчивости') +
      toggle('Тонкие полосы прокрутки', 'thinScrollbars', 'Компактный вид скроллбаров') +
      slider('Размер интерфейса', 'uiScale', 80, 150, Number(s.uiScale) || 100, (Number(s.uiScale) || 100) + '%') +
      slider('Скругление панелей', 'cornerRadius', 8, 44, Number(s.cornerRadius) || 28, (Number(s.cornerRadius) || 28) + 'px') +
      slider('Затемнение обоев', 'wallpaperDim', 0, 90, Number(s.wallpaperDim) || 38, (Number(s.wallpaperDim) || 38) + '%') +
      select('Форма обложек', 'coverShape', ['rounded', 'circle', 'square'].map((value) =>
        '<option value="' + value + '"' + (s.coverShape === value ? ' selected' : '') + '>' +
        ({ rounded: 'Скруглённые', circle: 'Круг', square: 'Квадрат' }[value]) + '</option>').join('')) +
      select('Плотность списков', 'listDensity', '<option value="comfortable"' + (s.listDensity !== 'compact' ? ' selected' : '') + '>Свободно</option><option value="compact"' + (s.listDensity === 'compact' ? ' selected' : '') + '>Компактно</option>') +
      toggle('Показывать обложки', 'showCovers', 'Скрыть для минималистичного вида'), true, 'appearance') +

      panel('Воспроизведение',
        slider('Скорость', 'speed', 50, 200, Math.round((Number(s.speed) || 1) * 100), ((Number(s.speed) || 1)).toFixed(2) + '×') +
        slider('Кроссфейд', 'crossfade', 0, 12, Number(s.crossfade) || 0, (Number(s.crossfade) || 0) + ' с') +
        slider('Обрезка тишины', 'trimSilence', 0, 15, Number(s.trimSilence) || 0, (Number(s.trimSilence) || 0) + ' с') +
        slider('Таймер сна', 'sleepMinutes', 0, 180, Number(s.sleepMinutes) || 0, (Number(s.sleepMinutes) || 0) + ' мин') +
        toggle('Автозапуск после перезапуска', 'autostart', 'Восстановить очередь и позицию') +
        toggle('Предзагрузка следующего трека', 'preloadNext', 'Меньше пауз между треками') +
        toggle('Играть скачанные файлы', 'preferLocalFiles', 'Не скачивать поток повторно'), true, 'audio') +

      panel('Визуализатор',
        '<p class="panel-text">Маленькие полосы снизу работают от звука и идут в такт.</p>' +
        select('Режим', 'visualizerMode', '<option value="bars"' + ((s.visualizerMode || 'bars') === 'bars' ? ' selected' : '') + '>Полосы</option><option value="wave"' + (s.visualizerMode === 'wave' ? ' selected' : '') + '>Волна</option>') +
        '<div class="action-row">' + smallButton('toggle-visualizer', 'Полноэкранный визуализатор') + '</div>', false, 'appearance') +

      panel('Раскладка плеера',
        '<p class="panel-text">Изменения применяются мгновенно.</p><div class="chip-row">' + layoutToggles + '</div>' +
        '<div class="action-row">' + smallButton('player-layout-reset', 'Сбросить раскладку') + '</div>', true, 'player') +

      panel('Мини-плеер',
        toggle('Поверх других окон', 'miniPlayerAlwaysOnTop', 'Мини-плеер всегда поверх других окон') +
        '<div class="action-row">' + smallButton('mini-preview', 'Показать / скрыть') + '</div>', false, 'player') +

      panel('Моя волна',
        '<p class="panel-text">Загружается по 5 треков. Кнопка «Продолжить волну» добавляет следующую порцию.</p>' +
        '<div class="action-row">' + smallButton('refresh-wave-extra', 'Обновить волну') + '</div>', false, 'library') +

      panel('Цензура и AI-музыка',
        toggle('Обход цензуры', 'censorBypass', 'Подменять треки незацензуренной версией из FckCensorData') +
        toggle('Метка цензуры', 'showCensorshipMarker', 'Отмечать треки из FckCensorData. Выключается отдельно от подмены.') +
        toggle('Скрывать AI-музыку', 'hideAiMusic', 'Скрывать треки с меткой slopless') +
        toggle('Автодизлайк AI', 'aiAutoDislike', 'Ставить дизлайк и переключать') +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Слова для замены</div><div class="setting-hint">Через запятую</div></div>' +
        '<input class="text-input" data-setting="censorWords" value="' + escapeAttr((s.censorWords || []).join(', ')) + '"></div>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Замены</div><div class="setting-hint">Слово = замена или id = https://… для своей аудиозамены</div></div>' +
        '<input class="text-input" data-setting="censorReplacements" value="' + escapeAttr(Object.keys(s.censorReplacements || {}).map((key) => key + '=' + s.censorReplacements[key]).join(', ')) + '"></div>' +
        '<div class="action-row">' + smallButton('apply-censor', 'Применить замены') + '</div>', false, 'library') +

      panel('Тексты и Genius',
        select('Источник текста', 'lyricsSource', ['auto', 'lrclib', 'yandex', 'genius'].map((value) =>
          '<option value="' + value + '"' + (s.lyricsSource === value ? ' selected' : '') + '>' +
          ({ auto: 'Авто', lrclib: 'LRCLIB', yandex: 'Яндекс', genius: 'Genius' }[value]) + '</option>').join('')) +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Genius token</div><div class="setting-hint">Client access token</div></div>' +
        '<input class="text-input" type="password" data-setting="geniusToken" value="' + escapeAttr(s.geniusToken || '') + '"></div>' +
        '<div class="action-row">' + smallButton('genius-check', 'Проверить токен') + smallButton('open-lyrics', 'Тексты') + '</div>', false, 'text') +

      panel('Слушать вместе и система',
        toggle('Совместное прослушивание', 'togetherEnabled', 'Показывать кнопки комнаты') +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Ник</div></div>' +
        '<input class="text-input" data-setting="togetherNick" value="' + escapeAttr(s.togetherNick || '') + '"></div>' +
        toggle('Discord Rich Presence', 'discordEnabled', 'Показывать текущий трек в Discord') +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Discord Client ID</div></div>' +
        '<input class="text-input" data-setting="discordClientId" value="' + escapeAttr(s.discordClientId || '') + '"></div>' +
        toggle('Сворачивать в трей', 'minimizeToTray', 'Кнопка закрытия скрывает окно') +
        toggle('Глобальные горячие клавиши', 'globalHotkeys', 'Ctrl+Alt+P / ← / → / ↓') +
        '<div class="action-row">' + smallButton('open-together', 'Комната') + smallButton('open-stats', 'Статистика') + '</div>', false, 'system');
  }

  /* ------------------------------------------------------------------ */
  /* Цензура и 정책 треков                                               */
  /* ------------------------------------------------------------------ */

  async function checkAi(track) {
    if (!track || track.localPath) return false;
    const key = String(track.id);
    if (state.aiCache.has(key)) {
      track.ai = state.aiCache.get(key);
      return track.ai;
    }
    const result = await api.aiTrack(track.id);
    if (result && result.ok) {
      let ai = Boolean(result.value && result.value.ai);
      if (!ai && track.artistId) {
        const artist = await api.aiArtist(track.artistId);
        ai = Boolean(artist && artist.ok && artist.value && artist.value.ai);
      }
      state.aiCache.set(key, ai);
      track.ai = ai;
      return ai;
    }
    return false;
  }

  function trackPolicy(track) {
    if (!track) return null;
    let title = String(track.title || '');
    let artist = String(track.artist || '');
    const replacements = state.settings.censorReplacements || {};
    const words = (state.settings.censorWords || []).filter(Boolean);
    let marked = state.censorIds.has(String(track.id));
    words.forEach((word) => {
      const clean = String(word).trim();
      if (!clean) return;
      const pattern = new RegExp(clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      if (pattern.test(title) || pattern.test(artist)) marked = true;
    });
    Object.keys(replacements).forEach((key) => {
      if (!key || /^https?:\/\//i.test(String(replacements[key]))) return;
      const pattern = new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      title = title.replace(pattern, String(replacements[key]));
      artist = artist.replace(pattern, String(replacements[key]));
    });
    if (state.censorTitles.has(String(track.id))) {
      const info = state.censorTitles.get(String(track.id));
      title = info.title || title;
      if (info.artists && info.artists.length) artist = info.artists.join(', ');
    }
    return { title, artist, marked, ai: Boolean(track.ai) };
  }

  function markAi(element, policy) {
    if (!policy || !policy.ai || element.querySelector('.ai-mark')) return;
    const mark = document.createElement('span');
    mark.className = 'ai-mark';
    mark.textContent = 'AI';
    mark.title = 'Возможно, AI-музыка (slopless)';
    (element.querySelector('.row-actions') || element).appendChild(mark);
  }

  function afterRender(name, root) {
    if (!root) return;
    const showMarker = state.settings.showCensorshipMarker !== false;
    $$('[data-track-id]', root).forEach((element) => {
      const id = element.dataset.trackId;
      if (!id) return;
      const track = findTrack(id) || state.catalogTracks.find((item) => String(item.id) === String(id));
      if (!track) return;
      const policy = trackPolicy(track);
      if (!policy) return;
      if (state.settings.hideAiMusic && policy.ai) {
        element.classList.add('is-hidden-track');
        return;
      }
      const titleNode = element.querySelector('.row-title, .track-card-title, #player-title');
      const artistNode = element.querySelector('.row-artist, .track-card-artist, #player-artist');
      if (showMarker && titleNode && policy.title !== track.title) titleNode.textContent = policy.title;
      if (showMarker && artistNode && policy.artist !== track.artist) artistNode.textContent = policy.artist;
      if (showMarker && policy.marked && !element.querySelector('.censor-mark')) {
        const mark = document.createElement('span');
        mark.className = 'censor-mark';
        mark.textContent = 'Ц';
        mark.title = 'Трек помечен как цензурированный';
        (element.querySelector('.row-actions') || element).appendChild(mark);
      }
      markAi(element, policy);
    });
    if (name === 'home') addWaveFeedback(root);
  }

  function addWaveFeedback(root) {
    const row = root.querySelector('.wave-page .action-row');
    if (!row || !state.current || row.querySelector('.wave-feedback')) return;
    const group = document.createElement('span');
    group.className = 'wave-feedback';
    group.innerHTML = smallButton('wave-like', '♥ Нравится') + smallButton('wave-dislike', '✕ Не нравится') +
      smallButton('wave-next', 'Дальше');
    row.appendChild(group);
  }

  async function waveFeedback(type) {
    if (!state.current) return;
    if (!state.authed && state.guest) {
      toast(type === 'like' ? 'Лайк сохранён локально'
        : type === 'dislike' ? 'Дизлайк сохранён локально' : 'Трек пропущен');
      return;
    }
    const result = await api.waveFeedback({ trackId: state.current.id, type, totalPlayedSeconds: audio.currentTime });
    if (result && result.ok) {
      toast(type === 'like' ? 'Лайк отправлен в волну' : type === 'dislike' ? 'Дизлайк отправлен в волну' : 'Сигнал отправлен');
    } else {
      toast((result && result.error) || 'Не удалось отправить отклик', true);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Поиск: альбомы, артисты, плейлисты                                  */
  /* ------------------------------------------------------------------ */

  function renderSearchExtras() {
    const extra = state.searchExtra || { albums: [], artists: [], playlists: [] };
    const sections = [];
    if (extra.albums && extra.albums.length) {
      sections.push('<div class="section"><h3 class="panel-title">Альбомы</h3><div class="card-grid">' +
        extra.albums.slice(0, 12).map((item) =>
          '<button type="button" class="mood-card" data-extra-action="open-album" data-id="' + escapeAttr(item.id) + '" style="' + coverStyle(item.cover) + '">' +
          '<span class="mood-title">' + escapeHtml(item.title) + '</span><span class="mood-sub">' + escapeHtml(item.artist) + '</span></button>').join('') + '</div></div>');
    }
    if (extra.artists && extra.artists.length) {
      sections.push('<div class="section"><h3 class="panel-title">Исполнители</h3><div class="card-grid">' +
        extra.artists.slice(0, 12).map((item) =>
          '<button type="button" class="mood-card" data-extra-action="open-artist" data-id="' + escapeAttr(item.id) + '" style="' + coverStyle(item.cover) + '">' +
          '<span class="mood-title">' + escapeHtml(item.name) + '</span><span class="mood-sub">Исполнитель</span></button>').join('') + '</div></div>');
    }
    if (extra.playlists && extra.playlists.length) {
      sections.push('<div class="section"><h3 class="panel-title">Плейлисты</h3><div class="library-list">' +
        extra.playlists.slice(0, 12).map((item) =>
          '<div class="library-item"><div class="library-copy"><strong>' + escapeHtml(item.title) + '</strong><small>' + escapeHtml(item.ownerUid || '') + '</small></div>' +
          '<div class="library-actions">' + smallButton('open-remote-playlist', 'Открыть', ' data-kind="' + escapeAttr(item.kind) + '" data-uid="' + escapeAttr(item.ownerUid) + '"') + '</div></div>').join('') + '</div></div>');
    }
    if (sections.length) view.insertAdjacentHTML('beforeend', sections.join(''));
  }

  async function searchDone(query) {
    if (!query.trim()) { state.searchExtra = { albums: [], artists: [], playlists: [] }; return; }
    const result = await api.searchFull(query);
    if (!result || !result.ok) return;
    state.searchExtra = result.value || { albums: [], artists: [], playlists: [] };
    if (state.view !== 'search') return;
    renderSearchExtras();
  }

  /* ------------------------------------------------------------------ */
  /* Действия                                                            */
  /* ------------------------------------------------------------------ */

  function handleAction(action, element) {
    if (action === 'theme-apply') {
      if (app.applyThemePreset(state.settings.themePreset)) toast('Тема применена');
      else toast('Тема не найдена', true);
      return true;
    }
    if (action === 'theme-save') {
      const name = window.prompt('Название пресета темы', 'Моя тема');
      if (name && app.saveThemePreset) app.saveThemePreset(name);
      return true;
    }
    if (action === 'theme-delete') {
      if (app.deleteThemePreset) app.deleteThemePreset(state.settings.themePreset);
      return true;
    }
    if (action === 'settings-category') {
      state.settings.settingsCategory = element.dataset.category || 'all';
      scheduleSettingsSave();
      renderCurrentView();
      return true;
    }
    if (action === 'language-pick') {
      const input = $('#language-file-input');
      if (!input) return true;
      input.onchange = () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          setCustomLanguage(reader.result, file.name);
          scheduleSettingsSave();
          toast('Свой текст применён: ' + file.name);
        };
        reader.readAsText(file);
        input.value = '';
      };
      input.click();
      return true;
    }
    if (action === 'language-clear') {
      setCustomLanguage('', '');
      scheduleSettingsSave();
      toast('Вернул стандартный текст');
      return true;
    }
    if (action === 'text-reset') {
      Object.assign(state.settings, {
        textColor: '', textFontFamily: '', textFontSize: 100, textWeight: 600,
        textLetterSpacing: 0, textLineHeight: 100, textGradient: false,
        textGradientFrom: '#ffffff', textGradientTo: '#a9a4ff', textGradientAngle: 120,
        textShadow: 0, textGlow: 0,
      });
      applyAppearance();
      scheduleSettingsSave();
      renderCurrentView();
      toast('Текст сброшен');
      return true;
    }
    if (action === 'refresh-wave-extra') { app.loadHome(); return true; }
    if (action === 'library-tab') { state.libraryTab = element.dataset.tab; renderCurrentView(); return true; }
    if (action === 'library-menu') { state.libraryMenuOpen = !state.libraryMenuOpen; renderCurrentView(); return true; }
    if (action === 'library-menu-section') {
      state.libraryTab = element.dataset.tab;
      state.libraryMenuOpen = false;
      renderCurrentView();
      return true;
    }
    if (action === 'library-menu-playlist') { openPlaylist(element.dataset.kind); return true; }
    if (action === 'refresh-library') { state.libraryLoaded = false; ensureLibrary().then(renderCurrentView); return true; }
    if (action === 'open-album') { openAlbum(element.dataset.id); return true; }
    if (action === 'open-artist') { openArtist(element.dataset.id); return true; }
    if (action === 'open-playlist') { openPlaylist(element.dataset.kind); return true; }
    if (action === 'open-remote-playlist') {
      const result = api.getPlaylist(element.dataset.uid + ':' + element.dataset.kind);
      result.then((data) => {
        if (!data || !data.ok) { toast((data && data.error) || 'Плейлист недоступен', true); return; }
        state.catalogItem = data.value.playlist;
        setCatalog(data.value.tracks, 'playlist');
        state.view = 'playlist';
        app.setActiveNav('');
        renderCurrentView();
      });
      return true;
    }
    if (action === 'back-home') { switchView('home'); return true; }
    if (action === 'playlist-play') {
      api.getPlaylist(element.dataset.kind).then((data) => {
        if (data && data.ok && data.value.tracks.length) playTrack(data.value.tracks[0], data.value.tracks);
      });
      return true;
    }
    if (action === 'playlist-create') {
      const title = prompt('Название плейлиста', 'Новый плейлист');
      if (!title) return true;
      api.createPlaylist({ title, visibility: 'private' }).then((result) => {
        if (result && result.ok) { state.libraryLoaded = false; ensureLibrary().then(renderCurrentView); toast('Плейлист создан'); }
        else toast((result && result.error) || 'Не удалось создать плейлист', true);
      });
      return true;
    }
    if (action === 'playlist-rename') {
      const title = prompt('Новое название');
      if (title) api.updatePlaylist({ kind: element.dataset.kind, title }).then((result) => {
        if (result && result.ok) { state.libraryLoaded = false; ensureLibrary().then(renderCurrentView); }
        else toast((result && result.error) || 'Ошибка', true);
      });
      return true;
    }
    if (action === 'playlist-delete') {
      if (!confirm('Удалить плейлист?')) return true;
      api.updatePlaylist({ kind: element.dataset.kind, delete: true }).then((result) => {
        if (result && result.ok) { state.libraryLoaded = false; ensureLibrary().then(renderCurrentView); }
        else toast((result && result.error) || 'Ошибка', true);
      });
      return true;
    }
    if (action === 'playlist-visibility') {
      const visibility = element.dataset.visibility === 'public' ? 'private' : 'public';
      api.updatePlaylist({ kind: element.dataset.kind, visibility }).then((result) => {
        toast(result && result.ok ? (visibility === 'public' ? 'Плейлист теперь публичный' : 'Плейлист теперь приватный') : ((result && result.error) || 'Ошибка'), !(result && result.ok));
        if (result && result.ok) { state.libraryLoaded = false; ensureLibrary().then(renderCurrentView); }
      });
      return true;
    }
    if (action === 'playlist-hide') {
      const hidden = new Set(state.settings.hiddenPlaylists || []);
      hidden.add(element.dataset.kind);
      state.settings.hiddenPlaylists = Array.from(hidden);
      scheduleSettingsSave();
      renderCurrentView();
      return true;
    }
    if (action === 'playlist-show-hidden') { state.settings.hiddenPlaylists = []; scheduleSettingsSave(); renderCurrentView(); return true; }
    if (action === 'playlist-export') {
      api.exportLibrary({ kind: 'playlist', kindId: element.dataset.kind || state.catalogItem && state.catalogItem.kind, format: 'txt' }).then((result) => {
        if (result && result.ok) toast('Экспортировано: ' + result.path);
        else if (result && !result.cancelled) toast((result && result.error) || 'Ошибка экспорта', true);
      });
      return true;
    }
    if (action === 'playlist-import' || action === 'import-likes') {
      api.importLibrary({ bucket: 'likes' }).then((result) => {
        if (result && result.ok) { toast('Импортировано: ' + result.added); state.libraryLoaded = false; ensureLibrary().then(renderCurrentView); }
        else if (result && !result.cancelled) toast((result && result.error) || 'Ошибка импорта', true);
      });
      return true;
    }
    if (action === 'export-likes' || action === 'export-dislikes') {
      api.exportLibrary({ kind: 'likes', bucket: action === 'export-likes' ? 'likes' : 'dislikes', format: 'csv' }).then((result) => {
        if (result && result.ok) toast('Экспортировано: ' + result.path);
        else if (result && !result.cancelled) toast((result && result.error) || 'Ошибка экспорта', true);
      });
      return true;
    }
    if (action === 'playlist-add-current') {
      if (!state.current || !state.catalogItem || !state.catalogItem.kind) return true;
      api.playlistTracks({ kind: state.catalogItem.kind, trackIds: [state.current.id], action: 'add' }).then((result) => {
        toast(result && result.ok ? 'Трек добавлен' : ((result && result.error) || 'Ошибка'), !(result && result.ok));
      });
      return true;
    }
    if (action === 'playlist-recommend') {
      if (!state.catalogItem || !state.catalogItem.kind) return true;
      api.playlistRecommendations(state.catalogItem.kind).then((result) => {
        if (result && result.ok && result.value.length) {
          setCatalog(result.value, 'recommend');
          renderCurrentView();
          toast('Рекомендации загружены');
        } else toast('Рекомендаций пока нет', true);
      });
      return true;
    }
    if (action === 'lyrics-reload') { loadLyrics(true); return true; }
    if (action === 'lyrics-source') {
      state.settings.lyricsSource = element.dataset.source;
      state.lyrics = null;
      state.lyricsTrack = null;
      scheduleSettingsSave();
      renderCurrentView();
      loadLyrics(true);
      return true;
    }
    if (action === 'genius-search-current') { geniusSearchCurrent(); return true; }
    if (action === 'genius-open-song') { geniusOpenSong(element.dataset.id); return true; }
    if (action === 'genius-open-artist') {
      api.geniusArtist(element.dataset.id).then((result) => {
        if (result && result.ok) {
          const artist = result.value;
          state.catalogItem = { name: artist.name, description: artist.description, image: artist.image };
          setCatalog([], 'artist');
          state.view = 'artist';
          app.setActiveNav('');
          renderCurrentView();
          toast('Страница артиста Genius загружена');
        } else toast((result && result.error) || 'Ошибка', true);
      });
      return true;
    }
    if (action === 'genius-check') {
      api.geniusCheck(state.settings.geniusToken).then((result) => {
        toast(result && result.ok ? 'Токен Genius принят: ' + result.value.name : ((result && result.error) || 'Ошибка'), !(result && result.ok));
      });
      return true;
    }
    if (action === 'genius-clear-cache' || action === 'censor-clear-cache') {
      toast('Кэш будет обновлён при следующем запросе');
      return true;
    }
    if (action === 'open-lyrics') { switchView('lyrics'); loadLyrics(); return true; }
    if (action === 'open-url') { api.openExternal(element.dataset.url); return true; }
    if (action === 'toggle-visualizer') { toggleVisualizer(); return true; }
    if (action === 'close-overlay') { overlay.innerHTML = ''; return true; }
    if (action === 'open-stats') { state.view = 'stats'; app.setActiveNav(''); renderCurrentView(); return true; }
    if (action === 'stats-reset') { localStorage.removeItem('volna:stats'); renderCurrentView(); return true; }
    if (action === 'player-layout-reset') {
      state.settings.playerLayout = { cover: true, title: true, artist: true, progress: true, shuffle: true, repeat: true, volume: true, like: true, dislike: true };
      scheduleSettingsSave();
      applyAppearance();
      renderCurrentView();
      return true;
    }
    if (action === 'mini-preview') {
      const enabled = !state.settings.miniPlayerEnabled;
      state.settings.miniPlayerEnabled = enabled;
      scheduleSettingsSave();
      api.toggleMiniPlayer(enabled);
      return true;
    }
    if (action === 'apply-censor') {
      state.settings.censorWords = String(state.settings.censorWords || '').split(',').map((word) => word.trim()).filter(Boolean);
      const pairs = String(state.settings.censorReplacements || '').split(',').map((item) => item.split('=')).filter((pair) => pair.length === 2);
      const map = {};
      pairs.forEach(([key, value]) => { map[key.trim()] = value.trim(); });
      state.settings.censorReplacements = map;
      scheduleSettingsSave();
      renderCurrentView();
      toast('Замены применены');
      return true;
    }
    if (action === 'open-together') { switchView('together'); refreshTogether(); return true; }
    if (action === 'together-host-action') {
      const nick = $('#together-nick') ? $('#together-nick').value : (state.settings.togetherNick || '');
      const port = $('#together-port') ? Number($('#together-port').value) : 7331;
      state.settings.togetherNick = nick;
      scheduleSettingsSave();
      api.togetherHost({ nick, port }).then((result) => {
        if (result && result.ok) { state.together.status = result.value; refreshTogether(); }
        else toast((result && result.error) || 'Не удалось создать комнату', true);
      });
      return true;
    }
    if (action === 'together-join-action') {
      const address = $('#together-address') ? $('#together-address').value : '';
      const nick = $('#together-nick') ? $('#together-nick').value : (state.settings.togetherNick || '');
      api.togetherJoin({ address, nick }).then((result) => {
        if (result && result.ok) { state.together.status = result.value; refreshTogether(); }
        else toast((result && result.error) || 'Не удалось подключиться', true);
      });
      return true;
    }
    if (action === 'together-leave') { api.togetherLeave().then(refreshTogether); return true; }
    if (action === 'together-handoff') {
      const target = $('#handoff-target');
      api.togetherHandoff({ t: 'handoff', to: target ? Number(target.value) : 0, position: audio.currentTime * 1000, playing: !audio.paused, track: state.current });
      return true;
    }
    if (action === 'together-open-log') { api.openLog((state.together.status && state.together.status.logPath) || ''); return true; }
    if (action === 'wave-like') { toggleFavorite(state.current); waveFeedback('like'); return true; }
    if (action === 'wave-dislike') { toggleDislike(state.current); waveFeedback('dislike'); return true; }
    if (action === 'wave-next') { waveFeedback('skip'); playNext(1); return true; }
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Полноэкранный плеер: обложка слева, синхронный текст справа        */
  /* ------------------------------------------------------------------ */

  function renderFullscreen() {
    const host = $('#fullscreen-player');
    if (!host || !state.fullscreenOpen) return;
    const track = state.current;
    const cover = $('#fs-cover');
    if (cover) cover.style.cssText = track ? coverStyle(track.cover) : '';
    const title = $('#fs-title');
    const artist = $('#fs-artist');
    if (title) title.textContent = track ? track.title : 'Ничего не играет';
    if (artist) artist.textContent = track ? (track.artist || 'Неизвестный исполнитель') : 'Включите трек';
    const play = $('#fs-play');
    if (play) play.textContent = audio.paused ? '▶' : '❚❚';
    const like = $('#fs-like');
    if (like) {
      const liked = track && (state.favorites.has(String(track.id) + ':likes') || state.favorites.has(String(track.id)));
      const label = like.querySelector('span');
      if (label) label.textContent = liked ? 'В любимом' : 'В любимое';
      const path = like.querySelector('svg path');
      if (path) path.setAttribute('fill', liked ? 'currentColor' : 'none');
      like.classList.toggle('is-on', Boolean(liked));
    }
    const dislike = $('#fs-dislike');
    if (dislike) {
      const disliked = Boolean(track && isDisliked(track));
      dislike.classList.toggle('is-on', disliked);
      dislike.setAttribute('title', disliked ? 'Убрать дизлайк' : 'Не нравится');
    }
    const textButton = $('#fs-text');
    if (textButton) textButton.textContent = state.fullscreenLyrics ? 'Скрыть текст' : 'Текст песни';
    const shuffle = $('#fs-shuffle');
    if (shuffle) shuffle.classList.toggle('is-on', Boolean(state.settings.shuffle));
    const repeat = $('#fs-repeat');
    if (repeat) {
      repeat.classList.toggle('is-on', state.settings.repeat !== 'off');
      repeat.textContent = state.settings.repeat === 'one' ? '↻¹' : '↻';
    }
  }

  function renderLyricsOverlay() {
    const host = $('#fs-lyrics-lines');
    if (!host) return;
    const lines = lyricsLines();
    const source = $('#fs-lyrics-source');
    if (source) {
      source.textContent = state.lyricsLoading
        ? 'Ищу текст…'
        : (state.lyrics && state.lyrics.source ? state.lyrics.source : (state.settings.lyricsSource || 'auto'));
    }
    host.innerHTML = lines.length
      ? lines.map((line, index) =>
        '<button type="button" class="fs-lyric-line" data-index="' + index + '" style="--i:' + Math.min(index, 18) + '"' +
        (line.time != null ? ' data-time="' + line.time + '"' : '') + '>' + escapeHtml(line.text) + '</button>').join('')
      : '<p class="fs-lyrics-empty">' + escapeHtml(state.lyricsError || 'Текст появится для текущей песни') + '</p>';
    syncLyrics(audio.currentTime * 1000);
  }

  function openFullscreen(force, showLyrics) {
    const host = $('#fullscreen-player');
    if (!host) return;
    const should = force === undefined ? !state.fullscreenOpen : Boolean(force);
    state.fullscreenOpen = should;
    if (should) state.fullscreenLyrics = showLyrics === undefined ? false : Boolean(showLyrics);
    else state.fullscreenLyrics = false;
    host.classList.toggle('is-open', should);
    host.classList.toggle('show-lyrics', should && state.fullscreenLyrics);
    host.setAttribute('aria-hidden', should ? 'false' : 'true');
    document.body.classList.toggle('fullscreen-player-open', should);
    if (should) {
      renderFullscreen();
      renderLyricsOverlay();
      if (state.fullscreenLyrics && !state.lyrics && state.current && !state.current.localPath) loadLyrics(true);
    } else if (state.visualizer.active) {
      toggleVisualizer(false);
    }
  }

  function closeFullscreen() { openFullscreen(false); }

  function animateFullscreenSwitch() {
    const host = $('#fullscreen-player');
    if (!host || !state.fullscreenOpen) return;
    host.classList.remove('is-changing');
    void host.offsetWidth;
    host.classList.add('is-changing');
    if (state.fsSwitchTimer) clearTimeout(state.fsSwitchTimer);
    state.fsSwitchTimer = setTimeout(() => {
      host.classList.remove('is-changing');
      state.fsSwitchTimer = null;
    }, 620);
  }

  function toggleFullscreenLyrics() {
    if (!state.fullscreenOpen) { openFullscreen(true, true); return; }
    state.fullscreenLyrics = !state.fullscreenLyrics;
    const host = $('#fullscreen-player');
    if (host) host.classList.toggle('show-lyrics', state.fullscreenLyrics);
    renderFullscreen();
    renderLyricsOverlay();
    animateFullscreenSwitch();
    if (state.fullscreenLyrics && !state.lyrics && state.current && !state.current.localPath) loadLyrics(true);
  }

  function bindFullscreenEvents() {
    const host = $('#fullscreen-player');
    const fsPlay = $('#fs-play');
    if (fsPlay) fsPlay.addEventListener('click', () => {
      if (!state.current) return;
      if (audio.paused) audio.play().then(() => app.notifyTrack(true)).catch(() => {});
      else { audio.pause(); app.notifyTrack(false); }
      renderFullscreen();
    });
    const fsPrev = $('#fs-prev');
    if (fsPrev) fsPrev.addEventListener('click', () => playNext(-1));
    const fsNext = $('#fs-next');
    if (fsNext) fsNext.addEventListener('click', () => playNext(1));
    const fsLike = $('#fs-like');
    if (fsLike) fsLike.addEventListener('click', () => { if (state.current) toggleFavorite(state.current); renderFullscreen(); });
    const fsDislike = $('#fs-dislike');
    if (fsDislike) fsDislike.addEventListener('click', () => { if (state.current) toggleDislike(state.current); renderFullscreen(); });
    const fsText = $('#fs-text');
    if (fsText) fsText.addEventListener('click', toggleFullscreenLyrics);
    const fsShuffle = $('#fs-shuffle');
    if (fsShuffle) fsShuffle.addEventListener('click', () => {
      state.settings.shuffle = !state.settings.shuffle;
      scheduleSettingsSave(); renderFullscreen();
    });
    const fsRepeat = $('#fs-repeat');
    if (fsRepeat) fsRepeat.addEventListener('click', () => {
      const modes = ['off', 'all', 'one'];
      state.settings.repeat = modes[(modes.indexOf(state.settings.repeat) + 1) % modes.length];
      scheduleSettingsSave(); renderFullscreen();
    });
    const closeFs = $('#fs-close');
    if (closeFs) closeFs.addEventListener('click', closeFullscreen);
    if (host) host.addEventListener('click', (event) => {
      if (event.target === host) closeFullscreen();
    });
    const lyricsHost = $('#fs-lyrics-lines');
    if (lyricsHost) lyricsHost.addEventListener('click', (event) => {
      const button = event.target.closest('.fs-lyric-line[data-time]');
      if (button) audio.currentTime = Number(button.dataset.time);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.fullscreenOpen) closeFullscreen();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Хуки и события                                                      */
  /* ------------------------------------------------------------------ */

  state.hooks.renderView = (name) => {
    if (name === 'search') {
      renderSearch();
      renderSearchExtras();
      return true;
    }
    if (name === 'library') {
      view.innerHTML = renderLibrary();
      if (!state.libraryLoaded) ensureLibrary().then(() => { if (state.view === 'library') renderCurrentView(); });
      return true;
    }
    if (name === 'lyrics') { view.innerHTML = renderLyricsPage(); loadLyrics(); syncLyrics(audio.currentTime * 1000); return true; }
    if (name === 'together') { view.innerHTML = renderTogether(); return true; }
    if (name === 'stats') { view.innerHTML = renderStats(); return true; }
    if (name === 'album' || name === 'artist' || name === 'playlist') { view.innerHTML = renderCatalogPage(name); return true; }
    return false;
  };
  state.hooks.afterRender = afterRender;
  state.hooks.settingsExtra = settingsExtra;
  state.hooks.action = handleAction;
  state.hooks.searchDone = searchDone;
  state.hooks.toggleVisualizer = toggleVisualizer;
  state.hooks.miniPlayer = (enabled) => api.toggleMiniPlayer(enabled);
  state.hooks.openFullscreen = openFullscreen;
  state.hooks.closeFullscreen = closeFullscreen;
  state.hooks.toggleFullscreenLyrics = toggleFullscreenLyrics;
  state.hooks.coverPalette = applyCoverPalette;
  state.hooks.coverPaletteToggle = () => {
    lastPaletteCover = '';
    applyCoverPalette(state.current);
  };

  state.hooks.trackChange = (track, playing) => {
    applyCoverPalette(track);
    state.lyrics = null;
    state.lyricsTrack = null;
    state.geniusSong = null;
    if (state.fullscreenOpen) {
      renderFullscreen();
      renderLyricsOverlay();
      animateFullscreenSwitch();
      if (state.fullscreenLyrics) loadLyrics(true);
    }
    if (state.view === 'lyrics') renderCurrentView();
    api.updateMiniPlayer({ track, playing, position: audio.currentTime * 1000, duration: audio.duration || (track && track.duration) || 0 }).catch(() => {});
    broadcastTogether({
      t: 'state',
      track: track ? { id: track.id, title: track.title, artist: track.artist, cover: track.cover, duration: track.duration } : null,
      queueIds: state.queue.map((item) => item.id),
      position: audio.currentTime * 1000,
      playing,
    });
    if (track && (state.settings.aiAutoDislike || state.settings.hideAiMusic)) {
      checkAi(track).then((ai) => {
        if (!ai) return;
        if (state.settings.aiAutoDislike) toggleDislike(track);
        if (state.view !== 'lyrics') renderCurrentView();
      }).catch(() => {});
    }
  };

  state.hooks.timeupdate = (position) => {
    syncLyrics(position);
    updateWaveBars();
    const now = Date.now();
    if (now - state.lastMiniSync > 400) {
      state.lastMiniSync = now;
      api.updateMiniPlayer({ track: state.current, playing: !audio.paused, position, duration: audio.duration || 0 }).catch(() => {});
    }
    if (now - state.lastTogetherSync > 2500) {
      state.lastTogetherSync = now;
      broadcastTogether({ t: 'position', position, playing: !audio.paused });
    }
  };

  state.hooks.appearance = () => {
    applyTranslations(document);
    if (state.current && state.current.cover !== lastPaletteCover) {
      applyCoverPalette(state.current);
    }
    $$('[data-layout]', view).forEach((input) => {
      const layout = Object.assign({}, state.settings.playerLayout || {}, { [input.dataset.layout]: input.checked });
      state.settings.playerLayout = layout;
    });
  };

  view.addEventListener('click', (event) => {
    const target = event.target.closest('[data-extra-action]');
    if (!target) return;
    event.preventDefault();
    handleAction(target.dataset.extraAction, target);
  });

  view.addEventListener('click', (event) => {
    const line = event.target.closest('.lyric-line');
    if (!line || line.dataset.time == null) return;
    audio.currentTime = Number(line.dataset.time);
    if (audio.paused) audio.play().catch(() => {});
  });

  overlay.addEventListener('click', (event) => {
    const target = event.target.closest('[data-extra-action]');
    if (!target) return;
    if (target.dataset.extraAction === 'close-overlay') {
      // Закрываем только по клику непосредственно на подложку, не по кнопкам внутри модалки.
      if (event.target !== target || !target.classList.contains('modal-backdrop')) return;
      if (target.querySelector('[data-device-modal]')) {
        if (api.cancelDeviceLogin) api.cancelDeviceLogin().catch(() => {});
        const status = target.querySelector('#device-code-status');
        if (status) status.textContent = 'Отмена…';
        return;
      }
      overlay.innerHTML = '';
      return;
    }
    handleAction(target.dataset.extraAction, target);
  });

  view.addEventListener('change', (event) => {
    const target = event.target;
    if (!target.dataset.layout) return;
    const layout = Object.assign({}, state.settings.playerLayout || {}, { [target.dataset.layout]: target.checked });
    state.settings.playerLayout = layout;
    scheduleSettingsSave();
    applyAppearance();
  });

  api.onMiniStateChanged((payload) => {
    state.settings.miniPlayerEnabled = Boolean(payload && payload.enabled);
    if (state.view === 'settings') renderCurrentView();
  });

  api.onTogetherStatus((payload) => {
    if (!payload || !payload.ok) return;
    state.together.status = payload.value;
    state.together.logs = payload.value.logs || [];
    updateTogetherBadge();
    if (state.view === 'together') renderCurrentView();
  });

  api.onTogetherMessage((payload) => {
    if (!payload) return;
    const message = payload.message || {};
    if (message.t === 'state') applyTogetherState(message);
    else if (message.t === 'position') {
      if (message.position != null && Math.abs(audio.currentTime * 1000 - Number(message.position)) > 2000) {
        audio.currentTime = Math.max(0, Number(message.position) / 1000);
      }
      if (message.playing === true && audio.paused) audio.play().catch(() => {});
      if (message.playing === false && !audio.paused) audio.pause();
    } else if (message.t === 'chat' && message.text) {
      toast((message.nick || 'Участник') + ': ' + message.text);
    }
    refreshTogether();
  });

  api.onTogetherLog((payload) => {
    if (!payload || !payload.line) return;
    state.together.logs = (state.together.logs || []).concat(payload.line).slice(-100);
    if (state.view === 'together') {
      const log = $('.together-log');
      if (log) log.textContent = state.together.logs.join('\n');
    }
  });

  const badge = $('#together-badge');
  if (badge) badge.addEventListener('click', () => switchView('together'));

  bindFullscreenEvents();
  if (api.reportError) {
    window.addEventListener('error', (event) => api.reportError({
      message: event.message,
      stack: event.error && event.error.stack,
      source: event.filename,
    }));
    window.addEventListener('unhandledrejection', (event) => api.reportError({
      message: 'Unhandled rejection: ' + String(event.reason && (event.reason.message || event.reason)),
      stack: event.reason && event.reason.stack,
    }));
  }
  refreshTogether();

  if (state.view === 'settings') renderCurrentView();
})();
