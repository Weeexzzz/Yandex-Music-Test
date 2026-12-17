'use strict';

(function () {
  const api=window.volna;
  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const WALLPAPER_SATURATION = { min: 0, max: 200, neutral: 100 };

  function wallpaperSaturation(value) {
    const { min, max, neutral } = WALLPAPER_SATURATION;
    const number = Number(value ?? neutral);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : neutral;
  }

  const DEVICE_VERIFY_URL = 'https://oauth.yandex.ru/device';

  const DEFAULT_THEME_COLORS = {
    text: '#f5f5f5',
    textMuted: '#a6a6a6',
    background: '#050505',
    backgroundAlt: '#121212',
    surface: 'rgba(18, 18, 18, 0.62)',
    surfaceAlt: 'rgba(24, 24, 24, 0.88)',
    border: 'rgba(255, 255, 255, 0.12)',
    sidebar: 'rgba(255, 255, 255, 0.03)',
    sidebarButton: 'transparent',
    sidebarButtonHover: 'rgba(255, 255, 255, 0.09)',
    sidebarButtonActive: '#ffffff',
    accent: '#ffffff',
    player: '#0d0d0d',
    playerText: '#f5f5f5',
    lyricsBg: 'rgba(255, 255, 255, 0.04)',
    lyricsText: 'rgba(245, 245, 245, 0.38)',
    lyricsActive: '#ffffff',
  };

  const BUILTIN_THEME_PRESETS = {
    mono: {
      label: 'Ночная мята',
      colors: Object.assign({}, DEFAULT_THEME_COLORS),
    },
    'mono-light': {
      label: 'Белый фарфор',
      colors: {
        text: '#111111', textMuted: '#666666', background: '#f7f7f7', backgroundAlt: '#e9e9e9',
        surface: 'rgba(255, 255, 255, 0.76)', surfaceAlt: 'rgba(250, 250, 250, 0.94)',
        border: 'rgba(0, 0, 0, 0.14)', sidebar: 'rgba(0, 0, 0, 0.04)',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(0, 0, 0, 0.08)',
        sidebarButtonActive: '#111111', accent: '#111111', player: '#ffffff',
        playerText: '#111111', lyricsBg: 'rgba(0, 0, 0, 0.05)',
        lyricsText: 'rgba(17, 17, 17, 0.45)', lyricsActive: '#111111',
      },
    },
    dark: {
      label: 'Графит',
      colors: {
        text: '#e9e9e9', textMuted: '#9b9b9b', background: '#0a0a0c', backgroundAlt: '#161619',
        surface: 'rgba(24, 24, 28, 0.64)', surfaceAlt: 'rgba(31, 31, 36, 0.88)',
        border: 'rgba(255, 255, 255, 0.11)', sidebar: 'rgba(255, 255, 255, 0.03)',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(255, 255, 255, 0.08)',
        sidebarButtonActive: '#d8d8d8', accent: '#d8d8d8', player: '#121215',
        playerText: '#e9e9e9', lyricsBg: 'rgba(255, 255, 255, 0.04)',
        lyricsText: 'rgba(233, 233, 233, 0.4)', lyricsActive: '#d8d8d8',
      },
    },
    violet: {
      label: 'Ультрафиолет',
      colors: {
        text: '#f7f1ff', textMuted: '#b6a6c9', background: '#100a1d', backgroundAlt: '#1d1233',
        surface: 'rgba(35, 21, 58, 0.64)', surfaceAlt: 'rgba(41, 25, 68, 0.88)',
        border: 'rgba(190, 150, 255, 0.17)', sidebar: 'rgba(190, 150, 255, 0.05)',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(190, 150, 255, 0.12)',
        sidebarButtonActive: '#be96ff', accent: '#be96ff', player: '#24153d',
        playerText: '#f7f1ff', lyricsBg: 'rgba(190, 150, 255, 0.08)',
        lyricsText: 'rgba(247, 241, 255, 0.42)', lyricsActive: '#be96ff',
      },
    },
    mint: {
      label: 'Мята',
      colors: {
        text: '#eafaf3', textMuted: '#9dbdb0', background: '#07140f', backgroundAlt: '#0d2119',
        surface: 'rgba(16, 46, 35, 0.62)', surfaceAlt: 'rgba(17, 52, 40, 0.88)',
        border: 'rgba(125, 240, 195, 0.16)', sidebar: 'rgba(125, 240, 195, 0.04)',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(125, 240, 195, 0.11)',
        sidebarButtonActive: '#6fe0b3', accent: '#6fe0b3', player: '#102b21',
        playerText: '#eafaf3', lyricsBg: 'rgba(125, 240, 195, 0.07)',
        lyricsText: 'rgba(234, 250, 243, 0.42)', lyricsActive: '#6fe0b3',
      },
    },
    cream: {
      label: 'Крем',
      colors: {
        text: '#2b2130', textMuted: '#77697d', background: '#f5efe8', backgroundAlt: '#e9ded4',
        surface: 'rgba(255, 252, 248, 0.82)', surfaceAlt: 'rgba(255, 248, 240, 0.94)',
        border: 'rgba(64, 44, 58, 0.14)', sidebar: 'rgba(90, 62, 82, 0.05)',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(90, 62, 82, 0.09)',
        sidebarButtonActive: '#a06a92', accent: '#a06a92', player: '#f7f0e9',
        playerText: '#2b2130', lyricsBg: 'rgba(90, 62, 82, 0.06)',
        lyricsText: 'rgba(43, 33, 48, 0.45)', lyricsActive: '#a06a92',
      },
    },
    'liquid-glass': {
      label: 'Полночь',
      style: 'liquid-glass',
      colors: {
        text: '#f5f7fa', textMuted: '#9ea8b8', background: '#090b10', backgroundAlt: '#111622',
        surface: 'rgba(28, 34, 48, 0.44)', surfaceAlt: 'rgba(36, 44, 62, 0.68)',
        border: 'rgba(255, 255, 255, 0.16)', sidebar: 'rgba(24, 30, 42, 0.42)',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(255, 255, 255, 0.11)',
        sidebarButtonActive: '#4ea8ff', accent: '#4ea8ff', player: 'rgba(20, 25, 36, 0.72)',
        playerText: '#f5f7fa', lyricsBg: 'rgba(78, 168, 255, 0.08)',
        lyricsText: 'rgba(245, 247, 250, 0.42)', lyricsActive: '#4ea8ff',
      },
    },
    'liquid-glass-light': {
      label: 'Лазурь',
      style: 'liquid-glass',
      colors: {
        text: '#1c1c1e', textMuted: '#636366', background: '#eef2f7', backgroundAlt: '#dfe6f0',
        surface: 'rgba(255, 255, 255, 0.64)', surfaceAlt: 'rgba(255, 255, 255, 0.86)',
        border: 'rgba(0, 0, 0, 0.09)', sidebar: 'rgba(255, 255, 255, 0.52)',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(0, 0, 0, 0.06)',
        sidebarButtonActive: '#007aff', accent: '#007aff', player: 'rgba(255, 255, 255, 0.78)',
        playerText: '#1c1c1e', lyricsBg: 'rgba(0, 122, 255, 0.07)',
        lyricsText: 'rgba(28, 28, 30, 0.45)', lyricsActive: '#007aff',
      },
    },
    'glass-md3e': {
      label: 'Сиреневые сумерки',
      style: 'glass-md3e',
      colors: {
        text: '#f3eefb', textMuted: '#b7aec9', background: '#0e0b16', backgroundAlt: '#171224',
        surface: 'rgba(34, 28, 52, 0.48)', surfaceAlt: 'rgba(46, 38, 68, 0.68)',
        border: 'rgba(216, 196, 255, 0.20)', sidebar: 'rgba(26, 21, 40, 0.46)',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(208, 188, 255, 0.14)',
        sidebarButtonActive: '#d0bcff', accent: '#d0bcff', player: 'rgba(24, 20, 38, 0.72)',
        playerText: '#f3eefb', lyricsBg: 'rgba(208, 188, 255, 0.10)',
        lyricsText: 'rgba(243, 238, 251, 0.46)', lyricsActive: '#d0bcff',
      },
    },
    'md3e-dark': {
      label: 'Тёмная слива',
      style: 'md3e',
      colors: {
        text: '#e6e0e9', textMuted: '#cac4d0', background: '#141218', backgroundAlt: '#1d1b20',
        surface: '#211f26', surfaceAlt: '#2b2930',
        border: 'rgba(202, 196, 208, 0.18)', sidebar: '#1d1b20',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(208, 188, 255, 0.12)',
        sidebarButtonActive: '#d0bcff', accent: '#d0bcff', player: '#211f26',
        playerText: '#e6e0e9', lyricsBg: '#2b2930',
        lyricsText: 'rgba(230, 224, 233, 0.48)', lyricsActive: '#d0bcff',
      },
    },
    md3e: {
      label: 'Лаванда',
      style: 'md3e',
      colors: {
        text: '#1d1b20', textMuted: '#49454f', background: '#fef7ff', backgroundAlt: '#f7f2fa',
        surface: '#f3edf7', surfaceAlt: '#ece6f0',
        border: 'rgba(121, 116, 126, 0.24)', sidebar: '#f7f2fa',
        sidebarButton: 'transparent', sidebarButtonHover: 'rgba(103, 80, 164, 0.10)',
        sidebarButtonActive: '#6750a4', accent: '#6750a4', player: '#ece6f0',
        playerText: '#1d1b20', lyricsBg: '#f3edf7',
        lyricsText: 'rgba(29, 27, 32, 0.45)', lyricsActive: '#6750a4',
      },
    },
  };

  const SETTINGS_CATEGORIES = [
    ['appearance', 'Оформление'], ['player', 'Плеер'],
    ['library', 'Библиотека'], ['text', 'Текст'], ['system', 'Система'],
  ];

  const EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bass: [9, 7, 4, 1, -1, -2, -2, -1, -1, -1],
    treble: [-3, -2, -1, 0, 1, 3, 5, 6, 6, 5],
    vocal: [-4, -3, -1, 3, 6, 5, 2, 0, -1, -2],
    pop: [4, 3, 1, -1, 0, 2, 4, 4, 3, 2],
    rock: [7, 4, 1, -2, -1, 2, 5, 6, 5, 4],
    electronic: [8, 5, 1, -3, -1, 3, 6, 7, 7, 6],
    acoustic: [3, 2, 0, 1, 3, 4, 3, 1, 0, -1],
  };

  const COVER_SHAPE_GROUPS = [
    {
      "label": "Основные",
      "shapes": [
        [
          "circle",
          "Круг"
        ],
        [
          "square",
          "Квадрат"
        ],
        [
          "rounded",
          "Скруглённая"
        ],
        [
          "squircle",
          "Скверкл"
        ]
      ]
    },
    {
      "label": "Фигурные",
      "shapes": [
        [
          "cookie",
          "Печенье"
        ],
        [
          "clover",
          "Клевер"
        ],
        [
          "flower",
          "Цветок"
        ],
        [
          "wave",
          "Волна"
        ],
        [
          "heart",
          "Сердце"
        ]
      ]
    },
    {
      "label": "Геометрия",
      "shapes": [
        [
          "pentagon",
          "Пятиугольник"
        ],
        [
          "hex",
          "Шестиугольник"
        ],
        [
          "diamond",
          "Ромб"
        ],
        [
          "arch",
          "Арка"
        ]
      ]
    }
  ];
  const COVER_SHAPES = COVER_SHAPE_GROUPS.flatMap(group => group.shapes.map(([id]) => id));

  const state = {
    settings: {
      guest: false,
      quality: 'hq',
      downloadFolder: null,
      wallpaperPath: null,
      wallpaperFit: 'cover',
      wallpaperPosition: 'center',
      wallpaperPositionX: 50,
      wallpaperPositionY: 50,
      wallpaperScale: 100,
      wallpaperScaleX: 100,
      wallpaperScaleY: 100,
      wallpaperRepeat: false,
      wallpaperBlur: 0,
      wallpaperOpacity: 100,
      wallpaperSaturate: WALLPAPER_SATURATION.neutral,
      startupAnimation: true,
      startupSound: true,
      glassOpacity: 0.9,
      glassBlur: 12,
      sidebarBlur: 24,
      glassTint: '#0d0d0d',
      accent: '#ffffff',
      theme: 'dark',
      themeMode: 'custom',
      themePreset: 'liquid-glass',
      uiTheme: 'liquid-glass',
      onboardingDone: false,
      themePresets: {},
      themeColors: Object.assign({}, DEFAULT_THEME_COLORS),
      coverTheme: 'off',
      manualThemeKeys: [],
      animations: true,
      lowSpecMode: false,
      uiSounds: false,
      thinScrollbars: false,
      uiScale: 100,
      listDensity: 'comfortable',
      coverShape: 'rounded',
      coverMotion: 'playing',
      showCovers: true,
      wallpaperDim: 38,
      textColor: '',
      textFontFamily: '',
      textFontSize: 100,
      textWeight: 600,
      textLetterSpacing: 0,
      textLineHeight: 100,
      textGradient: false,
      textGradientFrom: '#ffffff',
      textGradientTo: '#ffffff',
      textGradientAngle: 120,
      textShadow: 0,
      textGlow: 0,
      fontFilePath: null,
      fontFileName: '',
      fontFileFamily: 'MeoFont',
      fontFileFormat: '',
      languageFile: '',
      languageName: '',
      actionPlacement: 'controls',
      actionOrder: 'dislike-first',
      appleMaterialsMigrationDone: false,
      settingsCategory: 'all',
      playerLayout: { cover: true, title: true, artist: true, progress: true, controls: true, volume: true, like: true, dislike: true, shuffle: true, repeat: true, eq: true },
      equalizerEnabled: false,
      equalizerPreset: 'flat',
      equalizerBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      autoCheckUpdates: true,
      lastUpdateCheckAt: 0,
      skipVersion: '',
      version: '1.2.1',
      volume: 82,
      shuffle: false,
      repeat: 'off',
      crossfade: 0,
      trimSilence: 0,
      speed: 1,
      autostart: false,
      preloadNext: true,
      sleepMinutes: 0,
      showWave: true,
      visualizerMode: 'bars',
      hiddenPlaylists: [],
      censorBypass: true,
      showCensorshipMarker: true,
      censorWords: [],
      censorReplacements: {},
      checkAiBadges: false,
      hideAiMusic: false,
      aiAutoDislike: false,
      preferLocalFiles: true,
      localMusicFolders: [],
      geniusToken: '',
      lyricsSource: 'auto',
      minimizeToTray: false,
      globalHotkeys: false,
      discordEnabled: false,
      discordClientId: '',
      togetherEnabled: false,
      togetherNick: '',
      togetherHost: false,
    },
    authed: false,
    user: null,
    guest: false,
    deviceLoginInfo: null,
    deviceLoginActive: false,
    deviceLoginDismissed: false,
    version: '1.0.0',
    coverThemeColors: null,
    view: 'home',
    myWave: [],
    waveVisible: 100,
    waveMoreLoading: false,
    waveAutoLoadInFlight: false,
    likes: [],
    likesVisible: 100,
    likesFilter: '',
    likesRefreshTimer: null,
    searchResults: [],
    searchQuery: '',
    downloads: [],
    downloadsFolder: '',
    current: null,
    queue: [],
    queueIndex: -1,
    history: [],
    favorites: new Set(),
    wallpaperDataUrl: null,
    searchTimer: null,
    saveTimer: null,
    toastTimes: new Map(),
    loadingHome: false,
    loadingLikes: false,
    loadingSearch: false,
    booted: false,
    queueSource: [],
    preloaded: null,
    preloadedMap: new Map(),
    preloadPending: new Map(),
    audioNextReadyId: null,
    crossfading: false,
    crossfadeTimer: null,
    crossfadeOut: null,
    pendingPlay: false,
    seekingProgress: false,
    seekingInput: null,
    seekGuardTimer: null,
    viewEnterTimer: null,
    homeQueueMode: false,
    previewNotified: new Set(),
    waveAutoLoadNextAt: 0,
    waveAutoLoadFailures: 0,
    waveAutoLoadInFlight: false,
    sleepUntil: 0,
    censorIds: new Set(),
    censorMap: {},
    censorTitles: new Map(),
    lyrics: null,
    lyricsTrackId: null,
    statsPending: null,
    translations: new Map(),
    translationOriginals: new WeakMap(),
    hooks: {},
  };

  /* Два аудио-элемента работают как «деки» диджейского пульта.
     Кроссфейд больше не перекладывает трек обратно в основной элемент
     (это и давало слышимый стык и повторы): после перехода деки просто
     меняются ролями. `audio` — всегда активная дека, `audioNext` — запасная.
     Слушатели событий вешаются на обе деки, но срабатывают только для
     той, что сейчас активна. */
  const audioEls = [$('#audio'), $('#audio-next')];
  const deck = { active: 0, levels: [1, 0] };
  const activeDeckEl = () => audioEls[deck.active];
  const standbyDeckEl = () => audioEls[1 - deck.active];

  function makeDeckFacade(resolve) {
    const wrappers = new Map();
    const facade = {
      get element() { return resolve(); },
      play() { return resolve().play(); },
      pause() { return resolve().pause(); },
      load() { return resolve().load(); },
      removeAttribute(name) { return resolve().removeAttribute(name); },
      setAttribute(name, value) { return resolve().setAttribute(name, value); },
      getAttribute(name) { return resolve().getAttribute(name); },
      addEventListener(type, fn, options) {
        if (typeof fn !== 'function') return;
        let byType = wrappers.get(type);
        if (!byType) { byType = new Map(); wrappers.set(type, byType); }
        if (byType.has(fn)) return;
        const once = Boolean(options && typeof options === 'object' && options.once);
        const wrapper = (event) => {
          if (event.target !== resolve()) return;
          if (once) facade.removeEventListener(type, fn);
          fn.call(facade, event);
        };
        byType.set(fn, wrapper);
        audioEls.forEach((el) => el.addEventListener(type, wrapper));
      },
      removeEventListener(type, fn) {
        const byType = wrappers.get(type);
        const wrapper = byType && byType.get(fn);
        if (!wrapper) return;
        byType.delete(fn);
        audioEls.forEach((el) => el.removeEventListener(type, wrapper));
      },
    };
    ['currentTime', 'duration', 'paused', 'ended', 'src', 'currentSrc', 'volume', 'muted',
      'playbackRate', 'readyState', 'networkState', 'preload', 'buffered', 'seeking', 'error']
      .forEach((prop) => {
        Object.defineProperty(facade, prop, {
          enumerable: true,
          get() { return resolve()[prop]; },
          set(value) { try { resolve()[prop] = value; } catch (_) {} },
        });
      });
    return facade;
  }

  const audio = makeDeckFacade(activeDeckEl);
  const audioNext = makeDeckFacade(standbyDeckEl);
  const view = $('#view');
  const searchInput = $('#search-input');
  let decodeEffectRaf = 0;

  /* ------------------------------------------------------------------ */
  /* Utilities                                                           */
  /* ------------------------------------------------------------------ */

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || '').trim().replace(/^#/, '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.slice(0, 6);
    if (!/^[0-9a-fA-F]{6}$/.test(full)) return String(hex || '#ffffff');
    const a = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
    if (a >= 1) return '#' + full.toLowerCase();
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + Number(a.toFixed(2)) + ')';
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, '&#96;');
  }

  function coverStyle(url) {
    if (!url) return '';
    return "background-image:url('" + escapeAttr(url).replace(/'/g, '%27') + "')";
  }

  function formatTime(ms) {
    const value = Number(ms);
    if (!Number.isFinite(value) || value < 0) return '0:00';
    const total = Math.round(value / 1000);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes + ':' + String(seconds).padStart(2, '0');
  }

  function formatBytes(bytes) {
    const value = Number(bytes || 0);
    if (value < 1024 * 1024) return Math.max(1, Math.round(value / 1024)) + ' КБ';
    return (value / 1024 / 1024).toFixed(1).replace('.', ',') + ' МБ';
  }

  function toast(message, isError) {
    // Всплывающие сообщения отключены полностью.
    return;
  }

  const ICON_PATHS = {
    back: '<path d="m15 5-7 7 7 7"/>',
    forward: '<path d="m9 5 7 7-7 7"/>',
    words: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h7M7 17h4"/>',
    more: '<path d="M12 5v.1M12 12v.1M12 19v.1" stroke-width="3.6"/>',
    tune: '<path d="M3 6h10m5 0h3M3 12h3m5 0h10M3 18h10m5 0h3"/><circle cx="15.5" cy="6" r="2.3"/><circle cx="8.5" cy="12" r="2.3"/><circle cx="15.5" cy="18" r="2.3"/>',
    play: '<path d="M7.1 5.4c0-1 1.1-1.6 1.9-1.1l9.8 6.6c.8.5.8 1.7 0 2.2l-9.8 6.6c-.8.5-1.9-.1-1.9-1.1V5.4Z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="7.3" y="5" width="3.4" height="14" rx="1.7" fill="currentColor" stroke="none"/><rect x="13.3" y="5" width="3.4" height="14" rx="1.7" fill="currentColor" stroke="none"/>',
    prev: '<g transform="translate(24 0) scale(-1 1)" fill="currentColor" stroke="none"><rect x="17" y="5" width="2.6" height="14" rx="1.3"/><path d="M4.4 6.4Q4.4 4.25 6.25 5.4L15 10.95Q16.6 12 15 13.05L6.25 18.6Q4.4 19.75 4.4 17.6Z"/></g>',
    next: '<g fill="currentColor" stroke="none"><rect x="17" y="5" width="2.6" height="14" rx="1.3"/><path d="M4.4 6.4Q4.4 4.25 6.25 5.4L15 10.95Q16.6 12 15 13.05L6.25 18.6Q4.4 19.75 4.4 17.6Z"/></g>',
    download: '<path d="M12 4v11m0 0 4-4m-4 4-4-4M4 19h16"/>',
    heart: '<path d="M12 20.4S4.3 15.7 4.3 9.9A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 7.7 2.8c0 5.8-7.7 10.5-7.7 10.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    heartFill: '<path d="M12 20.4S4.3 15.7 4.3 9.9A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 7.7 2.8c0 5.8-7.7 10.5-7.7 10.5Z" fill="currentColor" stroke="none"/>',
    folder: '<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z"/>',
    more: '<circle cx="5.5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
    search: '<circle cx="11" cy="11" r="6.2"/><path d="m15.6 15.6 4.4 4.4"/>',
    note: '<path d="M9 17.5V6.4l10-2v11.2"/><circle cx="6.8" cy="17.6" r="2.2"/><circle cx="16.8" cy="15.6" r="2.2"/>',
    logout: '<path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M14 8l4 4-4 4M18 12H9"/>',
    shuffle: '<path d="M3.5 6.6h2.9c2.1 0 3.7 1 4.8 2.7l2.7 4c1.1 1.7 2.7 2.7 4.8 2.7H20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M3.5 17.4h2.9c2.1 0 3.7-1 4.8-2.7l2.7-4c1.1-1.7 2.7-2.7 4.8-2.7H20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M17.6 4.1 21.6 6.6l-4 2.5V4.1Z" fill="currentColor"/><path d="M17.6 14.9 21.6 17.4l-4 2.5v-5Z" fill="currentColor"/>',
    repeat: '<path d="M17 5H8.5A4.5 4.5 0 0 0 4 9.5V10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M7 19h8.5a4.5 4.5 0 0 0 4.5-4.5V14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M14.6 2.6 18 5l-3.4 2.4V2.6Z" fill="currentColor"/><path d="M9.4 16.6 6 19l3.4 2.4v-4.8Z" fill="currentColor"/>',
    repeatOne: '<path d="M17 5H8.5A4.5 4.5 0 0 0 4 9.5V10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M7 19h8.5a4.5 4.5 0 0 0 4.5-4.5V14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M14.6 2.6 18 5l-3.4 2.4V2.6Z" fill="currentColor"/><path d="M9.4 16.6 6 19l3.4 2.4v-4.8Z" fill="currentColor"/><path d="M11 11.6l1.4-1v4.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    dislike: '<path d="M12 20.4S4.3 15.7 4.3 9.9A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 7.7 2.8c0 5.8-7.7 10.5-7.7 10.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.6 7.2 10.7 11l2.4 2.2-1.8 3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    like: '<path d="M12 20.4S4.3 15.7 4.3 9.9A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 7.7 2.8c0 5.8-7.7 10.5-7.7 10.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    volume: '<path d="M4 10v4h3l4 3.2V6.8L7 10H4Z"/><path d="M15 9.4a3.6 3.6 0 0 1 0 5.2M17.6 6.8a7.4 7.4 0 0 1 0 10.4"/>',
    mute: '<path d="M4 10v4h3l4 3.2V6.8L7 10H4Z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
    speaker: '<path d="M4 10v4h3l4 3.2V6.8L7 10H4Z"/>',
    volumeLow: '<path d="M4 10v4h3l4 3.2V6.8L7 10H4Z"/><path d="M15 9.6a3.4 3.4 0 0 1 0 4.8"/>',
    volumeHigh: '<path d="M4 10v4h3l4 3.2V6.8L7 10H4Z"/><path d="M14.6 7.2a6.6 6.6 0 0 1 0 9.6M17.6 4.5a10.4 10.4 0 0 1 0 15"/>',
    eq: '<path d="M6 4v16M12 4v16M18 4v16"/><circle cx="6" cy="9" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="15" r="2" fill="currentColor" stroke="none"/><circle cx="18" cy="10" r="2" fill="currentColor" stroke="none"/>',
    list: '<circle cx="4.6" cy="7" r="1.3" fill="currentColor" stroke="none"/><circle cx="4.6" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="4.6" cy="17" r="1.3" fill="currentColor" stroke="none"/><path d="M8.5 7H20M8.5 12H20M8.5 17h8"/>',
    queue: '<path d="M4 6h12M4 10h12M4 14h7"/><path d="M19 7v8"/><circle cx="16.8" cy="16.5" r="2.2"/>',
    share: '<circle cx="6" cy="12" r="2.4"/><circle cx="17.5" cy="6" r="2.4"/><circle cx="17.5" cy="18" r="2.4"/><path d="m8.2 10.8 7.1-3.6M8.2 13.2l7.1 3.6"/>',
    bookmark: '<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4.2L6 20V5a1 1 0 0 1 1-1Z"/>',
    cast: '<path d="M4 7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-6"/><path d="M4 12a6 6 0 0 1 6 6M4 16a2 2 0 0 1 2 2"/><circle cx="5" cy="19" r="1" fill="currentColor" stroke="none"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.4a7.8 7.8 0 0 0 0-2.8l2-1.5-2-3.4-2.3.9a7.5 7.5 0 0 0-2.4-1.4L14.3 3h-4.6l-.4 2.2a7.5 7.5 0 0 0-2.4 1.4l-2.3-.9-2 3.4 2 1.5a7.8 7.8 0 0 0 0 2.8l-2 1.5 2 3.4 2.3-.9a7.5 7.5 0 0 0 2.4 1.4l.4 2.2h4.6l.4-2.2a7.5 7.5 0 0 0 2.4-1.4l2.3.9 2-3.4-2-1.5Z"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    minimize: '<path d="M5 12h14"/>',
    maximize: '<rect x="5" y="5" width="14" height="14" rx="2.4"/>',
    chevronRight: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
    chevronLeft: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
    home: '<path d="M4 11.2 12 4l8 7.2V20a1 1 0 0 1-1 1h-4.4v-5.6H9.4V21H5a1 1 0 0 1-1-1v-8.8Z"/>',
    together: '<circle cx="12" cy="12" r="2.2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
    library: '<path d="M5 4.5h3v15H5zM10.2 4.5h3v15h-3zM16.4 7.6l2.6 11-2.9.7-2.6-11z"/>',
    bell: '<path d="M6 9.5a6 6 0 0 1 12 0c0 5 1.8 5.8 1.8 5.8H4.2S6 14.5 6 9.5Z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
    history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4 4.5V8h3.5"/><path d="M12 8v4.3l3 1.8"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.8h5V7M7 7l.9 13h8.2L17 7M10.2 10.5v6M13.8 10.5v6"/>',
    mic: '<path d="M12 4a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3Z"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    thumbsUp: '<path d="M8 10.6V20h6.9a2 2 0 0 0 2-1.7l1.1-6A2 2 0 0 0 16 10h-3.2l.9-4.1A1.8 1.8 0 0 0 12 3.9l-4 6.7Z" fill="currentColor" stroke="none"/><rect x="4.1" y="10.6" width="3" height="9.4" rx="1.4" fill="currentColor" stroke="none"/>',
    thumbsDown: '<path d="M8 13.4V4h6.9a2 2 0 0 1 2 1.7l1.1 6a2 2 0 0 1-2 2.3h-3.2l.9 4.1a1.8 1.8 0 0 1-1.7 2l-4-6.7Z" fill="currentColor" stroke="none"/><rect x="4.1" y="4" width="3" height="9.4" rx="1.4" fill="currentColor" stroke="none"/>',
  };

  // Значок громкости: три волны, число волн зависит от уровня,
  // каждая волна прорисовывается плавно при изменении громкости.
  function volumeIcon(level) {
    const value = Math.min(100, Math.max(0, Math.round(Number(level) || 0)));
    const waves = value <= 0 ? 0 : value < 35 ? 1 : value < 70 ? 2 : 3;
    const wavePaths = ['M15 9.4a3.6 3.6 0 0 1 0 5.2', 'M17.6 6.8a7.4 7.4 0 0 1 0 10.4', 'M19.6 4.6a11 11 0 0 1 0 14.8'];
    const body = value <= 0
      ? '<path d="M4 10v4h3l4 3.2V6.8L7 10H4Z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>'
      : '<path d="M4 10v4h3l4 3.2V6.8L7 10H4Z"/>' +
        wavePaths.map((d, index) =>
          '<path class="volume-wave' + (index < waves ? ' is-on' : '') + '" style="--wave-i:' + index + '" d="' + d + '"/>').join('');
    return '<svg class="volume-icon" data-icon="' + (value <= 0 ? 'mute' : 'wave' + waves) + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICON_PATHS[name] || ICON_PATHS.note) + '</svg>';
  }

  function hydrateIcons(root) {
    $$('svg[data-icon]', root || document).forEach((node) => {
      const name = node.getAttribute('data-icon');
      if (!ICON_PATHS[name]) return;
      node.setAttribute('viewBox', '0 0 24 24');
      node.setAttribute('fill', 'none');
      node.setAttribute('stroke', 'currentColor');
      node.setAttribute('stroke-width', node.getAttribute('data-stroke') || '2');
      node.setAttribute('stroke-linecap', 'round');
      node.setAttribute('stroke-linejoin', 'round');
      node.innerHTML = ICON_PATHS[name];
    });
  }

  function initials(name) {
    const parts = String(name || 'В').trim().split(/\s+/).filter(Boolean);
    return (parts[0] || 'В').slice(0, 1).toUpperCase();
  }

  function loadFavorites() {
    try {
      const raw = JSON.parse(localStorage.getItem('volna:favorites') || '[]');
      state.favorites = new Set(Array.isArray(raw) ? raw.map(String) : []);
    } catch (_) {
      state.favorites = new Set();
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem('volna:favorites', JSON.stringify(Array.from(state.favorites)));
    } catch (_) {}
  }

  function isFavorite(track) {
    const id = track && String(track.id);
    return Boolean(id && (state.favorites.has(id) || state.favorites.has(id + ':likes')));
  }

  function syncServerLikes(tracks) {
    const list = Array.isArray(tracks) ? tracks : [];
    let changed = false;
    for (const track of list) {
      const id = track && String(track.id || track.trackId || '');
      if (!id) continue;
      if (!state.favorites.has(id) && !state.favorites.has(id + ':likes')) {
        state.favorites.add(id + ':likes');
        changed = true;
      }
    }
    if (changed) saveFavorites();
    return changed;
  }

  function isDisliked(track) {
    const id = track && String(track.id);
    return Boolean(id && state.favorites.has(id + ':dislikes'));
  }

  function colorToRgb(hex, fallback) {
    const value = String(hex || '').trim();
    const rgbMatch = /^rgba?\(\s*(\d+)\s*[, ]\s*(\d+)\s*[, ]\s*(\d+)/i.exec(value);
    if (rgbMatch) return [rgbMatch[1], rgbMatch[2], rgbMatch[3]].join(', ');
    const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(value);
    if (!match) return fallback || '169, 164, 255';
    return [1, 2, 3].map((index) => parseInt(match[index], 16)).join(', ');
  }

  function mixHex(hex, targetHex, weight) {
    const parse = (value) => colorToRgb(value).split(',').map(Number);
    const base = parse(hex);
    const target = parse(targetHex);
    const ratio = Math.min(1, Math.max(0, Number(weight) || 0));
    return 'rgb(' + base.map((channel, index) =>
      Math.round(channel * (1 - ratio) + target[index] * ratio)).join(', ') + ')';
  }

  function relativeLuminance(rgbString) {
    const channels = String(rgbString || '').split(',').map((value) => {
      const channel = Math.min(1, Math.max(0, Number(value) / 255));
      return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  function contrastRatio(first, second) {
    const a = relativeLuminance(first);
    const b = relativeLuminance(second);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  function readableInk(bgRgb, preferredRgb) {
    const light = preferredRgb && contrastRatio(preferredRgb, bgRgb) >= 4.5
      ? preferredRgb
      : '245, 245, 245';
    const dark = '11, 9, 17';
    if (contrastRatio(light, bgRgb) >= contrastRatio(dark, bgRgb)) return light;
    return dark;
  }

  function updateRangeFill(input) {
    if (!input || input.type !== 'range') return;
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const value = Number(input.value || 0);
    const percent = max === min ? 0 : Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
    // Native thumb travel ends half a thumb from each edge. At the limits
    // fill the actual track, including the caps, even with an invisible thumb.
    const thumb = input.closest('#player') ? 10 : document.documentElement.dataset.uiTheme==='liquid-glass' ? 14 : 6;
    const offset = (0.5 - percent/100)*thumb;
    const atEdge = percent === 0 || percent === 100;
    input.style.setProperty('--fill',atEdge || input.classList.contains('eq-slider') ? percent+'%' :
      'calc('+percent+'% + '+offset.toFixed(2)+'px)');
  }

  function beginProgressSeek(input) {
    if (!input) return;
    state.seekingProgress = true;
    state.seekingInput = input;
    if (state.seekGuardTimer) {
      clearTimeout(state.seekGuardTimer);
      state.seekGuardTimer = null;
    }
  }

  function endProgressSeek() {
    if (!state.seekingProgress) return;
    if (state.seekGuardTimer) clearTimeout(state.seekGuardTimer);
    state.seekGuardTimer = setTimeout(() => {
      state.seekingProgress = false;
      state.seekingInput = null;
      state.seekGuardTimer = null;
    }, 500);
  }

  function isSeeking(input) {
    return Boolean(input && state.seekingProgress && state.seekingInput === input);
  }

  function paintRanges(root) {
    $$('input[type="range"]', root || document).forEach(updateRangeFill);
  }

  /* ------------------------------------------------------------------ */
  /* Свой текст интерфейса                                               */
  /* ------------------------------------------------------------------ */

  function parseLanguageFile(text) {
    const map = new Map();
    const raw = String(text || '').trim();
    if (!raw) return map;
    if (raw.charAt(0) === '{') {
      try {
        const json = JSON.parse(raw);
        Object.keys(json || {}).forEach((key) => {
          if (json[key] != null && String(json[key]).trim()) map.set(String(key), String(json[key]));
        });
        return map;
      } catch (_) {}
    }
    raw.split(/\r?\n/).forEach((line) => {
      const clean = line.trim();
      if (!clean || clean.charAt(0) === '#' || clean.charAt(0) === ';') return;
      const index = clean.indexOf('=');
      if (index < 1) return;
      const from = clean.slice(0, index).trim();
      const to = clean.slice(index + 1).trim();
      if (from && to) map.set(from, to);
    });
    return map;
  }

  function translateText(text) {
    let result = String(text == null ? '' : text);
    if (!result || !state.translations.size) return result;
    state.translations.forEach((to, from) => {
      if (from && to && result.includes(from)) result = result.split(from).join(to);
    });
    return result;
  }

  function applyTranslations(root) {
    if (!state.translations.size) return;
    const scope = root || document;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((node) => {
      const parent = node.parentElement;
      if (!parent || /^(SCRIPT|STYLE|CODE)$/.test(parent.tagName)) return;
      if (parent.closest('[data-no-translate], .row-title, .row-artist, .row-album, .player-meta')) return;
      let original = state.translationOriginals.get(node);
      if (original === undefined) {
        original = node.nodeValue;
        state.translationOriginals.set(node, original);
      }
      const next = translateText(original);
      if (next !== node.nodeValue) node.nodeValue = next;
    });
    $$('[placeholder], [title], [aria-label]', scope).forEach((element) => {
      if (element.closest('[data-no-translate]')) return;
      let originals = state.translationOriginals.get(element);
      if (!originals) {
        originals = {};
        ['placeholder', 'title', 'aria-label'].forEach((attr) => {
          if (element.hasAttribute(attr)) originals[attr] = element.getAttribute(attr);
        });
        state.translationOriginals.set(element, originals);
      }
      Object.keys(originals).forEach((attr) => {
        const next = translateText(originals[attr]);
        if (element.getAttribute(attr) !== next) element.setAttribute(attr, next);
      });
    });
  }

  function observeTranslations(){
    const observer=state.translationObserver;
    if(!observer)return;
    observer.disconnect();
    if(state.translations.size)observer.observe(document.body,{childList:true,characterData:true,subtree:true});
  }

  function setCustomLanguage(content, name) {
    state.settings.languageFile = String(content || '');
    state.settings.languageName = String(name || '');
    state.translations = parseLanguageFile(state.settings.languageFile);
    observeTranslations();
    state.translationOriginals = new WeakMap();
    applyTranslations(document);
    renderCurrentView();
  }

  function coverThemeMode(value) {
    if (value === true) return 'dark';
    return value === 'light' || value === 'dark' ? value : 'off';
  }

  function applyAppearance() {
    const root = document.documentElement;
    const s = state.settings;
    const opacity = Math.min(1, Math.max(0, Number.isFinite(Number(s.glassOpacity)) ? Number(s.glassOpacity) : 0.9));
    const blur = Math.min(48, Math.max(0, Number(s.sidebarBlur ?? 24) || 0));
    const tint = colorToRgb(s.glassTint, '20, 18, 28');
    const colors = Object.assign({}, DEFAULT_THEME_COLORS, s.themeColors || {});
    const mode = ['dark', 'light', 'custom'].includes(s.themeMode) ? s.themeMode : 'dark';
    if (coverThemeMode(s.coverTheme)!=='off') {
      const base=coverThemeMode(s.coverTheme)==='light'?'mono-light':'mono';
      Object.assign(colors, DEFAULT_THEME_COLORS, BUILTIN_THEME_PRESETS[base].colors, state.coverThemeColors || {});
    }
    const manualKeys = coverThemeMode(s.coverTheme) === 'off' && Array.isArray(s.manualThemeKeys) ? s.manualThemeKeys : [];
    for (const [key, value] of Object.entries(colors)) {
      if (!Object.hasOwn(DEFAULT_THEME_COLORS, key)) continue;
      const name = key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
      root.style.setProperty('--palette-' + name, CSS.supports('color', value) ? value : DEFAULT_THEME_COLORS[key]);
      root.toggleAttribute('data-palette-' + name, manualKeys.includes(key));
    }
    const mint = s.themePreset === 'mono' && !manualKeys.includes('accent') && colors.accent === '#ffffff' && coverThemeMode(s.coverTheme) === 'off';
    const accent = mint ? '#def5cb' : colors.accent || s.accent || '#a9a4ff';
    const accentRgb = colorToRgb(accent, '169, 164, 255');
    const accent2 = colors.accent2 || mixHex(accent, '#ffffff', 0.35);
    const accent3 = colors.accent3 || mixHex(accent, '#000000', 0.28);
    const accent4 = colors.accent4 || mixHex(accent3, '#ffffff', 0.16);
    const channels = accentRgb.split(',').map((value) => Number(value) / 255);
    const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];

    root.style.setProperty('--glass-opacity', String(opacity));
    root.style.setProperty('--glass-blur', blur + 'px');
    const sidebarBlur = blur;
    root.style.setProperty('--sidebar-blur', sidebarBlur + 'px');
    root.style.setProperty('--glass-tint', tint);
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-rgb', accentRgb);
    root.style.setProperty('--accent-2', accent2);
    root.style.setProperty('--accent-2-rgb', colorToRgb(accent2, accentRgb));
    root.style.setProperty('--accent-3', accent3);
    root.style.setProperty('--accent-3-rgb', colorToRgb(accent3, accentRgb));
    root.style.setProperty('--accent-4', accent4);
    root.style.setProperty('--accent-4-rgb', colorToRgb(accent4, accentRgb));
    root.style.setProperty('--palette-menu-ink', relativeLuminance(colorToRgb(colors.sidebarButtonActive, accentRgb)) > .179 ? '#000' : '#fff');
    const accentInk = relativeLuminance(accentRgb) > .179 ? '#000000' : '#ffffff';
    root.style.setProperty('--accent-ink', accentInk);
    root.style.setProperty('--accent-soft', 'rgba(' + accentRgb + ', 0.14)');
    root.style.setProperty('--color-accent', accent);
    root.style.setProperty('--color-accent-ink', accentInk);

    const textColor = colors.text || s.textColor || (mode === 'light' ? '#17121f' : '#f8f4f7');
    const textRgb = colorToRgb(textColor, '248, 244, 247');
    const bgRgb = colorToRgb(colors.backgroundAlt || colors.background, tint);
    const safeTextRgb = readableInk(bgRgb, textRgb);
    const safeTextColor = manualKeys.includes('text') ? colors.text : 'rgb(' + safeTextRgb + ')';
    const requestedMuted = colors.textMuted || 'rgba(' + textRgb + ', 0.64)';
    const mutedRgb = colorToRgb(requestedMuted, safeTextRgb);
    const muted = manualKeys.includes('textMuted') || contrastRatio(mutedRgb, bgRgb) >= 2.6 ? requestedMuted : 'rgba(' + safeTextRgb + ', 0.68)';
    const faint = 'rgba(' + safeTextRgb + ', 0.48)';
    const isDarkInk = safeTextRgb === '11, 9, 17';
    const shellTopRgb = colorToRgb(colors.backgroundAlt || colors.background || tint, tint);
    const shellBaseRgb = colorToRgb(colors.background || colors.backgroundAlt || tint, tint);
    const panelRgb = colorToRgb(colors.surface || colors.surfaceAlt || tint, tint);
    const strongRgb = colorToRgb(colors.surfaceAlt || colors.surface || tint, tint);
    const playerRgb = colorToRgb(colors.player || colors.surfaceAlt || tint, tint);
    const materialRgb = strongRgb;
    const lightMaterial = relativeLuminance(bgRgb) > .32;
    /* Плотность поверхностей масштабируется ползунком 0–100 %.
       Нижняя граница оставляет текст на читаемой подложке даже
       при максимальной прозрачности. */
    const hasWallpaper = Boolean(state.wallpaperDataUrl);
    root.toggleAttribute('data-wallpaper',hasWallpaper);
    if (hasWallpaper) wallpaperContrast(root,lightMaterial,opacity,accentRgb,shellBaseRgb);
    const shellAlpha = hasWallpaper ? Math.min(0.995, 0.46 + opacity * 0.53) : 1;
    const chromeAlpha = Math.min(0.98, 0.38 + opacity * 0.60);
    const panelAlpha = Math.min(0.985, 0.52 + opacity * 0.46);
    const strongAlpha = Math.min(0.99, 0.60 + opacity * 0.39);
    const playerAlpha = Math.min(0.99, 0.58 + opacity * 0.41);
    const fieldAlpha = Math.min(0.42, 0.14 + opacity * 0.24);
    const modalAlpha = Math.min(0.995, 0.86 + opacity * 0.13);
    root.style.setProperty('--material-tint', materialRgb);
    root.style.setProperty('--material-shell', 'rgba(' + shellBaseRgb + ', ' + shellAlpha.toFixed(3) + ')');
    root.style.setProperty('--material-shell-top', 'rgba(' + shellTopRgb + ', ' + Math.min(1, shellAlpha + 0.01).toFixed(3) + ')');
    root.style.setProperty('--material-chrome', 'rgba(' + shellTopRgb + ', ' + chromeAlpha.toFixed(3) + ')');
    root.style.setProperty('--material-panel', 'rgba(' + panelRgb + ', ' + panelAlpha.toFixed(3) + ')');
    root.style.setProperty('--material-panel-strong', 'rgba(' + strongRgb + ', ' + strongAlpha.toFixed(3) + ')');
    root.style.setProperty('--material-player', 'rgba(' + playerRgb + ', ' + playerAlpha.toFixed(3) + ')');
    root.style.setProperty('--material-field', 'rgba(' + panelRgb + ', ' + fieldAlpha.toFixed(3) + ')');
    root.style.setProperty('--material-modal', 'rgba(' + strongRgb + ', ' + modalAlpha.toFixed(3) + ')');
    root.style.setProperty('--material-hairline', 'rgba(' + safeTextRgb + ', ' + (lightMaterial ? 0.12 : 0.14) + ')');
    root.style.setProperty('--material-highlight', 'rgba(255, 255, 255, ' + (lightMaterial ? 0.62 : 0.09) + ')');
    root.style.setProperty('--material-shadow', '0 16px 44px rgba(0, 0, 0, ' + (lightMaterial ? 0.14 : 0.30) + ')');
    root.style.setProperty('--control-hover', 'rgba(' + safeTextRgb + ', 0.08)');
    root.style.setProperty('--control-pressed', 'rgba(' + safeTextRgb + ', 0.14)');
    root.style.setProperty('--control-border', 'rgba(' + safeTextRgb + ', 0.19)');
    root.style.setProperty('--color-text', safeTextColor);
    root.style.setProperty('--color-text-muted', muted);
    root.style.setProperty('--color-bg', colors.background || '#0b0911');
    root.style.setProperty('--color-bg-alt', colors.backgroundAlt || '#17111f');
    root.style.setProperty('--color-surface', colors.surface || 'rgba(22, 20, 30, 0.58)');
    root.style.setProperty('--color-surface-alt', colors.surfaceAlt || 'rgba(27, 24, 36, 0.84)');
    root.style.setProperty('--color-border', colors.border || (isDarkInk ? 'rgba(0, 0, 0, 0.14)' : 'rgba(255, 255, 255, 0.12)'));
    root.style.setProperty('--color-sidebar', colors.sidebar || 'rgba(255, 255, 255, 0.03)');
    root.style.setProperty('--color-sidebar-button', colors.sidebarButton || 'transparent');
    root.style.setProperty('--color-sidebar-button-hover', colors.sidebarButtonHover || (isDarkInk ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.09)'));
    root.style.setProperty('--color-sidebar-button-active', colors.sidebarButtonActive || accent);
    root.style.setProperty('--color-player', colors.player || '#14121c');
    const playerInk = manualKeys.includes('playerText') ? colors.playerText : 'rgb(' + readableInk(playerRgb, textRgb) + ')';
    root.style.setProperty('--color-player-text', playerInk);
    root.style.setProperty('--panel-filter', blur && !s.lowSpecMode ? 'blur('+blur+'px)' : 'none');
    root.toggleAttribute('data-artwork-theme', coverThemeMode(s.coverTheme)!=='off' && !!state.coverThemeColors);
    root.style.setProperty('--color-lyrics-bg', colors.lyricsBg || 'rgba(255, 255, 255, 0.04)');
    root.style.setProperty('--color-lyrics-text', faint);
    root.style.setProperty('--color-lyrics-active', colors.lyricsActive || accent);
    root.style.setProperty('--ink', safeTextColor);
    root.style.setProperty('--text-rgb', safeTextRgb);
    root.style.setProperty('--muted', muted);
    root.style.setProperty('--muted-2', faint);
    root.style.setProperty('--contrast-ink', safeTextColor);
    root.style.setProperty('--contrast-muted', muted);
    root.style.setProperty('--contrast-faint', faint);
    root.style.setProperty('--contrast-hover', isDarkInk ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.10)');
    root.style.setProperty('--contrast-border', isDarkInk ? 'rgba(0, 0, 0, 0.14)' : 'rgba(255, 255, 255, 0.14)');
    root.style.setProperty('--contrast-track', isDarkInk ? 'rgba(0, 0, 0, 0.18)' : 'rgba(255, 255, 255, 0.16)');
    const fontStack = s.textFontFamily
      ? String(s.textFontFamily)
      : '"Segoe UI Variable Display", "Segoe UI", Roboto, Arial, sans-serif';
    const userFont = s.fontFilePath && s.fontFileFamily ? '"' + s.fontFileFamily + '", ' : '';
    root.style.setProperty('--font', userFont + fontStack);
    root.style.setProperty('--text-font', userFont + fontStack);
    root.style.setProperty('--text-scale', String((Number(s.textFontSize) || 100) / 100));
    root.style.setProperty('--text-weight', String(Number(s.textWeight) || 600));
    root.style.setProperty('--text-spacing', (Number(s.textLetterSpacing) || 0) + 'px');
    root.style.setProperty('--text-line-height', String((Number(s.textLineHeight) || 100) / 100));
    root.style.removeProperty('--text-gradient');
    document.body.classList.remove('text-gradient');

    root.setAttribute('data-theme', mode);
    root.setAttribute('data-surface-tone', lightMaterial ? 'light' : 'dark');
    root.setAttribute('data-ui-theme', ['liquid-glass', 'md3e', 'glass-md3e'].includes(s.uiTheme) ? s.uiTheme : 'liquid-glass');
    document.body.classList.toggle('no-animations', s.animations === false || Boolean(s.lowSpecMode));
    document.body.classList.toggle('low-spec', Boolean(s.lowSpecMode));
    document.body.classList.toggle('no-glass-blur', blur === 0 || Boolean(s.lowSpecMode));
    document.body.classList.toggle('density-compact', s.listDensity === 'compact');
    document.body.classList.toggle('no-covers', s.showCovers === false);
    const coverShape = COVER_SHAPES.includes(s.coverShape) ? s.coverShape : 'rounded';
    for (const shape of COVER_SHAPES) document.body.classList.toggle('cover-' + shape, coverShape === shape);
    document.body.dataset.coverMotion = ['playing', 'hover', 'off'].includes(s.coverMotion) ? s.coverMotion : 'playing';

    const wpVideo = document.querySelector('#wallpaper .wallpaper-video');
    if (wpVideo) {
      if (s.lowSpecMode || document.hidden) wpVideo.pause();
      else wpVideo.play().catch(() => {});
    }
    api.setInterfaceScale?.(Number(s.uiScale) || 100);

    const layout = s.playerLayout || {};
    [['cover', '.player-cover', 'hide-player-cover'], ['title', '#player-title', 'hide-player-title'],
     ['artist', '#player-artist', 'hide-player-artist'], ['progress', '.progress-row', 'hide-player-progress'],
     ['controls', '.player-controls', 'hide-player-controls'], ['volume', '.volume-wrap', 'hide-player-volume'],
     ['like', '.action-like', 'hide-player-like'], ['dislike', '.action-dislike', 'hide-player-dislike'],
     ['shuffle', '#shuffle-button', 'hide-player-shuffle'], ['repeat', '#repeat-button', 'hide-player-repeat'],
      ['eq', '#player-eq', 'hide-player-eq']]
      .forEach(([key, selector, className]) => {
        const visible = layout[key] !== false;
        document.body.classList.toggle(className, !visible);
        $$(selector).forEach((node) => { node.style.display = visible ? '' : 'none'; });
      });

    for (const key of ['like','dislike','shuffle','repeat']) {
      $('#fs-'+key).hidden = layout[key] === false;
    }

    const fit = ['cover', 'contain', 'stretch', 'tile', 'custom'].includes(s.wallpaperFit) ? s.wallpaperFit : 'cover';
    const wallpaperSize = fit === 'stretch' ? '100% 100%'
      : fit === 'contain' ? 'contain'
      : fit === 'tile' ? 'auto'
      : fit === 'custom'
        ? Math.min(400, Math.max(20, Number(s.wallpaperScaleX == null ? s.wallpaperScale : s.wallpaperScaleX) || 100)) + '% ' +
          Math.min(400, Math.max(20, Number(s.wallpaperScaleY == null ? s.wallpaperScale : s.wallpaperScaleY) || 100)) + '%'
        : 'cover';
    const position = s.wallpaperPosition === 'custom'
      ? Math.min(100, Math.max(0, Number(s.wallpaperPositionX) || 0)) + '% ' +
        Math.min(100, Math.max(0, Number(s.wallpaperPositionY) || 0)) + '%'
      : (s.wallpaperPosition || 'center');
    root.style.setProperty('--wallpaper-size', wallpaperSize);
    root.style.setProperty('--wallpaper-position', position);
    root.style.setProperty('--wallpaper-repeat', s.wallpaperRepeat ? 'repeat' : 'no-repeat');
    root.style.setProperty('--wallpaper-blur', Math.min(48, Math.max(0, Number(s.wallpaperBlur) || 0)) + 'px');
    root.style.setProperty('--wallpaper-opacity', String(Math.min(1, Math.max(0, Number(s.wallpaperOpacity ?? 100) / 100))));
    root.style.setProperty('--wallpaper-saturate', String(wallpaperSaturation(s.wallpaperSaturate) / 100));

    const shade = $('#wallpaper-shade');
    if (shade) shade.style.opacity = '0';
    const dimRaw = s.wallpaperDim == null ? 38 : Number(s.wallpaperDim);
    const dim = Number.isFinite(dimRaw) ? Math.min(100, Math.max(0, dimRaw)) : 38;
    root.style.setProperty('--wallpaper-dim', String(dim / 100));

    paintRanges(document);
    if (state.view === 'settings') queueSettingsSpy(true);
    // Защита от рекурсии: хук палитры обложки сам вызывает applyAppearance.
    if (state.hooks.appearance && !state.appearanceHookBusy) {
      state.appearanceHookBusy = true;
      try { state.hooks.appearance(s); } finally { state.appearanceHookBusy = false; }
    }
  }

  function allThemePresets() {
    return Object.assign({}, BUILTIN_THEME_PRESETS, state.settings.themePresets || {});
  }

  function applyThemePreset(id) {
    const preset = allThemePresets()[id];
    if (!preset) return false;
    const colors = Object.assign({}, DEFAULT_THEME_COLORS, preset.colors || {});
    state.settings.themeMode = 'custom';
    if(coverThemeMode(state.settings.coverTheme)!=='off'){
      state.settings.coverTheme='off';
      state.hooks.coverPaletteToggle?.();
    }
    state.settings.themePreset = id;
    state.settings.themeColors = colors;
    state.settings.manualThemeKeys = Array.isArray(preset.manualKeys) ? preset.manualKeys.slice() : [];
    state.settings.accent = colors.accent;
    // Changing the palette does not change the selected shape and material style.
    applyAppearance();
    if (coverThemeMode(state.settings.coverTheme) !== 'off' && state.hooks.coverPaletteToggle) {
      state.hooks.coverPaletteToggle();
    }
    scheduleSettingsSave();
    if (state.view === 'settings') {
      const top = view.scrollTop;
      renderSettings();
      view.scrollTop = top;
    }
    return true;
  }

  function saveThemePreset(name) {
    const label = String(name || '').trim();
    if (!label) return false;
    const id = 'user-' + Date.now().toString(36);
    state.settings.themePresets = Object.assign({}, state.settings.themePresets || {}, {
      [id]: { label, colors: Object.assign({}, state.settings.themeColors || {}), manualKeys: [...(state.settings.manualThemeKeys || [])] },
    });
    applyThemePreset(id);
    toast('Тема сохранена: ' + label);
    return true;
  }

  function deleteThemePreset(id) {
    if (!state.settings.themePresets || !state.settings.themePresets[id]) return false;
    delete state.settings.themePresets[id];
    if (state.settings.themePreset === id) {
      state.settings.themePreset = 'mono';
      applyThemePreset('mono');
    } else if (state.view === 'settings') {
      renderSettings();
    }
    scheduleSettingsSave();
    toast('Тема удалена');
    return true;
  }

  function applyUserFont(payload) {
    let style = document.getElementById('volna-user-font');
    if (!style) {
      style = document.createElement('style');
      style.id = 'volna-user-font';
      document.head.appendChild(style);
    }
    if (payload && payload.dataUrl && payload.family && payload.format) {
      style.textContent = '@font-face{font-family:"' + payload.family + '";src:url("' + payload.dataUrl +
        '") format("' + payload.format + '");font-display:swap;font-weight:100 900;font-style:normal}';
    } else {
      style.textContent = '';
    }
    applyAppearance();
  }

  // Work from a small sample of the local wallpaper once per change.
  // Video and GIF use fixed limits to avoid flashing between frames.
  let wallpaperRevision = 0;
  let wallpaperRange = null;
  function measureWallpaper(payload) {
    const revision = ++wallpaperRevision;
    wallpaperRange = null;
    if (!payload?.dataUrl || payload.kind === 'video' || /^data:image\/gif/i.test(payload.dataUrl)) return;
    const image = new Image();
    image.onload = () => {
      if (revision !== wallpaperRevision) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 80;
        canvas.height = 50;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0, 80, 50);
        const pixels = ctx.getImageData(0, 0, 80, 50).data;
        const levels = [];
        for (let i = 0; i < pixels.length; i += 4) {
          levels.push((.213*pixels[i] + .715*pixels[i+1] + .072*pixels[i+2])/255);
        }
        levels.sort((a,b) => a-b);
        wallpaperRange = [levels[20], levels[3979]];
        applyAppearance();
      } catch (_) { /* The conservative fallback also works without pixel data. */ }
    };
    image.src = payload.dataUrl;
  }

  function wallpaperContrast(root, light, opacity, accentRgb, baseRgb) {
    const ink = light ? '12, 14, 19' : '255, 255, 255';
    const muted = light ? '#282b32' : '#f0f1f5';
    const range = wallpaperRange || [0,1];
    const risk = light ? 1-range[0] : range[1];
    const mix = (a,b,t) => a.split(',').map((n,i) =>
      Math.round(Number(n)*(1-t) + Number(b.split(',')[i])*t)).join(', ');
    const base = mix(baseRgb,light?'255,255,255':'6,8,13',.79);
    const floor = .35 + .35*risk;
    const depth = floor + (.94-floor)*opacity;
    const set = (key,value) => root.style.setProperty('--'+key,value);
    const veil = .12 + .26 * opacity;
    set('wall-veil', 'rgba('+base+', '+veil+')');
    const baseLevel = base.split(',').reduce((sum, n, i) =>
      sum + Number(n) * [.213, .715, .072][i] / 255, 0);
    const photoAlpha = (1-veil) * Math.min(1, Math.max(0, Number(state.settings.wallpaperOpacity ?? 100) / 100));
    const photoBrightness = 1 - (Number(state.settings.wallpaperDim) || 0) * .0055;
    const bottom = baseLevel * (1-photoAlpha) + range[0] * photoBrightness * photoAlpha;
    const top = baseLevel * (1-photoAlpha) + range[1] * photoBrightness * photoAlpha;
    const useDarkText = bottom > .60 || (top >= .40 && light);
    set('wall-exposed-ink', useDarkText ? '#101319' : '#ffffff');
    set('wall-surface', 'rgba('+base+', '+depth+')');
    set('wall-chrome', 'rgba('+base+', '+Math.min(.98,depth+.07)+')');
    set('wall-dialog', 'rgba('+base+', .97)');
    set('wall-field', 'rgba('+base+', .36)');
    set('wall-ink', 'rgb('+ink+')');
    set('wall-secondary', muted);
    const worst = mix(base, light?'0,0,0':'255,255,255', (1-depth)*risk+.08);
    let link = accentRgb;
    for (let i=1; i<=10 && contrastRatio(link,worst)<4.6; i++) link=mix(accentRgb,ink,i/10);
    set('wall-link','rgb('+link+')');
  }


  function setWallpaper(payload) {
    measureWallpaper(payload);
    const layer = $('#wallpaper');
    if (!layer) return;
    const oldVideo = layer.querySelector('.wallpaper-video');
    if (oldVideo) { try { oldVideo.pause(); } catch (_) {} oldVideo.remove(); }
    if (payload && payload.kind === 'video' && payload.url) {
      layer.style.backgroundImage = '';
      const video = document.createElement('video');
      video.className = 'wallpaper-video';
      video.src = payload.url;
      video.autoplay = true;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      layer.appendChild(video);
      if (!state.settings.lowSpecMode && !document.hidden) video.play().catch(() => {});
      state.wallpaperDataUrl = payload.url;
      state.wallpaperIsVideo = true;
      state.settings.wallpaperPath = payload.path || state.settings.wallpaperPath;
    } else if (payload && payload.dataUrl) {
      layer.style.backgroundImage = 'url("' + payload.dataUrl + '")';
      state.wallpaperDataUrl = payload.dataUrl;
      state.wallpaperIsVideo = false;
      state.settings.wallpaperPath = payload.path || state.settings.wallpaperPath;
    } else {
      layer.style.backgroundImage = '';
      state.wallpaperDataUrl = null;
      state.wallpaperIsVideo = false;
      state.settings.wallpaperPath = null;
    }
    applyAppearance();
  }

  function updateAuthUI() {
    if(state.authed && !state.guest && !censorLoading){
      censorLoading=loadCensorMap().catch(()=>{});
    }else if(!state.authed && censorLoading){
      censorLoading=null;
      resetPrimedAudio();
      state.censorReady=false;
      state.censorIds.clear();
      state.censorMap={};
      state.hooks.syncCsr?.();
    }
    state.hooks.desktopAccount();
    const loginButton = $('#login-button');
    const guestButton = $('#guest-button');
    if (loginButton) {
      loginButton.classList.toggle('is-hidden', state.authed);
      loginButton.textContent = 'Код';
    }
    if (guestButton) {
      guestButton.classList.toggle('is-hidden', state.authed);
      guestButton.textContent = state.guest ? 'Выйти из гостя' : 'Слушать как гость';
    }
    const sideName = $('#side-user-name');
    const sideStatus = $('#side-user-status');
    if (sideName) sideName.textContent = state.authed && state.user ? state.user.name : 'Гость';
    if (sideStatus) sideStatus.textContent = state.authed && state.user
      ? (state.user.plus ? 'Яндекс Плюс' : '@' + (state.user.login || 'яндекс'))
      : (state.guest ? 'Гостевой режим · превью' : 'Введите код или как гость');
    state.hooks.paintProfile();
  }

  /* ------------------------------------------------------------------ */
  /* Player                                                              */
  /* ------------------------------------------------------------------ */

  function updatePlaybackButtons() {
    const shuffle = $('#shuffle-button');
    if (shuffle) shuffle.classList.toggle('is-active', !!state.settings.shuffle);
    const repeat = $('#repeat-button');
    const badge = $('#repeat-badge');
    if (repeat) {
      repeat.classList.toggle('is-active', (state.settings.repeat || 'off') !== 'off');
      repeat.classList.toggle('is-one', state.settings.repeat === 'one');
      if (badge) badge.textContent = state.settings.repeat === 'one' ? '1' : state.settings.repeat === 'all' ? '∞' : '';
    }
  }

  function setPlayingUi(playing) {
    document.body.classList.toggle('is-playing', playing);
    document.body.classList.toggle('is-paused', !playing);
    const button = $('#play-button');
    if (button) button.setAttribute('aria-label', playing ? 'Пауза' : 'Играть');
    updatePlaybackButtons();
    state.hooks.desktopPlayback(playing);
  }

  let artworkJob;
  function checkArtwork(track) {
    if (!track) { artworkJob=null; return; }
    const original=track.cover || '';
    if (artworkJob?.track===track && artworkJob.url===original && Date.now()<artworkJob.until) return;
    const job=artworkJob={track,url:original,until:Infinity};
    const valid=()=>artworkJob===job && String(state.current?.id)===String(track.id);
    const tried=new Set();
    function probe(url) {
      if (!url || tried.has(url)) return false;
      tried.add(url);
      return new Promise(resolve=>{
        const image=new Image();
        const timer=setTimeout(()=>finish(false),4000);
        function finish(ok) {
          clearTimeout(timer);
          image.onload=image.onerror=null;
          resolve(ok);
        }
        image.onload=()=>finish(image.naturalWidth>1);
        image.onerror=()=>finish(false);
        image.src=url;
      });
    }
    (async()=>{
      if (await probe(original)) {
        const fs=$('#fs-cover');
        if (valid() && fs?.dataset.missingId===String(track.id)) {
          delete fs.dataset.missingId;
          fs.style.backgroundImage='url('+JSON.stringify(original)+')';
        }
        return;
      }
      if (!valid()) return;
      const id=String(track.id).split(':')[0];
      const options=!track.localPath && /^\d+$/.test(id) ? await api.coverOptions(id).catch(()=>[]) : [];
      const urls=[original,...(Array.isArray(options)?options:[])].filter(Boolean);
      const alternatives=[...urls,...urls.map(u=>u.replace(/\/\d+x\d+(?=$|[?#])/,'/400x400')),
        ...urls.map(u=>u.replace(/\/\d+x\d+(?=$|[?#])/,'/200x200'))];
      for (const url of alternatives) {
        if (!valid()) return;
        if (!await probe(url)) continue;
        if (!valid()) return;
        job.url=track.cover=url;
        if ($('#fs-cover')) delete $('#fs-cover').dataset.missingId;
        if (state.current) state.current.cover=url;
        for (const node of document.querySelectorAll('#player-cover,#mobile-cover,#fs-cover,#fs-backdrop')) {
          node.style.backgroundImage='url('+JSON.stringify(url)+')';
          if (node.id==='player-cover') node.replaceChildren();
        }
        state.hooks.coverPalette?.(track);
        return;
      }
      if (!valid()) return;
      job.until=Date.now()+30000;
      const cover=$('#player-cover');
      if (cover) cover.innerHTML=icon('note');
      const fs=$('#fs-cover');
      if (fs) fs.dataset.missingId=String(track.id);
      if (fs) fs.style.backgroundImage='url("assets/logo.png")';
    })().catch(()=>{job.until=Date.now()+30000});
  }
  function updatePlayer(track) {
    checkArtwork(track);
    state.hooks.desktopPlayback(!audio.paused);
    const cover = $('#player-cover');
    const title = $('#player-title');
    const artist = $('#player-artist');
    const like = $('.action-like');
    const dislike = $('.action-dislike');
    if (!track) {
      if (cover) { cover.style.backgroundImage = ''; cover.innerHTML = icon('note'); }
      if (title) title.textContent = 'Ничего не играет';
      if (artist) artist.textContent = 'Включи первый трек';
      if (like) like.classList.remove('is-active');
      if (dislike) dislike.classList.remove('is-active');
      const mTitle = $('#mobile-title');
      const mArtist = $('#mobile-artist');
      const mCover = $('#mobile-cover');
      if (mTitle) mTitle.textContent = 'Ничего не играет';
      if (mArtist) mArtist.textContent = 'Включи первый трек';
      if (mCover) mCover.style.backgroundImage = '';
      return;
    }
    if (cover) {
      cover.style.backgroundImage = track.cover ? 'url("' + track.cover + '")' : '';
      cover.innerHTML = track.cover ? '' : icon('note');
    }
    if (title) title.textContent = track.title;
    state.hooks.playerAi?.(track);
    state.hooks.paintCsr?.(title,track);
    if (artist) artist.textContent = track.artist || 'Неизвестный исполнитель';
    if (like) {
      like.classList.toggle('is-active', isFavorite(track));
      like.innerHTML = isFavorite(track) ? icon('heartFill') : icon('heart');
    }
    if (dislike) dislike.classList.toggle('is-active', isDisliked(track));
    const sideTitle = $('#side-now-title');
    const sideArtist = $('#side-now-artist');
    if (sideTitle) sideTitle.textContent = track.title;
    state.hooks.paintCsr?.(sideTitle,track);
    if (sideArtist) sideArtist.textContent = track.artist || 'Неизвестный исполнитель';
  }

  function syncCurrentRow(forcePlaying) {
    const id = state.current && String(state.current.id);
    $$('#view .track-row[data-track-id]').forEach((row) => {
      const isCurrent = Boolean(id) && String(row.dataset.trackId) === id;
      const isPlaying = isCurrent && (forcePlaying === undefined ? !audio.paused : Boolean(forcePlaying));
      row.classList.toggle('is-current', isCurrent);
      row.classList.toggle('is-playing', isPlaying);
      row.setAttribute('aria-current', isCurrent ? 'true' : 'false');
      const title = row.querySelector('.row-title');
      if (title) title.classList.toggle('is-current', isCurrent);
      const play = row.querySelector('.row-play');
      if (play) play.innerHTML = isPlaying ? icon('pause') : icon('play');
    });
  }

  function setQueue(track, list, keepOrder) {
    if (list === state.openMix?.tracks) keepOrder = true;
    if (list !== state.queue) state.waveQueue = list === state.myWave;
    const source = Array.isArray(list) ? list.filter((item) => item && item.id) : [];
    state.queueSource = source.slice();
    let ordered = source.slice();
    if (state.settings.hideAiMusic) ordered = ordered.filter(t=>String(t.id)===String(track.id) || !state.hooks.isAi(t));
    if (!keepOrder && state.settings.shuffle && ordered.length > 2) {
      for (let i = ordered.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const temp = ordered[i];
        ordered[i] = ordered[j];
        ordered[j] = temp;
      }
    }
    const index = ordered.findIndex((item) => String(item.id) === String(track.id));
    state.queue = ordered;
    state.queueIndex = index >= 0 ? index : 0;
    if (!ordered.length) {
      state.queue = [track];
      state.queueSource = [track];
      state.queueIndex = 0;
    }
    // Сохраняем уже полученные потоки для треков, которые остались в новой очереди:
    // это убирает повторный запрос и щелчок при кроссфейде.
    const allowed = new Set(state.queue.map((item) => String(item.id)));
    for (const key of Array.from(state.preloadedMap.keys())) {
      if (!allowed.has(key)) state.preloadedMap.delete(key);
    }
    if (state.preloaded && !allowed.has(String(state.preloaded.id))) state.preloaded = null;
  }

  function savePlayback() {
    try {
      localStorage.setItem('volna:playback', JSON.stringify({
        current: state.current,
        waveQueue: state.waveQueue,
        waveSeed: state.waveQueue ? state.waveSeed : null,
        waveFormat: 2,
        queue: state.queue.slice(0, 1000),
        queueIndex: state.queueIndex,
        position: Math.round(audio.currentTime * 1000),
        savedAt: Date.now(),
      }));
    } catch (_) {}
  }

  async function restorePlayback() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('volna:playback') || 'null'); } catch (_) {}
    if (!saved || !saved.current || !Array.isArray(saved.queue) || !saved.queue.length) return;
    state.waveQueue = !!saved.waveQueue;
    state.waveSeed = saved.waveSeed || null;
    state.queue = saved.queue.filter((track) => track && track.id);
    if (state.waveSeed) state.myWave=state.queue.slice();
    state.queueSource = state.queue.slice();
    state.queueIndex = Math.min(Math.max(0, Number(saved.queueIndex) || 0), state.queue.length - 1);
    state.current = state.queue[state.queueIndex] || saved.current;
    // Keep playback position, but replace the old randomly mixed wave tail once.
    if(state.waveQueue && saved.waveFormat!==2){
      const next=state.myWave.filter(t=>String(t.id)!==String(state.current.id));
      state.queue=[state.current,...next];
      state.queueSource=state.queue.slice();
      state.queueIndex=0;
    }
    updatePlayer(state.current);
    syncCurrentRow(false);
    if (coverThemeMode(state.settings.coverTheme) !== 'off' && state.hooks.coverPalette) state.hooks.coverPalette(state.current);
    const position = Math.max(0, Number(saved.position) || 0);
    try {
      const restoring=playRequest;
        const source=await resolveAudioSource(state.current);
      if(restoring!==playRequest)return;
      audio.src = source;
      await new Promise((resolve) => {
        if (audio.readyState >= 1) return resolve();
        audio.addEventListener('loadedmetadata', resolve, { once: true });
        setTimeout(resolve, 4000);
      });
      if (position > 0 && audio.duration && position / 1000 < audio.duration - 2) audio.currentTime = position / 1000;
      applyAudioSettings();
      if (state.settings.autostart && restoring===playRequest) {
        await audio.play();
        notifyTrack(true);
      }
    } catch (_) {}
  }

  const statsKey = () => 'volna:stats';
  let statsSample = null;
  let countedDay = '';
  function statsDate(date = new Date()) {
    const two = n => String(n).padStart(2,'0');
    return date.getFullYear() + '-' + two(date.getMonth()+1) + '-' + two(date.getDate());
  }
  function readStats() {
    if (state.statsPending) return state.statsPending.data;
    try {
      const data = JSON.parse(localStorage.getItem(statsKey()));
      if (data && typeof data==='object' && !Array.isArray(data)) return data;
    } catch (_) {}
    return {};
  }
  function flushStats() {
    if (!state.statsPending) return;
    try {
      localStorage.setItem(statsKey(), JSON.stringify(state.statsPending.data));
      state.statsPending = null;
    } catch (_) { return; }
    state.hooks.refreshStats?.();
  }
  function resetStats() {
    localStorage.removeItem(statsKey());
    state.statsPending = null;
    countedDay = '';
    if (statsSample) beginStats();
    state.hooks.refreshStats?.();
  }
  function beginStats() {
    statsSample = !audio.paused && state.current ? {
      at:performance.now(), position:audio.currentTime, rate:audio.playbackRate || 1, track:state.current
    } : null;
  }
  function addListeningTime(stats, key, track, seconds) {
    if (seconds <= 0) return;
    const day = stats[key] ||= {seconds:0,tracks:0};
    day.seconds = (Number(day.seconds) || 0) + seconds;
    if (countedDay===key) return;
    countedDay = key;
    day.tracks = (Number(day.tracks) || 0) + 1;
    const title = String(track.title || track.id);
    const artist = String(track.artist || 'Неизвестный исполнитель');
    const songs = day.songs ||= {};
    const id = 'track:' + String(track.id);
    const entry = songs[id] ||= {title,artist,count:0};
    entry.count++;
  }
  function recordStats() {
    const prev = statsSample;
    if (!prev || prev.track !== state.current || audio.seeking) return;
    const now = performance.now(), position = audio.currentTime;
    // Use real listening time. Buffering, seeking and playback speed must not
    // manufacture minutes, even when Chromium throttles background events.
    const delta = Math.min((now-prev.at)/1000 + 0.02,(position-prev.position)/prev.rate);
    statsSample = {at:now,position,rate:audio.playbackRate || 1,track:prev.track};
    if (!(delta>0)) return;
    const end = new Date();
    const pending = state.statsPending ||= {at:now,data:readStats()};
    const midnight = new Date(end.getFullYear(),end.getMonth(),end.getDate());
    const today = Math.min(delta,(end-midnight)/1000);
    if (today<delta) addListeningTime(pending.data,statsDate(new Date(+midnight-1)),prev.track,delta-today);
    addListeningTime(pending.data,statsDate(end),prev.track,today);
    if (now-pending.at>=5000) flushStats();
  }
  function stopStats() {
    recordStats();
    statsSample = null;
    flushStats();
  }
  function newStatsPlay() {
    recordStats();
    statsSample = null;
    countedDay = '';
  }


  function checkSleepTimer() {
    if (!state.sleepUntil || Date.now() < state.sleepUntil) return;
    state.sleepUntil = 0;
    state.settings.sleepMinutes=0;
    const timer=$('[data-setting="sleepMinutes"]');
    if (timer) {timer.value=0;updateRangeFill(timer);}
    const label=$('[data-value-for="sleepMinutes"]');
    if (label) label.textContent='0 мин';
    scheduleSettingsSave();
    audio.pause();
    notifyTrack(false);
    toast('Таймер сна остановил воспроизведение');
    if (state.hooks.sleep) state.hooks.sleep();
  }

  let playRequest = 0;

  function currentVolume() {
    return Math.min(1, Math.max(0, Number(state.settings.volume == null ? $('#volume').value : state.settings.volume) / 100));
  }

  function updateVolumeLabel(value) {
    const level = Math.round(Math.min(100, Math.max(0, Number(value) || 0)));
    // Значок динамика отражает уровень: выключено / тихо / средне / громко.
    const signature = level <= 0 ? 'mute' : 'wave' + (level < 35 ? 1 : level < 70 ? 2 : 3);
    $$('.volume-wrap svg, .fs-volume svg, #mobile-volume-icon').forEach((svg) => {
      if (!svg || svg.getAttribute('data-icon') === signature) return;
      svg.outerHTML = volumeIcon(level);
    });
    state.hooks.volumeState(level);
    const percent = level + '%';
    ['#volume-value', '#mobile-volume-value', '#fs-volume-value'].forEach((selector) => {
      const label = $(selector);
      if (label) label.textContent = percent;
    });
    ['#volume', '#mobile-volume', '#fs-volume'].forEach((selector) => {
      const slider = $(selector);
      if (slider && slider.value !== String(level)) {
        slider.value = String(level);
        updateRangeFill(slider);
      }
    });
  }

  /* Громкость = мастер (ползунок пользователя) × уровень деки (огибающая
     кроссфейда). С Web Audio графом уровни дек — это GainNode и плавные
     AudioParam-кривые, которые не зависят от троттлинга таймеров. */
  function applyFallbackDeckVolumes() {
    if (state.hooks.setDeckLevel) return;
    const master = currentVolume();
    audioEls.forEach((el, index) => {
      el.volume = Math.min(1, Math.max(0, master * deck.levels[index]));
    });
  }

  function setDeckLevel(index, value) {
    deck.levels[index] = Math.min(1, Math.max(0, Number(value) || 0));
    if (state.hooks.setDeckLevel) state.hooks.setDeckLevel(index, deck.levels[index]);
    else applyFallbackDeckVolumes();
  }

  function setOutputVolume(value) {
    const volume = Math.min(1, Math.max(0, Number(value) || 0));
    if (state.hooks.setGraphVolume) {
      audioEls.forEach((el) => { el.volume = 1; });
      state.hooks.setGraphVolume(volume);
    } else {
      applyFallbackDeckVolumes();
    }
  }

  // Совместимость со старыми вызовами: громкость обеих дек задаёт мастер.
  function setNextOutputVolume() {}

  let fallbackFadeFrame = 0;
  function fadeDecks(outIndex, inIndex, seconds) {
    if (state.hooks.fadeDecks) {
      deck.levels[outIndex] = 0;
      deck.levels[inIndex] = 1;
      state.hooks.fadeDecks(outIndex, inIndex, seconds);
      return;
    }
    cancelAnimationFrame(fallbackFadeFrame);
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - start) / (seconds * 1000));
      deck.levels[outIndex] = Math.cos(progress * 0.5 * Math.PI);
      deck.levels[inIndex] = Math.sin(progress * 0.5 * Math.PI);
      applyFallbackDeckVolumes();
      if (progress < 1) fallbackFadeFrame = requestAnimationFrame(step);
    };
    fallbackFadeFrame = requestAnimationFrame(step);
  }

  function resetStandbyDeck() {
    const el = standbyDeckEl();
    try { el.pause(); } catch (_) {}
    el.removeAttribute('src');
    try { el.load(); } catch (_) {}
    state.audioNextReadyId = null;
  }

  // Завершает переход: уходящая дека останавливается, активная — на 100%.
  function finishCrossfade() {
    if (state.crossfadeTimer) {
      clearTimeout(state.crossfadeTimer);
      state.crossfadeTimer = null;
    }
    cancelAnimationFrame(fallbackFadeFrame);
    const wasFading = state.crossfading;
    state.crossfading = false;
    state.crossfadeOut = null;
    resetStandbyDeck();
    setDeckLevel(deck.active, 1);
    setDeckLevel(1 - deck.active, 0);
    if (wasFading) preloadNextTrack();
  }

  // Любой ручной переход (клик по треку, «назад», пауза до начала
  // перехода) просто обрывает кроссфейд — без отката и без повторов.
  function cancelCrossfade() {
    if (!state.crossfading && !state.crossfadeTimer) {
      setDeckLevel(deck.active, 1);
      return;
    }
    state.crossfadeRequest = 0;
    finishCrossfade();
  }

  function applyAudioSettings() {
    updateVolumeLabel(currentVolume()*100);
    state.hooks.speedState();
    const speed = Number(state.settings.speed);
    const rate = Number.isFinite(speed) && speed > 0 ? Math.min(3, Math.max(0.25, speed)) : 1;
    audioEls.forEach((el) => { el.playbackRate = rate; });
    setOutputVolume(currentVolume());
  }

  function applyEqualizerSettings() {
    const bands = Array.isArray(state.settings.equalizerBands) ? state.settings.equalizerBands : EQ_PRESETS.flat;
    if (state.hooks.setEqualizer) state.hooks.setEqualizer(Boolean(state.settings.equalizerEnabled), bands);
  }

  function equalizerScope() {
    const host = $('#overlay-host');
    if (host && host.querySelector('.sound-modal')) return host;
    return view;
  }

  function syncEqualizerSliders() {
    const scope = equalizerScope();
    const bands = Array.isArray(state.settings.equalizerBands) ? state.settings.equalizerBands : EQ_PRESETS.flat;
    bands.forEach((value, index) => {
      const slider = scope.querySelector('[data-eq-band="' + index + '"]');
      if (slider) {
        slider.value = String(value);
        updateRangeFill(slider);
      }
      const label = scope.querySelector('[data-eq-value="' + index + '"]');
      if (label) label.textContent = (value > 0 ? '+' : '') + value + ' dB';
    });
    if (state.hooks.syncEqPresetUI) state.hooks.syncEqPresetUI();
  }

  state.hooks.applyEqualizerSettings = applyEqualizerSettings;
  state.hooks.syncEqualizerSliders = syncEqualizerSliders;
  state.hooks.saveSettingsSoon = scheduleSettingsSave;

  function notifyTrack(playing) {
    if (playing && !audio.paused) state.hooks.recordPlay(state.current);
    state.hooks.refreshDrawer();
    if (state.hooks.trackChange) state.hooks.trackChange(state.current, playing);
    if (api.discordUpdate) {
      api.discordUpdate({
        track: state.current,
        playing,
        position: audio.currentTime * 1000,
      }).catch(() => {});
    }
  }

  let censorLoading;
  function resetPrimedAudio() {
    state.audioNextReadyId = null;
    state.preloadedMap.clear();
  }
  async function loadCensorMap() {
    if (!api.censorMap) return;
    try {
      const result = await api.censorMap();
      if (!result?.ok || !state.authed) return;
      state.censorMap = result.value || {};
      state.censorIds = new Set(Object.keys(state.censorMap));
      resetPrimedAudio();
      state.hooks.syncCsr?.();reportMatches();
    } finally { state.censorReady = true; }
  }

  function reportMatches(){
    const node=$('#csr-count');
    if(!node)return;
    const matches=state.authed && !state.guest ? state.likes.reduce((n,t)=>n+(replacementUrl(t)?1:0),0):0;
    node.textContent=matches?' · Найдено замен: '+matches:'';
  }
  function replacementUrl(track) {
    if(!track || !state.authed || state.guest || state.settings.censorBypass===false)return '';
    const key = String(track.id).split(':')[0];
    const custom = (state.settings.censorReplacements || {})[key] || (state.settings.censorReplacements || {})[String(track.id)];
    if (typeof custom === 'string' && /^https?:\/\//i.test(custom)) return custom;
    const url = state.censorMap[key] || state.censorMap[String(track.id)];
    return typeof url==='string' && /^https?:\/\//i.test(url) ? url : '';
  }

  async function resolveAudioSource(track, originalOnly=false) {
    if(!originalOnly && state.authed && !state.censorReady && censorLoading && state.settings.censorBypass!==false && !replacementUrl(track)){
      if(isFavorite(track))await censorLoading;
      else await Promise.race([censorLoading,new Promise(resolve=>setTimeout(resolve,900))]);
    }
    const replacement=!originalOnly && replacementUrl(track);
    if(replacement)return replacement;
    if (track.localPath && state.settings.preferLocalFiles !== false) {
      const result = await api.getLocalAudio(track.localPath);
      if (!result.ok) throw new Error(result.error || 'Не удалось открыть файл');
      return result.audio.dataUrl;
    }
    const key = String(track.id);
    if (state.preloadPending.has(key)) {
      await state.preloadPending.get(key).catch(() => null);
    }
    const cached = state.preloadedMap.get(key);
    if (cached) {
      state.preloadedMap.delete(String(track.id));
      return cached;
    }
    if (state.preloaded && String(state.preloaded.id) === String(track.id)) {
      const url = state.preloaded.url;
      state.preloaded = null;
      return url;
    }
    const result = await api.getStream({ trackId: track.id, quality: state.settings.quality || 'hq' });
    if (!result.ok) throw new Error(result.error || 'Не удалось включить трек');
    if (result.preview) {
      // Если без подписки Яндекс отдал превью — незаметно ищем полный локальный файл на ПК.
      if (state.settings.preferLocalFiles !== false && api.findLocalTrack) {
        try {
          const found = await api.findLocalTrack({ title: track.title, artist: track.artist });
          if (found && found.ok && found.localPath) {
            const local = await api.getLocalAudio(found.localPath);
            if (local && local.ok && local.audio && local.audio.dataUrl) {
              track.localPath = found.localPath;
              return local.audio.dataUrl;
            }
          }
        } catch (_) {}
      }
      const key = String(track.id);
      if (!state.previewNotified.has(key)) {
        state.previewNotified.add(key);
        toast('Гостевой режим: доступно только превью. Войдите в аккаунт для полного трека.');
      }
    }
    return result.stream.url;
  }

  function primeAudioNext(id, url) {
    // Во время кроссфейда в запасной деке плавно затухает уходящий трек —
    // трогать её нельзя, иначе конец песни резко обрежется.
    if (state.crossfading) return;
    if (!url || (state.audioNextReadyId === String(id) && audioNext.src === url)) return;
    audioNext.pause();
    audioNext.removeAttribute('src');
    audioNext.src = url;
    audioNext.preload = 'auto';
    audioNext.load();
    audioNext.currentTime = 0;
    setNextOutputVolume(currentVolume());
    state.audioNextReadyId = String(id);
  }

  // «Моя волна» всегда держит пять следующих треков; обычный режим — один.
  // Следующий трек не только получает ссылку, но и начинает буферизоваться
  // в audio-next, чтобы кроссфейд не начинался с нуля.
  async function preloadNextTrack() {
    if (!state.queue.length || !state.current) return;
    const isWave = state.waveQueue;
    if (!isWave && state.settings.preloadNext === false) return;
    const count = isWave ? 5 : 1;
    const start = state.queueIndex + 1;
    const next = state.queue[start % state.queue.length];
    const jobs = [];
    for (let offset = 0; offset < count && jobs.length < count; offset += 1) {
      const track = state.queue[(start + offset) % state.queue.length];
      if (!track || track.localPath || String(track.id) === String(state.current.id)) continue;
      const key = String(track.id);
      const preferred=replacementUrl(track);
      if(preferred){
        if(shouldPrime)primeAudioNext(key,preferred);
        continue;
      }
      const shouldPrime = Boolean(next && String(next.id) === key);
      if (state.preloadedMap.has(key)) {
        if (shouldPrime) primeAudioNext(key, state.preloadedMap.get(key));
        continue;
      }
      if (state.preloadPending.has(key)) {
        jobs.push(state.preloadPending.get(key).then((url) => {
          if (url && shouldPrime) primeAudioNext(key, url);
        }).catch(() => {}));
        continue;
      }
      const job = (async () => {
        try {
          const result = await api.getStream({ trackId: track.id, quality: state.settings.quality || 'hq' });
          if (result.ok) {
            state.preloadedMap.set(key, result.stream.url);
            if (shouldPrime) primeAudioNext(key, result.stream.url);
            return result.stream.url;
          }
        } catch (_) {}
        return null;
      })();
      state.preloadPending.set(key, job);
      jobs.push(job.finally(() => {
        if (state.preloadPending.get(key) === job) state.preloadPending.delete(key);
      }));
    }
    await Promise.all(jobs);
    const allowed = new Set(state.queue.map((item) => String(item.id)));
    for (const key of Array.from(state.preloadedMap.keys())) {
      if (!allowed.has(key)) state.preloadedMap.delete(key);
    }
    while (state.preloadedMap.size > 12) {
      const oldest = state.preloadedMap.keys().next().value;
      state.preloadedMap.delete(oldest);
    }
  }

  state.hooks.stopLocalPlayback=()=>{
    ++playRequest;
    state.pendingPlay=false;
    cancelCrossfade();
    if(!audio.paused)notifyTrack(false);
    for(const el of audioEls)el.pause();
    resetPrimedAudio();
  };
  async function playTrack(track, list, options) {
    if (!track) return;
    const opts = options || {};
    const swap=audio.paused && replacementUrl(track);
    if (state.current && String(state.current.id) === String(track.id) && audio.src && !audio.error && !opts.force && (!swap || swap===audio.src)) {
      // Даже если трек уже играет, нажатие на строку должно пересобрать
      // очередь из выбранного списка — иначе панель показывает старую очередь.
      if (Array.isArray(list) && list.length && list !== state.queue) {
        setQueue(track, list, opts.keepOrder);
      }
      if (audio.ended) audio.currentTime = 0;
      if (audio.paused) {
        await audio.play().catch((error) => toast(error.message, true));
        notifyTrack(true);
      } else if (!opts.keepPlaying) {
        audio.pause();
        notifyTrack(false);
      }
      return;
    }

    newStatsPlay();
    const request = ++playRequest;
    state.pendingPlay = true;
    cancelCrossfade();
    setQueue(track, list, list === state.queue || opts.keepOrder);
    state.current = track;
    updatePlayer(track);
    syncCurrentRow(false);
    setPlayingUi(false);
    applyAudioSettings();
    if (!opts.silent) toast('Загружаю «' + track.title + '»…');
    try {
      const source = await resolveAudioSource(track);
      if (request !== playRequest) return;
      audio.src = source;
      try {
        await audio.play();
      } catch (error) {
        if (request!==playRequest || error.name==='AbortError' || source!==replacementUrl(track)) throw error;
        const original = await resolveAudioSource(track,true);
        if (request!==playRequest) return;
        audio.src = original;
        await audio.play();
        toast('Замена недоступна, включена исходная версия');
      }
      if (request!==playRequest) return;
      syncCurrentRow(true);
      notifyTrack(true);
      savePlayback();
      preloadNextTrack();
    } catch (error) {
      const aborted = error && (error.name === 'AbortError' || /interrupted by/i.test(error.message || ''));
      if (request === playRequest && !aborted) toast(error.message || 'Не удалось включить трек', true);
    } finally {
      if (request === playRequest) state.pendingPlay = false;
    }
  }

  // «Моя волна» по конкретному треку или исполнителю.
  let seedRequest = 0;
  async function seedPage(seed, append) {
    const known = append ? [...state.myWave,...state.queue] : [];
    const key = t => [t.artist,t.title].join('|').toLowerCase().trim();
    const seen = new Set([seed.id,...known.map(t=>String(t.id))]);
    const recordings = new Set(known.map(key));
    if (seed.recording) recordings.add(seed.recording);
    const tracks = [];
    function collect(list) {
      for (const t of list || []) {
        const id=String(t?.id || '');
        if (!id || seen.has(id) || recordings.has(key(t)) || t.available===false ||
            isDisliked(t) || (state.settings.hideAiMusic && state.hooks.isAi(t))) continue;
        seen.add(id); recordings.add(key(t)); tracks.push(t);
      }
    }
    for (let page=0;page<2 && !tracks.length;page++) {
      const result = await api.getWaveSeed({...seed,queue:[...seen].slice(-300)}).catch(()=>null);
      if (!result?.ok) {
        if (!seed.session) break;
        seed.session=null; continue;
      }
      seed.session=result.session;
      collect(result.tracks);
    }
    if (seed.type==='track' && tracks.length<5) {
      const similar=await api.getSimilarTracks(seed.id).catch(()=>null);
      if (similar?.ok) collect(similar.value);
    }
    return tracks;
  }
  function nextWavePage(revision) {
    return state.waveSeed ? seedPage(state.waveSeed,true) : state.hooks.requestWaveBatch(true,revision);
  }
  async function startSeedWave(type, id, source) {
    if (!id) return;
    const token=++seedRequest, revision=state.waveRevision;
    const track=type==='track' ? source || [state.current,...state.likes,...state.queue,...state.history].find(t=>String(t?.id)===String(id)) : null;
    const seed={type,id:String(id),title:track?.title,artist:track?.artist,
      recording:track ? [track.artist,track.title].join('|').toLowerCase().trim() : ''};
    toast(type==='artist' ? 'Собираю волну по исполнителю…' : 'Собираю волну по треку…');
    const tracks=await seedPage(seed,false);
    if (token!==seedRequest || revision!==state.waveRevision) return;
    if (!tracks.length) {toast('Не удалось собрать волну',true);return;}
    state.waveSeed=seed;
    state.waveAutoLoadFailures=state.waveAutoLoadNextAt=0;
    state.waveRevision++;
    state.loadingHome = false;
    state.myWave = tracks.slice();
    state.waveVisible = Math.min(state.myWave.length, Math.max(5, state.waveVisible || 5));
    setQueue(tracks[0], state.myWave);
    if (state.view !== 'home') switchView('home'); else renderHome();
    await playTrack(tracks[0], state.myWave, {silent:true,force:true,keepOrder:true});
    toast(type === 'artist' ? 'Волна по исполнителю включена' : 'Волна по треку включена');
  }
  function nextTrackIndex(direction, reason) {
    const length = state.queue.length;
    if (!length) return -1;
    const repeat = state.settings.repeat || 'off';
    if (reason === 'ended' && repeat === 'one') return state.queueIndex;
    if (reason === 'ended' && repeat === 'off' && state.queueIndex >= length - 1) return -1;
    const step = direction >= 0 ? 1 : -1;
    let idx = (state.queueIndex + step + length) % length;
    // Защита от дубликата подряд: если в очереди случайно два одинаковых трека подряд,
    // перескакиваем дальше, чтобы одна и та же песня не играла дважды.
    if (reason === 'ended' && repeat !== 'one' && length > 1 && state.current) {
      let guard = 0;
      while (guard < length - 1 && state.queue[idx] && String(state.queue[idx].id) === String(state.current.id)) {
        const nextIdx = (idx + step + length) % length;
        if (repeat === 'off' && nextIdx <= idx) return -1;
        idx = nextIdx;
        guard += 1;
      }
    }
    if (state.settings.hideAiMusic) {
      for (let i=0;i<length && state.hooks.isAi(state.queue[idx]);i++) {
        const next = (idx + step + length) % length;
        if (next===state.queueIndex || (reason==='ended' && repeat==='off' && next<=idx)) return -1;
        idx=next;
      }
    }
    return idx;
  }

  async function playNext(direction, reason) {
    // At the end of a radio queue, wait for the pending page instead of
    // wrapping to the first song when the user skips several tracks quickly.
    if (state.waveQueue && direction>0 && state.queue.length && state.queueIndex===state.queue.length-1 &&
        state.settings.repeat!=='all' && !(reason==='ended' && state.settings.repeat==='one')) {
      const index=state.queueIndex, revision=state.waveRevision, current=state.current;
      if (!extendingWave) state.waveAutoLoadNextAt=0;
      await autoAppendWaveMoreIfNeeded();
      if (!state.waveQueue || revision!==state.waveRevision || current!==state.current || index!==state.queueIndex) return;
      if (index===state.queue.length-1) {
        if (reason==='ended') { setPlayingUi(false); notifyTrack(false); }
        toast('В этой волне пока нет новых треков.');
        return;
      }
    }
    if (reason === 'ended' && (state.pendingPlay || state.crossfading)) return;
    const index = nextTrackIndex(direction, reason);
    if (index < 0) {
      if (reason === 'ended') {
        setPlayingUi(false);
        notifyTrack(false);
      }
      return;
    }
    if (reason === 'ended' && state.settings.repeat === 'one') {
      audio.currentTime = 0;
      audio.play().catch(() => {});
      return;
    }
    state.queueIndex = index;
    syncCurrentRow(false);
    const track = state.queue[index];
    if (state.hooks.beforeNext) state.hooks.beforeNext(track, reason);
    playTrack(track, state.queue, { keepOrder: true, force: true, silent: reason === 'crossfade' || reason === 'together' });
  }

  function togglePlayPause() {
    if (state.hooks.resumeAudioContext) state.hooks.resumeAudioContext();
    if (!state.current) {
      if (state.myWave && state.myWave.length) playTrack(state.myWave[0], state.myWave);
      return;
    }
    if (audio.ended) audio.currentTime = 0;
    if (audio.paused) {
      audio.play().catch((error) => toast((error && error.message) || 'Не удалось воспроизвести трек', true));
      notifyTrack(true);
    } else {
      audio.pause();
      notifyTrack(false);
    }
    updateMobilePlayer();
  }

  function toggleShuffleMode() {
    const enabled = !state.settings.shuffle;
    if (enabled && state.queue.length > 1) {
      const current = state.current;
      const rest = state.queue.filter((track) => String(track.id) !== String(current && current.id));
      for (let i = rest.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const temp = rest[i]; rest[i] = rest[j]; rest[j] = temp;
      }
      state.queue = current ? [current].concat(rest) : rest;
      state.queueIndex = 0;
    } else if (!enabled) {
      const current = state.current;
      const original = state.queueSource.length ? state.queueSource.slice() : state.queue.slice();
      const index = original.findIndex((track) => String(track.id) === String(current && current.id));
      state.queue = original;
      state.queueIndex = index >= 0 ? index : 0;
    }
    state.settings.shuffle = enabled;
    updatePlaybackButtons();
    updateMobilePlayer();
    scheduleSettingsSave();
    preloadNextTrack().catch(() => {});
  }

  function cycleRepeatMode() {
    const modes = ['off', 'all', 'one'];
    const index = modes.indexOf(state.settings.repeat || 'off');
    state.settings.repeat = modes[(index + 1) % modes.length];
    updatePlaybackButtons();
    updateMobilePlayer();
    scheduleSettingsSave();
  }

  function startCrossfade() {
    if (state.crossfading || state.pendingPlay || !audio.duration || audio.paused) return;
    if (state.settings.repeat === 'one') return;
    const rate = audio.playbackRate || 1;
    const remaining = Math.max(0, audio.duration - audio.currentTime);
    const realRemaining = remaining / rate;
    const configured = Math.min(12, Math.max(0, Number(state.settings.crossfade) || 0));
    const maxAllowed = (audio.duration / rate) * 0.45;
    const duration = Math.min(configured, maxAllowed, realRemaining);
    if (duration <= 0.4) return;
    const index = nextTrackIndex(1, 'ended');
    if (index < 0) return;
    const incoming = state.queue[index];
    if (!incoming) return;
    // Кроссфейд «сам в себя» звучит как наложение двух копий — просто ждём ended.
    if (state.current && String(incoming.id) === String(state.current.id)) return;

    const request = playRequest;
    const outIndex = deck.active;
    const inIndex = 1 - deck.active;
    const standbyEl = audioEls[inIndex];
    const outgoingEl = audioEls[outIndex];
    state.crossfading = true;
    state.crossfadeOut = outIndex;

    const abortBeforeSwitch = () => {
      if (!state.crossfading) return;
      state.crossfading = false;
      state.crossfadeOut = null;
      resetStandbyDeck();
      setDeckLevel(outIndex, 1);
      setDeckLevel(inIndex, 0);
    };

    const beginFade = () => {
      if (!state.crossfading || request !== playRequest) { abortBeforeSwitch(); return; }
      const outRate = outgoingEl.playbackRate || 1;
      const remNow = Number.isFinite(outgoingEl.duration) ? Math.max(0.35, (outgoingEl.duration - outgoingEl.currentTime) / outRate) : duration;
      const fadeSec = (outgoingEl.ended || outgoingEl.paused) ? 0.35 : Math.min(duration, Math.max(0.45, remNow));

      // Переключаем активную деку сразу: входящий трек играет в своей деке без
      // перекладывания src и без перемотки — никакого стыка и повтора.
      newStatsPlay();
      deck.active = inIndex;
      state.queueIndex = index;
      state.current = incoming;
      beginStats();
      updatePlayer(incoming);
      syncCurrentRow(true);
      updateMobilePlayer();
      notifyTrack(true);
      savePlayback();

      fadeDecks(outIndex, inIndex, fadeSec);
      state.crossfadeTimer = setTimeout(() => {
        if (request !== playRequest) return;
        finishCrossfade();
      }, Math.round(fadeSec * 1000) + 120);
    };

    const startStandby = (source) => {
      if (!state.crossfading || request !== playRequest) { abortBeforeSwitch(); return; }
      if (standbyEl.src !== source) {
        standbyEl.src = source;
        standbyEl.preload = 'auto';
        standbyEl.load();
      }
      standbyEl.currentTime = 0;
      standbyEl.playbackRate = outgoingEl.playbackRate || 1;
      setDeckLevel(inIndex, 0);
      state.audioNextReadyId = String(incoming.id);
      standbyEl.play().then(beginFade).catch(abortBeforeSwitch);
    };

    const replacement = replacementUrl(incoming);
    if (state.audioNextReadyId === String(incoming.id) && standbyEl.src && !standbyEl.error &&
        (!replacement || replacement === standbyEl.src)) {
      startStandby(standbyEl.src);
      return;
    }

    resolveAudioSource(incoming).then(startStandby).catch(abortBeforeSwitch);
  }

  async function downloadTrack(track) {
    if (!track || !track.id) return;
    if (!state.authed && !state.guest) { toast('Сначала войдите в аккаунт или включите гостевой режим', true); return; }
    toast((state.guest && !state.authed ? 'Скачиваю превью «' : 'Скачиваю «') + track.title + '»…');
    const result = await api.download({
      trackId: track.id,
      title: track.title,
      artists: track.artists,
      album: track.album,
      year: track.year,
      trackNumber: track.trackNumber,
      cover: track.cover,
      quality: state.settings.quality || 'hq',
    });
    if (result.ok) {
      toast('Сохранено: ' + result.path);
      await refreshDownloads();
    } else {
      toast(result.error || 'Не удалось скачать трек', true);
    }
  }

  function scheduleLikesRefresh() {
    if (!state.authed) return;
    clearTimeout(state.likesRefreshTimer);
    state.likesRefreshTimer = setTimeout(() => { state.likesRefreshTimer = null; loadLikes(); }, 350);
  }

  function applyLocalLike(track, name, remove) {
    if (name !== 'likes' || !state.likes.length) return;
    const id = String(track.id);
    const index = state.likes.findIndex((item) => String(item.id) === id);
    if (remove && index >= 0) state.likes.splice(index, 1);
    else if (!remove && index < 0) state.likes.unshift(track);
  }

  // Обновляет сердечки у конкретного трека без перерисовки всей страницы.
  function refreshLikeButtons(track) {
    if (!track) return;
    const id = String(track.id);
    const active = isFavorite(track);
    $$('#view .track-row[data-track-id], #view .track-card[data-track-id]').forEach((row) => {
      if (String(row.dataset.trackId) !== id) return;
      const button = row.querySelector('[data-action="like"]');
      if (!button) return;
      button.classList.toggle('is-active', active);
      button.innerHTML = active ? icon('heartFill') : icon('heart');
    });
    const fsLike = $('#fs-like');
    if (fsLike) fsLike.classList.toggle('is-on', active);
  }

  function toggleFavorite(track, bucket) {
    if (!track) return;
    const id = String(track.id);
    const name = bucket === 'dislikes' ? 'dislikes' : 'likes';
    const key = id + ':' + name;
    const remove = state.favorites.has(key) || (name === 'likes' && state.favorites.has(id));
    state.favorites.delete(key);
    if (name === 'likes') state.favorites.delete(id);
    if (!remove) state.favorites.add(key);
    saveFavorites();
    applyLocalLike(track, name, remove);
    updatePlayer(state.current);
    const listView = ['likes', 'dislikes', 'library'].includes(state.view);
    if (listView) renderCurrentView();
    else refreshLikeButtons(track);
    scheduleLikesRefresh();
    if (state.authed && api.setLike) {
      api.setLike({ trackId: id, bucket: name, remove }).then((result) => {
        if (!result || !result.ok) {
          if (remove) state.favorites.add(id + ':' + name);
          else state.favorites.delete(id + ':' + name);
          saveFavorites();
          scheduleLikesRefresh();
          updatePlayer(state.current);
          if (listView) renderCurrentView();
          else refreshLikeButtons(track);
          toast((result && result.error) || 'Не удалось сохранить оценку', true);
        }
      }).catch(() => {});
    }
  }

  function toggleDislike(track) {
    if (!track) return;
    toggleFavorite(track, 'dislikes');
    if (state.settings.aiAutoDislike) playNext(1, 'dislike');
  }

  /* ------------------------------------------------------------------ */
  /* Renderers                                                           */
  /* ------------------------------------------------------------------ */

  function emptyState(opts) {
    return '<div class="empty-state">' +
      '<div class="empty-icon">' + (opts.icon || icon('search')) + '</div>' +
      '<h2 class="empty-title">' + escapeHtml(opts.title) + '</h2>' +
      '<p class="empty-text">' + escapeHtml(opts.text) + '</p>' +
      (opts.action ? '<button type="button" class="primary-button" data-action="' + escapeAttr(opts.action) + '">' + escapeHtml(opts.actionLabel || 'Продолжить') + '</button>' : '') +
      '</div>';
  }

  function artistLink(track) {
    const names = Array.isArray(track && track.artists) ? track.artists : [];
    const ids = Array.isArray(track && track.artistsIds) ? track.artistsIds : [];
    if (names.length > 1) {
      return names.map((name, index) => {
        const artistId = ids[index] || (index === 0 ? track.artistId : '');
        if (!artistId) return '<span class="artist-link is-plain">' + escapeHtml(name) + '</span>';
        return '<button type="button" class="artist-link" data-action="open-artist" data-id="' + escapeAttr(artistId) + '">' + escapeHtml(name) + '</button>';
      }).join('<span class="artist-sep">, </span>');
    }
    const id = track && (track.artistId || (ids && ids[0]));
    const name = track && track.artist;
    if (!id) return '<span class="row-artist">' + escapeHtml(name) + '</span>';
    return '<button type="button" class="artist-link" data-action="open-artist" data-id="' + escapeAttr(id) + '">' + escapeHtml(name) + '</button>';
  }

  function trackCard(track, listName) {
    const favorite = isFavorite(track);
    return '<article class="track-card" data-track-id="' + escapeAttr(track.id) + '">' +
      '<div class="track-cover" style="' + coverStyle(track.cover) + '">' +
      '<button type="button" class="track-card-play" data-action="play" data-track-id="' + escapeAttr(track.id) + '" data-list="' + escapeAttr(listName || 'wave') + '" aria-label="Играть">' + icon('play') + '</button>' +
      '</div>' +
      '<div class="track-card-title">' + escapeHtml(track.title) + state.hooks.csrBadge(track) + '</div>' +
      '<div class="track-card-artist">' + artistLink(track).replace('row-artist', 'track-card-artist-inner') + '</div>' +
      '<div class="row-actions" style="margin-top:4px">' +
      '<button type="button" class="icon-button' + (favorite ? ' is-active' : '') + '" data-action="like" data-track-id="' + escapeAttr(track.id) + '" data-list="' + escapeAttr(listName || 'wave') + '" aria-label="В любимое">' + (favorite ? icon('heartFill') : icon('heart')) + '</button>' +
      '<button type="button" class="icon-button" data-action="download" data-track-id="' + escapeAttr(track.id) + '" data-list="' + escapeAttr(listName || 'wave') + '" aria-label="Скачать">' + icon('download') + '</button>' +
      '</div></article>';
  }

  function trackRow(track, index, listName) {
    const favorite = isFavorite(track);
    const current = Boolean(state.current && String(state.current.id) === String(track.id));
    const playing = current && !audio.paused;
    const waveRow = listName === 'wave' || listName === 'home';
    return '<div class="track-row' +
      (current ? ' is-current' : '') + (playing ? ' is-playing' : '') +
      (waveRow ? ' is-wave-row' : '') +
      '" data-track-id="' + escapeAttr(track.id) + '">' +
      '<button type="button" class="row-play" data-action="play" data-track-id="' + escapeAttr(track.id) + '" data-list="' + escapeAttr(listName) + '" aria-label="Играть">' + (playing ? icon('pause') : icon('play')) + '</button>' +
      '<div style="display:flex;align-items:center;gap:10px;min-width:0">' +
      '<div class="row-cover" style="' + coverStyle(track.cover) + '"></div>' +
      '<div class="row-copy"><div class="row-title' + (current ? ' is-current' : '') + '">' + escapeHtml(track.title) + state.hooks.csrBadge(track) + '</div><div class="row-artist">' + artistLink(track) + '</div></div>' +
      '</div>' +
      '<div class="row-album">' + escapeHtml(track.album || '—') + '</div>' +
      '<div class="row-time">' + formatTime(track.duration) + '</div>' +
      '<div class="row-actions">' +
      (listName === 'likes' ? '<button type="button" class="icon-button" data-action="wave-track" data-track-id="' + escapeAttr(track.id) + '" data-list="likes" aria-label="Моя волна по треку" title="Моя волна">' + icon('together') + '</button>' : '') +
      (waveRow ? '' :
        '<button type="button" class="icon-button' + (favorite ? ' is-active' : '') + '" data-action="like" data-track-id="' + escapeAttr(track.id) + '" data-list="' + escapeAttr(listName || 'wave') + '" aria-label="В любимое">' + (favorite ? icon('heartFill') : icon('heart')) + '</button>' +
        '<button type="button" class="icon-button" data-action="download" data-track-id="' + escapeAttr(track.id) + '" data-list="' + escapeAttr(listName || 'wave') + '" aria-label="Скачать">' + icon('download') + '</button>') +
      (listName === 'queue' ?
        '<button type="button" class="icon-button" data-action="queue-remove" data-track-id="' + escapeAttr(track.id) + '" aria-label="Убрать из очереди" title="Убрать из очереди">' + icon('close') + '</button>' : '') +
      '</div>' +
      '</div>';
  }

  function listForName(name) {
    if (name === 'mix') return state.openMix?.tracks || [];
    if (name === 'similar') return state.similarTracks || [];
    if (name === 'search') return state.searchResults;
    if (name === 'likes') return state.view === 'likes' ? filteredLikes() : state.likes;
    if (name === 'wave' || name === 'home') return state.myWave;
    if (name === 'catalog' || name === 'playlist' || name === 'album' || name === 'artist' || name === 'recommend') return state.catalogTracks || [];
    if (name === 'dislikes') return state.dislikes || [];
    if (name === 'queue') return state.queue;
    if (name === 'history') return state.history || [];
    return state.myWave;
  }

  function trackSourceLabel() {
    const current = state.current;
    if (!current) return '';
    const id = String(current.id);
    if (state.myWave.some((track) => String(track.id) === id)) return 'из вашей волны';
    if (state.likes.some((track) => String(track.id) === id)) return 'из любимого';
    if (state.searchResults.some((track) => String(track.id) === id)) return 'из поиска';
    if (state.downloads.some((file) => id.indexOf(String(file.id || '')) >= 0)) return 'скачанный трек';
    return 'из вашей волны';
  }

function findTrack(id, listName) {
    const list = listName ? listForName(listName) : [].concat(
      state.myWave, state.likes, state.searchResults, state.queue,
      state.catalogTracks || [], state.dislikes || []
    );
    return list.find((track) => String(track.id) === String(id)) || null;
  }

  function renderHome() {
    state.hooks.desktopHome();
  }

  // Окно очереди: один трек до текущего, сам текущий и до 8 следующих.
  function homeQueueWindow() {
    const queue = Array.isArray(state.queue) ? state.queue : [];
    if (!queue.length) return { rows: [], next: 0 };
    const currentId = state.current && String(state.current.id);
    let index = queue.findIndex((track) => String(track.id) === currentId);
    if (index < 0) index = 0;
    const from = Math.max(0, index - 1);
    const to = Math.min(queue.length, index + 9);
    const next = Math.max(0, Math.min(8, queue.length - index - 1));
    return { rows: queue.slice(from, to), next };
  }

  function homeListLabel() {
    return 'Очередь';
  }

  function homeListRows() {
    const { rows } = homeQueueWindow();
    return rows.length
      ? rows.map((track, index) => trackRow(track, index, 'queue')).join('')
      : '<p class="home-queue-empty">' + (state.queue.length ? 'Это последний трек в очереди.' : 'Очередь пуста — включите трек или волну.') + '</p>';
  }

  // Обновляет очередь на главной без перерисовки плеера.
  function updateHomeList() {
    const area = $('#home-list-area');
    if (!area) return;
    area.hidden = !state.homeQueueMode;
    const list = $('#home-track-list');
    if (!list) return;
    const label = $('#home-list-label');
    if (label) label.textContent = homeListLabel();
    list.innerHTML = homeListRows();
    const queueButton = $('#mobile-queue');
    if (queueButton) queueButton.classList.toggle('is-active', Boolean(state.homeQueueMode));
    view.classList.toggle('is-scroll-locked', !state.homeQueueMode);
    // Без forcePlaying: иконка play/pause у текущей строки должна
    // соответствовать реальному состоянию воспроизведения.
    syncCurrentRow();
  }

  function renderPlayerBlock(firstTrack) {
    const current = state.current || firstTrack || null;
    if (!current) return '';
    const isPlaying = !audio.paused;
    const favourite = isFavorite(current);
    const disliked = isDisliked(current);
    const shuffleOn = !!state.settings.shuffle;
    const repeatMode = state.settings.repeat || 'off';
    const coverStyleText = coverStyle(current.cover);
    const volume = Math.round(Math.min(100, Math.max(0, Number(state.settings.volume == null ? 82 : state.settings.volume))));
    // При перерисовке главной ползунок должен показывать реальную позицию,
    // а не начинать с нуля (особенно если трек на паузе).
    const position = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const liveDuration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (Number(current.duration) || 0) / 1000;
    const progressValue = liveDuration > 0 ? Math.round(Math.min(1, Math.max(0, position / liveDuration)) * 1000) : 0;
    return '<div class="mobile-player-shell" id="home-player">' +
      '<div class="mobile-player fs-stage home-stage">' +
      '<div class="fs-cover" id="mobile-cover" data-cover-track="' + escapeAttr(current.id) + '" style="' + coverStyleText + '"></div>' +
      '<div class="fs-trackinfo">' +
      '<div class="fs-eyebrow">' + escapeHtml(trackSourceLabel() ? 'Играет ' + trackSourceLabel() : 'Сейчас играет') + '</div>' +
      '<div class="fs-title" id="mobile-title">' + escapeHtml(current.title) + state.hooks.csrBadge(current) + '</div>' +
      '<div class="fs-artist" id="mobile-artist">' + (current.artistId ? '<button type="button" class="artist-link" data-action="open-artist" data-id="' + escapeAttr(current.artistId) + '">' + escapeHtml(current.artist) + '</button>' : escapeHtml(current.artist)) + '</div>' +
      '</div>' +
      '<div class="fs-progress-row">' +
      '<span id="mobile-time-current">' + formatTime(position * 1000) + '</span>' +
      '<input id="mobile-progress" type="range" min="0" max="1000" value="' + progressValue + '" aria-label="Позиция трека">' +
      '<span id="mobile-time-total">' + formatTime(liveDuration * 1000) + '</span>' +
      '</div>' +
      '<div class="fs-volume">' +
      volumeIcon(volume) +
      '<input id="mobile-volume" type="range" min="0" max="100" value="' + volume + '" aria-label="Громкость">' +
      '<span class="volume-value" id="mobile-volume-value">' + volume + '%</span>' +
      '</div>' +
      '<div class="fs-controls">' +
      '<button type="button"' + (shuffleOn ? ' class="is-active"' : '') + ' id="mobile-shuffle" aria-label="Перемешать" title="Перемешать">' + icon('shuffle') + '</button>' +
      '<button type="button" class="home-icon-action' + (disliked ? ' is-active' : '') + '" id="mobile-dislike" aria-label="Не нравится" title="Не нравится">' + icon('dislike') + '</button>' +
      '<button type="button" id="mobile-prev" aria-label="Предыдущий">' + icon('prev') + '</button>' +
      '<button type="button" class="fs-play" id="mobile-play" aria-label="Играть">' + (isPlaying ? icon('pause') : icon('play')) + '</button>' +
      '<button type="button" id="mobile-next" aria-label="Следующий">' + icon('next') + '</button>' +
      '<button type="button" class="home-icon-action' + (favourite ? ' is-active' : '') + '" id="mobile-like" aria-label="В любимое" title="В любимое">' + (favourite ? icon('heartFill') : icon('heart')) + '</button>' +
      '<button type="button"' + (repeatMode !== 'off' ? ' class="is-active"' : '') + ' id="mobile-repeat" aria-label="Повтор" title="Повтор">' + icon(repeatMode === 'one' ? 'repeatOne' : 'repeat') + '</button>' +
      '</div>' +
      '<div class="fs-actions">' +
      '<button type="button" class="fs-text-button' + (state.homeQueueMode ? ' is-active' : '') + '" id="mobile-queue" aria-label="Очередь" title="Очередь">' + icon('queue') + '<span>Очередь</span></button>' +
      '</div>' +
      '</div>' +
      '</div>';
  }

  function greetingForNow() {
    const hour = new Date().getHours();
    if (hour < 6) return 'Тихое время';
    if (hour < 12) return 'Доброе утро';
    if (hour < 18) return 'Хороший день';
    return 'Вечерняя волна';
  }

  function moodCard(emoji, title, subtitle, color, query) {
    return '<button type="button" class="mood-card" data-action="mood" data-query="' + escapeAttr(query) + '" style="--mood-color:' + escapeAttr(color) + '">' +
      '<span class="mood-emoji">' + emoji + '</span>' +
      '<span class="mood-title">' + escapeHtml(title) + '</span>' +
      '<span class="mood-sub">' + escapeHtml(subtitle) + '</span></button>';
  }

  function renderSearch() {
    state.hooks.searchPage();
  }

  function trackTotalDuration(tracks) {
    const minutes = Math.round(tracks.reduce((sum, track) => sum + (Number(track.duration) || 0), 0) / 60000);
    if (!minutes) return '';
    const hours = Math.floor(minutes / 60);
    return hours ? hours + ' ч ' + (minutes % 60) + ' мин' : minutes + ' мин';
  }

  function filteredLikes() {
    const terms = state.likesFilter.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const ordered = state.hooks.sortLikes(state.likes);
    if (!terms.length) return ordered;
    return ordered.filter(track => {
      const text = [track.title, track.artist, track.album].join(' ').toLocaleLowerCase();
      return terms.every(term => text.includes(term));
    });
  }

  function trackTableHeading() {
    return '<div class="track-columns" aria-hidden="true"><span></span><span>Трек</span>' +
      '<span class="row-album">Альбом</span><span class="row-time" title="Длительность">Время</span><span></span></div>';
  }

  function likedResults(tracks) {
    if (!tracks.length) return '<p class="collection-caption">По этому запросу ничего не найдено.</p>';
    const visible = tracks.slice(0, state.likesVisible);
    const remaining = tracks.length - visible.length;
    return '<div class="track-list detailed-tracks has-wave-actions">' + trackTableHeading() +
      visible.map((track, index) => trackRow(track, index, 'likes')).join('') + '</div>' +
      (remaining > 0 ? '<div class="list-more"><button type="button" class="small-button" data-action="show-more-likes">Показать ещё ' +
        Math.min(100, remaining) + ' из ' + remaining + '</button></div>' : '');
  }

  function updateLikedResults() {
    const results = $('#liked-results');
    if (!results) return;
    const tracks = filteredLikes();
    results.innerHTML = likedResults(tracks);
    const counter = $('#liked-match-count');
    counter.textContent = state.likesFilter.trim() ? 'Найдено ' + tracks.length + ' из ' + state.likes.length : '';
    $('#play-liked').disabled = !tracks.length;
    if (state.hooks.afterRender) state.hooks.afterRender('likes', results);
    applyTranslations(results);
    syncCurrentRow();
  }

  function renderLikes() {
    if (!state.authed && !state.guest) {
      view.innerHTML = '<div class="section-head"><div><h1 class="page-title">Любимое</h1></div></div>' +
        emptyState({ icon: icon('heart'), title: 'Введите код', text: 'После входа здесь появятся треки, которые вам нравятся в Яндексе.', action: 'login', actionLabel: 'Код' });
      return;
    }
    if (state.loadingLikes) {
      view.innerHTML = '<div class="section-head"><div><h1 class="page-title">Любимое</h1><p class="page-subtitle" role="status">Загружаю треки…</p></div></div>';
      return;
    }
    if (!state.likes.length) {
      view.innerHTML = '<div class="section-head"><div><h1 class="page-title">Любимое</h1></div></div>' +
        emptyState({ icon: icon('heart'), title: 'Пока пусто', text: 'Ставьте сердечки на треках, чтобы добавить их в этот список.', action: 'home', actionLabel: 'На главную' });
      return;
    }
    const tracks = filteredLikes();
    const duration = trackTotalDuration(state.likes);
    const count = state.likes.length.toLocaleString('ru-RU');
    view.innerHTML = '<section class="likes-page">' +
      '<header class="music-page-heading"><span class="music-heading-icon" aria-hidden="true">' + icon('heartFill') + '</span><div class="music-label">' +
      '<h1 class="page-title music-page-title">Любимое</h1><p class="collection-caption">' + state.hooks.countTracks(count) +
      (duration ? ' · ' + duration : '') + (state.guest ? ' · этот сеанс' : '') + '<span id="csr-count"></span></p></div></header>' +
      '<div class="music-page-tools"><button id="play-liked" type="button" class="small-button primary-button" data-action="play-liked"' +
      (tracks.length ? '' : ' disabled') + '>' + icon('play') + '<span>Слушать</span></button>' +
      '<label class="liked-filter">' + icon('search') + '<input id="liked-filter" type="search" autocomplete="off" aria-label="Поиск в любимом" ' +
      'placeholder="Трек, артист или альбом" value="' + escapeAttr(state.likesFilter) + '"></label>' +
      state.hooks.sortButton(true) + '<span id="liked-match-count" class="collection-caption" aria-live="polite">' +
      (state.likesFilter.trim() ? 'Найдено ' + tracks.length + ' из ' + state.likes.length : '') + '</span></div>' +
      '<div id="liked-results">' + likedResults(tracks) + '</div></section>';
    reportMatches();
  }

  function renderDownloads() {
    view.innerHTML = '<div class="section-head"><div><div class="eyebrow">Офлайн</div><h1 class="page-title">Скачано</h1><p class="page-subtitle">' + escapeHtml(state.downloadsFolder || 'Папка загрузок') + '</p></div>' +
      '<div class="action-row" style="margin-top:0"><button type="button" class="small-button" data-action="open-folder">' + icon('folder') + ' Открыть папку</button></div></div>' +
      (state.downloads.length ? '<div class="track-list">' + state.downloads.map((file) => downloadRow(file)).join('') + '</div>' :
        emptyState({ icon: icon('download'), title: 'Здесь пока пусто', text: 'Скачанные треки будут доступны без интернета. Нажмите на кнопку загрузки у любого трека.', action: 'home', actionLabel: 'Найти музыку' }));
  }

  function downloadRow(file) {
    return '<div class="track-row" data-local-path="' + escapeAttr(file.path) + '">' +
      '<button type="button" class="row-play" data-action="play-local" data-local-path="' + escapeAttr(file.path) + '" aria-label="Играть">' + icon('play') + '</button>' +
      '<div style="display:flex;align-items:center;gap:10px;min-width:0">' +
      '<div class="row-cover" style="background:rgba(var(--accent-rgb),.28)"></div>' +
      '<div class="row-copy"><div class="row-title">' + escapeHtml(file.name.replace(/\.[^.]+$/, '')) + '</div><div class="row-artist">Локальный файл · ' + escapeHtml(formatBytes(file.size)) + '</div></div></div>' +
      '<div class="row-album">' + new Date(file.mtimeMs || file.mtime || 0).toLocaleDateString('ru-RU') + '</div>' +
      '<div class="row-time"></div>' +
      '<div class="row-actions"><button type="button" class="icon-button" data-action="show-item" data-local-path="' + escapeAttr(file.path) + '" aria-label="Показать в папке">' + icon('folder') + '</button></div></div>';
  }

  function renderSettings() {
    const s = state.settings;
    const user = state.user;
    const wallpaperStyle = state.wallpaperDataUrl
      ? 'background-image:url(&quot;' + escapeAttr(state.wallpaperDataUrl) + '&quot;)'
      : 'background-color:rgba(var(--accent-rgb),.18)';
    const panel = (category, title, body, wide) =>
      '<section class="panel' + (wide ? ' panel-wide' : '') + '" data-category="' + category + '">' +
      '<h2 class="panel-title">' + title + '</h2>' + body + '</section>';
    const textSlider = (name, key, min, max, value, suffix, hint = '') =>
      '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name + '</div>' +
      (hint ? '<div class="setting-hint">' + escapeHtml(hint) + '</div>' : '') + '</div>' +
      '<div class="setting-control"><input class="slider" type="range" min="' + min + '" max="' + max + '" value="' + escapeAttr(value) + '" data-setting="' + key + '">' +
      '<span class="setting-value" data-value-for="' + key + '">' + escapeHtml(value) + suffix + '</span></div></div>';
    const selectRow = (name, key, options, hint) =>
      '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name + '</div>' +
      (hint ? '<div class="setting-hint">' + hint + '</div>' : '') + '</div>' +
      '<select class="select" data-setting="' + key + '">' + options + '</select></div>';
    const toggleRow = (name, key, hint) =>
      '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name + '</div>' +
      (hint ? '<div class="setting-hint">' + hint + '</div>' : '') + '</div>' +
      '<input type="checkbox" class="switch" data-setting="' + key + '"' + (s[key] !== false ? ' checked' : '') + '></div>';

    view.innerHTML = '<div class="section-head"><div><div class="eyebrow">Настройки</div><h1 class="page-title">Сделай по-своему</h1><p class="page-subtitle">Стекло, обои и звук — всё в одном месте.</p></div></div>' +
      '<div class="settings-layout"><div class="settings-content"><div class="settings-grid">' +

      panel('appearance', 'Обои и стекло', '<p class="panel-text">Своя картинка, GIF или живые видео-обои (.mp4 / .webm) за панелями и плотность стекла.</p>' +
        '<div class="wallpaper-preview" id="wallpaper-preview" style="' + (state.wallpaperIsVideo ? 'background-color:rgba(var(--accent-rgb),.18)' : wallpaperStyle) + '"><span>' + (s.wallpaperPath ? (state.wallpaperIsVideo ? 'Видео: ' : '') + escapeHtml(s.wallpaperPath.split(/[\\/]/).pop()) : 'Стандартный фон') + '</span></div>' +
        '<div class="action-row"><button type="button" class="small-button" data-action="pick-wallpaper">Выбрать</button><button type="button" class="small-button danger" ' + (state.wallpaperDataUrl ? '' : 'hidden ') + 'data-action="clear-wallpaper">Убрать</button></div>' +
        '<div class="wallpaper-options"' + (state.wallpaperDataUrl ? '' : ' inert') + '><div>' +
        textSlider('Прозрачность интерфейса', 'glassOpacity', 0, 100, Math.round((1 - Math.min(1, Math.max(0, s.glassOpacity == null || !Number.isFinite(Number(s.glassOpacity)) ? 0.9 : Number(s.glassOpacity)))) * 100), '%') +
        textSlider('Размытие обоев', 'wallpaperBlur', 0, 48, Number(s.wallpaperBlur) || 0, 'px', 'Для изображения и видео на фоне') +
        textSlider('Размытие интерфейса', 'sidebarBlur', 0, 48, Number(s.sidebarBlur ?? 24), 'px', 'Плеер, боковое меню и панели') +
        textSlider('Насыщенность обоев', 'wallpaperSaturate', WALLPAPER_SATURATION.min, WALLPAPER_SATURATION.max,
          wallpaperSaturation(s.wallpaperSaturate), '%', '100% — исходные цвета обоев') + '</div></div>') +

      panel('text', 'Текст приложения', '<p class="panel-text">Шрифт, размер и интервалы надписей.</p>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Шрифт</div></div>' +
        '<input class="text-input text-font-input" data-setting="textFontFamily" value="' + escapeAttr(s.textFontFamily || '') + '" placeholder="По умолчанию"></div>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Свой файл шрифта</div>' +
        '<div class="setting-hint">' + (s.fontFileName ? escapeHtml(s.fontFileName) : 'TTF, OTF, WOFF, WOFF2 — применяется ко всему интерфейсу') + '</div></div>' +
        '<div class="action-row" style="margin-top:0"><button type="button" class="small-button" data-action="pick-font">Выбрать файл</button>' +
        '<button type="button" class="small-button danger" data-action="clear-font">Сбросить</button></div></div>' +
        textSlider('Размер', 'textFontSize', 80, 135, Math.min(135, Math.max(80, Number(s.textFontSize) || 100)), '%') +
        textSlider('Жирность', 'textWeight', 300, 900, Number(s.textWeight) || 600, '') +
        textSlider('Межбуквенный интервал', 'textLetterSpacing', -2, 8, Number(s.textLetterSpacing) || 0, 'px') +
        textSlider('Интервал строк', 'textLineHeight', 80, 180, Number(s.textLineHeight) || 100, '%') +
        '<div class="action-row"><button type="button" class="small-button" data-extra-action="text-reset">Сбросить текст</button></div>') +

      panel('text', 'Свой текст интерфейса', '<p class="panel-text">Загрузите файл со строками: <code>Моя волна=Мой поток</code> или JSON-объект. Каждая надпись в приложении заменится.</p>' +
        '<div class="language-file-name">' + (s.languageName ? escapeHtml(s.languageName) : 'Файл не загружен') + '</div>' +
        '<div class="action-row"><button type="button" class="small-button" data-extra-action="language-pick">Выбрать файл</button>' +
        '<button type="button" class="small-button danger" data-extra-action="language-clear">Вернуть русский</button></div>', true) +

      panel('library', 'Загрузки и локальная музыка', '<p class="panel-text">Куда сохранять треки и откуда автоматически подставлять полные локальные версии (MP3, FLAC, M4A, WAV, OGG), если у аккаунта нет подписки.</p>' +
        '<div class="setting-row" style="align-items:flex-start"><div class="setting-copy"><div class="setting-name">Папка загрузок</div><div class="setting-hint" style="word-break:break-all">' + escapeHtml(s.downloadFolder || state.downloadsFolder || 'meoWWave в Загрузках') + '</div></div><div class="action-row" style="margin-top:0"><button type="button" class="small-button" data-action="pick-folder">Изменить</button><button type="button" class="small-button" data-action="open-folder">Открыть</button></div></div>' +
        '<div class="setting-row" style="align-items:flex-start"><div class="setting-copy"><div class="setting-name">Локальные папки с музыкой</div><div class="setting-hint">' +
        (Array.isArray(s.localMusicFolders) && s.localMusicFolders.length
          ? s.localMusicFolders.map((dir, i) => '<div style="display:flex;align-items:center;gap:8px;margin-top:4px"><span style="word-break:break-all">' + escapeHtml(dir) + '</span><button type="button" class="mini-button" data-action="remove-music-folder" data-index="' + i + '" aria-label="Убрать">' + icon('close') + '</button></div>').join('')
          : 'Папки не добавлены — сканируется папка загрузок') +
        '</div></div><div class="action-row" style="margin-top:0"><button type="button" class="small-button" data-action="add-music-folder">Добавить папку</button></div></div>') +

      panel('system', 'Контакты и сотрудничество', '<p class="panel-text">Предложения, сотрудничество, идеи и любой фидбек — пишите на почту или в GitHub.</p>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Почта для сотрудничества</div>' +
        '<div class="setting-hint">Предложения, сотрудничество и всё такое</div></div>' +
        '<button type="button" class="small-button" data-extra-action="open-url" data-url="mailto:weeexzzz123@gmail.com">weeexzzz123@gmail.com</button></div>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">GitHub</div>' +
        '<div class="setting-hint">Релизы, исходники и страница проекта</div></div>' +
        '<button type="button" class="small-button" data-extra-action="open-url" data-url="https://github.com/Weeexzzz/meoWWave">Открыть GitHub</button></div>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Релизы</div>' +
        '<div class="setting-hint">Свежие версии и история изменений</div></div>' +
        '<button type="button" class="small-button" data-extra-action="open-url" data-url="https://github.com/Weeexzzz/meoWWave/releases">Смотреть релизы</button></div>', true) +

      panel('system', 'Горячие клавиши', '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Сочетания для плеера и навигации</div>' +
        '<div class="setting-hint" id="hotkey-summary">' + state.hooks.hotkeySummary() + '</div></div>' +
        '<button type="button" class="small-button" data-keys-open>Настроить клавиши</button></div>',true) +

      panel('system', 'О приложении', '<p class="panel-text">meoWWave — отдельный десктопный музыкальный плеер для Windows.</p>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Версия</div><div class="setting-hint">Текущая сборка</div></div><span class="setting-value">' + escapeHtml(state.version || '1.8.0') + '</span></div>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Лицензия</div><div class="setting-hint">Открытый исходный код</div></div><span class="setting-value">MIT</span></div>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Обновления</div><div class="setting-hint">Проверить GitHub Release</div></div><div class="action-row" style="margin-top:0"><button type="button" class="small-button" data-extra-action="check-updates">Проверить</button></div></div>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Мастер настройки</div><div class="setting-hint">Открыть окно первоначальной настройки</div></div><div class="action-row" style="margin-top:0"><button type="button" class="small-button" data-extra-action="open-onboarding">Открыть</button></div></div>' +
        '<div id="update-status" class="update-status"></div>', true) +
      (state.hooks.settingsExtra ? state.hooks.settingsExtra() : '') + '</div></div>' +
      '<aside class="settings-index">' + SETTINGS_CATEGORIES.map(([key, label]) =>
        '<button type="button" class="settings-index-button' + (state.settings.settingsCategory === key ? ' is-active' : '') +
        '" data-extra-action="settings-jump" data-category="' + key + '">' + label + '</button>').join('') +
      '<button type="button" class="settings-index-button keys-jump" data-keys-open>Горячие клавиши</button></aside></div>';
    applySettingsCategory();
    paintRanges(view);
    state.settingsSpyCategory = '';
    queueSettingsSpy(true);
  }

  function measureSettingsSpy() {
    const headings = $$('.settings-group-title[data-settings-group]', view);
    const scale = view.getBoundingClientRect().height / view.offsetHeight || 1;
    const viewTop = view.getBoundingClientRect().top;
    state.settingsSpyOffsets = headings.map((heading) => ({
      key: heading.dataset.settingsGroup,
      top: (heading.getBoundingClientRect().top - viewTop)/scale + view.scrollTop,
    }));
  }

  function updateSettingsIndexFromScroll() {
    if (state.view !== 'settings') return;
    const buttons = $$('.settings-index-button[data-category]', view);
    const offsets = state.settingsSpyOffsets;
    if (!buttons.length || !offsets || !offsets.length) return;
    const line = view.scrollTop + 96;
    let active = offsets[0].key;
    offsets.forEach((item) => {
      if (item.top <= line) active = item.key;
    });
    if (state.settingsSpyCategory === active) return;
    state.settingsSpyCategory = active;
    buttons.forEach((button) => button.classList.toggle('is-active', button.dataset.category === active));
  }

  function queueSettingsSpy(remeasure) {
    if (remeasure) state.settingsSpyOffsets = null;
    if (state.settingsSpyFrame) return;
    state.settingsSpyFrame = requestAnimationFrame(() => {
      state.settingsSpyFrame = 0;
      if (!state.settingsSpyOffsets) measureSettingsSpy();
      updateSettingsIndexFromScroll();
    });
  }

  function applySettingsCategory() {
    const grid = $('.settings-grid', view);
    if (!grid) return;
    const labels = SETTINGS_CATEGORIES.concat([['other', 'Прочее']]);
    const panels = $$('.panel[data-category]', grid);
    panels.forEach((panel) => {
      panel.hidden = false;
      if (panel.parentNode === grid) grid.removeChild(panel);
    });
    const appendGroup = (key, label, group) => {
      if (!group.length) return;
      const heading = document.createElement('div');
      heading.className = 'settings-group-title';
      heading.id = 'settings-' + key;
      heading.dataset.settingsGroup = key;
      heading.textContent = label;
      grid.appendChild(heading);
      group.forEach((panel) => grid.appendChild(panel));
    };
    labels.forEach(([key, label]) => appendGroup(key, label, panels.filter((panel) => panel.dataset.category === key)));
    const known = new Set(labels.map(([key]) => key));
    const rest = panels.filter((panel) => !known.has(panel.dataset.category));
    appendGroup('other', 'Прочее', rest);
  }

  function settingSlider(name, key, min, max, value, suffix) {
    const hint = key === 'glassOpacity'
      ? '0% — плотнее, 100% — прозрачнее'
      : suffix === '%' ? 'Насыщенность подложки' : 'Сила размытия фона';
    return '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + escapeHtml(name) + '</div><div class="setting-hint">' + escapeHtml(hint) + '</div></div>' +
      '<div class="setting-control"><input class="slider" type="range" min="' + min + '" max="' + max + '" value="' + escapeAttr(value) + '" data-setting="' + key + '"><span class="setting-value" data-value-for="' + key + '">' + escapeHtml(value) + suffix + '</span></div></div>';
  }

  function renderCurrentView() {
    if (state.hooks.renderView && state.hooks.renderView(state.view)) {
      if (state.hooks.afterRender) state.hooks.afterRender(state.view, view);
      applyTranslations(view);
      paintRanges(view);
      syncCurrentRow();
      return;
    }
    if (state.view === 'home') renderHome();
    else if (state.view === 'search') renderSearch();
    else if (state.view === 'likes') renderLikes();
    else if (state.view === 'downloads') renderDownloads();
    else if (state.view === 'settings') renderSettings();
    if (state.hooks.afterRender) state.hooks.afterRender(state.view, view);
    applyTranslations(view);
    paintRanges(view);
    syncCurrentRow();
  }

  /* ------------------------------------------------------------------ */
  /* Data loading                                                        */
  /* ------------------------------------------------------------------ */

  async function loadHome() {
    if (!state.authed && !state.guest) return;
    if (state.loadingHome) return;
    const revision = ++state.waveRevision;
    state.loadingHome = true;
    state.waveVisible = 100;
    state.waveAutoLoadNextAt = 0;
    state.waveAutoLoadFailures = 0;
    // Не перерисовываем страницу целиком перед загрузкой: обновляем только
    // подпись, чтобы не было заметного мигания.
    if (state.view === 'home') {
      const subtitle = view.querySelector('.wave-page .page-subtitle');
      if (subtitle) subtitle.textContent = 'Подбираю треки…';
    }
    try {
      const tracks=await state.hooks.requestWaveBatch(false,revision);
      if (revision !== state.waveRevision) return;
      state.waveSeed=null;
      state.myWave=tracks;
    } catch (_) {}
    if (revision !== state.waveRevision) return;
    state.loadingHome = false;
    state.desktopLoaded = true;
    if (state.view !== 'home') return;
    if ($('#home-player') && state.current) updateHomeList();
    else renderHome();
  }

  async function loadMoreWave() {
    if ((!state.authed && !state.guest) || state.loadingHome || state.waveAutoLoadInFlight || state.waveMoreLoading) return;
    const revision = state.waveRevision;
    state.waveMoreLoading = true;
    try {
      const tracks=await nextWavePage(revision);
      if (revision !== state.waveRevision) return;
      if (tracks.length) {
        const known = new Set(state.myWave.map((track) => String(track.id)));
        const knownQueue = new Set(state.queue.map((track) => String(track.id)));
        const currentId = String(state.current && state.current.id || '');
        const isWaveQueue = state.waveQueue;
        let added = 0;
        for (const track of tracks) {
          const id = String(track && track.id);
          if (!id || known.has(id)) continue;
          known.add(id);
          state.myWave.push(track);
          if (isWaveQueue && !knownQueue.has(id)) {
            knownQueue.add(id);
            state.queue.push(track);
            state.queueSource.push(track);
          }
          added += 1;
        }
        if (added) {
          toast('Волна продолжена: +' + added + ' треков');
          if (isWaveQueue) preloadNextTrack().catch(() => {});
        } else {
          toast('Новые треки не найдены — попробуйте ещё раз');
        }
      } else toast('Новые треки не найдены — попробуйте ещё раз');
    } catch (error) {
      toast(error.message || 'Не удалось продолжить волну', true);
    } finally {
      state.waveMoreLoading = false;
      if (state.view === 'home' && $('#home-track-list')) updateHomeList();
      else renderCurrentView();
    }
  }

  // Заранее догружаем волну, пока в очереди осталось около десятка треков,
  // чтобы она не обрывалась. Текущее воспроизведение не трогаем.
  let extendingWave;
  function autoAppendWaveMoreIfNeeded() {
    if (extendingWave) return extendingWave;
    extendingWave=extendWave().finally(()=>{extendingWave=null;});
    return extendingWave;
  }
  async function extendWave() {
    if (state.loadingHome) return;
    if ((!state.authed && !state.guest) || state.waveAutoLoadInFlight || state.waveMoreLoading) return;
    if (Date.now() < state.waveAutoLoadNextAt) return;
    const currentId = String(state.current && state.current.id || '');
    if (!state.waveQueue) return;
    const revision = state.waveRevision;
    const length = state.queue.length;
    // Догружаем заранее, а не только на предпоследнем треке.
    if (length >= 2 && state.queueIndex < length - 8) return;
    state.waveAutoLoadInFlight = true;
    const fail = () => {
      state.waveAutoLoadFailures += 1;
      state.waveAutoLoadNextAt = Date.now() + Math.min(60000, 3000 * Math.pow(2, Math.min(state.waveAutoLoadFailures, 4)));
    };
    try {
      const tracks=await nextWavePage(revision);
      if (!state.waveQueue || revision !== state.waveRevision) return;
      if (!tracks.length) { fail(); return; }
      const knownWave = new Set(state.myWave.map((track) => String(track.id)));
      const knownQueue = new Set(state.queue.map((track) => String(track.id)));
      const added = [];
      for (const track of tracks) {
        const id = String(track && track.id);
        if (!id || knownWave.has(id)) continue;
        knownWave.add(id);
        added.push(track);
        if (!knownQueue.has(id)) {
          knownQueue.add(id);
          state.queue.push(track);
          state.queueSource.push(track);
        }
      }
      if (!added.length) { fail(); return; }
      state.myWave.push(...added);
      state.hooks.refreshDrawer();
      state.waveAutoLoadFailures = 0;
      state.waveAutoLoadNextAt = Date.now() + 2000;
      if (state.view === 'queue') renderCurrentView();
      preloadNextTrack().catch(() => {});
    } catch (_) { fail(); }
    finally { state.waveAutoLoadInFlight = false; }
  }

  async function loadLikes() {
    if (!state.authed && !state.guest) return;
    state.loadingLikes = true;
    state.likesVisible = 100;
    // Перерисовываем только страницу «Любимое»; на остальных вкладках
    // фоновое обновление лайков не должно мигать.
    if (state.view === 'likes') renderLikes();
    if (state.guest && !state.authed) {
      const known = [].concat(state.current ? [state.current] : [], state.myWave, state.searchResults, state.queue, state.catalogTracks || []);
      const seen = new Set();
      state.likes = known.filter((track) => {
        const id = String(track && track.id);
        if (!id || seen.has(id)) return false;
        if (state.favorites.has(id) || state.favorites.has(id + ':likes')) { seen.add(id); return true; }
        return false;
      });
      state.loadingLikes = false;
      if (state.view === 'home') state.hooks.refreshMixes();
      if (state.view === 'likes') renderLikes();
      return;
    }
    try {
      const owner = state.user;
      const result = await api.getLikes();
      if (owner !== state.user) return;
      if(result.ok)state.likes=result.tracks;
      if (!result.ok && result.error) toast(result.error, true);
      if (result.ok) syncServerLikes(result.tracks);
    } catch (_) {}
    state.loadingLikes = false;
    state.hooks.refineWave();
    if (state.view === 'home') state.hooks.refreshMixes();
    if (state.view === 'likes' || state.view === 'dislikes' || state.view === 'library') renderCurrentView();
    if (state.current) updatePlayer(state.current);
  }

  let searchSequence = 0;
  async function performSearch(query) {
    clearTimeout(state.searchTimer);
    const request = ++searchSequence;
    state.hooks.resetResults();
    const owner=state.user;
    state.searchQuery = query;
    state.searchExtra = null;
    state.view = 'search';
    setActiveNav('search');
    if (!query.trim()) {
      state.searchResults = [];
      state.loadingSearch = false;
      renderSearch();
      return;
    }
    state.loadingSearch = true;
    renderSearch();
    try {
      const result = await api.searchFull(query);
      if (request !== searchSequence || owner !== state.user || query !== state.searchQuery) return;
      if (!result?.ok) throw Error(result?.error || 'Ошибка поиска');
      state.searchExtra = result.value;
      state.searchResults = result.value?.tracks || [];
      if (Object.values(result.value || {}).some(items=>items?.length)) state.hooks.rememberQuery(query);
    } catch (error) {
      if (request !== searchSequence || owner !== state.user || query !== state.searchQuery) return;
      state.searchResults = [];
      toast(error.message || 'Ошибка поиска', true);
    }
    state.loadingSearch = false;
    if (state.view === 'search') renderCurrentView();
  }

  async function refreshDownloads() {
    try {
      const result = await api.getDownloads();
      state.downloads = result.items || [];
      state.downloadsFolder = result.folder || '';
      if (state.view === 'downloads') renderDownloads();
      if (state.view === 'settings') renderSettings();
    } catch (_) {}
  }

  function closeDeviceModal(dismiss) {
    const host = $('#overlay-host');
    if (host) {
      const backdrop = host.querySelector('.modal-backdrop');
      if (backdrop && !backdrop.classList.contains('is-closing')) {
        backdrop.classList.add('is-closing');
        setTimeout(() => {
          if (host.contains(backdrop)) host.innerHTML = '';
        }, 180);
      } else if (!backdrop) {
        host.innerHTML = '';
      }
    }
    state.deviceLoginInfo = null;
    state.deviceLoginActive = false;
    if (dismiss !== false) state.deviceLoginDismissed = true;
  }

  function showDeviceCode(info) {
    if (!info) return;
    state.deviceLoginInfo = info;
    const host = $('#overlay-host');
    if (!host) return;
    const ready = Boolean(info.userCode && info.userCode !== '…');
    const code = escapeHtml(info.userCode || '…');
    const url = escapeHtml(info.verificationUrl || DEVICE_VERIFY_URL);
    host.innerHTML = '<div class="modal-backdrop" data-extra-action="close-overlay">' +
      '<div class="modal" data-device-modal>' +
      '<div class="modal-head"><h2>Код</h2>' +
      '<button type="button" class="small-button" data-device-action="cancel">Отмена</button></div>' +
      '<p class="panel-text">Подтвердите вход в Яндекс в браузере. Если окно не открылось, нажмите «Открыть сайт».</p>' +
      '<div class="device-code-box"><div class="device-code-value" id="device-code-value">' + code + '</div>' +
      '<div class="device-code-hint">Код действует ' + (Number(info.expiresIn) || 300) + ' секунд</div>' +
      '<div class="device-code-hint device-code-url">' + url + '</div></div>' +
      '<div class="action-row"><button type="button" class="primary-button" data-device-action="open-site"' + (ready ? '' : ' disabled') + '>Открыть сайт</button>' +
      '<button type="button" class="small-button" data-device-action="copy-code"' + (ready ? '' : ' disabled') + '>Скопировать код</button></div>' +
      '<div class="device-code-status" id="device-code-status">' + (ready ? 'Вставьте код в браузере. Вход завершится автоматически.' : 'Запрашиваем код…') + '</div>' +
      '</div></div>';
    if (ready && info.userCode) {
      Promise.resolve()
        .then(() => api.copyText ? api.copyText(info.userCode) : navigator.clipboard.writeText(info.userCode))
        .catch(() => {});
    }
  }

  function setDeviceStatus(text, isError) {
    const node = $('#device-code-status');
    if (!node) return;
    node.textContent = text;
    node.classList.toggle('is-error', Boolean(isError));
  }

  async function login() {
    if (state.deviceLoginActive) {
      toast('Код уже запрошен');
      return;
    }
    state.deviceLoginActive = true;
    state.deviceLoginDismissed = false;
    showDeviceCode({ userCode: '…', verificationUrl: DEVICE_VERIFY_URL, expiresIn: 300 });
    let result;
    try {
      result = await api.loginDevice();
    } catch (error) {
      result = { ok: false, error: error.message || String(error) };
    } finally {
      state.deviceLoginActive = false;
    }
    if (state.deviceLoginDismissed) {
      closeDeviceModal(false);
      return;
    }
    if (result && result.cancelled) {
      closeDeviceModal();
      toast('Код отменён');
      return;
    }
    if (result && result.authed) {
      closeDeviceModal(false);
      state.authed = true;
      state.user = result.user;
      state.guest = false;
      updateAuthUI();
      toast('Добро пожаловать, ' + (result.user && result.user.name ? result.user.name : 'друг') + '!');
      await loadHome();
      loadLikes();
      if (state.view === 'settings') renderSettings();
      return;
    }
    const error = (result && result.error) || 'Не удалось войти по коду';
    state.deviceLoginInfo = null;
    setDeviceStatus(error, true);
    toast(error, true);
  }

  async function enterGuest() {
    if (state.authed) { toast('Сначала выйдите из аккаунта', true); return; }
    if (state.guest) {
      if (api.setGuest) await api.setGuest(false);
      state.guest = false;
      state.myWave = [];
      state.likes = [];
      updateAuthUI();
      renderCurrentView();
      toast('Гостевой режим выключен');
      return;
    }
    if (api.setGuest) {
      const result = await api.setGuest(true);
      if (result && !result.ok) {
        toast((result && result.error) || 'Не удалось включить гостевой режим', true);
        return;
      }
    }
    state.authed = false;
    state.user = null;
    state.guest = true;
    updateAuthUI();
    await loadHome();
    if (state.view !== 'home') renderCurrentView();
    toast('Гостевой режим: поиск, превью и радио доступны без аккаунта');
  }

  async function logout() {
    state.likesFilter = '';
    await api.logout();
    state.authed = false;
    state.user = null;
    state.guest = false;
    if (api.setGuest) await api.setGuest(false);
    state.myWave = [];
    state.history = [];
    state.queue = [];
    state.queueSource = [];
    state.waveQueue = false;
    state.desktopLoaded = false;
    state.waveVisible = 100;
    state.likes = [];
    state.likesVisible = 100;
    state.current = null;
    audio.pause();
    audio.removeAttribute('src');
    updatePlayer(null);
    savePlayback();
    updateAuthUI();
    state.view = 'home';
    setActiveNav('home');
    document.body.classList.add('is-home-view');
    renderHome();
    toast('Вы вышли из аккаунта');
  }

  /* ------------------------------------------------------------------ */
  /* Navigation / events                                                 */
  /* ------------------------------------------------------------------ */

  function setActiveNav(viewName) {
    if (state.view !== 'search') clearTimeout(state.searchTimer);
    state.hooks.desktopRoute();
    $$('.nav-item').forEach((item) => item.classList.toggle('is-active', item.dataset.view === viewName));
  }

  function runDecodeEffect() {
    const root = view;
    if (!root) return;
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const text = node.nodeValue || '';
      if (text.trim() && node.parentElement && !node.parentElement.closest('script,style,textarea,input,[contenteditable]')) {
        nodes.push(node);
      }
    }
    if (!nodes.length) return;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя0123456789';
    const duration = 500;
    const start = performance.now();
    const originals = nodes.map((node) => node.nodeValue);
    let rafId = 0;
    if (typeof decodeEffectRaf === 'number') cancelAnimationFrame(decodeEffectRaf);
    function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      for (let i = 0; i < nodes.length; i += 1) {
        const original = originals[i];
        let out = '';
        for (let j = 0; j < original.length; j += 1) {
          const ch = original[j];
          if (ch === '\n' || ch === ' ' || ch === '\t') {
            out += ch;
            continue;
          }
          const reveal = t * 1.7 + j / Math.max(1, original.length) * 0.45;
          if (reveal >= 1 || t >= 1) {
            out += ch;
          } else {
            out += alphabet[Math.floor(Math.random() * alphabet.length)];
          }
        }
        nodes[i].nodeValue = out;
      }
      if (t < 1) rafId = requestAnimationFrame(frame);
    }
    decodeEffectRaf = rafId;
    rafId = requestAnimationFrame(frame);
  }

  function switchView(viewName) {
    if(viewName==='queue')return state.hooks.toggleQueue?.();
    // Повторное нажатие на активный пункт не перерисовывает страницу.
    if (viewName !== state.view) state.catalogVisible = 300;
    if (viewName === 'library' && state.view==='library') state.libraryLoaded = false;
    else if (state.view === viewName && view.children.length) return;
    const changed = state.view !== viewName;
    state.view = viewName;
    setActiveNav(viewName);
    document.body.classList.toggle('is-home-view', viewName === 'home');
    if (viewName !== 'home') view.classList.remove('is-scroll-locked');
    renderCurrentView();
    if (changed) {
      view.classList.remove('view-enter');
      void view.offsetWidth;
      view.classList.add('view-enter');
      clearTimeout(state.viewEnterTimer);
      state.viewEnterTimer = setTimeout(() => view.classList.remove('view-enter'), 320);
    }
    if (viewName === 'likes' && (state.authed || state.guest) && !state.likes.length) loadLikes();
    if (viewName === 'downloads') refreshDownloads();
  }

  function onAction(action, element) {
    if (state.hooks.action && state.hooks.action(action, element)) return;
    if (action === 'login') { login(); return; }
    if (action === 'guest') { enterGuest(); return; }
    if (action === 'logout') { logout(); return; }
    if (action === 'settings') { switchView('settings'); return; }
    if (action === 'home') { switchView('home'); return; }
    if (action === 'likes') { switchView('likes'); return; }
    if (action === 'show-more-wave') { state.waveVisible += 100; if (state.view === 'home' && $('#home-track-list')) updateHomeList(); else renderHome(); return; }
    if (action === 'show-more-likes') { state.likesVisible += 100; updateLikedResults(); return; }
    if (action === 'play-liked') {
      const tracks = filteredLikes();
      if (tracks.length) playTrack(tracks[0], tracks, { force: true, keepOrder: true });
      return;
    }
    if (action === 'wave-track') {
      const id = element && element.dataset.trackId;
      const track = id ? findTrack(id, element.dataset.list || 'likes') : null;
      startSeedWave('track', (track && track.id) || id,track);
      return;
    }
    if (action === 'play-my-wave') {
      if (state.waveQueue && state.current) playNext(1,'manual');
      else state.hooks.startPersonalWave();
      return;
    }
    if (action === 'refresh-wave') { loadHome(); return; }
    if (action === 'more-wave') { loadMoreWave(); return; }
    if (action === 'queue-remove') {
      const id = element && element.dataset.trackId;
      if (!id) return;
      const index = state.queue.findIndex((track) => String(track.id) === String(id));
      if (index < 0) return;
      state.queue.splice(index, 1);
      state.queueSource = state.queueSource.filter(item => String(item.id) !== String(id));
      if (state.current && String(state.current.id) === String(id)) {
        if (state.queue.length) {
          state.queueIndex = Math.min(index, state.queue.length - 1);
          playTrack(state.queue[state.queueIndex], state.queue, { keepOrder: true, silent: true });
        } else {
          state.current = null;
          audio.pause();
          audio.removeAttribute('src');
          updatePlayer(null);
        }
      } else if (index < state.queueIndex) {
        state.queueIndex -= 1;
      }
      if (state.view === 'queue') renderCurrentView();
      updateMobilePlayer();
      state.hooks.refreshDrawer();
      savePlayback();
      toast('Убрано из очереди');
      return;
    }
    if (action === 'wave-shuffle') {
      const enabled = !state.settings.shuffle;
      state.settings.shuffle = enabled;
      updatePlaybackButtons();
      scheduleSettingsSave();
      if (enabled && state.queue.length > 1) {
        const current = state.current;
        const rest = state.queue.filter((track) => String(track.id) !== String(current && current.id));
        for (let i = rest.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          const temp = rest[i]; rest[i] = rest[j]; rest[j] = temp;
        }
        state.queue = current ? [current].concat(rest) : rest;
        state.queueIndex = current ? 0 : 0;
        syncCurrentRow(false);
      } else if (!enabled) {
        const current = state.current;
        const original = state.queueSource.length ? state.queueSource : state.queue;
        const index = original.findIndex((track) => String(track.id) === String(current && current.id));
        state.queue = original;
        state.queueIndex = index >= 0 ? index : 0;
        syncCurrentRow(false);
      }
      if (state.view === 'home') renderHome();
      toast(enabled ? 'Перемешивание включено' : 'Перемешивание выключено');
      return;
    }
    if (action === 'focus-search') { switchView('search'); searchInput.focus(); return; }
    if (action === 'play') {
      const track = findTrack(element.dataset.trackId, element.dataset.list);
      if (track) playTrack(track, listForName(element.dataset.list));
      return;
    }
    if (action === 'like') {
      const track = findTrack(element.dataset.trackId, element.dataset.list);
      if (track) toggleFavorite(track);
      return;
    }
    if (action === 'download') {
      const track = findTrack(element.dataset.trackId, element.dataset.list);
      if (track) downloadTrack(track);
      return;
    }
    if (action === 'mood') {
      searchInput.value = element.dataset.query || '';
      performSearch(searchInput.value);
      return;
    }
    if (action === 'pick-wallpaper') { pickWallpaper(); return; }
    if (action === 'clear-wallpaper') { clearWallpaper(); return; }
    if (action === 'pick-font') { pickFont(); return; }
    if (action === 'clear-font') { clearFont(); return; }
    if (action === 'add-music-folder') {
      if (!api.pickMusicFolder) return;
      api.pickMusicFolder().then((res) => {
        if (res && res.ok && Array.isArray(res.folders)) {
          state.settings.localMusicFolders = res.folders;
          if (state.view === 'settings') renderSettings();
        }
      });
      return;
    }
    if (action === 'remove-music-folder') {
      const idx = Number(element && element.dataset ? element.dataset.index : -1);
      const list = Array.isArray(state.settings.localMusicFolders) ? state.settings.localMusicFolders.slice() : [];
      if (idx >= 0 && idx < list.length) {
        list.splice(idx, 1);
        state.settings.localMusicFolders = list;
        scheduleSettingsSave();
        if (state.view === 'settings') renderSettings();
      }
      return;
    }
    if (action === 'pick-folder') { pickFolder(); return; }
    if (action === 'open-folder') { api.openFolder().then((result) => { if (result && !result.ok) toast(result.error || 'Не удалось открыть папку', true); }); return; }
    if (action === 'show-item') { api.showItem(element.dataset.localPath); return; }
    if (action === 'play-local') {
      const file = state.downloads.find((item) => item.path === element.dataset.localPath);
      if (file) {
        playTrack({
          id: 'local:' + file.path,
          title: file.name.replace(/\.[^.]+$/, ''),
          artist: 'Скачанный трек',
          cover: '',
          duration: 0,
          localPath: file.path,
        }, []);
      }
      return;
    }
    if (action === 'set-token') {
      const input = $('#token-input');
      if (!input) return;
      api.setToken(input.value).then((result) => {
        if (result && result.authed) {
          state.authed = true;
          state.user = result.user;
          state.guest = false;
          updateAuthUI();
          toast('Токен принят');
          loadHome();
          if (state.view === 'settings') renderSettings();
        } else {
          toast((result && result.error) || 'Токен не подошёл', true);
        }
      });
    }
  }

  function syncWallpaperPanel() {
    const preview = $('#wallpaper-preview');
    if (!preview) return;
    const active = Boolean(state.wallpaperDataUrl);
    const file = state.settings.wallpaperPath?.split(/[\\/]/).pop();
    preview.style.backgroundImage = active && !state.wallpaperIsVideo ? 'url("' + state.wallpaperDataUrl + '")' : '';
    preview.style.backgroundColor = state.wallpaperIsVideo ? 'rgba(var(--accent-rgb),.18)' : '';
    preview.querySelector('span').textContent = active ? (state.wallpaperIsVideo ? 'Видео: ' : '') + (file || 'Свои обои') : 'Стандартный фон';
    view.querySelector('[data-action="clear-wallpaper"]').hidden = !active;
    view.querySelector('.wallpaper-options').inert = !active;
  }

  async function pickWallpaper() {
    const result = await api.pickWallpaper();
    if (!result) return;
    if (result.error) { toast(result.error, true); return; }
    setWallpaper(result);
    state.settings.wallpaperPath = result.path;
    syncWallpaperPanel();
    toast('Обои обновлены');
  }

  async function clearWallpaper() {
    await api.clearWallpaper();
    setWallpaper(null);
    state.settings.wallpaperPath = null;
    syncWallpaperPanel();
    toast('Обои убраны');
  }

  async function pickFont() {
    const result = await api.pickFont();
    if (!result) return;
    if (result.error) { toast(result.error, true); return; }
    state.settings.fontFilePath = result.path;
    state.settings.fontFileName = result.fileName;
    state.settings.fontFileFamily = result.family;
    state.settings.fontFileFormat = result.format;
    applyUserFont(result);
    await api.setSettings({
      fontFilePath: result.path,
      fontFileName: result.fileName,
      fontFileFamily: result.family,
      fontFileFormat: result.format,
    });
    if (state.view === 'settings') renderSettings();
    toast('Шрифт применён: ' + result.fileName);
  }

  async function clearFont() {
    await api.clearFont();
    state.settings.fontFilePath = null;
    state.settings.fontFileName = '';
    state.settings.fontFileFormat = '';
    applyUserFont(null);
    await api.setSettings({ fontFilePath: null, fontFileName: '', fontFileFormat: '' });
    if (state.view === 'settings') renderSettings();
    toast('Шрифт сброшен');
  }

  async function pickFolder() {
    const result = await api.pickFolder();
    if (!result || !result.path) return;
    state.settings.downloadFolder = result.path;
    await api.setSettings({ downloadFolder: result.path });
    await refreshDownloads();
    if (state.view === 'settings') renderSettings();
    toast('Папка загрузок изменена');
  }

  function scheduleSettingsSave() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => {
      api.setSettings(state.settings).catch(() => {});
    }, 180);
  }

  /* Сброс темы после перезапуска случался, когда окно закрывали раньше,
     чем срабатывал таймер сохранения. Пишем настройки синхронно на выходе. */
  function flushSettings() {
    clearTimeout(state.saveTimer);
    state.saveTimer = 0;
    try {
      if (api.setSettingsSync) api.setSettingsSync(state.settings);
      else api.setSettings(state.settings).catch(() => {});
    } catch (_) {}
  }

  function updateMobilePlayer() {
    if (!$('.mobile-player')) return;
    const track = state.current;
    const cover = $('#mobile-cover');
    const title = $('#mobile-title');
    const artist = $('#mobile-artist');
    const like = $('#mobile-like');
    if (!track) return;
    if (cover) {
      const trackId = String(track.id);
      const changed = cover.dataset.coverTrack !== trackId;
      cover.dataset.coverTrack = trackId;
      cover.style.backgroundImage = track.cover ? 'url("' + track.cover + '")' : '';
      if (changed && !document.body.classList.contains('no-animations') &&
          !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        cover.getAnimations().forEach(animation => animation.cancel());
        cover.animate([{ opacity: .55, scale: .96 }, { opacity: 1, scale: 1 }],
          { duration: 320, easing: 'cubic-bezier(.22,.8,.28,1)' });
      }
    }
    const shell = $('#home-player');
    if (shell) shell.style.setProperty('--mobile-cover-bg', track.cover ? 'url("' + track.cover + '")' : 'none');
    if (title) title.textContent = track.title;
    state.hooks.paintCsr?.(title,track);
    if (artist) artist.textContent = track.artist || 'Неизвестный исполнитель';
    if (like) {
      like.classList.toggle('is-active', isFavorite(track));
      like.innerHTML = isFavorite(track) ? icon('heartFill') : icon('heart');
    }
    const dislike = $('#mobile-dislike');
    if (dislike) dislike.classList.toggle('is-active', isDisliked(track));
    const shuffle = $('#mobile-shuffle');
    if (shuffle) shuffle.classList.toggle('is-active', Boolean(state.settings.shuffle));
    const repeat = $('#mobile-repeat');
    if (repeat) {
      const mode = state.settings.repeat || 'off';
      repeat.classList.toggle('is-active', mode !== 'off');
      repeat.innerHTML = icon(mode === 'one' ? 'repeatOne' : 'repeat');
    }
    const total = $('#mobile-time-total');
    if (total) total.textContent = formatTime(track.duration || 0);
    const mobileBar = $('#mobile-progress');
    const liveDuration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    if (mobileBar && liveDuration > 0 && !isSeeking(mobileBar)) {
      mobileBar.value = String(Math.round((audio.currentTime / liveDuration) * 1000));
      updateRangeFill(mobileBar);
    }
    const mobileNow = $('#mobile-time-current');
    if (mobileNow && !isSeeking(mobileBar)) mobileNow.textContent = formatTime(audio.currentTime * 1000);
    const volume = Math.round(Math.min(100, Math.max(0, Number(state.settings.volume == null ? 82 : state.settings.volume))));
    const mobileVolume = $('#mobile-volume');
    if (mobileVolume) {
      mobileVolume.value = String(volume);
      updateRangeFill(mobileVolume);
    }
    updateVolumeLabel(volume);
    const play = $('#mobile-play');
    if (play) play.innerHTML = audio.paused ? icon('play') : icon('pause');
    if (state.homeQueueMode && $('#home-track-list')) updateHomeList();
  }


  function toggleHomeQueue(open) {
    const before = state.homeQueueMode;
    state.homeQueueMode = open == null ? !state.homeQueueMode : Boolean(open);
    updateHomeList();
    if (state.homeQueueMode && !before) {
      const area = $('#home-list-area');
      if (area) area.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (!state.homeQueueMode) {
      view.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }


  function bindMobilePlayerControls() {
    document.addEventListener('click', (event) => {
      if (state.hooks.resumeAudioContext) state.hooks.resumeAudioContext();
      const el = event.target && event.target.closest ? event.target.closest('[id^="mobile-"]') : null;
      if (!el) return;
      const id = el.id;
      if (id === 'mobile-play') {
        togglePlayPause();
      } else if (id === 'mobile-next') {
        playNext(1); updateMobilePlayer();
      } else if (id === 'mobile-prev') {
        playNext(-1); updateMobilePlayer();
      } else if (id === 'mobile-like') {
        if (state.current) { toggleFavorite(state.current); updateMobilePlayer(); }
      } else if (id === 'mobile-dislike') {
        if (state.current) { toggleDislike(state.current); updateMobilePlayer(); }
      } else if (id === 'mobile-repeat') {
        cycleRepeatMode();
      } else if (id === 'mobile-shuffle') {
        toggleShuffleMode();
      } else if (id === 'mobile-queue') {
        toggleHomeQueue();
      }
    });
    document.addEventListener('input', (event) => {
      const el = event.target;
      if (el && el.id === 'mobile-progress') {
        const value = Number(el.value) || 0;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          const seconds = (audio.duration * value) / 1000;
          audio.currentTime = seconds;
          const label = $('#mobile-time-current');
          if (label) label.textContent = formatTime(seconds * 1000);
        }
        updateRangeFill(el);
      } else if (el && el.id === 'mobile-volume') {
        state.settings.volume = Number(el.value) || 0;
        setOutputVolume(currentVolume());
        scheduleSettingsSave();
        updateRangeFill(el);
        updateVolumeLabel(state.settings.volume);
      }
    });
    document.addEventListener('keydown', (event) => {
      if (state.view !== 'home' || !$('.mobile-player')) return;
      const tag = event.target && event.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target && event.target.isContentEditable)) return;
      if (event.key === 'Escape' && state.homeQueueMode) { toggleHomeQueue(false); return; }
    });
    const coverWrap = $('#mobile-cover');
    if (coverWrap) {
      let startX = 0;
      let startY = 0;
      let dragging = false;
      coverWrap.addEventListener('pointerdown', (event) => {
        startX = event.clientX;
        startY = event.clientY;
        dragging = true;
      });
      coverWrap.addEventListener('pointerup', (event) => {
        if (!dragging) return;
        dragging = false;
        const dx = event.clientX - startX;
        const dy = event.clientY - startY;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0) { playNext(1); toast('Следующий трек'); }
          else { playNext(-1); toast('Предыдущий трек'); }
          updateMobilePlayer();
        }
      });
      coverWrap.addEventListener('pointercancel', () => { dragging = false; });
    }
  }

  function bindEvents() {
    window.addEventListener('beforeunload', stopStats);
    window.addEventListener('beforeunload', flushSettings);
    window.addEventListener('pagehide', flushSettings);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { flushStats(); flushSettings(); } });
    bindMobilePlayerControls();
    const progressIds = ['progress', 'mobile-progress', 'fs-progress'];
    const progressInput = (el) => Boolean(el && el.type === 'range' && progressIds.includes(el.id));
    document.addEventListener('pointerdown', (event) => {
      const el = event.target && event.target.closest ? event.target.closest('input[type="range"]') : null;
      if (progressInput(el)) beginProgressSeek(el);
    });
    document.addEventListener('pointerup', endProgressSeek);
    document.addEventListener('pointercancel', endProgressSeek);
    document.addEventListener('change', (event) => {
      if (progressInput(event.target)) endProgressSeek();
    });
    document.addEventListener('input', (event) => {
      const el = event.target;
      if (!progressInput(el)) return;
      if (!state.seekingProgress || state.seekingInput !== el) beginProgressSeek(el);
      endProgressSeek();
    }, true);
    $$('.nav-item').forEach((item) => item.addEventListener('click', () => switchView(item.dataset.view)));
    const topSettings = $('#top-settings');
    if (topSettings) topSettings.addEventListener('click', () => switchView('settings'));
    $('#profile-card').addEventListener('click', () => {
      if (state.hooks.openAccountModal) state.hooks.openAccountModal();
      else switchView('settings');
    });
    $('#login-button').addEventListener('click', login);
    const guestButton = $('#guest-button');
    if (guestButton) guestButton.addEventListener('click', enterGuest);
    const overlayHost = $('#overlay-host');
    if (overlayHost) overlayHost.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-device-action]');
      if (button) {
        event.stopPropagation();
        const action = button.dataset.deviceAction;
        const info = state.deviceLoginInfo || {};
        if (action === 'cancel') {
          if (state.deviceLoginDismissed) return;
          closeDeviceModal(true);
          if (api.cancelDeviceLogin) api.cancelDeviceLogin().catch(() => {});
          toast('Код отменён');
          return;
        }
        if (action === 'copy-code') {
          const code = info.userCode || ($('#device-code-value') || {}).textContent || '';
          if (!code || code === '…') return;
          try {
            if (api.copyText) await api.copyText(code);
            else await navigator.clipboard.writeText(code);
            setDeviceStatus('Код скопирован — введите его на открывшейся странице Яндекса');
          } catch (_) { toast(code); }
          return;
        }
        if (action === 'open-site') {
          const url = info.verificationUrl || DEVICE_VERIFY_URL;
          setDeviceStatus('Открываем браузер… После подтверждения вход завершится автоматически');
          if (api.openExternal) await api.openExternal(url);
          return;
        }
        return;
      }
      if (event.target.classList && event.target.classList.contains('modal-backdrop') &&
          event.target.dataset.extraAction === 'close-overlay' &&
          state.deviceLoginActive && !state.deviceLoginDismissed) {
        closeDeviceModal(true);
        if (api.cancelDeviceLogin) api.cancelDeviceLogin().catch(() => {});
        toast('Код отменён');
      }
    });
    document.addEventListener('click', event => {
      const button=event.target.closest('.window-controls .win-btn[data-win]');
      if(!button || button.disabled || !button.closest('.titlebar'))return;
      switch(button.dataset.win){
        case 'min':api.minimize();break;
        case 'max':api.toggleMaximize();break;
        case 'close':api.close();break;
      }
    });

    $('#play-button').addEventListener('click', togglePlayPause);
    $('#next-button').addEventListener('click', () => playNext(1));
    $('#prev-button').addEventListener('click', () => playNext(-1));
    var likeBtn = document.querySelector('[data-player-action="like"]');
    if (likeBtn) likeBtn.addEventListener('click', () => { if (state.current) toggleFavorite(state.current); });
    var dislikeBtn = $('#dislike-button');
    if (dislikeBtn) dislikeBtn.addEventListener('click', () => { if (state.current) toggleDislike(state.current); });
    if ($('#shuffle-button')) $('#shuffle-button').addEventListener('click', toggleShuffleMode);
    if ($('#repeat-button')) $('#repeat-button').addEventListener('click', cycleRepeatMode);
    var playerEqBtn = $('#player-eq');
    if (playerEqBtn) playerEqBtn.addEventListener('click', () => { if (state.hooks.openSoundModal) state.hooks.openSoundModal(); });
    if ($('#player-cover')) $('#player-cover').addEventListener('click', () => {
      if (state.hooks.openFullscreen) state.hooks.openFullscreen();
    });


    $('#volume').addEventListener('input', (event) => {
      const volume = Number(event.target.value);
      state.settings.volume = volume;
      setOutputVolume(volume / 100);
      if (!state.crossfading) setNextOutputVolume(currentVolume());
      updateRangeFill(event.target);
      updateVolumeLabel(volume);
      scheduleSettingsSave();
    });
    state.settings.volume = Number($('#volume').value ?? 82);
    updateRangeFill($('#volume'));
    updateVolumeLabel(state.settings.volume);

    const fsVolume = $('#fs-volume');
    if (fsVolume) fsVolume.addEventListener('input', (event) => {
      const volume = Number(event.target.value);
      state.settings.volume = volume;
      setOutputVolume(volume / 100);
      if (!state.crossfading) setNextOutputVolume(currentVolume());
      updateRangeFill(event.target);
      updateVolumeLabel(volume);
      scheduleSettingsSave();
    });

    $('#progress').addEventListener('input', (event) => {
      updateRangeFill(event.target);
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
      const seconds = (Number(event.target.value) / 1000) * audio.duration;
      audio.currentTime = seconds;
      const label = $('#time-current');
      if (label) label.textContent = formatTime(seconds * 1000);
    });
    updateRangeFill($('#progress'));

    audio.addEventListener('playing', beginStats);
    audio.addEventListener('waiting', stopStats);
    audio.addEventListener('pause', stopStats);
    audio.addEventListener('seeking', () => { statsSample = null; });
    audio.addEventListener('seeked', beginStats);
    audio.addEventListener('ratechange', recordStats);
    audio.addEventListener('ended', () => { stopStats(); countedDay = ''; });
    audio.addEventListener('play', () => { state.pendingPlay = false; setPlayingUi(true); syncCurrentRow(true); updateMobilePlayer(); });
    audio.addEventListener('pause', () => {
      if (state.crossfading && !audio.ended) finishCrossfade();
      setPlayingUi(false);
      syncCurrentRow(false);
      updateMobilePlayer();
    });
    function checkCrossfadeTrigger() {
      if (!audio.duration || audio.paused || state.crossfading || state.pendingPlay) return;
      const rate = audio.playbackRate || 1;
      const realRemaining = Math.max(0, audio.duration - audio.currentTime) / rate;
      const trim = Math.min(Number(state.settings.trimSilence) || 0, (audio.duration / rate) * 0.25);
      const fade = Math.min(12, Math.max(0, Number(state.settings.crossfade) || 0), (audio.duration / rate) * 0.45);
      if (fade >= 0.4) {
        if (realRemaining <= fade + trim + 5 && !state.audioNextReadyId) preloadNextTrack().catch(() => {});
        if (realRemaining <= fade + trim + 0.18) startCrossfade();
      } else if (trim > 0 && realRemaining <= trim && state.settings.repeat !== 'one') {
        playNext(1, 'ended');
      }
    }
    let fadeTimer;
    audio.addEventListener('playing', () => {fadeTimer ??= setInterval(checkCrossfadeTrigger,200);});
    const stopFadeTimer=()=>{clearInterval(fadeTimer);fadeTimer=null;};
    audio.addEventListener('pause',stopFadeTimer);
    audio.addEventListener('ended',stopFadeTimer);
    audio.addEventListener('emptied',stopFadeTimer);
    const setTime=(node,value)=>{if(node && node.textContent!==value) node.textContent=value;};

    audio.addEventListener('timeupdate', () => {
      const viewTime = audio.currentTime;
      const viewDuration = audio.duration;
      const current = $('#time-current');
      const total = $('#time-total');
      const progress = $('#progress');
      const progressSeeking = isSeeking(progress);
      const elapsed=formatTime(viewTime*1000);
      const duration=Number.isFinite(viewDuration)?formatTime(viewDuration*1000):null;
      const position=duration && viewDuration>0?String(Math.round(viewTime/viewDuration*1000)):null;
      function paintProgress(label,end,input,seeking){
        if(duration)setTime(end,duration);
        if(seeking)return;
        setTime(label,elapsed);
        if(input && position!==null && input.value!==position){
          input.value=position;
          updateRangeFill(input);
        }
      }
      paintProgress(current,total,progress,progressSeeking);
      const mobile=$('#mobile-progress');
      if(mobile)paintProgress($('#mobile-time-current'),$('#mobile-time-total'),mobile,isSeeking(mobile));
      checkCrossfadeTrigger();
      if (state.hooks.timeupdate) state.hooks.timeupdate(viewTime * 1000);
      if (Date.now() >= state.waveAutoLoadNextAt) {
        autoAppendWaveMoreIfNeeded();
      }
      recordStats();
      checkSleepTimer();
    });
    audio.addEventListener('seeked', () => {
      if (state.hooks.timeupdate) state.hooks.timeupdate(audio.currentTime * 1000);
    });
    audio.addEventListener('play', () => notifyTrack(true));
    audio.addEventListener('pause', () => notifyTrack(false));
    audio.addEventListener('loadedmetadata', () => {
      const total = $('#time-total');
      if (total) total.textContent = formatTime(audio.duration * 1000);
      applyAudioSettings();
    });
    audio.addEventListener('ended', () => {
      if (state.crossfading || state.pendingPlay) return;
      playNext(1, 'ended');
    });
    audio.addEventListener('error', () => {
      if (state.pendingPlay && audio.src === replacementUrl(state.current)) return;
      state.pendingPlay = false;
      if (audio.src) toast('Не удалось воспроизвести файл', true);
    });

    searchInput.addEventListener('input', () => {
      clearTimeout(state.searchTimer);
      const value = searchInput.value;
      state.searchTimer = setTimeout(() => {
        if (!state.hooks.openMusicLink(value)) performSearch(value);
      }, 380);
    });
    searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        clearTimeout(state.searchTimer);
        if (!state.hooks.openMusicLink(searchInput.value)) performSearch(searchInput.value);
      }
      if (event.key === 'Escape') {
        clearTimeout(state.searchTimer);
        searchInput.value = '';
        performSearch('');
        searchInput.blur();
      }
    });

    view.addEventListener('input', event => {
      if (event.target.id !== 'liked-filter' || event.isComposing) return;
      state.likesFilter = event.target.value;
      state.likesVisible = 100;
      updateLikedResults();
    });
    view.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      event.preventDefault();
      onAction(target.dataset.action, target);
    });
    view.addEventListener('scroll', () => queueSettingsSpy(false), { passive: true });
    window.addEventListener('resize', () => {
      if (state.view === 'settings') queueSettingsSpy(true);
    });

    function parseCensorWords(raw) {
      if (Array.isArray(raw)) return raw.map((item) => String(item).trim()).filter(Boolean);
      return String(raw || '').split(',').map((item) => item.trim()).filter(Boolean);
    }

    function parseCensorReplacements(raw) {
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
      const map = {};
      String(raw || '').split(',').forEach((pair) => {
        const idx = pair.indexOf('=');
        if (idx <= 0) return;
        const left = pair.slice(0, idx).trim();
        const right = pair.slice(idx + 1).trim();
        if (left) map[left] = right;
      });
      return map;
    }

    function settingValue(key, value, input) {
      if (key === 'glassOpacity') return 1 - Number(value) / 100;
      if (input && input.type === 'checkbox') return Boolean(input.checked);
      if (key === 'speed') return Number(value) / 100;
      if (key === 'censorWords') return parseCensorWords(value);
      if (key === 'censorReplacements') return parseCensorReplacements(value);
      if (input && input.type === 'range') return Number(value);
      return value;
    }

    function settingLabel(key, value) {
      if (key === 'speed') return Math.round(Number(value)) + '%';
      if (key === 'volume') return value + '%';
      if (['glassOpacity', 'uiScale', 'wallpaperDim', 'textFontSize', 'textLineHeight',
        'wallpaperPositionX', 'wallpaperPositionY', 'wallpaperScale', 'wallpaperScaleX',
        'wallpaperScaleY', 'wallpaperOpacity', 'wallpaperSaturate'].includes(key)) return value + '%';
      if (['glassBlur', 'sidebarBlur', 'wallpaperBlur', 'textShadow', 'textGlow'].includes(key)) return value + 'px';
      if (key === 'textLetterSpacing') return value + 'px';
      if (key === 'textWeight') return String(value);
      if (key === 'textGradientAngle') return value + '°';
      if (key === 'sleepMinutes') return value + ' мин';
      if (['crossfade', 'trimSilence'].includes(key)) return value + ' с';
      return String(value);
    }

    /* Один форматтер под все панели: звук, настройки, модальные окна. */
    state.hooks.settingLabel = settingLabel;

    /* Если один и тот же параметр показан в нескольких местах — обновляем все. */
    function syncSettingControls(key, value, uiValue) {
      const labelValue = uiValue == null ? value : uiValue;
      const escaped = String(key).replace(/["\\]/g, '\\$&');
      document.querySelectorAll('[data-setting="' + escaped + '"]').forEach((control) => {
        if (control.type === 'checkbox') {
          control.checked = Boolean(value);
          return;
        }
        if (control.type === 'range') {
          control.value = String(labelValue);
          updateRangeFill(control);
        } else {
          if (control === document.activeElement && (control.tagName === 'INPUT' || control.tagName === 'TEXTAREA')) return;
          if (key === 'censorWords') {
            control.value = Array.isArray(value) ? value.join(', ') : String(value || '');
          } else if (key === 'censorReplacements') {
            const obj = value && typeof value === 'object' ? value : {};
            control.value = Object.keys(obj).map((k) => k + '=' + obj[k]).join(', ');
          } else {
            control.value = String(value == null ? '' : value);
          }
        }
        if (control.tagName === 'SELECT' && state.hooks.syncThemedSelect) state.hooks.syncThemedSelect(control);
      });
      document.querySelectorAll('[data-value-for="' + escaped + '"]').forEach((output) => {
        output.textContent = settingLabel(key, labelValue);
      });
    }

    /* Double click restores a default without interfering with precise steps. */
    const SLIDER_DEFAULTS = {
      uiScale: 100, textFontSize: 100, textWeight: 600,
      textLetterSpacing: 0, textLineHeight: 100, textGradientAngle: 120,
      textShadow: 0, textGlow: 0,
      wallpaperScale: 100, wallpaperScaleX: 100, wallpaperScaleY: 100,
      wallpaperPositionX: 50, wallpaperPositionY: 50,
      wallpaperBlur: 0, wallpaperOpacity: 100, wallpaperDim: 38, wallpaperSaturate: WALLPAPER_SATURATION.neutral,
      glassOpacity: 10, glassBlur: 12, sidebarBlur: 24,
      speed: 100, crossfade: 0, trimSilence: 0, sleepMinutes: 0,
    };

    function resetRange(event) {
      const input=event.target.closest('input[type=range][data-setting]');
      if (!input || !Object.hasOwn(SLIDER_DEFAULTS,input.dataset.setting)) return;
      input.value=String(SLIDER_DEFAULTS[input.dataset.setting]);
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
    view.addEventListener('dblclick', resetRange);
    $('#overlay-host').addEventListener('dblclick', resetRange);
    
    function markMagnet(input) {
      input.classList.add('is-magnet');
      clearTimeout(input._magnetTimer);
      input._magnetTimer = setTimeout(() => input.classList.remove('is-magnet'), 180);
    }

    let appearanceFrame = 0;
    function applyAppearanceSoon() {
      if (appearanceFrame) return;
      appearanceFrame = requestAnimationFrame(() => {
        appearanceFrame = 0;
        applyAppearance();
      });
    }

    function settingsInputHandler(event, container) {
      const target = event.target;
      const colorKey = target.dataset.colorKey || target.dataset.colorAlpha;
      if (colorKey) {
        if (coverThemeMode(state.settings.coverTheme) !== 'off' || !Object.hasOwn(DEFAULT_THEME_COLORS, colorKey)) return;
        const row = target.closest('.theme-config-row');
        if (!row) return;
        const picker = row.querySelector('[data-color-key]');
        const alphaInput = row.querySelector('[data-color-alpha]');
        if (target===picker && alphaInput?.value==='0') alphaInput.value='100';
        const alpha = Number(alphaInput?.value ?? 100);
        state.settings.themeColors = Object.assign({}, state.settings.themeColors, {
          [colorKey]: hexToRgba(picker.value, alpha / 100),
        });
        const keys = Array.isArray(state.settings.manualThemeKeys) ? state.settings.manualThemeKeys : [];
        state.settings.manualThemeKeys = [...new Set([...keys, colorKey])];
        row.querySelector('[data-color-hex]').textContent = picker.value.toUpperCase() + (alphaInput ? ' · ' + alpha + '%' : '');
        updateRangeFill(alphaInput);
        applyAppearance();
        scheduleSettingsSave();
        return;
      }
      if (target.dataset.eqBand != null) {
        const index = Number(target.dataset.eqBand);
        const bands = Array.isArray(state.settings.equalizerBands) ? state.settings.equalizerBands.slice() : EQ_PRESETS.flat.slice();
        let bandValue = Number(target.value) || 0;
        if (bandValue === 0) {
          bandValue = 0;
          if (String(target.value) !== '0') markMagnet(target);
          target.value = '0';
        }
        bands[index] = bandValue;
        state.settings.equalizerBands = bands;
        state.settings.equalizerPreset = 'custom';
        const label = container.querySelector('[data-eq-value="' + index + '"]');
        if (label) label.textContent = (bands[index] > 0 ? '+' : '') + bands[index] + ' dB';
        updateRangeFill(target);
        if (state.hooks.syncEqPresetUI) state.hooks.syncEqPresetUI();
        applyEqualizerSettings();
        scheduleSettingsSave();
        return;
      }
      const key = target.dataset.setting;
      if (!key) return;
      if (target.type === 'range') {
        const value = Number(target.value);
        if (value === SLIDER_DEFAULTS[key]) {
          markMagnet(target);
        }
        state.settings[key] = settingValue(key, value, target);
        const output = container.querySelector('[data-value-for="' + key + '"]');
        if (output) output.textContent = settingLabel(key, value);
        updateRangeFill(target);
      } else if (target.type === 'color' || target.type === 'checkbox') {
        state.settings[key] = settingValue(key, target.value, target);
      } else {
        state.settings[key] = settingValue(key, target.value, target);
      }
      if (key === 'accent') {
        state.settings.themeColors = Object.assign({}, state.settings.themeColors || {}, { accent: target.value });
      }
      if (key === 'textColor') {
        state.settings.themeColors = Object.assign({}, state.settings.themeColors || {}, { text: target.value });
      }
      if (key === 'volume' || key === 'speed') applyAudioSettings();
      if (key === 'sleepMinutes') {
        const mins = Math.max(0, Number(state.settings.sleepMinutes) || 0);
        state.sleepUntil = mins > 0 ? Date.now() + mins * 60000 : 0;
        checkSleepTimer();
      }
      if (key === 'equalizerEnabled') {
        applyEqualizerSettings();
        if (state.hooks.syncEqPresetUI) state.hooks.syncEqPresetUI();
      }
      const deferLayout = target.type === 'range' && ['textFontSize', 'textLineHeight', 'textLetterSpacing', 'textWeight', 'uiScale'].includes(key);
      if (!deferLayout) {
        if (target.type === 'range') applyAppearanceSoon();
        else applyAppearance();
      }
      syncSettingControls(key, state.settings[key], target.value);
      scheduleSettingsSave();
    }

    function settingsChangeHandler(event) {
      const target = event.target;
      const key = target.dataset.setting;
      if (!key) return;
      state.settings[key] = settingValue(key, target.value, target);
      syncSettingControls(key, state.settings[key], target.value);
      if (key==='censorBypass' || key==='censorReplacements') resetPrimedAudio();
      if(['showCensorshipMarker','censorWords','censorReplacements'].includes(key))state.hooks.syncCsr?.();
      if (key === 'themePreset') {
        if (coverThemeMode(state.settings.coverTheme)!=='off') {
          state.settings.coverTheme='off';
          state.hooks.coverPaletteToggle();
        }
        applyThemePreset(target.value);
      }
      if (key === 'volume' || key === 'speed') applyAudioSettings();
      if (key === 'sleepMinutes') {
        const mins = Math.max(0, Number(state.settings.sleepMinutes) || 0);
        state.sleepUntil = mins > 0 ? Date.now() + mins * 60000 : 0;
        checkSleepTimer();
      }
      if (key === 'equalizerPreset') {
        state.settings.equalizerBands = (EQ_PRESETS[target.value] || EQ_PRESETS.flat).slice();
        syncEqualizerSliders();
        applyEqualizerSettings();
      }
      if (key === 'coverTheme' && state.hooks.coverPaletteToggle) {
        state.hooks.coverPaletteToggle();
        if(state.view==='settings'){
          const top=view.scrollTop;
          renderSettings();
          view.scrollTop=top;
        }
        if (state.hooks.updateThemeConfigurator) state.hooks.updateThemeConfigurator();
        flushSettings();
      }
      if (key !== 'themePreset' && key !== 'equalizerPreset') {
        applyAppearance();
      }
      scheduleSettingsSave();
    }

    view.addEventListener('input', (event) => settingsInputHandler(event, view));
    view.addEventListener('change', settingsChangeHandler);
    const overlayInputHost = $('#overlay-host');
    if (overlayInputHost) {
      overlayInputHost.addEventListener('input', (event) => settingsInputHandler(event, overlayInputHost));
      overlayInputHost.addEventListener('change', settingsChangeHandler);
    }

    if (window.MutationObserver) {
      const observer = new MutationObserver((records) => {
        if (!state.translations.size) return;
        const targets = new Set();
        records.forEach((record) => {
          if (record.type === 'characterData') {
            if (record.target.parentElement && !record.target.parentElement.closest('[data-no-translate]')) targets.add(record.target.parentElement);
          } else {
            Array.from(record.addedNodes).forEach((node) => {
              if (node.nodeType === 1) targets.add(node);
              else if (node.nodeType === 3 && node.parentElement) targets.add(node.parentElement);
            });
          }
        });
        targets.forEach((node) => { if (node && node.isConnected) applyTranslations(node); });
      });
      state.translationObserver = observer;
    }

    api.onAuthChanged((payload) => {
      state.authed = Boolean(payload && payload.authed);
      state.user = payload && payload.user;
      state.guest = Boolean(payload && payload.guest) && !state.authed;
      updateAuthUI();
      if (!state.authed && !state.guest) {
        state.myWave = [];
        state.likes = [];
        state.searchResults = [];
        if (state.booted) renderCurrentView();
      } else if (state.authed) {
        loadLikes();
      }
    });
    if (api.onDeviceCode) api.onDeviceCode((payload) => {
      if (!state.deviceLoginActive || !payload || !payload.userCode) return;
      showDeviceCode(payload);
      if(!state.deviceLoginDismissed){
        Promise.resolve(api.openExternal(DEVICE_VERIFY_URL)).then(r=>{
          if(!r?.ok)setDeviceStatus('Нажмите «Открыть сайт», чтобы продолжить вход.');
        }).catch(()=>setDeviceStatus('Откройте страницу Яндекса вручную.'));
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */


  const startupMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let startupFinished = false;
  let startupFallback = 0;
  const bootStartedAt = performance.now();

  async function prepareStartupAudio() {
    if (state.settings.startupSound === false || !window.AudioContext) return null;
    let context;
    try {
      context = new AudioContext();
      await context.resume();
      return context;
    } catch (_) {
      if (context) context.close().catch(() => {});
      return null;
    }
  }

  function playLandingSound(context) {
    if (!context || context.state !== 'running') return;
    const start = context.currentTime + .005;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(185, start);
    oscillator.frequency.exponentialRampToValueAtTime(64, start + .24);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(.19, start + .011);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .24);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + .24);
  }

  async function waitForJumpContact(jump, time) {
    await jump.ready.catch(() => {});
    if (jump.playState === 'idle') return;
    await new Promise(resolve => setTimeout(resolve, Math.max(0, time - (jump.currentTime ?? 0))));
    while (jump.playState === 'running' && (jump.currentTime ?? 0) < time) {
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
  }

  function setStartupProgress(progress) {
    const splash = $('#startup-splash');
    if (!splash) return;
    splash.style.setProperty('--splash-progress', String(progress));
    const label = progress === 1 ? 'Открываем плеер' :
      progress >= .84 ? (state.authed ? 'Загружаем музыку и коллекцию' : 'Готовим главную страницу') :
      progress >= .68 ? 'Применяем оформление' : 'Загружаем настройки';
    splash.querySelector('.splash-status').setAttribute('aria-label', label);
    splash.querySelector('.splash-brand p').textContent = label;
  }

  async function finishStartup() {
    if (startupFinished) return;
    startupFinished = true;
    clearTimeout(startupFallback);
    const splash = $('#startup-splash');
    if (!splash) return;
    setStartupProgress(1);

    const reduced = state.settings.startupAnimation === false ||
      document.body.classList.contains('no-animations') || startupMotion.matches;
    await new Promise(resolve => setTimeout(resolve, reduced ? 80 : Math.max(260, 1080 - (performance.now() - bootStartedAt))));
    if (reduced) { splash.remove(); return; }

    splash.classList.add('splash-intro');
    await new Promise(resolve => setTimeout(resolve, 510));
    const cat = splash.querySelector('.splash-cat');
    const target = $('.side-logo img') || $('.side-logo');
    const sourceBox = cat.getBoundingClientRect();
    const targetBox = target?.getBoundingClientRect();
    if (!sourceBox.width || !targetBox?.width) { splash.remove(); return; }
    const sound = { context: null, complete: false };
    prepareStartupAudio().then(context => {
      if (sound.complete) context?.close().catch(() => {});
      else sound.context = context;
    });

    const x = targetBox.left + targetBox.width / 2;
    const y = targetBox.top + targetBox.height / 2;
    const dx = x - (sourceBox.left + sourceBox.width / 2);
    const dy = y - (sourceBox.top + sourceBox.height / 2);
    const targetScale = targetBox.width / sourceBox.width;
    const crouch = 155;
    const pushOff = 80;
    const airtime = 980;
    const contactTime = crouch + pushOff + airtime;
    const duration = contactTime + 165;
    const sourceX = sourceBox.left + sourceBox.width / 2;
    const sourceY = sourceBox.top + sourceBox.height / 2;
    const clearance = Math.max(4, Math.min(58, sourceBox.top - 9, targetBox.top - 9));
    const apex = Math.min(0, dy) - clearance;
    // The logo can sit above the cat's starting position. Solve the two sides
    // of the parabola so the cat still comes down onto the logo.
    const ascent = Math.sqrt(-apex);
    const descent = Math.sqrt(dy - apex);
    const apexTime = ascent / (ascent + descent);
    const curvature = (ascent + descent) ** 2;
    const edge = Math.max(0, Math.min(3, targetBox.left, targetBox.top, innerWidth - targetBox.right, innerHeight - targetBox.bottom));
    const keepInside = (center, halfSize, limit) =>
      Math.max(edge + halfSize, Math.min(limit - edge - halfSize, center));
    const pose = (ms, xOffset, yOffset, scaleX, scaleY, tilt = 0, easing = 'linear') => {
      const angle = tilt * Math.PI / 180;
      const cos = Math.abs(Math.cos(angle));
      const sin = Math.abs(Math.sin(angle));
      const width = sourceBox.width * scaleX / 2;
      const height = sourceBox.height * scaleY / 2;
      const boundedX = keepInside(sourceX + xOffset, width * cos + height * sin, innerWidth) - sourceX;
      const boundedY = keepInside(sourceY + yOffset, width * sin + height * cos, innerHeight) - sourceY;
      return {
        offset: ms / duration,
        transform: 'translate(' + boundedX + 'px, ' + boundedY + 'px) rotate(' + tilt + 'deg) scale(' + scaleX + ', ' + scaleY + ')',
        easing,
      };
    };
    const keyframes = [
      pose(0, 0, 0, 1, 1, 0, 'ease-in'),
      pose(crouch, 0, sourceBox.height * .10, 1.11, .80, 0, 'ease-out'),
      pose(crouch + pushOff, 0, 0, .94, 1.10),
    ];
    for (let index = 1; index <= 30; index++) {
      const t = index / 30;
      const progress = 1 - (1 - t) ** 1.27;
      const size = 1 + (targetScale - 1) * progress;
      const stretch = Math.max(0, 1 - t / .19);
      const tilt = -13 * Math.sin(2 * Math.PI * t) * (1 - .4 * t);
      const height = apex + curvature * (t - apexTime) ** 2;
      keyframes.push(pose(crouch + pushOff + t * airtime,
        dx * progress, height, size * (1 - .06 * stretch), size * (1 + .10 * stretch), tilt));
    }

    keyframes.push(
      pose(contactTime + 47, dx, dy + targetBox.height * .08, targetScale * 1.11, targetScale * .84, 0, 'ease-out'),
      pose(duration, dx, dy, targetScale, targetScale)
    );

    splash.classList.add('is-leaving-center');
    const jump = cat.animate(keyframes, { duration, fill: 'forwards' });
    const onResize = () => {
      splash.remove();
      jump.cancel();
    };
    window.addEventListener('resize', onResize, { once: true });
    await waitForJumpContact(jump, contactTime);
    if (!splash.isConnected) {
      sound.complete = true;
      sound.context?.close().catch(() => {});
      return;
    }

    const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth-x), Math.max(y, innerHeight-y))) + 8;
    splash.style.setProperty('--splash-x', x + 'px');
    splash.style.setProperty('--splash-y', y + 'px');

    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#fff';
    splash.style.setProperty('--splash-accent', accent);
    playLandingSound(sound.context);
    sound.complete = true;
    if (sound.context) setTimeout(() => sound.context.close().catch(() => {}), 360);
    splash.classList.add('is-landing');
    const reveal = splash.animate(
      [{ '--wave-front': '0px' }, { '--wave-front': (radius + 64) + 'px' }],
      { duration: 900, easing: 'cubic-bezier(.22,.48,.42,1)', fill: 'forwards' }
    );
    await Promise.allSettled([jump.finished, reveal.finished]);
    window.removeEventListener('resize', onResize);
    splash.remove();
  }

  async function boot() {
    if (!api) {
      document.body.innerHTML = '<div style="padding:40px;color:#fff;font:16px Segoe UI">Не удалось загрузить bridge приложения.</div>';
      return;
    }
    bindEvents();
    hydrateIcons(document);


    if (api.cancelDeviceLogin) api.cancelDeviceLogin().catch(() => {});
    startupFallback = setTimeout(finishStartup, 10000);
    try {
      setStartupProgress(.18);
      const bootstrap = await api.getBootstrap();
      loadFavorites();
      state.settings = Object.assign({}, state.settings, bootstrap.settings || {});
      state.hooks.loadHotkeys();
      state.version = bootstrap.version || state.version || '1.2.1';
      // Числа из файла настроек могут прийти строками — приводим к числу,
      // иначе ползунки и кроссфейд ведут себя непредсказуемо после перезапуска.
      ['crossfade', 'trimSilence', 'volume', 'speed', 'uiScale'].forEach((key) => {
        const value = Number(state.settings[key]);
        if (Number.isFinite(value)) state.settings[key] = value;
      });
      if (!['liquid-glass', 'md3e', 'glass-md3e'].includes(state.settings.uiTheme)) state.settings.uiTheme = 'liquid-glass';
      state.settings.themeColors = Object.assign({}, DEFAULT_THEME_COLORS, state.settings.themeColors || {});
      state.settings.themePresets = state.settings.themePresets && typeof state.settings.themePresets === 'object'
        ? state.settings.themePresets : {};
      state.authed = Boolean(bootstrap.authed);
      state.user = bootstrap.user || null;
      state.guest = Boolean(bootstrap.guest) && !state.authed;
      state.downloads = bootstrap.downloads || [];
      state.downloadsFolder = bootstrap.defaultDownloads || '';
      state.booted = true;
      state.translations = parseLanguageFile(state.settings.languageFile || '');
      observeTranslations();
      applyAppearance();
      setStartupProgress(.68);
      updateAuthUI();
      setActiveNav('home');
      document.body.classList.add('is-home-view');
      renderHome();
      const wallpaper = await api.getWallpaper();
      if (wallpaper) setWallpaper(wallpaper);
      if (api.getFont) {
        const font = await api.getFont();
        if (font) applyUserFont(font);
      }
      const homeReady = (async () => {
        if (!state.authed && !state.guest) return;
        if (api.resetWaveSession) await api.resetWaveSession().catch(() => {});
        await loadHome();
      })();
      const ready = Promise.allSettled([homeReady, state.authed ? loadLikes() : null, document.fonts.ready]);
      const animate = state.settings.startupAnimation !== false && !startupMotion.matches && !document.body.classList.contains('no-animations');
      if (animate) {
        setStartupProgress(.84);
        await Promise.race([ready, new Promise(resolve=>setTimeout(resolve,3500))]);
      }
      finishStartup().finally(()=>state.hooks.openOnboarding?.());
      await homeReady;
      applyAudioSettings();
      applyEqualizerSettings();
      updatePlaybackButtons();
      restorePlayback().catch(() => {});
      if (state.settings.sleepMinutes > 0) state.sleepUntil = Date.now() + state.settings.sleepMinutes * 60000;
      if (state.settings.autoCheckUpdates) {
        setTimeout(() => {
          const check = (window.__volnaApp && window.__volnaApp.checkUpdatesAuto) || state.hooks.checkUpdatesAuto;
          if (check) check(true);
        }, 4000);
      }
      if (state.hooks.afterBoot) state.hooks.afterBoot();
    } catch (error) {
      toast('Ошибка запуска: ' + (error.message || error), true);
      renderHome();
      finishStartup();
    }
  }

  window.__volnaApp = {
    readStats, resetStats, statsDate,
    state, api, audio, audioNext, audioEls, deck, $, $$,
    icon, escapeHtml, escapeAttr, toast, formatTime, formatBytes,
    coverStyle, emptyState, trackRow, trackCard, settingSlider,
    parseLanguageFile, applyTranslations, setCustomLanguage, isFavorite, isDisliked,
    applyAppearance, setWallpaper, updateAuthUI, updatePlayer, setPlayingUi,
    startSeedWave,
    updatePlaybackButtons, applyAudioSettings, setQueue, playTrack, playNext, startCrossfade,
    togglePlayPause, toggleShuffleMode, cycleRepeatMode, updateMobilePlayer,
    listForName, findTrack, trackTotalDuration, trackTableHeading, savePlayback, restorePlayback, notifyTrack,
    renderCurrentView, renderHome, renderSearch, renderLikes, renderDownloads, renderSettings,
    switchView, setActiveNav, loadHome, loadLikes, loadMoreWave, autoAppendWaveMoreIfNeeded, refreshDownloads,
    login, logout, enterGuest, closeDeviceModal, downloadTrack, toggleFavorite, toggleDislike, scheduleSettingsSave, flushSettings,
    allThemePresets, applyThemePreset, saveThemePreset, deleteThemePreset, applyUserFont,
    paintRanges, updateRangeFill, onAction, bindEvents, boot,
    syncCurrentRow, readableInk, contrastRatio, relativeLuminance,
    coverShapeGroups: COVER_SHAPE_GROUPS, hooks: state.hooks,
  };

})();

