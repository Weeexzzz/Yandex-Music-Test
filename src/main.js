'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, net, session, Tray, Menu, globalShortcut, nativeImage, clipboard } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawn } = require('node:child_process');

const APP_NAME = 'meoWWave';
const APP_DISPLAY = 'meoWWave';
const DEVELOPER = 'weeexzzz';
const LOGO_PATH = path.join(__dirname, 'assets', 'logo.png');
const DEVICE_VERIFY_URL = 'https://oauth.yandex.ru/device';
const CLIENT_ID = '23cabbbdc6cd418abb4b39c32c41195d';
const CLIENT_SECRET = '53bc75238f0c4d08a118e51fe9203300';
const API_ROOT = 'https://api.music.yandex.net';
const HMAC_SECRET = 'kzqU4XhfCaY6B6JTHODeq5';
const MUSIC_CLIENT = 'YandexMusicDesktopAppWindows/5.129.0';

function prepareProfileDirectory(appData, appName) {
  const destination = path.join(appData, appName);
  const legacy = path.join(appData, 'VolnaMusic');
  let staging;

  function populated(dir) {
    return fs.existsSync(dir) && fs.readdirSync(dir).length > 0;
  }

  try {
    if (populated(destination)) return destination;
    if (!fs.existsSync(legacy)) {
      fs.mkdirSync(destination, { recursive: true });
      return destination;
    }

    staging = fs.mkdtempSync(path.join(appData, '.' + appName + '-migration-'));
    const caches = new Set(['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'Crashpad']);
    fs.cpSync(legacy, staging, {
      recursive: true,
      filter(file) {
        const name = path.basename(file);
        return !caches.has(name) && !/^Singleton/.test(name) && name !== 'LOCK' && !fs.lstatSync(file).isSymbolicLink();
      },
    });

    const settingsFile = path.join(staging, 'settings.json');
    if (fs.existsSync(settingsFile)) {
      try {
        const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8').replace(/^\uFEFF/, ''));
        const relocate = value => {
          if (typeof value !== 'string' || !path.isAbsolute(value)) return value;
          const relative = path.relative(legacy, value);
          if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return value;
          return fs.existsSync(path.join(staging, relative)) ? path.join(destination, relative) : value;
        };
        for (const key of ['wallpaperPath', 'fontFilePath', 'downloadFolder']) {
          if (settings[key]) settings[key] = relocate(settings[key]);
        }
        if (Array.isArray(settings.localMusicFolders)) settings.localMusicFolders = settings.localMusicFolders.map(relocate);
        fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2), 'utf8');
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }

    if (populated(destination)) return destination;
    if (fs.existsSync(destination)) fs.rmdirSync(destination);
    fs.renameSync(staging, destination);
    staging = undefined;
    return destination;
  } catch (error) {
    if (fs.existsSync(destination)) return destination;
    if (!fs.existsSync(legacy)) throw error;
    // An older running version can still have the profile open. Keep its data
    // available and retry migration on the next start.
    console.warn('Папка профиля пока недоступна для переноса:', error.code || error.message);
    return legacy;
  } finally {
    if (staging) {
      try { fs.rmSync(staging, { recursive: true, force: true }); } catch (_) {}
    }
  }
}

app.setName(APP_NAME);
app.setAppUserModelId('com.meowwave.music');
app.setPath('userData', prepareProfileDirectory(app.getPath('appData'), APP_NAME));

const SETTINGS_PATH = path.join(app.getPath('userData'), 'settings.json');
const AUTH_PATH = path.join(app.getPath('userData'), 'auth.json');
const DEVICE_PATH = path.join(app.getPath('userData'), 'device.json');
const WALLPAPER_DIR = path.join(app.getPath('userData'), 'wallpapers');
const FONT_DIR = path.join(app.getPath('userData'), 'fonts');
const FONT_FORMATS = {
  '.ttf': { mime: 'font/ttf', format: 'truetype' },
  '.otf': { mime: 'font/otf', format: 'opentype' },
  '.woff': { mime: 'font/woff', format: 'woff' },
  '.woff2': { mime: 'font/woff2', format: 'woff2' },
};
const DEFAULT_DOWNLOADS = path.join(app.getPath('downloads') || app.getPath('home'), 'meoWWave');
const CRASH_LOG = path.join(app.getPath('userData'), 'crash.log');

function logCrash(kind, error) {
  try {
    const line = '[' + new Date().toISOString() + '] ' + kind + ': ' +
      ((error && error.stack) || (error && error.message) || String(error)) + '\n';
    fs.appendFileSync(CRASH_LOG, line);
  } catch (_) {}
}
process.on('uncaughtException', (error) => logCrash('uncaught', error));
process.on('unhandledRejection', (error) => logCrash('rejection', error));

const LOG_ONCE_INTERVAL = 45000;
const logOnceAt = new Map();
function logOnce(key, message, error) {
  const now = Date.now();
  const previous = logOnceAt.get(key);
  if (previous && now - previous < LOG_ONCE_INTERVAL) return;
  logOnceAt.set(key, now);
  const detail = error ? ': ' + ((error && error.message) || String(error)) : '';
  logCrash('warn:' + key, String(message) + detail);
}

const DEFAULT_SETTINGS = {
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
  wallpaperSaturate: 100,
  startupAnimation: true,
  startupSound: true,
  glassOpacity: 0.9,
  glassBlur: 12,
  sidebarBlur: 24,
  glassTint: '#0d0d0d',
  accent: '#ffffff',
  themeMode: 'custom',
  themePreset: 'mono',
  uiTheme: 'liquid-glass',
  onboardingDone: false,
  themePresets: {},
  themeColors: {
    text: '#f5f5f5', textMuted: '#a6a6a6', background: '#050505', backgroundAlt: '#121212',
    surface: 'rgba(18, 18, 18, 0.62)', surfaceAlt: 'rgba(24, 24, 24, 0.88)',
    border: 'rgba(255, 255, 255, 0.12)', sidebar: 'rgba(255, 255, 255, 0.03)',
    sidebarButton: 'transparent', sidebarButtonHover: 'rgba(255, 255, 255, 0.09)',
    sidebarButtonActive: '#ffffff', accent: '#ffffff', player: '#0d0d0d',
    playerText: '#f5f5f5', lyricsBg: 'rgba(255, 255, 255, 0.04)',
    lyricsText: 'rgba(245, 245, 245, 0.38)', lyricsActive: '#ffffff',
  },
  coverTheme: 'off',
  manualThemeKeys: [],
  compact: false,
  showWave: true,

  // Внешний вид
  theme: 'dark',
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

  // Текст и шрифты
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

  // Расположение действий плеера
  actionPlacement: 'split',
  actionOrder: 'dislike-first',
  splitMigrationDone: false,
  appleMaterialsMigrationDone: false,
  glassRangeV104Done: false,
  playerLayout: {
    cover: true, title: true, artist: true, progress: true,
    controls: true, volume: true, like: true, dislike: true, shuffle: true, repeat: true,
  },

  // Воспроизведение
  volume: 82,
  shuffle: false,
  repeat: 'off',
  crossfade: 0,
  trimSilence: 0,
  speed: 1,
  autostart: false,
  preloadNext: true,
  sleepMinutes: 0,
  visualizerMode: 'bars',
  equalizerEnabled: false,
  equalizerPreset: 'flat',
  equalizerBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],

  // Библиотека и каталог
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

  // Тексты и Genius
  geniusToken: '',
  lyricsSource: 'auto',

  // Система
  minimizeToTray: false,
  fullscreenStyle: 'cover',
  globalHotkeys: false,
  hotkeys: {},
  discordEnabled: false,
  discordClientId: '',
  togetherEnabled: false,
  togetherNick: '',
  togetherHost: false,
  autoCheckUpdates: true,
  lastUpdateCheckAt: 0,
  skipVersion: '',
};

const IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
};

let mainWindow = null;
let authWindow = null;
let authToken = null;
let authUser = null;
let settingsHook = null;

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function writeJson(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
    return true;
  } catch (error) {
    logOnce('write', '[volna] write failed ' + file, error);
    return false;
  }
}

function getDeviceId() {
  const stored = readJson(DEVICE_PATH, null);
  if (stored && stored.id) return stored.id;
  const id = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
  writeJson(DEVICE_PATH, { id });
  return id;
}

function getSettings() {
  const stored = readJson(SETTINGS_PATH, {});
  const existingSettings = Boolean(stored && Object.keys(stored).length);
  const result = Object.assign({}, DEFAULT_SETTINGS, stored || {});
  delete result.cornerRadius;
  result.actionOrder = 'dislike-first';
  /* Онбординг показываем только на чистой установке. У тех, кто уже
     пользовался приложением, окно настроек не должно всплывать после
     обновления — просто помечаем миграцию завершённой. */
  if (!Object.prototype.hasOwnProperty.call(stored || {}, 'onboardingDone')) {
    result.onboardingDone = existingSettings;
  }
  if (!['liquid-glass', 'md3e', 'glass-md3e'].includes(result.uiTheme)) result.uiTheme = 'liquid-glass';
  if (!result.splitMigrationDone) {
    if (!stored || !stored.actionPlacement || stored.actionPlacement === 'right') result.actionPlacement = 'split';
    result.splitMigrationDone = true;
    writeJson(SETTINGS_PATH, result);
  }
  if (!result.appleMaterialsMigrationDone) {
    if (Number(result.glassOpacity) < 0.42) result.glassOpacity = DEFAULT_SETTINGS.glassOpacity;
    if (Number(result.glassBlur) < 16) result.glassBlur = DEFAULT_SETTINGS.glassBlur;
    delete result.wallpaperTheme;
    result.appleMaterialsMigrationDone = true;
    writeJson(SETTINGS_PATH, result);
  }
  if (!result.blurCleanupV2Done) {
    if (Number(result.glassOpacity) > 0.45) result.glassOpacity = 0.40;
    if (Number(result.glassBlur) > 12) result.glassBlur = 10;
    result.blurCleanupV2Done = true;
    writeJson(SETTINGS_PATH, result);
  }
  if (!result.crispSurfacesV3Done) {
    if (Number(result.glassOpacity) < 0.55) result.glassOpacity = 0.55;
    if (Number(result.glassBlur) > 14) result.glassBlur = 12;
    const tintHex = String(result.glassTint || '').replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(tintHex)) {
      const red = parseInt(tintHex.slice(0, 2), 16);
      const green = parseInt(tintHex.slice(2, 4), 16);
      const blue = parseInt(tintHex.slice(4, 6), 16);
      if (red > 140 && green < 90 && blue < 90) result.glassTint = '#0d0d0d';
    }
    result.crispSurfacesV3Done = true;
    writeJson(SETTINGS_PATH, result);
  }
  if (!result.glassRangeV104Done) {
    result.glassOpacity = 0.9;
    result.glassRangeV104Done = true;
    writeJson(SETTINGS_PATH, result);
  }
  if (result.coverTheme === true) result.coverTheme = 'dark';
  else if (result.coverTheme !== 'light' && result.coverTheme !== 'dark') result.coverTheme = 'off';
  normalizeSettingsNumbers(result);
  return result;
}

const NUMERIC_SETTING_RANGES = {
  crossfade: [0, 12],
  trimSilence: [0, 15],
  volume: [0, 100],
  speed: [0.25, 3],
  uiScale: [80, 150],
  glassOpacity: [0, 1],
  glassBlur: [0, 48],
  sidebarBlur: [0, 48],
  wallpaperDim: [0, 90],
  wallpaperOpacity: [0, 100],
  wallpaperBlur: [0, 48],
  wallpaperSaturate: [0, 200],
  wallpaperScale: [20, 400],
  wallpaperScaleX: [20, 400],
  wallpaperScaleY: [20, 400],
  wallpaperPositionX: [0, 100],
  wallpaperPositionY: [0, 100],
  textFontSize: [70, 160],
  textWeight: [300, 900],
  textLetterSpacing: [-2, 8],
  textLineHeight: [80, 180],
  textShadow: [0, 24],
  textGlow: [0, 40],
  textGradientAngle: [0, 360],
  sleepMinutes: [0, 180],
};

function normalizeSettingsNumbers(settings) {
  Object.keys(NUMERIC_SETTING_RANGES).forEach((key) => {
    if (!(key in settings)) return;
    const range = NUMERIC_SETTING_RANGES[key];
    const value = Number(settings[key]);
    const fallback = Number(DEFAULT_SETTINGS[key]);
    const base = Number.isFinite(value) ? value : (Number.isFinite(fallback) ? fallback : range[0]);
    settings[key] = Math.min(range[1], Math.max(range[0], base));
  });
  return settings;
}

function saveSettings(patch) {
  const allowed = {};
  const source = patch || {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (Object.prototype.hasOwnProperty.call(source, key)) allowed[key] = source[key];
  }
  const next = normalizeSettingsNumbers(Object.assign(getSettings(), allowed));
  writeJson(SETTINGS_PATH, next);
  return next;
}

function loadAuth() {
  const stored = readJson(AUTH_PATH, null);
  if (!stored || !stored.token) return;
  if (stored.expiresAt && Date.now() > stored.expiresAt) {
    clearAuth();
    return;
  }
  authToken = stored.token;
  authUser = stored.user || null;
}

function saveAuth(token, user, expiresIn) {
  resetWaveStation();
  authToken = token;
  authUser = user || null;
  const expiresAt = expiresIn ? Date.now() + Number(expiresIn) * 1000 : null;
  writeJson(AUTH_PATH, { token, user: authUser, expiresAt });
  notifyAuth();
}

function clearAuth() {
  authToken = null;
  authUser = null;
  resetWaveStation();
  try { fs.unlinkSync(AUTH_PATH); } catch (_) {}
  notifyAuth();
}

function notifyAuth() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('volna:auth-changed', {
      authed: !!authToken,
      user: authUser,
      guest: !authToken && !!getSettings().guest,
    });
  }
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

function apiHeaders() {
  const headers = {
    'X-Yandex-Music-Client': MUSIC_CLIENT,
    'X-Yandex-Music-Frontend': 'new',
    'X-Yandex-Music-Without-Invocation-Info': '1',
  };
  if (authToken) headers.Authorization = 'OAuth ' + authToken;
  return headers;
}

async function apiFetch(pathname, options) {
  const opts = options || {};
  const headers = Object.assign({}, apiHeaders(), opts.headers || {});
  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener('abort', forwardAbort);
  }
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeout || 20000);
  try {
    const response = await net.fetch(API_ROOT + pathname, Object.assign({}, opts, {
      headers,
      session: session.defaultSession,
      signal: controller.signal,
    }));
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    if (response.status === 401) {
      if (authToken) {
        clearAuth();
        throw new Error('Сессия истекла — войдите заново');
      }
      throw new Error('Гостевой доступ ограничен для этого раздела');
    }
    if (!response.ok) {
      const message = (json && (json.message || (json.error && json.error.message))) || ('HTTP ' + response.status);
      throw new Error(message);
    }
    if (!json) throw new Error('Сервер вернул не JSON');
    return json;
  } catch (error) {
    if (timedOut) throw new Error('Сервер не ответил вовремя');
    throw error;
  } finally {
    clearTimeout(timer);
    if (opts.signal) opts.signal.removeEventListener('abort', forwardAbort);
  }
}

function unwrap(json) {
  if (json && typeof json === 'object' && Object.prototype.hasOwnProperty.call(json, 'result')) {
    return json.result;
  }
  return json;
}

function normalizeCover(uri) {
  if (!uri) return '';
  let value = String(uri);
  if (value.startsWith('http://') || value.startsWith('https://')) {
    return value.replace('%%', '600x600');
  }
  return ('https://' + value.replace(/^\/+/, '')).replace('%%', '600x600');
}

function normalizeTrack(raw) {
  if (!raw || !raw.id) return null;
  const albums = Array.isArray(raw.albums) ? raw.albums : [];
  const album = albums[0] || {};
  const artists = (raw.artists || []).map((item) => item && item.name).filter(Boolean);
  const artistsIds = (raw.artists || []).map((item) => item && item.id ? String(item.id) : '').filter(Boolean);
  return {
    id: String(raw.id),
    title: raw.title || 'Без названия',
    artists,
    artist: artists.join(', ') || 'Неизвестный исполнитель',
    artistsIds,
    artistId: artistsIds[0] || null,
    album: album.title || '',
    genre: String(album.genre || raw.genre || ''),
    mood: String(raw.mood || album.mood || ''),
    ai: raw.isAi === true || raw.ai === true,
    albumId: album.id ? String(album.id) : null,
    year: album.year || null,
    trackNumber: album.trackPosition && album.trackPosition.index ? album.trackPosition.index : null,
    cover: normalizeCover(raw.coverUri || raw.ogImage || albums.find(a=>a?.coverUri)?.coverUri || ''),
    duration: Number(raw.durationMs) || 0,
    explicit: Boolean(raw.contentWarning),
    available: raw.available !== false,
  };
}

// Music returns different avatar fields depending on account type. Only
// display Yandex-hosted images and keep the original size placeholder usable.
function accountPhoto(info) {
  if (!info || info.is_avatar_empty || info.isAvatarEmpty) return '';
  const src = info.avatarUri || info.avatarUrl || info.avatar_url || info.avatarURL || info.avatar?.uri || info.avatar?.url || (typeof info.avatar==='string' ? info.avatar : '');
  if (typeof src==='string' && src) {
    try {
      const url = new URL(src.replace(/^\/\//,'').replace(/^(?:https?:\/\/)?/,'https://').replace('%%','islands-200'));
      if (/^avatars(?:\.mds)?\.yandex\.(net|ru)$/.test(url.hostname) && !url.username && !url.password) return url.href;
    } catch {}
  }
  const id = info.default_avatar_id || info.avatarId || info.avatarHash || info.defaultAvatarId || info.default_avatar_id || info.avatar?.id;
  return id && /^[\w-]+(?:\/[\w-]+)*$/.test(String(id))
    ? 'https://avatars.yandex.net/get-yapic/' + id + '/islands-200' : '';
}

async function profilePhoto() {
  const account = authUser;
  if (!account?.uid || !authToken) return null;
  let avatar = account.avatar;
  try {
    // The existing sign-in may not include permission to read the Yandex ID photo.
    const response = await net.fetch('https://login.yandex.ru/info?format=json', {
      headers:{Authorization:apiHeaders().Authorization},redirect:'error',
      signal:AbortSignal.timeout(4500)
    });
    if (!response.ok) throw Error();
    const profile = await response.json();
    if (String(profile.id)!==String(account.uid)) return null;
    avatar = accountPhoto(profile) || avatar;
  } catch { /* Music profile may still have the photo. */ }
  if(!avatar && account===authUser){
    try{
      const data=unwrap(await apiFetch('/users/'+encodeURIComponent(account.uid),{timeout:4000}));
      const user=data?.user||data;
      if(String(user?.uid||user?.id)===String(account.uid))avatar=accountPhoto(user);
    }catch{}
  }
  if (account!==authUser) return null;
  return {uid:account.uid,avatar};
}

async function getAccount() {
  if (!authToken) return null;
  const json = await apiFetch('/account/status');
  const data = unwrap(json) || {};
  const account = data.account || data;
  if (!account || !account.uid) return null;
  const avatar = accountPhoto(account) || accountPhoto(data);
  authUser = {
    uid: account.uid,
    login: account.login || '',
    name: account.displayName || account.firstName || account.login || 'Слушатель',
    avatar,
    plus: Boolean((data.plus && data.plus.hasPlus) || account.hasPlus || account.hasMusicSubscription),
  };
  if (authToken) {
    const stored = readJson(AUTH_PATH, {}) || {};
    writeJson(AUTH_PATH, Object.assign({}, stored, { token: authToken, user: authUser }));
  }
  return authUser;
}

async function searchTracks(text) {
  const query = String(text || '').trim();
  if (!query) return [];
  const json = await apiFetch('/search?' + new URLSearchParams({
    text: query,
    type: 'track',
    page: '0',
    'page-size': '30',
  }).toString());
  const data = unwrap(json) || {};
  const results = data.tracks && data.tracks.results;
  return (results || []).map(normalizeTrack).filter(Boolean);
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

async function getLikedTracks() {
  if (!authToken) return [];
  const user = authUser || await getAccount();
  if (!user) return [];
  const likes = await apiFetch('/users/' + user.uid + '/likes/tracks?limit=10000');
  const data = unwrap(likes) || {};
  const library = data.library || data;
  const ids = ((library && library.tracks) || [])
    .map((item) => String(item.id || item.trackId || ''))
    .filter(Boolean);
  if (!ids.length) return [];
  const chunks = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const grouped = await mapWithConcurrency(chunks, 4, async (chunk) => {
    try {
      const json = await apiFetch('/tracks?trackIds=' + chunk.join(','));
      const list = unwrap(json);
      return Array.isArray(list) ? list : [];
    } catch (error) {
      logOnce('tracks-chunk', '[volna] tracks chunk failed', error);
      return [];
    }
  });
  const tracks = [];
  for (const list of grouped) {
    for (const raw of list) {
      const track = normalizeTrack(raw);
      if (track) tracks.push(track);
    }
  }
  return tracks;
}

// Keep the cursor and the exclusion list on the same station. Responses from
// an old station can finish in flight without modifying the current station.
let waveStation = null;
function resetWaveStation() { waveStation = null; }

async function readStationPage(station,timeout) {
  const personal = station.key === 'user:onyourwave';
  let response;
  if (personal) {
    const url = station.session
      ? '/rotor/session/' + encodeURIComponent(station.session) + '/tracks'
      : '/rotor/session/new';
    const body = station.session
      ? { queue: [...station.seen].slice(-300) }
      : { seeds: [station.key], includeTracksInResponse: true };
    response = await apiFetch(url, {
      method: 'POST', timeout, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
  } else {
    const query = station.batch && station.session ? '?' + new URLSearchParams({
      'batch-id': station.batch, 'radio-session-id': station.session
    }) : '';
    response = await apiFetch('/rotor/station/' + station.key + '/tracks' + query,{timeout});
  }
  if (station !== waveStation) return;
  const data = unwrap(response) || response || {};
  station.batch = data.batchId || station.batch;
  station.session = data.radioSessionId || station.session;
  for (const raw of data.sequence || []) {
    const track = normalizeTrack(raw?.track || raw);
    if (!track?.id || station.seen.has(track.id)) continue;
    station.seen.add(track.id);
    station.pending.push(track);
  }
  if (data.terminated || data.unknownSession) {
    station.batch = null;
    station.session = null;
  }
}

async function requestWave(options, limit) {
  if (!authToken && !getSettings().guest) return { ok:false, tracks:[] };
  const genre = String(options?.genre || '').trim().toLowerCase();
  const key = genre && /^[a-z0-9_-]{1,60}$/.test(genre)
    ? 'genre:' + genre : (authToken ? 'user:onyourwave' : 'genre:pop');
  if (waveStation?.key !== key) {
    waveStation = { key, session:null, batch:null, seen:new Set(), pending:[], loading:null };
  }
  const station = waveStation;
  if (station.loading) return station.loading;
  station.loading = (async () => {
    let error = '';
    const deadline=Date.now()+6500;
    for (let page=0; page<3 && station.pending.length<limit; page++) {
      if (waveStation !== station || Date.now() >= deadline) break;
      try {
        const before=station.pending.length;
        await readStationPage(station,Math.max(1,deadline-Date.now()));
        if (station.pending.length===before && page>0) {
          station.session=station.batch=null;
          break;
        }
        if (!station.session) break;
      } catch (e) {
        error = e.message || String(e);
        station.session = station.batch = null;
        break;
      }
    }
    const tracks = station.pending.splice(0,limit);
    while (station.seen.size > 1200) station.seen.delete(station.seen.values().next().value);
    return { ok:!error || tracks.length>0, tracks, error };
  })();
  try { return await station.loading; }
  finally { station.loading = null; }
}


// Волна по конкретному треку или исполнителю: отдельная сессия с сидом.
async function fetchSeedWaveTracks({type,id,session,queue}) {
  if (!id) throw Error('Нет источника волны');
  const seed = (type === 'artist' ? 'artist:' : 'track:') + String(id);
  const url = session ? '/rotor/session/' + encodeURIComponent(session) + '/tracks' : '/rotor/session/new';
  const body = session ? {queue:queue.slice(-300)} : {seeds:[seed],includeTracksInResponse:true};
  const json = await apiFetch(url, {method:'POST',timeout:8500,
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data = unwrap(json) || json || {};
  const tracks = (data.sequence || []).map(raw=>normalizeTrack(raw?.track || raw)).filter(t=>t?.id);
  return {ok:true,session:data.radioSessionId || session || null,tracks};
}
function getFileInfo(trackId, quality, codecs, transports) {
  const ts = Math.floor(Date.now() / 1000);
  const data = '' + ts + trackId + quality + codecs.join('') + transports.join('');
  const sign = crypto.createHmac('sha256', HMAC_SECRET).update(data).digest('base64').slice(0, -1);
  const params = new URLSearchParams({
    ts: String(ts),
    trackId: String(trackId),
    quality,
    codecs: codecs.join(','),
    transports: transports.join(','),
    sign,
  });
  return apiFetch('/get-file-info?' + params.toString());
}

function extractDownloadInfo(json) {
  return (json && (json.downloadInfo || (json.result && json.result.downloadInfo))) || null;
}

async function getStreamUrl(trackId, quality) {
  if (!authToken && !getSettings().guest) throw new Error('Сначала войдите в аккаунт');
  // Без аккаунта Яндекс отдаёт только 30-секундное превью.
  const streamQuality = authToken ? (quality || 'hq') : 'preview';
  const json = await getFileInfo(trackId, streamQuality, ['mp3'], ['raw']);
  const info = extractDownloadInfo(json);
  if (!info) throw new Error('Не удалось получить ссылку на трек');
  const url = info.url || (Array.isArray(info.urls) && info.urls[0]) || info.downloadURL;
  if (!url) throw new Error('Нет ссылки на аудио');
  const preview = streamQuality === 'preview' || info.quality === 'preview' || /preview\.mp3/i.test(String(url));
  return { url, codec: info.codec || 'mp3', bitrate: info.bitrate || 0, preview };
}

function sanitizeName(value) {
  return String(value || 'track')
    .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160) || 'track';
}

function uniquePath(folder, base, ext) {
  let candidate = path.join(folder, base + '.' + ext);
  let index = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(folder, base + ' (' + index + ').' + ext);
    index += 1;
  }
  return candidate;
}

function decryptAudio(buffer, info) {
  if (info.transport === 'encraw' && info.key) {
    const key = Buffer.from(info.key, 'hex');
    if (![16, 24, 32].includes(key.length)) throw new Error('Некорректный ключ шифрования');
    const decipher = crypto.createDecipheriv('aes-' + (key.length * 8) + '-ctr', key, Buffer.alloc(16));
    return Buffer.concat([decipher.update(buffer), decipher.final()]);
  }
  return buffer;
}

function textFrame(id, text) {
  const content = Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(String(text || ''), 'utf16le')]);
  const header = Buffer.alloc(10);
  header.write(id, 0, 4, 'ascii');
  header.writeUInt32BE(content.length, 4);
  return Buffer.concat([header, content]);
}

function coverFrame(cover) {
  const body = Buffer.concat([
    Buffer.from([0]),
    Buffer.from('image/jpeg\0', 'ascii'),
    Buffer.from([3]),
    Buffer.from([0]),
    cover,
  ]);
  const header = Buffer.alloc(10);
  header.write('APIC', 0, 4, 'ascii');
  header.writeUInt32BE(body.length, 4);
  return Buffer.concat([header, body]);
}

function buildId3(meta, cover) {
  const frames = [];
  if (meta.title) frames.push(textFrame('TIT2', meta.title));
  if (meta.artists && meta.artists.length) frames.push(textFrame('TPE1', meta.artists.join(', ')));
  if (meta.album) frames.push(textFrame('TALB', meta.album));
  if (meta.year) frames.push(textFrame('TYER', meta.year));
  if (meta.track) frames.push(textFrame('TRCK', meta.track));
  if (cover) frames.push(coverFrame(cover));
  frames.push(Buffer.alloc(1024));
  const body = Buffer.concat(frames);
  const header = Buffer.alloc(10);
  header.write('ID3', 0, 3, 'ascii');
  header[3] = 3;
  header[4] = 0;
  header[6] = (body.length >> 21) & 0x7f;
  header[7] = (body.length >> 14) & 0x7f;
  header[8] = (body.length >> 7) & 0x7f;
  header[9] = body.length & 0x7f;
  return Buffer.concat([header, body]);
}

async function downloadTrack(payload) {
  const guest = !authToken && getSettings().guest;
  if (!authToken && !guest) return { ok: false, error: 'Сначала войдите в аккаунт' };
  if (!payload || !payload.trackId) return { ok: false, error: 'Не указан трек' };

  const settings = getSettings();
  const quality = guest
    ? 'preview'
    : (['lossless', 'hq', 'nq'].includes(payload.quality) ? payload.quality : settings.quality);
  const json = await getFileInfo(payload.trackId, quality || 'hq', ['mp3'], guest ? ['raw'] : ['encraw', 'raw']);
  const info = extractDownloadInfo(json);
  if (!info) return { ok: false, error: 'Сервер не вернул файл' };

  const urls = [];
  if (Array.isArray(info.urls)) urls.push(...info.urls);
  if (info.url) urls.push(info.url);
  if (info.downloadURL) urls.push(info.downloadURL);
  if (!urls.length) return { ok: false, error: 'Нет ссылки на файл' };

  let audio = null;
  let lastError = null;
  for (const url of urls) {
    try {
      const response = await net.fetch(url, { headers: apiHeaders() });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      audio = Buffer.from(await response.arrayBuffer());
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!audio) throw lastError || new Error('Не удалось скачать аудио');

  const decrypted = decryptAudio(audio, info);
  let cover = null;
  const coverUri = payload.cover;
  if (coverUri) {
    try {
      const coverUrl = normalizeCover(coverUri);
      const response = await net.fetch(coverUrl, { headers: apiHeaders() });
      if (response.ok) cover = Buffer.from(await response.arrayBuffer());
    } catch (_) {}
  }

  const folder = settings.downloadFolder || DEFAULT_DOWNLOADS;
  fs.mkdirSync(folder, { recursive: true });
  const artists = (payload.artists || []).filter(Boolean).join(', ');
  const title = payload.title || ('track-' + payload.trackId);
  const base = sanitizeName(artists ? artists + ' — ' + title : title);
  const codec = String(info.codec || 'mp3').toLowerCase();
  const ext = codec.includes('flac') ? 'flac' : codec.includes('aac') || codec.includes('m4a') ? 'm4a' : 'mp3';
  const target = uniquePath(folder, base, ext);
  const data = ext === 'mp3'
    ? Buffer.concat([buildId3({
      title,
      artists: payload.artists,
      album: payload.album,
      year: payload.year,
      track: payload.trackNumber,
    }, cover), decrypted])
    : decrypted;
  fs.writeFileSync(target, data);
  return { ok: true, path: target, size: data.length };
}

function listDownloads() {
  const settings = getSettings();
  const folder = settings.downloadFolder || DEFAULT_DOWNLOADS;
  try {
    return fs.readdirSync(folder)
      .filter((name) => /\.(mp3|flac|m4a|aac|wav|ogg)$/i.test(name))
      .map((name) => {
        const full = path.join(folder, name);
        const stat = fs.statSync(full);
        return { name, path: full, size: stat.size, mtimeMs: stat.mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .slice(0, 200);
  } catch (_) {
    return [];
  }
}

function getLocalAudio(filePath) {
  const settings = getSettings();
  const folder = path.resolve(settings.downloadFolder || DEFAULT_DOWNLOADS);
  const resolved = path.resolve(String(filePath || ''));
  if (!resolved.startsWith(folder + path.sep)) throw new Error('Файл вне папки загрузок');
  const ext = path.extname(resolved).toLowerCase();
  const mime = ext === '.flac' ? 'audio/flac' : ext === '.wav' ? 'audio/wav' : ext === '.ogg' ? 'audio/ogg' : 'audio/mpeg';
  const data = fs.readFileSync(resolved).toString('base64');
  return { dataUrl: 'data:' + mime + ';base64,' + data };
}

/* ------------------------------------------------------------------ */
/* Wallpaper                                                           */
/* ------------------------------------------------------------------ */

const VIDEO_WALLPAPER_EXTS = new Set(['.mp4', '.webm']);

function wallpaperPayload(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const ext = path.extname(filePath).toLowerCase();
    if (VIDEO_WALLPAPER_EXTS.has(ext)) {
      return {
        path: filePath,
        kind: 'video',
        url: 'file:///' + filePath.replace(/\\/g, '/').replace(/^\/+/, ''),
      };
    }
    const mime = IMAGE_MIME[ext] || 'application/octet-stream';
    return {
      path: filePath,
      kind: 'image',
      dataUrl: 'data:' + mime + ';base64,' + fs.readFileSync(filePath).toString('base64'),
    };
  } catch (_) {
    return null;
  }
}

async function pickWallpaper() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Обои для meoWWave (фото, GIF или видео)',
    properties: ['openFile'],
    filters: [
      { name: 'Фото, GIF и видео', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'mp4', 'webm'] },
      { name: 'Видео-обои', extensions: ['mp4', 'webm'] },
      { name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] },
      { name: 'Все файлы', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const source = result.filePaths[0];
  const stat = fs.statSync(source);
  const ext = path.extname(source).toLowerCase() || '.png';
  const maxBytes = VIDEO_WALLPAPER_EXTS.has(ext) ? 80 * 1024 * 1024 : 25 * 1024 * 1024;
  if (stat.size > maxBytes) throw new Error('Файл слишком большой (максимум ' + (VIDEO_WALLPAPER_EXTS.has(ext) ? '80' : '25') + ' МБ)');
  fs.mkdirSync(WALLPAPER_DIR, { recursive: true });
  const target = path.join(WALLPAPER_DIR, 'wallpaper-' + Date.now() + ext);
  fs.copyFileSync(source, target);
  const settings = getSettings();
  if (settings.wallpaperPath && settings.wallpaperPath !== target) {
    try { fs.unlinkSync(settings.wallpaperPath); } catch (_) {}
  }
  saveSettings({ wallpaperPath: target });
  return wallpaperPayload(target);
}

function clearWallpaper() {
  const settings = getSettings();
  if (settings.wallpaperPath) {
    try { fs.unlinkSync(settings.wallpaperPath); } catch (_) {}
  }
  saveSettings({ wallpaperPath: null });
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Пользовательский шрифт                                              */
/* ------------------------------------------------------------------ */

function fontPayload(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const settings = getSettings();
  const ext = path.extname(filePath).toLowerCase();
  const info = FONT_FORMATS[ext];
  if (!info) return null;
  try {
    return {
      path: filePath,
      family: settings.fontFileFamily || 'MeoFont',
      format: info.format,
      fileName: path.basename(filePath),
      dataUrl: 'data:' + info.mime + ';base64,' + fs.readFileSync(filePath).toString('base64'),
    };
  } catch (_) {
    return null;
  }
}

async function pickFont() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Выбрать шрифт интерфейса',
    properties: ['openFile'],
    filters: [
      { name: 'Шрифты', extensions: ['ttf', 'otf', 'woff', 'woff2'] },
      { name: 'Все файлы', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const source = result.filePaths[0];
  const ext = path.extname(source).toLowerCase();
  if (!FONT_FORMATS[ext]) throw new Error('Поддерживаются TTF, OTF, WOFF и WOFF2');
  const stat = fs.statSync(source);
  if (stat.size > 20 * 1024 * 1024) throw new Error('Файл шрифта слишком большой (максимум 20 МБ)');
  fs.mkdirSync(FONT_DIR, { recursive: true });
  for (const name of fs.readdirSync(FONT_DIR)) {
    try { fs.unlinkSync(path.join(FONT_DIR, name)); } catch (_) {}
  }
  const target = path.join(FONT_DIR, 'interface-font' + ext);
  fs.copyFileSync(source, target);
  saveSettings({
    fontFilePath: target,
    fontFileName: path.basename(source),
    fontFileFormat: ext.slice(1),
  });
  return fontPayload(target);
}

function clearFont() {
  const settings = getSettings();
  if (settings.fontFilePath) {
    try { fs.unlinkSync(settings.fontFilePath); } catch (_) {}
  }
  saveSettings({ fontFilePath: null, fontFileName: '', fontFileFormat: '' });
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* OAuth                                                               */
/* ------------------------------------------------------------------ */

function parseOAuthRedirect(rawUrl) {
  if (!rawUrl || !String(rawUrl).startsWith('music-application://desktop/oauth')) return null;
  let parsed;
  try { parsed = new URL(rawUrl); } catch (_) { return null; }
  const hash = new URLSearchParams((parsed.hash || '').replace(/^#/, ''));
  const query = parsed.searchParams;
  const token = hash.get('access_token') || query.get('access_token');
  const expiresIn = hash.get('expires_in') || query.get('expires_in');
  const state = hash.get('state') || query.get('state');
  const error = hash.get('error') || query.get('error');
  return { token, expiresIn, state, error };
}

function loginWithYandex() {
  if (authWindow && !authWindow.isDestroyed()) {
    authWindow.focus();
    return Promise.resolve({ authed: !!authToken, user: authUser });
  }

  return new Promise((resolve) => {
    const state = crypto.randomBytes(8).toString('hex');
    const redirectUri = 'music-application://desktop/oauth?redirectUri=&language=ru';
    const authUrl = 'https://oauth.yandex.ru/authorize?' + new URLSearchParams({
      response_type: 'token',
      display: 'popup',
      client_id: CLIENT_ID,
      redirect_uri: redirectUri,
      state,
      origin: 'music_desktop',
      language: 'ru',
      scope: 'music:content music:read music:write',
    }).toString();

    let settled = false;
    const finish = async (result) => {
      if (settled) return;
      settled = true;
      if (authWindow && !authWindow.isDestroyed()) authWindow.close();
      authWindow = null;
      if (result && result.token) {
        try {
          authToken = result.token;
          authUser = await getAccount();
          saveAuth(result.token, authUser, result.expiresIn);
          resolve({ authed: true, user: authUser });
        } catch (error) {
          authToken = null;
          authUser = null;
          resolve({ authed: false, error: error.message || String(error) });
        }
      } else {
        resolve({ authed: false, error: result && result.error ? result.error : null });
      }
    };

    authWindow = new BrowserWindow({
      width: 520,
      height: 720,
      minWidth: 420,
      minHeight: 560,
      parent: mainWindow,
      modal: false,
      show: false,
      title: 'Вход в meoWWave',
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        partition: 'persist:volna-auth',
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    const inspectUrl = (event, url) => {
      const parsed = parseOAuthRedirect(url);
      if (!parsed) return false;
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      finish(parsed);
      return true;
    };

    authWindow.webContents.on('will-navigate', inspectUrl);
    authWindow.webContents.on('will-redirect', inspectUrl);
    authWindow.webContents.on('did-start-navigation', (_event, url) => inspectUrl(null, url));
    authWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (inspectUrl(null, url)) return { action: 'deny' };
      return { action: 'allow' };
    });

    authWindow.once('ready-to-show', () => authWindow.show());
    authWindow.on('closed', () => {
      authWindow = null;
      if (!settled) {
        settled = true;
        resolve({ authed: false, error: null });
      }
    });
    authWindow.loadURL(authUrl).catch((error) => {
      finish({ error: error.message || String(error) });
    });
  });
}

/* Вход по коду, как на другом устройстве (Yandex Device Authorization). */
let deviceLogin = null;
let deviceLoginStarting = false;
let deviceLoginCancelRequested = false;
let deviceLoginStartAbort = null;

function cancelledDeviceResult() {
  return { ok: false, authed: false, cancelled: true };
}

async function postOAuthForm(endpoint, params, timeoutMs, externalSignal) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onAbort);
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs || 15000);
  try {
    const response = await net.fetch('https://oauth.yandex.ru' + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      signal: controller.signal,
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    return { response, json, text };
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
  }
}

function cancelDeviceLogin() {
  if (deviceLogin) {
    const session = deviceLogin;
    deviceLogin = null;
    session.cancelled = true;
    if (session.timer) clearTimeout(session.timer);
    session.timer = null;
    if (session.abort) session.abort.abort();
    session.finish(cancelledDeviceResult());
    deviceLoginCancelRequested = false;
    if (deviceLoginStartAbort) deviceLoginStartAbort.abort();
    return { ok: true, cancelled: true };
  }
  if (deviceLoginStarting || deviceLoginStartAbort) {
    // Код ещё запрашивается — прервём запрос, чтобы промис завершился сразу.
    deviceLoginCancelRequested = true;
    if (deviceLoginStartAbort) deviceLoginStartAbort.abort();
    return { ok: true, cancelled: true, pending: true };
  }
  return { ok: true, cancelled: false };
}

function loginWithDeviceCode() {
  if (deviceLogin || deviceLoginStarting) {
    return Promise.resolve({ ok: false, authed: false, error: 'Код уже запрошен' });
  }
  deviceLoginStarting = true;
  deviceLoginCancelRequested = false;
  const startAbort = new AbortController();
  deviceLoginStartAbort = startAbort;
  return (async () => {
    let started;
    try {
      started = await postOAuthForm('/device/code', {
        client_id: CLIENT_ID,
        device_id: getDeviceId(),
        device_name: 'meoWWave на ' + (os.hostname() || 'устройстве'),
        scope: 'music:content music:read music:write',
      }, 15000, startAbort.signal);
    } catch (error) {
      if (deviceLoginCancelRequested || startAbort.signal.aborted) return cancelledDeviceResult();
      return { ok: false, authed: false, error: error.message || String(error) };
    } finally {
      if (deviceLoginStartAbort === startAbort) deviceLoginStartAbort = null;
    }
    if (deviceLoginCancelRequested || app.isQuitting) return cancelledDeviceResult();
    const details = started.json || {};
    if (!started.response.ok || !details.device_code || !details.user_code) {
      return {
        ok: false,
        authed: false,
        error: details.error_description || details.error || ('HTTP ' + started.response.status),
      };
    }

    if (deviceLoginCancelRequested || app.isQuitting) return cancelledDeviceResult();
    const interval = Math.max(5, Number(details.interval) || 5);
    const expiresAt = Date.now() + (Number(details.expires_in) || 300) * 1000;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('volna:device-code', {
        userCode: details.user_code,
        verificationUrl: details.verification_url || DEVICE_VERIFY_URL,
        expiresIn: Number(details.expires_in) || 300,
        interval,
      });
    }

    return new Promise((resolve) => {
      const session = {
        deviceCode: details.device_code,
        interval,
        expiresAt,
        timer: null,
        cancelled: false,
        abort: new AbortController(),
        finish: null,
      };
      const finish = (result) => {
        if (session.timer) {
          clearTimeout(session.timer);
          session.timer = null;
        }
        if (deviceLogin === session) deviceLogin = null;
        resolve(result);
      };
      session.finish = finish;
      deviceLogin = session;

      const schedule = (delay) => {
        if (session.cancelled || app.isQuitting) return;
        if (session.timer) clearTimeout(session.timer);
        session.timer = setTimeout(poll, Math.max(1000, delay * 1000));
      };

      const poll = async () => {
        session.timer = null;
        if (session.cancelled || app.isQuitting) return;
        if (Date.now() > session.expiresAt) {
          finish({ ok: false, authed: false, error: 'Код истёк, запустите вход заново' });
          return;
        }
        let result;
        try {
          result = await postOAuthForm('/token', {
            grant_type: 'device_code',
            code: session.deviceCode,
            client_id: CLIENT_ID,
            client_secret: CLIENT_SECRET,
          }, 15000, session.abort.signal);
        } catch (error) {
          if (!session.cancelled) finish({ ok: false, authed: false, error: error.message || String(error) });
          return;
        }
        if (session.cancelled || app.isQuitting) return;
        const data = result.json || {};
        if (data.access_token) {
          const previousToken = authToken;
          const previousUser = authUser;
          try {
            authToken = data.access_token;
            const user = await getAccount();
            if (session.cancelled || app.isQuitting) {
              authToken = previousToken;
              authUser = previousUser;
              notifyAuth();
              return;
            }
            saveSettings({ guest: false });
            saveAuth(data.access_token, user || { name: 'Слушатель' }, data.expires_in);
            finish({ ok: true, authed: true, user: authUser });
          } catch (error) {
            if (!session.cancelled) {
              authToken = previousToken;
              authUser = previousUser;
              notifyAuth();
              finish({ ok: false, authed: false, error: error.message || String(error) });
            }
          }
          return;
        }
        const code = data.error || '';
        if (!code && !result.response.ok && result.response.status >= 500) {
          schedule(session.interval); return;
        }
        if (code === 'authorization_pending' || code === 'slow_down' || result.response.status === 429) {
          if (code === 'slow_down') session.interval += 5;
          schedule(session.interval); return;
        }
        if (code === 'expired_token' || code === 'invalid_grant' || code === 'bad_verification_code') {
          finish({ ok: false, authed: false, error: 'Код истёк, запустите вход заново' });
          return;
        }
        if (code === 'access_denied') {
          finish({ ok: false, authed: false, error: 'Вы отклонили вход' });
          return;
        }
        finish({
          ok: false,
          authed: false,
          error: data.error_description || code || ('HTTP ' + result.response.status),
        });
      };

      schedule(interval);
    });
  })().finally(() => {
    deviceLoginStarting = false;
    deviceLoginCancelRequested = false;
    if (deviceLoginStartAbort === startAbort) deviceLoginStartAbort = null;
  });
}

async function setTokenManually(token) {
  const clean = String(token || '').trim();
  if (!clean) throw new Error('Пустой токен');
  const previous = authToken;
  authToken = clean;
  resetWaveStation();
  try {
    const user = await getAccount();
    saveAuth(clean, user, null);
    return { authed: true, user };
  } catch (error) {
    authToken = previous;
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/* Window                                                              */
/* ------------------------------------------------------------------ */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 660,
    show: false,
    frame: false,
    transparent: false,
    backgroundColor: '#000000',
    roundedCorners: false,
    hasShadow: true,
    title: APP_NAME,
    icon: LOGO_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('maximize', () => mainWindow.webContents.send('volna:window-state', { maximized: true }));
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('volna:window-state', { maximized: false }));
  mainWindow.on('close', (event) => {
    if (getSettings().minimizeToTray && !app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

const LOCAL_AUDIO_EXTS = new Set(['.mp3', '.flac', '.m4a', '.wav', '.ogg', '.aac', '.opus']);
let localIndexCache = { at: 0, files: [] };

function normalizeSearchText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-zа-яё0-9]+/gi, ' ')
    .trim();
}

function scanLocalMusicFolders(force) {
  const now = Date.now();
  if (!force && now - localIndexCache.at < 30000 && localIndexCache.files.length) {
    return localIndexCache.files;
  }
  const s = getSettings();
  const roots = new Set();
  const dl = s.downloadFolder || DEFAULT_DOWNLOADS;
  if (dl) roots.add(dl);
  if (Array.isArray(s.localMusicFolders)) {
    s.localMusicFolders.forEach((dir) => { if (typeof dir === 'string' && dir.trim()) roots.add(dir.trim()); });
  }
  const collected = [];
  const walk = (dir, depth) => {
    if (depth > 4 || collected.length > 8000) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!LOCAL_AUDIO_EXTS.has(ext)) continue;
        const base = entry.name.slice(0, -ext.length);
        collected.push({ path: full, norm: normalizeSearchText(base) });
      }
    }
  };
  roots.forEach((dir) => { if (fs.existsSync(dir)) walk(dir, 0); });
  localIndexCache = { at: now, files: collected };
  return collected;
}

ipcMain.handle('volna:pick-music-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Выберите папку с музыкой',
    properties: ['openDirectory'],
  });
  if (result.canceled || !result.filePaths || !result.filePaths[0]) return { ok: false, canceled: true };
  const folder = result.filePaths[0];
  const current = Array.isArray(getSettings().localMusicFolders) ? getSettings().localMusicFolders.slice() : [];
  if (!current.includes(folder)) current.push(folder);
  const next = saveSettings({ localMusicFolders: current });
  localIndexCache.at = 0;
  return { ok: true, folder, folders: next.localMusicFolders };
});

ipcMain.handle('volna:find-local-track', async (_event, payload) => {
  const titleNorm = normalizeSearchText(payload && payload.title);
  const artistNorm = normalizeSearchText(payload && payload.artist);
  if (!titleNorm || titleNorm.length < 2) return { ok: false };
  const files = scanLocalMusicFolders(false);
  if (!files.length) return { ok: false };
  const firstArtist = artistNorm.split(' ')[0] || '';
  let best = null;
  for (const file of files) {
    if (!file.norm) continue;
    if (file.norm.includes(titleNorm)) {
      if (artistNorm && (file.norm.includes(artistNorm) || (firstArtist.length >= 3 && file.norm.includes(firstArtist)))) {
        return { ok: true, localPath: file.path };
      }
      if (!best && file.norm === titleNorm) best = file.path;
    }
  }
  return best ? { ok: true, localPath: best } : { ok: false };
});

ipcMain.handle('volna:get-bootstrap', async () => {
  let user = authUser;
  if (authToken) {
    try { user = await getAccount(); } catch (_) { user = authUser; }
  }
  const settings = getSettings();
  return {
    settings,
    authed: !!authToken,
    user,
    guest: !authToken && !!settings.guest,
    downloads: listDownloads(),
    defaultDownloads: DEFAULT_DOWNLOADS,
    version: require('./package.json').testBuild || app.getVersion(),
  };
});

ipcMain.handle('volna:get-settings', async () => getSettings());
ipcMain.handle('volna:set-settings', async (_event, patch) => {
  const settings = saveSettings(patch);
  if (settingsHook) settingsHook(settings);
  return { ok: true, settings };
});
ipcMain.on('volna:set-settings-sync', (event, patch) => {
  try {
    const settings = saveSettings(patch);
    if (settingsHook) settingsHook(settings);
    event.returnValue = true;
  } catch (_) {
    event.returnValue = false;
  }
});
ipcMain.handle('volna:pick-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Папка для скачанных треков',
    properties: ['openDirectory', 'createDirectory'],
  });
  return { path: result.canceled || !result.filePaths.length ? null : result.filePaths[0] };
});
ipcMain.handle('volna:open-folder', async () => {
  const settings = getSettings();
  const folder = settings.downloadFolder || DEFAULT_DOWNLOADS;
  fs.mkdirSync(folder, { recursive: true });
  const error = await shell.openPath(folder);
  return { ok: !error, error: error || null };
});
ipcMain.handle('volna:open-path', async (_event, target) => {
  const error = await shell.openPath(String(target || ''));
  return { ok: !error, error: error || null };
});
ipcMain.handle('volna:open-external', async (_event, target) => {
  try {
    const url = new URL(String(target || ''));
    if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return { ok: false, error: 'Недопустимый адрес' };
    const error = await shell.openExternal(url.toString());
    return { ok: !error, error: error || null };
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  }
});
ipcMain.handle('volna:show-item', async (_event, target) => {
  shell.showItemInFolder(String(target || ''));
  return { ok: true };
});

ipcMain.handle('volna:get-wallpaper', async () => wallpaperPayload(getSettings().wallpaperPath));
ipcMain.handle('volna:pick-wallpaper', async () => {
  try { return await pickWallpaper(); }
  catch (error) { return { error: error.message || String(error) }; }
});
ipcMain.handle('volna:clear-wallpaper', async () => clearWallpaper());

ipcMain.handle('volna:get-font', async () => fontPayload(getSettings().fontFilePath));
ipcMain.handle('volna:pick-font', async () => {
  try { return await pickFont(); }
  catch (error) { return { error: error.message || String(error) }; }
});
ipcMain.handle('volna:clear-font', async () => clearFont());
ipcMain.handle('volna:clipboard-write', async (_event, text) => {
  try {
    clipboard.writeText(String(text || ''));
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  }
});
ipcMain.handle('volna:fetch-image-data-url', async (_event, rawUrl) => {
  try {
    const url = new URL(String(rawUrl || ''));
    if (!['http:', 'https:'].includes(url.protocol)) return { ok: false, error: 'Недопустимый адрес' };
    const response = await net.fetch(url.toString(), {
      headers: { 'User-Agent': MUSIC_CLIENT, 'X-Yandex-Music-Client': MUSIC_CLIENT },
    });
    if (!response.ok) return { ok: false, error: 'HTTP ' + response.status };
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > 6 * 1024 * 1024) return { ok: false, error: 'Обложка слишком большая' };
    const type = String(response.headers.get('content-type') || 'image/jpeg').split(';')[0];
    if (!type.startsWith('image/')) return { ok: false, error: 'Это не изображение' };
    return { ok: true, dataUrl: 'data:' + type + ';base64,' + buffer.toString('base64') };
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  }
});

function compareVersions(left, right) {
  const parse = (value) => String(value || '').replace(/^v/i, '').split(/[.-]/).map((part) => Number(part) || 0);
  const a = parse(left);
  const b = parse(right);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const first = a[i] || 0;
    const second = b[i] || 0;
    if (first !== second) return first > second ? 1 : -1;
  }
  return 0;
}

ipcMain.handle('volna:check-updates', async () => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await net.fetch('https://api.github.com/repos/Weeexzzz/meoWWave/releases/latest', {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': APP_NAME + '/' + app.getVersion(),
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const release = await response.json();
    if (!release || release.draft || release.prerelease) throw new Error('Стабильный релиз не найден');
    const currentVersion = app.getVersion();
    const latestVersion = String(release.tag_name || '').replace(/^v/i, '');
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const asset = assets.find((item) => /\.exe$/i.test(String(item.name || '')))
      || assets.find((item) => /\.exe($|\?)/i.test(String(item.browser_download_url || '')))
      || null;
    const zipAsset = assets.find((item) => /\.zip$/i.test(String(item.name || '')))
      || assets.find((item) => /\.zip($|\?)/i.test(String(item.browser_download_url || '')))
      || null;
    return {
      ok: true,
      currentVersion,
      latestVersion,
      updateAvailable: Boolean(latestVersion) && compareVersions(latestVersion, currentVersion) > 0,
      releaseUrl: String(release.html_url || ''),
      assetUrl: asset ? String(asset.browser_download_url || '') : '',
      zipUrl: zipAsset ? String(zipAsset.browser_download_url || '') : '',
      publishedAt: String(release.published_at || ''),
      notes: String(release.body || ''),
    };
  } catch (error) {
    return { ok: false, error: (error && error.message) || String(error) };
  } finally {
    clearTimeout(timer);
  }
});

let updateInProgress = false;

function sendUpdateProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('volna:update-progress', payload);
  }
}

ipcMain.handle('volna:install-update', async (_event, payload) => {
  if (updateInProgress) return { ok: false, error: 'Обновление уже выполняется' };
  const installerUrl = String((payload && payload.installerUrl) || '');
  const zipUrl = String((payload && payload.zipUrl) || '');
  const version = String((payload && payload.version) || 'latest').replace(/[^0-9A-Za-z._-]/g, '');
  if (!installerUrl && !zipUrl) return { ok: false, error: 'Не найдена ссылка на файл обновления' };

  updateInProgress = true;
  try {
    const exePath = process.execPath;
    const appDir = path.dirname(exePath);

    // Проверяем, можем ли писать напрямую в папку приложения (AppData\Local\Programs и portable — можем).
    let canWriteAppDir = false;
    try {
      const probe = path.join(appDir, '.update-write-test-' + Date.now());
      fs.writeFileSync(probe, 'ok');
      fs.unlinkSync(probe);
      canWriteAppDir = true;
    } catch (_) {
      canWriteAppDir = false;
    }

    // Если есть права записи и есть zip — обновляем через zip: распаковываем ДО закрытия,
    // потом мгновенно копируем через robocopy и сразу перезапускаем (1-2 сек простоя).
    const useZip = Boolean(zipUrl && canWriteAppDir);
    const downloadUrl = useZip ? zipUrl : (installerUrl || zipUrl);
    const tempDir = path.join(os.tmpdir(), 'meoWWave-update-' + Date.now());
    fs.mkdirSync(tempDir, { recursive: true });
    const targetFile = path.join(tempDir, useZip ? ('meoWWave-' + version + '.zip') : ('meoWWave-Setup-' + version + '.exe'));
    const logFile = path.join(app.getPath('userData'), 'update.log');

    sendUpdateProgress({ stage: 'downloading', percent: 0, text: 'Подключение к GitHub…' });

    const response = await net.fetch(downloadUrl, {
      headers: { 'User-Agent': APP_NAME + '/' + app.getVersion() },
    });
    if (!response.ok || !response.body) throw new Error('Не удалось скачать обновление (HTTP ' + response.status + ')');

    const total = Number(response.headers.get('content-length')) || 0;
    let downloaded = 0;
    let lastEmit = 0;
    const writer = fs.createWriteStream(targetFile);
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      writer.write(Buffer.from(value));
      downloaded += value.byteLength;
      const now = Date.now();
      if (now - lastEmit >= 120) {
        lastEmit = now;
        const maxPct = useZip ? 85 : 95;
        const percent = total > 0 ? Math.min(maxPct, Math.round((downloaded / total) * maxPct)) : 0;
        const mbDone = (downloaded / (1024 * 1024)).toFixed(1);
        const mbTotal = total > 0 ? ' / ' + (total / (1024 * 1024)).toFixed(1) + ' МБ' : ' МБ';
        sendUpdateProgress({
          stage: 'downloading',
          percent,
          text: 'Скачивание: ' + (total > 0 ? Math.round((downloaded / total) * 100) + '% (' + mbDone + mbTotal + ')' : mbDone + ' МБ'),
        });
      }
    }
    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
      writer.end();
    });

    const esc = (str) => String(str).replace(/'/g, "''");
    let srcDir = '';

    if (useZip) {
      // Распаковываем архив ДО закрытия приложения, чтобы перезапуск занял 1–2 секунды.
      sendUpdateProgress({ stage: 'extracting', percent: 90, text: 'Распаковка обновления…' });
      const extractDir = path.join(tempDir, 'extracted');
      fs.mkdirSync(extractDir, { recursive: true });
      await new Promise((resolve, reject) => {
        const psExtract = spawn('powershell.exe', [
          '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
          '-Command', "Expand-Archive -LiteralPath '" + esc(targetFile) + "' -DestinationPath '" + esc(extractDir) + "' -Force",
        ], { windowsHide: true });
        let errText = '';
        if (psExtract.stderr) psExtract.stderr.on('data', (chunk) => { errText += String(chunk); });
        psExtract.on('error', reject);
        psExtract.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error('Ошибка распаковки архива' + (errText ? ': ' + errText.trim() : '')));
        });
      });
      const findExeDir = (dir) => {
        if (fs.existsSync(path.join(dir, 'meoWWave.exe'))) return dir;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.isDirectory()) {
            const found = findExeDir(path.join(dir, entry.name));
            if (found) return found;
          }
        }
        return '';
      };
      srcDir = findExeDir(extractDir);
      if (!srcDir) throw new Error('В архиве обновления не найден meoWWave.exe');
    }

    sendUpdateProgress({ stage: 'installing', percent: 100, text: 'Применение обновления и перезапуск…' });

    const cmdPath = path.join(tempDir, 'apply-update.cmd');
    const batEsc = (str) => String(str).replace(/%/g, '%%');
    const cmdLines = [
      '@echo off',
      'chcp 65001 >nul',
      'set "LOG=' + batEsc(logFile) + '"',
      'set "EXE=' + batEsc(exePath) + '"',
      'set "APPDIR=' + batEsc(appDir) + '"',
      'set "TMPDIR=' + batEsc(tempDir) + '"',
      'echo [%DATE% %TIME%] === Start update to ' + version + ' === >> "%LOG%"',
      'timeout /t 1 /nobreak >nul',
      'taskkill /F /IM meoWWave.exe >nul 2>&1',
      'timeout /t 1 /nobreak >nul',
    ];

    if (useZip) {
      cmdLines.push(
        'set "SRC=' + batEsc(srcDir) + '"',
        'echo [%TIME%] Removing old app files in "%APPDIR%" >> "%LOG%"',
        'if exist "%APPDIR%\\resources\\app" rmdir /S /Q "%APPDIR%\\resources\\app" >nul 2>&1',
        'if exist "%APPDIR%\\locales" rmdir /S /Q "%APPDIR%\\locales" >nul 2>&1',
        'del /F /Q "%APPDIR%\\meoWWave.exe" >nul 2>&1',
        'echo [%TIME%] Copying new files from "%SRC%" >> "%LOG%"',
        'robocopy "%SRC%" "%APPDIR%" /E /IS /IT /R:8 /W:1 /NFL /NDL /NJH /NJS >> "%LOG%" 2>&1',
        'echo [%TIME%] Robocopy exit=%ERRORLEVEL% >> "%LOG%"',
        'echo [%TIME%] Launching updated "%EXE%" >> "%LOG%"',
        'start "" /D "%APPDIR%" "%EXE%"',
        'timeout /t 2 /nobreak >nul',
        'rmdir /S /Q "%TMPDIR%" >nul 2>&1',
        'exit'
      );
    } else {
      cmdLines.push(
        'set "SETUP=' + batEsc(targetFile) + '"',
        'echo [%TIME%] Running NSIS installer /S >> "%LOG%"',
        'start /wait "" "%SETUP%" /S',
        'echo [%TIME%] Launching updated "%EXE%" >> "%LOG%"',
        'start "" /D "%APPDIR%" "%EXE%"',
        'timeout /t 2 /nobreak >nul',
        'rmdir /S /Q "%TMPDIR%" >nul 2>&1',
        'exit'
      );
    }

    fs.writeFileSync(cmdPath, cmdLines.join('\r\n') + '\r\n', 'utf8');

    const child = spawn('cmd.exe', ['/c', 'start', '""', '/min', cmdPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();

    setTimeout(() => {
      app.isQuitting = true;
      app.exit(0);
    }, 600);

    return { ok: true };
  } catch (error) {
    updateInProgress = false;
    const message = (error && error.message) || String(error);
    sendUpdateProgress({ stage: 'error', percent: 0, text: message });
    return { ok: false, error: message };
  }
});

ipcMain.handle('volna:profile-photo', async () => { try { return await profilePhoto(); } catch { return null; } });

ipcMain.handle('volna:auth-status', async () => {
  const guest = !authToken && !!getSettings().guest;
  if (!authToken) return { authed: false, user: null, guest };
  try {
    const user = await getAccount();
    return { authed: true, user, guest: false };
  } catch (error) {
    return { authed: false, user: null, guest, error: error.message || String(error) };
  }
});
ipcMain.handle('volna:login', async () => loginWithYandex());
ipcMain.handle('volna:device-login', async () => {
  try { return await loginWithDeviceCode(); }
  catch (error) { return { ok: false, authed: false, error: error.message || String(error) }; }
});
ipcMain.handle('volna:device-cancel', async () => cancelDeviceLogin());
ipcMain.handle('volna:logout', async () => {
  clearAuth();
  return { authed: false, guest: !!getSettings().guest };
});
ipcMain.handle('volna:set-guest', async (_event, enabled) => {
  const guest = Boolean(enabled) && !authToken;
  resetWaveStation();
  saveSettings({ guest });
  notifyAuth();
  return { ok: true, guest, authed: !!authToken, user: authUser };
});
ipcMain.handle('volna:set-token', async (_event, token) => {
  try {
    const result = await setTokenManually(token);
    if (result && result.authed) saveSettings({ guest: false });
    return result;
  } catch (error) { return { authed: false, error: error.message || String(error) }; }
});

ipcMain.handle('volna:search', async (_event, text) => {
  try { return { ok: true, tracks: await searchTracks(text) }; }
  catch (error) { return { ok: false, error: error.message || String(error), tracks: [] }; }
});
ipcMain.handle('volna:get-likes', async () => {
  try { return { ok: true, tracks: await getLikedTracks() }; }
  catch (error) { return { ok: false, error: error.message || String(error), tracks: [] }; }
});
ipcMain.handle('volna:get-my-wave', (_event, options) => requestWave(options, 24));
ipcMain.handle('volna:reset-wave-session', async () => {
  resetWaveStation();
  return { ok: true };
});
ipcMain.handle('volna:cover-options', async (_,id) => {
  if (!/^\d+$/.test(String(id))) return [];
  try {
    const data=unwrap(await apiFetch('/tracks?trackIds='+id,{timeout:4500}));
    const track=data?.[0];
    if (!track) return [];
    return [...new Set([track.coverUri,track.ogImage,...(track.albums || []).map(a=>a?.coverUri)]
      .filter(Boolean).map(normalizeCover))];
  } catch { return []; }
});
ipcMain.handle('volna:get-wave-seed', async (event, payload) => {
  try {
    return await fetchSeedWaveTracks(payload);
  } catch (error) {
    return { ok: false, error: error.message || String(error), tracks: [] };
  }
});
ipcMain.handle('volna:get-wave-more', (_event, options) => requestWave(options, 16));
ipcMain.handle('volna:get-stream', async (_event, payload) => {
  try {
    const stream = await getStreamUrl(payload && payload.trackId, payload && payload.quality);
    const result = {
      ok: true,
      stream: { url: stream.url, codec: stream.codec, bitrate: stream.bitrate },
    };
    if (stream.preview) result.preview = true;
    return result;
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  }
});
ipcMain.handle('volna:download', async (_event, payload) => {
  try { return await downloadTrack(payload); }
  catch (error) { return { ok: false, error: error.message || String(error) }; }
});
ipcMain.handle('volna:get-downloads', async () => ({ items: listDownloads(), folder: getSettings().downloadFolder || DEFAULT_DOWNLOADS }));
ipcMain.handle('volna:get-local-audio', async (_event, filePath) => {
  try { return { ok: true, audio: getLocalAudio(filePath) }; }
  catch (error) { return { ok: false, error: error.message || String(error) }; }
});

ipcMain.handle('volna:window-minimize', async () => { if (mainWindow) mainWindow.minimize(); });
ipcMain.handle('volna:window-toggle-maximize', async () => {
  if (!mainWindow) return { maximized: false };
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
  return { maximized: mainWindow.isMaximized() };
});
ipcMain.handle('volna:window-close', async () => { if (mainWindow) mainWindow.close(); });
ipcMain.on('volna:renderer-error', (_event, payload) => logCrash('renderer', payload));

/* ------------------------------------------------------------------ */
/* Extended features                                                   */
/* ------------------------------------------------------------------ */

require('./backend-extra.js').register({
  app, BrowserWindow, ipcMain, dialog, shell, net, session, Tray, Menu, globalShortcut, nativeImage,
  os, crypto, fs, path,
  getSettings, saveSettings, readJson, writeJson,
  apiFetch, unwrap, normalizeTrack, normalizeCover, apiHeaders, clearAuth, logOnce,
  getMainWindow: () => mainWindow,
  setMainWindow: (window) => { mainWindow = window; },
  getToken: () => authToken,
  getUser: () => authUser,
  getWaveSession: () => waveStation?.session,
  getWaveBatch: () => waveStation?.batch,
  clearWaveSession: resetWaveStation,
  setSettingsHook: (fn) => { settingsHook = fn; },
  DEFAULT_DOWNLOADS,
  DATA_DIR: app.getPath('userData'),
});

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

const gotLock = app.requestSingleInstanceLock();
app.on('before-quit', () => {
  app.isQuitting = true;
  try { cancelDeviceLogin(); } catch (_) {}
});
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    loadAuth();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
