'use strict';

const net = require('node:net');

const LYRICS_SECRET = 'p93jhgh689SBReK6ghtw62';
const CENSOR_LIST = 'https://raw.githubusercontent.com/Hazzz895/FckCensorData/refs/heads/main/list.json';
const GENIUS_API = 'https://api.genius.com';
const GENIUS_SITE = 'https://genius.com/api';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

module.exports.register = function register(ctx) {
  const {
    app, ipcMain, dialog, shell, net: electronNet, Tray, Menu, globalShortcut, nativeImage,
    os, crypto, fs, path, getSettings, saveSettings, readJson, writeJson,
    apiFetch, unwrap, normalizeTrack, normalizeCover, logOnce, getMainWindow, getToken, getUser,
    getWaveSession, getWaveBatch, clearWaveSession,
    setSettingsHook, DEFAULT_DOWNLOADS, DATA_DIR,
  } = ctx;

  const CACHE_PATH = path.join(DATA_DIR, 'cache.json');
  const TOGETHER_LOG = path.join(DATA_DIR, 'together.log');

  function send(channel, payload) {
    const window = getMainWindow();
    if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
  }

  function ok(value) { return { ok: true, value }; }
  function fail(error) { return { ok: false, error: (error && error.message) || String(error || 'Ошибка') }; }
  function uid() { const user = getUser(); return user && user.uid; }
  function arr(value) { return Array.isArray(value) ? value : []; }
  function result(json) { return unwrap(json); }

  let cache = readJson(CACHE_PATH, {}) || {};
  function setCache(key, value) {
    cache[key] = value;
    writeJson(CACHE_PATH, cache);
  }

  async function fetchText(url, headers, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs || 15000);
    try {
      const response = await electronNet.fetch(url, { headers: headers || {}, signal: controller.signal });
      const text = await response.text();
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchJson(url, headers, timeoutMs) {
    const text = await fetchText(url, headers, timeoutMs);
    try { return JSON.parse(text); } catch (_) { throw new Error('Некорректный ответ сервера'); }
  }

  async function postForm(pathname, fields) {
    const body = new URLSearchParams();
    Object.keys(fields || {}).forEach((key) => body.set(key, String(fields[key])));
    return result(await apiFetch(pathname, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }));
  }

  async function postJson(pathname, body, extraHeaders) {
    return result(await apiFetch(pathname, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, extraHeaders || {}),
      body: JSON.stringify(body || {}),
    }));
  }

  async function hydrateTracks(ids) {
    const unique = Array.from(new Set(arr(ids).map(String).filter(Boolean)));
    const chunks = [];
    for (let i = 0; i < unique.length; i += 100) chunks.push(unique.slice(i, i + 100));
    const groups = await Promise.all(chunks.map(async (chunk) => {
      try {
        const json = await apiFetch('/tracks?trackIds=' + chunk.join(','));
        const list = unwrap(json);
        return Array.isArray(list) ? list : [];
      } catch (_) { return []; }
    }));
    const byId = new Map();
    for (const group of groups) {
      for (const raw of group) {
        const track = normalizeTrack(raw);
        if (track) byId.set(String(track.id), track);
      }
    }
    return unique.map((id) => byId.get(id)).filter(Boolean);
  }

  function normalizeAlbum(raw) {
    if (!raw) return null;
    const artists = arr(raw.artists).map((item) => item && item.name).filter(Boolean);
    return {
      id: String(raw.id || ''),
      title: raw.title || 'Без названия',
      artist: artists.join(', '),
      year: raw.year || null,
      cover: normalizeCover(raw.coverUri || ''),
      trackCount: Number(raw.trackCount) || 0,
    };
  }

  function normalizeArtist(raw) {
    if (!raw) return null;
    return {
      id: String(raw.id || ''),
      name: raw.name || 'Исполнитель',
      cover: normalizeCover(raw.cover && raw.cover.uri ? raw.cover.uri : ''),
      description: (raw.description && raw.description.text) || '',
    };
  }

  function normalizePlaylist(raw) {
    if (!raw) return null;
    return {
      kind: String(raw.kind ?? ''),
      title: raw.title || 'Плейлист',
      description: raw.description || '',
      visibility: raw.visibility || 'private',
      trackCount: Number(raw.trackCount) || arr(raw.tracks).length,
      cover: normalizeCover((raw.cover && raw.cover.uri) || raw.ogImage || ''),
      ownerUid: String(raw.owner?.uid || raw.uid || raw.ownerUid || ''),
    };
  }

  /* -------------------------- Каталог -------------------------- */

  async function searchFull(text) {
    const query = String(text || '').trim();
    if (!query) return { tracks: [], albums: [], artists: [], playlists: [] };
    const types = ['track', 'album', 'artist', 'playlist'];
    const responses = await Promise.all(types.map(async (type) => {
      try {
        const url = '/search?' + new URLSearchParams({ text: query, type, page: '0', limit: '40' }).toString();
        const data = result(await apiFetch(url)) || {};
        const key = type === 'track' ? 'tracks' : type === 'album' ? 'albums' : type === 'artist' ? 'artists' : 'playlists';
        const block = data[key] || {};
        return arr(block.results || (Array.isArray(block) ? block : []));
      } catch (_) { return []; }
    }));
    return {
      tracks: responses[0].map(normalizeTrack).filter(Boolean),
      albums: responses[1].map(normalizeAlbum).filter(Boolean),
      artists: responses[2].map(normalizeArtist).filter(Boolean),
      playlists: responses[3].map(normalizePlaylist).filter(Boolean),
    };
  }

  async function getAlbum(albumId) {
    const id = String(albumId || '').replace(/^\d+:/, '');
    const json = result(await apiFetch('/albums/' + encodeURIComponent(id) + '/with-tracks'));
    const album = normalizeAlbum(json && (json.album || json)) || { id, title: 'Альбом' };
    const volumes = arr(json && json.volumes);
    const raws = volumes.length ? volumes.reduce((all, volume) => all.concat(arr(volume)), []) : arr(json && json.tracks);
    const tracks = raws.map(normalizeTrack).filter(Boolean);
    return { album, tracks };
  }

  async function getArtist(artistId) {
    const id = String(artistId || '').replace(/^\d+:/, '');
    const info = result(await apiFetch('/artists/' + encodeURIComponent(id) + '/brief-info')) || {};
    const sourceArtist = info.artist || info;
    const artist = normalizeArtist(sourceArtist) || { id, name: 'Исполнитель', cover: '', description: '' };
    const pages = await Promise.all([0, 1].map(async (page) => {
      try {
        const data = result(await apiFetch('/artists/' + encodeURIComponent(id) + '/tracks?page=' + page + '&page-size=100')) || {};
        return arr(data.tracks || data);
      } catch (_) { return []; }
    }));
    const seen = new Set();
    const tracks = [];
    const trackRaws = pages[0].concat(pages[1]);
    for (const raw of trackRaws) {
      const track = normalizeTrack(raw);
      if (track && !seen.has(track.id)) { seen.add(track.id); tracks.push(track); }
    }

    const albumRaws = [].concat(arr(info.albums), arr(info.alsoAlbums), arr(info.lastReleases));
    const albums = [];
    const albumIds = new Set();
    for (const raw of albumRaws) {
      const album = normalizeAlbum(raw && raw.album ? raw.album : raw);
      if (!album || !album.id || albumIds.has(album.id)) continue;
      albumIds.add(album.id);
      albums.push(album);
    }
    albums.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));

    const expandRefs = async (values) => {
      const refs = [];
      arr(values).forEach((item) => {
        if (!item || typeof item !== 'object') {
          if (item != null && String(item)) refs.push({ id: String(item), raw: null, extra: null });
          return;
        }
        const raw = item.track && typeof item.track === 'object' ? item.track : item;
        const refId = raw.id || raw.trackId || item.id || item.trackId;
        if (!refId) return;
        refs.push({
          id: String(refId),
          raw: raw.title || arr(raw.artists).length ? raw : null,
          extra: item,
        });
      });
      const missing = refs.filter((ref) => !ref.raw).map((ref) => ref.id);
      const hydrated = missing.length ? await hydrateTracks(missing) : [];
      const byId = new Map();
      hydrated.forEach((track) => byId.set(String(track.id), track));
      refs.forEach((ref) => {
        if (!ref.raw) return;
        const track = normalizeTrack(ref.raw);
        if (track) byId.set(ref.id, track);
      });
      const used = new Set();
      const expanded = [];
      refs.forEach((ref) => {
        const track = byId.get(ref.id);
        if (!track || used.has(ref.id)) return;
        used.add(ref.id);
        const chart = ref.extra && (ref.extra.chart || ref.extra.position || ref.extra.rank || ref.extra.chartPosition);
        expanded.push(chart == null ? track : Object.assign({}, track, { chartPosition: chart }));
      });
      return expanded;
    };

    const popularRefs = arr(info.popularTracks);
    const topTracks = await expandRefs(popularRefs);
    const chartRefs = arr(info.tracksInChart).length ? info.tracksInChart : popularRefs;
    let chartTracks = await expandRefs(chartRefs);
    if (!chartTracks.length && topTracks.length) {
      chartTracks = topTracks.map((track, index) => Object.assign({}, track, { chartPosition: index + 1 }));
    }

    const collabMap = new Map();
    const collectCollabs = (title, list) => {
      arr(list).forEach((item) => {
        const raw = item && item.artist ? item.artist : item;
        const normalized = typeof raw === 'string'
          ? { id: '', name: raw, cover: '', description: '' }
          : normalizeArtist(raw);
        if (!normalized) return;
        const key = normalized.id || ('name:' + String(normalized.name).toLowerCase());
        if (key === id || key === ('name:' + String(artist.name).toLowerCase()) || collabMap.has(key)) return;
        collabMap.set(key, Object.assign(normalized, { sharedTitle: title || '' }));
      });
    };
    albumRaws.forEach((raw) => {
      const album = raw && raw.album ? raw.album : raw;
      collectCollabs(album && album.title, album && album.artists);
    });
    trackRaws.concat(popularRefs, arr(info.tracksInChart)).forEach((item) => {
      const raw = item && item.track ? item.track : item;
      collectCollabs(raw && raw.title, raw && raw.artists);
    });

    const stats = Object.assign({}, info.stats || {}, sourceArtist.stats || {});
    if (stats.lastMonthListeners == null) {
      stats.lastMonthListeners = (sourceArtist.stats && sourceArtist.stats.lastMonthListeners) || info.listeners || null;
    }
    stats.likesCount = Number(info.likesCount != null ? info.likesCount : stats.likesCount) || 0;
    stats.albumsCount = Number(info.albumsCount != null ? info.albumsCount : stats.albumsCount || albums.length) || 0;
    stats.tracksCount = Number(info.tracksCount != null ? info.tracksCount : stats.tracksCount || tracks.length) || 0;
    const profile = info.profile || (sourceArtist && sourceArtist.profile) || {
      name: artist.name,
      description: artist.description,
      links: arr(info.links || sourceArtist.links),
      likesCount: stats.likesCount,
    };

    let playlists = [];
    try {
      const playlistsData = result(await apiFetch('/artists/' + encodeURIComponent(id) + '/playlists')) || {};
      playlists = arr(playlistsData.playlists || playlistsData).map((item) => normalizePlaylist(item && item.playlist ? item.playlist : item)).filter(Boolean).slice(0, 12);
    } catch (_) {}

    return {
      artist: Object.assign(artist, {
        genres: arr(info.genres || sourceArtist.genres),
        counts: info.counts || sourceArtist.counts || null,
        ratings: info.ratings || sourceArtist.ratings || null,
        links: arr(info.links || sourceArtist.links),
        likesCount: stats.likesCount,
        derivedColors: info.derivedColors || sourceArtist.derivedColors || null,
        cover: artist.cover || normalizeCover((info.cover && info.cover.uri) || ''),
        listeners: stats.lastMonthListeners,
        albums,
      }),
      tracks,
      topTracks: topTracks.length ? topTracks : tracks,
      albums,
      playlists,
      chartTracks,
      collabs: Array.from(collabMap.values()).slice(0, 40),
      similar: arr(info.similarArtists || info.similar).map((item) => normalizeArtist(item && item.artist ? item.artist : item)).filter(Boolean),
      profile,
      stats,
    };
  }

  /* -------------------------- Библиотека -------------------------- */

  async function likesPage(bucket, kind) {
    const user = getUser() || { uid: uid() };
    if (!user.uid) return [];
    const query = kind === 'albums' ? '?rich=true' : kind === 'artists' ? '?with-timestamps=true' : kind === 'tracks' ? '?limit=10000' : '';
    const json = result(await apiFetch('/users/' + user.uid + '/' + bucket + '/' + kind + query));
    const library = json?.library || json;
    const items = Array.isArray(library) ? library : library?.[kind];
    if (!Array.isArray(items)) throw new Error('Не удалось прочитать коллекцию Яндекс Музыки');
    return items;
  }

  async function savedItems(kind) {
    if (!uid()) throw new Error('Сначала войдите в аккаунт');
    if (!['artists', 'albums', 'playlists'].includes(kind)) throw new Error('Неизвестный раздел');
    const items = await likesPage('likes', kind);
    if (kind === 'playlists') return items.map(row => normalizePlaylist(row?.playlist || row))
      .filter(item => item?.ownerUid && item.kind);
    return items.map(row => kind === 'artists' ? normalizeArtist(row?.artist || row) : normalizeAlbum(row?.album || row))
      .filter(item => item?.id);
  }

  async function getLibrary() {
    if (!uid()) throw new Error('Сначала войдите в аккаунт');
    const load = async bucket => hydrateTracks((await likesPage(bucket, 'tracks')).map(item => item.id || item.trackId));
    const [tracks, dislikes] = await Promise.all([load('likes'), load('dislikes')]);
    return { tracks, dislikes };
  }

  async function setLike(trackId, bucket, remove) {
    const user = uid();
    if (!user) throw new Error('Сначала войдите в аккаунт');
    const id = String(trackId || '').replace(/^local:/, '');
    if (!id) throw new Error('Не указан трек');
    const name = bucket === 'dislikes' ? 'dislikes' : 'likes';
    const action = remove ? 'remove' : 'add-multiple';
    try {
      await postForm('/users/' + user + '/' + name + '/tracks/' + action, { 'track-ids': id });
      return true;
    } catch (error) {
      if (!remove) {
        await postForm('/users/' + user + '/' + name + '/tracks/add', { 'track-ids': id });
        return true;
      }
      throw error;
    }
  }

  async function setCollectionLike(kind, id, remove) {
    const user = uid();
    if (!user) throw new Error('Сначала войдите в аккаунт');
    const action = remove ? 'remove' : 'add-multiple';
    const field = kind === 'albums' ? 'album-ids' : kind === 'playlists' ? 'playlist-ids' : 'artist-ids';
    if (!['artists','albums','playlists'].includes(kind) ||
        !(kind === 'playlists' ? /^\d+:\d+$/ : /^\d+$/).test(String(id))) throw new Error('Некорректный объект коллекции');
    const response = await postForm('/users/' + user + '/likes/' + kind + '/' + action, { [field]: id });
    if (response !== 'ok' && response !== true && !response?.revision) throw new Error('Яндекс Музыка не подтвердила изменение');
    return true;
  }

  /* -------------------------- Плейлисты -------------------------- */

  async function getPlaylists() {
    const user = uid();
    if (!user) return [];
    const json = result(await apiFetch('/users/' + user + '/playlists/list')) || [];
    const playlists = json.playlists || json;
    if (!Array.isArray(playlists)) throw new Error('Не удалось прочитать список плейлистов');
    return playlists.map(normalizePlaylist).filter(item => item?.kind)
      .map(item => ({ ...item, ownerUid: item.ownerUid || String(user) }));
  }

  async function getPlaylist(kind) {
    const user = uid();
    if (!user) throw new Error('Сначала войдите в аккаунт');
    const rawKind = String(kind || '').replace(/^local:/, '');
    const parts = rawKind.split(':');
    const owner = parts.length > 1 ? parts[0] || user : user;
    const clean = parts.length > 1 ? parts[1] : rawKind;
    if (parts.length > 2 || !/^\d+$/.test(String(owner)) || !/^\d+$/.test(clean)) {
      throw new Error('Некорректный идентификатор плейлиста');
    }
    const json = result(await apiFetch('/users/' + owner + '/playlists/' + clean));
    const raw = Array.isArray(json) ? json[0] : json;
    if (!raw) throw new Error('Плейлист не найден');
    const playlist = normalizePlaylist(raw);
    playlist.ownerUid = playlist.ownerUid || String(owner);
    // Some playlist responses embed full tracks. Only hydrate missing IDs,
    // then reconstruct the original order, including intentional repeats.
    const rows = arr(raw.tracks).map(item=>{
      const data = item.track || item;
      const id = String(data.id || item.trackId || item.id || '').split(':')[0];
      const embedded = data.title && data.durationMs && data.artists?.length ? normalizeTrack(data) : null;
      return {id, embedded};
    });
    const byId = new Map(rows.filter(r=>r.embedded).map(r=>[r.id,r.embedded]));
    const missing = rows.filter(r=>r.id && !byId.has(r.id)).map(r=>r.id);
    if (missing.length) {
      for (const t of await hydrateTracks(missing)) byId.set(String(t.id),t);
    }
    const tracks = rows.map(r=>byId.get(r.id)).filter(Boolean);
    return { playlist, tracks };
  }

  async function playlistChange(kind, patch) {
    const user = uid();
    if (!user) throw new Error('Сначала войдите в аккаунт');
    const clean = String(kind || '').replace(/^local:/, '');
    if (patch.title !== undefined) await postForm('/users/' + user + '/playlists/' + clean + '/name', { value: patch.title });
    if (patch.visibility !== undefined) {
      await postForm('/users/' + user + '/playlists/' + clean + '/visibility', {
        value: patch.visibility === 'public' ? 'public' : 'private',
      });
    }
    if (patch.delete) await postForm('/users/' + user + '/playlists/' + clean + '/delete', {});
    return true;
  }

  async function playlistTracks(kind, trackIds, action) {
    const user = uid();
    if (!user) throw new Error('Сначала войдите в аккаунт');
    const clean = String(kind || '').replace(/^local:/, '');
    const ids = arr(trackIds).map(String).filter(Boolean);
    if (!ids.length) return true;
    const current = await getPlaylist(clean);
    const known = current.tracks.map((track) => track.id);
    let diff;
    if (action === 'remove') {
      const targets = ids.map((id) => known.indexOf(id)).filter((index) => index >= 0).sort((a, b) => b - a);
      diff = targets.map((from) => ({ op: 'delete', from, to: from + 1 }));
    } else {
      diff = ids.filter((id) => !known.includes(id)).map((id) => ({ op: 'insert', at: 0, tracks: [{ id, albumId: '' }] }));
    }
    if (!diff.length) return true;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const details = result(await apiFetch('/users/' + user + '/playlists/' + clean)) || {};
      const revision = details.revision;
      try {
        await postForm('/users/' + user + '/playlists/' + clean + '/change-relative', {
          diff: JSON.stringify(diff), revision: revision == null ? '0' : revision,
        });
        return true;
      } catch (error) {
        if (attempt === 3) throw error;
      }
    }
    return true;
  }

  async function createPlaylist(title, visibility) {
    const user = uid();
    if (!user) throw new Error('Сначала войдите в аккаунт');
    const playlist = await postForm('/users/' + user + '/playlists/create', {
      title: String(title || '').trim() || 'Новый плейлист',
      visibility: visibility === 'public' ? 'public' : 'private',
    });
    return normalizePlaylist(playlist) || { title };
  }

  async function playlistRecommendations(kind) {
    const user = uid();
    if (!user) return [];
    const clean = String(kind || '').replace(/^local:/, '');
    const json = result(await apiFetch('/users/' + user + '/playlists/' + clean + '/recommendations')) || {};
    return arr(json.tracks).map(normalizeTrack).filter(Boolean);
  }

  /* -------------------------- Цензура и AI -------------------------- */

  async function censorMap() {
    const cached = cache.censor;
    if (cached && cached.at && Date.now() - cached.at < 24 * 60 * 60 * 1000) return cached.map || {};
    try {
      const data = await fetchJson(CENSOR_LIST, { 'User-Agent': 'Volna' }, 15000);
      const source = data && data.tracks && typeof data.tracks === 'object' ? data.tracks : data;
      const map = {};
      Object.keys(source || {}).forEach((id) => {
        const url = source[id];
        if (/^\d+(?::\d+)?$/.test(id) && typeof url === 'string' && /^https?:\/\//i.test(url)) map[id.split(':')[0]] = url;
      });
      if (Object.keys(map).length) {
        setCache('censor', { at: Date.now(), map });
        return map;
      }
    } catch (_) {}
    return (cached && cached.map) || {};
  }

  async function censorTitles(ids) {
    const map = await censorMap();
    const wanted = arr(ids).filter((id) => map[String(id).split(':')[0]]);
    const items = await Promise.all(wanted.slice(0, 60).map(async (id) => {
      try {
        const json = await fetchJson(map[String(id).split(':')[0]], { 'User-Agent': 'Volna' }, 10000);
        const text = JSON.stringify(json);
        const match = /"title"\s*:\s*"((?:\\.|[^"\\])*)"/.exec(text);
        const title = match ? JSON.parse('"' + match[1] + '"') : '';
        const artists = [];
        const artistBlock = /"artists"\s*:\s*\[([\s\S]*?)\]/.exec(text);
        if (artistBlock) {
          const names = /"name"\s*:\s*"((?:\\.|[^"\\])*)"/g;
          let found;
          while ((found = names.exec(artistBlock[1])) !== null && artists.length < 6) {
            try { artists.push(JSON.parse('"' + found[1] + '"')); } catch (_) {}
          }
        }
        return title ? { id: String(id), title, artists } : null;
      } catch (_) { return null; }
    }));
    return items.filter(Boolean);
  }

  async function aiArtistInfo(id) {
    const clean = String(id || '').replace(/^\d+:/, '');
    if (!clean) return { ai: false };
    try {
      const json = await fetchJson('https://slopless.art/api/artist/' + encodeURIComponent(clean), {
        'User-Agent': 'Volna',
      }, 10000);
      const aiTracks = Number((json && json.aiTracks) || 0);
      const totalTracks = Number((json && json.totalTracks) || 0);
      const value = json && (json.ai ?? json.isAi ?? json.slopless);
      const ratio = totalTracks > 0 ? aiTracks / totalTracks : 0;
      return {
        ai: value === true,
        aiTracks,
        totalTracks,
        ratio,
      };
    } catch (_) {
      return { ai: false };
    }
  }

  async function aiTrackInfo(id) {
    const clean = String(id || '').split(':')[0];
    if (!/^\d+$/.test(clean)) return { ai: false, known:false };
    try {
      const json = await fetchJson('https://slopless.art/api/track/' + encodeURIComponent(clean), {
        'User-Agent': 'Volna',
      }, 10000);
      const score = Number(json?.score ?? -1);
      const flag = json?.ai ?? json?.isAi;
      return { ai: flag === true || score > 0.5, score, known: typeof flag==='boolean' || score>=0 };
    } catch (_) {
      return { ai: false, known:false };
    }
  }

  /* -------------------------- Тексты -------------------------- */

  function parseLyrics(text) {
    const lines = [];
    String(text || '').split(/\r?\n/).forEach((line) => {
      const clean = line.trim();
      if (!clean) return;
      const marks = Array.from(clean.matchAll(/\[(\d{1,2}):(\d{2}(?:[.:]\d{1,3})?)\]/g));
      const content = clean.replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g, '').trim();
      if (!content) return;
      if (marks.length) {
        marks.forEach((mark) => {
          const seconds = Number(mark[1]) * 60 + Number(String(mark[2]).replace(',', '.'));
          lines.push({ time: seconds, text: content });
        });
      } else {
        lines.push({ time: null, text: content });
      }
    });
    lines.sort((a, b) => (a.time == null ? Infinity : a.time) - (b.time == null ? Infinity : b.time));
    return lines;
  }

  async function yandexLyrics(trackId) {
    const ts = Math.floor(Date.now() / 1000);
    const sign = crypto.createHmac('sha256', LYRICS_SECRET).update(String(trackId) + ts).digest('base64').replace(/=+$/, '');
    const metaUrl = '/tracks/' + encodeURIComponent(trackId) + '/lyrics?format=LRC&timeStamp=' + ts + '&sign=' + encodeURIComponent(sign);
    try {
      const json = result(await apiFetch(metaUrl)) || {};
      const value = json.lyrics || json.text || json;
      const text = typeof value === 'string' ? value : (value.lyrics || value.text || '');
      const lines = parseLyrics(text);
      if (lines.length) return { source: 'yandex', lines, writers: arr(value.writers).map((item) => item.name || item) };
    } catch (_) {}
    try {
      const supp = result(await apiFetch('/tracks/' + encodeURIComponent(trackId) + '/supplement')) || {};
      const lyrics = supp.lyrics || (supp.supplement && supp.supplement.lyrics);
      const text = typeof lyrics === 'string' ? lyrics : (lyrics && (lyrics.lyrics || lyrics.text));
      const lines = parseLyrics(text);
      if (lines.length) return { source: 'yandex', lines };
    } catch (_) {}
    throw new Error('Яндекс не вернул текст');
  }

  async function lrclibLyrics(track) {
    const params = new URLSearchParams();
    if (track.artist) params.set('artist_name', String(track.artist).split(',')[0]);
    if (track.title) params.set('track_name', String(track.title));
    if (track.album) params.set('album_name', String(track.album));
    if (track.duration) params.set('duration', String(Math.round(Number(track.duration) / 1000)));
    let json = null;
    try {
      json = await fetchJson('https://lrclib.net/api/get?' + params.toString(), { 'User-Agent': 'Volna' }, 12000);
    } catch (_) {
      const search = new URLSearchParams({ artist_name: params.get('artist_name') || '', track_name: params.get('track_name') || '' });
      const list = await fetchJson('https://lrclib.net/api/search?' + search.toString(), { 'User-Agent': 'Volna' }, 12000);
      json = Array.isArray(list) ? list[0] : null;
    }
    if (!json) throw new Error('LRCLIB: текст не найден');
    const raw = json.syncedLyrics || json.plainLyrics || '';
    const lines = parseLyrics(raw);
    if (!lines.length) throw new Error('LRCLIB: текст пуст');
    return { source: 'lrclib', lines, instrumental: Boolean(json.instrumental) };
  }

  async function geniusLyrics(track) {
    const token = getSettings().geniusToken;
    if (!token) throw new Error('Нет токена Genius');
    const query = String((track && track.title) || '') + ' ' + String((track && track.artist) || '').split(',')[0];
    const data = await geniusGet(token, '/search?q=' + encodeURIComponent(query));
    const hit = arr(data.hits || data)[0];
    const id = hit && (hit.result && hit.result.id || hit.id);
    if (!id) throw new Error('Genius: совпадений не найдено');
    const song = await geniusSong(token, id);
    const lines = song.lines || [];
    if (!lines.length) throw new Error('Genius: текст не найден');
    return { source: 'genius', lines, referents: song.referents || [], song };
  }

  async function getLyrics(track, source) {
    const chosen = source || getSettings().lyricsSource || 'auto';
    const attempts = chosen === 'yandex' ? ['yandex', 'lrclib']
      : chosen === 'genius' ? ['genius', 'lrclib']
        : chosen === 'lrclib' ? ['lrclib', 'yandex'] : ['lrclib', 'genius', 'yandex'];
    const errors = [];
    for (const name of attempts) {
      try {
        const result = name === 'lrclib' ? await lrclibLyrics(track || {})
          : name === 'genius' ? await geniusLyrics(track || {})
            : await yandexLyrics(track && track.id);
        return Object.assign(result, { trackId: track && track.id });
      } catch (error) {
        errors.push(error.message || String(error));
      }
    }
    throw new Error(errors.join(' · ') || 'Текст недоступен');
  }

  /* -------------------------- Genius -------------------------- */

  async function geniusGet(token, pathname, site) {
    const clean = String(token || '').trim();
    if (!clean) throw new Error('Укажите Genius client access token в настройках');
    const base = site ? GENIUS_SITE : GENIUS_API;
    const headers = site
      ? { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'User-Agent': UA }
      : { Authorization: 'Bearer ' + clean, Accept: 'application/json', 'User-Agent': UA };
    const json = await fetchJson(base + pathname, headers, 15000);
    return json && json.response !== undefined ? json.response : json;
  }

  function geniusHit(hit) {
    const item = hit && hit.result ? hit.result : hit;
    if (!item) return null;
    return {
      id: String(item.id || ''),
      title: item.title || item.full_title || 'Песня',
      artist: item.primary_artist && item.primary_artist.name ? item.primary_artist.name : '',
      artistId: item.primary_artist && item.primary_artist.id ? String(item.primary_artist.id) : '',
      thumbnail: item.song_art_image_thumbnail_url || item.header_image_thumbnail_url || '',
      url: item.url || '',
    };
  }

  function stripHtml(value) {
    return String(value || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .trim();
  }

  async function geniusSong(token, id) {
    const data = await geniusGet(token, '/songs/' + encodeURIComponent(id) + '?text_format=plain');
    const song = data.song || data;
    const media = arr(song.media).map((item) => ({ provider: item.provider, url: item.url }));
    const credits = arr(song.credits).map((item) => ({
      label: item.label,
      people: arr(item.item).map((person) => ({ name: person.name, id: String(person.id || ''), type: person.type })),
    }));
    let referents = [];
    try {
      const refs = await geniusGet(token, '/referents?song_id=' + encodeURIComponent(id) + '&text_format=plain');
      referents = arr(refs.referents || refs).slice(0, 30).map((item) => ({
        id: String(item.id || ''),
        fragment: stripHtml(item.fragment),
        body: stripHtml(item.body && item.body.plain),
      })).filter((item) => item.body);
    } catch (_) {}
    let annotationLines = [];
    try {
      const html = await fetchText(song.url, { 'User-Agent': UA }, 15000);
      const containers = Array.from(html.matchAll(/data-lyrics-container="true"[^>]*>([\s\S]*?)<\/div>/gi));
      annotationLines = parseLyrics(containers.map((item) => stripHtml(item[1])).join('\n'));
    } catch (_) {}
    return {
      id: String(song.id || id),
      title: song.title || song.full_title || 'Песня',
      artist: (song.primary_artist && song.primary_artist.name) || '',
      artistId: song.primary_artist ? String(song.primary_artist.id) : '',
      url: song.url || '',
      thumbnail: song.song_art_image_thumbnail_url || '',
      description: stripHtml(song.description && song.description.plain),
      credits,
      media,
      referents,
      lines: annotationLines,
      source: 'genius',
    };
  }

  async function geniusArtist(token, id) {
    const data = await geniusGet(token, '/artists/' + encodeURIComponent(id) + '?text_format=plain');
    const artist = data.artist || data;
    const songsData = await geniusGet(token, '/artists/' + encodeURIComponent(id) + '/songs?sort=popularity&per_page=20&page=1');
    return {
      id: String(artist.id || id),
      name: artist.name || 'Артист',
      image: artist.image_url || '',
      description: stripHtml(artist.description && artist.description.plain),
      songs: arr(songsData.songs || songsData).map(geniusHit).filter(Boolean),
    };
  }

  async function geniusCheck(token) {
    const data = await geniusGet(token, '/account');
    const user = data.account || data;
    return { ok: true, name: user.name || 'Пользователь Genius' };
  }

  /* -------------------------- Экспорт / импорт -------------------------- */

  async function exportLibrary(payload) {
    const kind = payload && payload.kind === 'playlist' ? 'playlist' : 'likes';
    const format = payload && payload.format === 'csv' ? 'csv' : 'txt';
    let rows = [];
    if (kind === 'playlist') {
      const data = await getPlaylist(payload.kindId);
      rows = data.tracks.map((track) => [track.id, track.title, track.artist, track.album]);
    } else {
      const data = await getLibrary();
      const source = payload.bucket === 'dislikes' ? data.dislikes : data.tracks;
      rows = source.map((track) => [track.id, track.title, track.artist, track.album]);
    }
    const content = format === 'csv'
      ? ['id;title;artist;album'].concat(rows.map((row) => row.map((cell) => '"' + String(cell || '').replace(/"/g, '""') + '"').join(';'))).join('\r\n')
      : rows.map((row) => row.slice(0, 3).join(' | ')).join('\r\n');
    const saved = await dialog.showSaveDialog(getMainWindow(), {
      title: 'Экспорт коллекции',
      defaultPath: (kind === 'playlist' ? 'volna-playlist' : 'volna-likes') + '.' + format,
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    });
    if (saved.canceled || !saved.filePath) return { ok: false, cancelled: true };
    fs.writeFileSync(saved.filePath, content, 'utf8');
    return { ok: true, path: saved.filePath, count: rows.length };
  }

  async function importLibrary(payload) {
    const picked = await dialog.showOpenDialog(getMainWindow(), {
      title: 'Импорт коллекции',
      properties: ['openFile'],
      filters: [{ name: 'Текст и CSV', extensions: ['txt', 'csv'] }],
    });
    if (picked.canceled || !picked.filePaths.length) return { ok: false, cancelled: true };
    const text = fs.readFileSync(picked.filePaths[0], 'utf8');
    const ids = [];
    text.split(/\r?\n/).forEach((line) => {
      const clean = line.trim();
      if (!clean || /^id[;,]/i.test(clean)) return;
      const first = clean.split(/[;|]/)[0].trim().replace(/^"/, '').replace(/"$/, '');
      if (/^\d+$/.test(first)) ids.push(first);
    });
    const bucket = payload && payload.bucket === 'dislikes' ? 'dislikes' : 'likes';
    let added = 0;
    for (const id of ids.slice(0, 2000)) {
      try { await setLike(id, bucket, false); added += 1; } catch (_) {}
    }
    return { ok: true, added, found: ids.length, path: picked.filePaths[0] };
  }

  /* -------------------------- Слушать вместе -------------------------- */

  const room = {
    mode: 'off', server: null, socket: null, peers: new Map(),
    nick: '', address: '', port: 7331, selfId: 0, nextId: 0, roster: [], lastError: '',
  };

  function tlog(text) {
    const line = '[' + new Date().toISOString() + '] ' + text + '\n';
    try { fs.appendFileSync(TOGETHER_LOG, line, 'utf8'); } catch (_) {}
    cache.togetherLog = arr(cache.togetherLog).concat(line.trim());
    if (cache.togetherLog.length > 100) cache.togetherLog = cache.togetherLog.slice(-100);
    writeJson(CACHE_PATH, cache);
    send('volna:together-log', { line: line.trim() });
  }

  function lanAddress() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      for (const item of interfaces[name] || []) {
        if (item.family === 'IPv4' && !item.internal) return item.address;
      }
    }
    return '127.0.0.1';
  }

  function roster() {
    const list = room.mode === 'host'
      ? [{ id: 0, nick: room.nick, host: true }].concat(Array.from(room.peers.values()).map((peer) => ({ id: peer.id, nick: peer.nick, host: false })))
      : room.roster;
    room.roster = list;
    return list;
  }

  function togetherStatus() {
    return {
      mode: room.mode,
      address: room.address,
      port: room.port,
      nick: room.nick,
      peers: roster(),
      connected: room.mode === 'host' ? Boolean(room.server) : Boolean(room.socket && !room.socket.destroyed),
      lastError: room.lastError || '',
      logPath: TOGETHER_LOG,
      logs: arr(cache.togetherLog),
    };
  }

  function emitStatus() { send('volna:together-status', togetherStatus()); }

  function writeLine(target, value) {
    try { target.write(JSON.stringify(value) + '\n'); } catch (_) {}
  }

  function broadcast(message, exceptId) {
    if (room.mode !== 'host') {
      if (room.socket) writeLine(room.socket, message);
      return;
    }
    for (const [id, peer] of room.peers) {
      if (exceptId != null && id === exceptId) continue;
      writeLine(peer.socket, message);
    }
  }

  function deliverToRenderer(message, fromId) {
    send('volna:together-message', { message, from: fromId, status: togetherStatus() });
  }

  function handleLine(raw, fromId) {
    let message;
    try { message = JSON.parse(raw); } catch (_) { return; }
    if (!message || typeof message !== 'object') return;
    if (message.t === 'hello') {
      const peer = room.peers.get(fromId);
      if (peer) {
        peer.nick = String(message.nick || 'слушатель').slice(0, 32);
        tlog('участник #' + fromId + ': ' + peer.nick);
        broadcast({ t: 'peers', peers: roster() });
        emitStatus();
      }
      return;
    }
    if (message.t === 'ping') { writeLine(room.peers.get(fromId) && room.peers.get(fromId).socket, { t: 'pong' }); return; }
    if (message.t === 'handoff') {
      tlog('передача ведущего участнику #' + message.to);
      broadcast(Object.assign({}, message, { t: 'state', from: fromId }), message.to);
      deliverToRenderer(message, fromId);
      return;
    }
    deliverToRenderer(message, fromId);
    if (room.mode === 'host' && message.t !== 'peers') broadcast(message, fromId);
  }

  function attachGuest(socket) {
    room.socket = socket;
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      lines.forEach((line) => {
        if (!line.trim()) return;
        let message;
        try { message = JSON.parse(line); } catch (_) { return; }
        if (message.t === 'peers') room.roster = arr(message.peers);
        deliverToRenderer(message, message.from != null ? message.from : -1);
      });
      emitStatus();
    });
    socket.on('close', () => {
      tlog('соединение с комнатой закрыто');
      room.mode = 'off';
      room.socket = null;
      room.roster = [];
      emitStatus();
    });
    socket.on('error', (error) => {
      room.lastError = error.message;
      tlog('ошибка соединения: ' + error.message);
      emitStatus();
    });
    writeLine(socket, { t: 'hello', nick: room.nick || getSettings().togetherNick || 'слушатель' });
  }

  function togetherHost(payload) {
    togetherLeave();
    const port = Number(payload && payload.port) || 7331;
    room.mode = 'host';
    room.port = port;
    room.selfId = 0;
    room.nick = String((payload && payload.nick) || getSettings().togetherNick || 'ведущий').slice(0, 32);
    room.peers.clear();
    room.address = lanAddress();
    room.server = net.createServer((socket) => {
      room.nextId += 1;
      const id = room.nextId;
      socket.setEncoding('utf8');
      room.peers.set(id, { id, socket, nick: 'слушатель' });
      let buffer = '';
      tlog('подключение #' + id + ' с ' + (socket.remoteAddress || '?'));
      socket.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        lines.forEach((line) => { if (line.trim()) handleLine(line, id); });
      });
      socket.on('close', () => {
        room.peers.delete(id);
        tlog('участник #' + id + ' вышел');
        broadcast({ t: 'peers', peers: roster() });
        emitStatus();
      });
      socket.on('error', (error) => tlog('ошибка участника #' + id + ': ' + error.message));
    });
    room.server.on('error', (error) => {
      room.lastError = error.message;
      tlog('не удалось создать комнату: ' + error.message);
      room.server = null;
      room.mode = 'off';
      emitStatus();
    });
    room.server.listen(port, '0.0.0.0', () => {
      tlog('комната открыта: ' + room.address + ':' + port);
      saveSettings({ togetherHost: true, togetherNick: room.nick });
      emitStatus();
    });
    return togetherStatus();
  }

  function togetherJoin(payload) {
    togetherLeave();
    const raw = String((payload && payload.address) || '').trim();
    if (!raw) throw new Error('Введите адрес комнаты');
    const match = raw.match(/^(.*):(\d{1,5})$/);
    const host = (match ? match[1] : raw).replace(/^\[|\]$/g, '');
    const port = match ? Number(match[2]) : 7331;
    const target = host + ':' + port;
    if (!host || port < 1 || port > 65535) throw new Error('Некорректный адрес комнаты');
    room.mode = 'guest';
    room.lastError = '';
    room.nick = String((payload && payload.nick) || getSettings().togetherNick || 'слушатель').slice(0, 32);
    room.address = host;
    room.port = port;
    const socket = net.createConnection({ host, port });
    socket.setNoDelay(true);
    socket.on('connect', () => {
      room.lastError = '';
      tlog('подключено к ' + target);
      emitStatus();
    });
    socket.on('error', (error) => {
      room.lastError = error.message;
      tlog('ошибка подключения: ' + error.message);
      emitStatus();
    });
    attachGuest(socket);
    return togetherStatus();
  }

  function togetherLeave() {
    if (room.server) { try { room.server.close(); } catch (_) {} }
    if (room.socket) { try { room.socket.destroy(); } catch (_) {} }
    room.server = null;
    room.socket = null;
    room.mode = 'off';
    room.peers.clear();
    room.roster = [];
    room.nextId = 0;
    room.address = '';
    emitStatus();
    return togetherStatus();
  }

  function togetherSend(payload) {
    const message = Object.assign({}, payload || {}, { from: room.mode === 'host' ? 0 : -1, at: Date.now() });
    if (room.mode === 'off') return { ok: false, error: 'Вы не в комнате' };
    broadcast(message);
    send('volna:together-message', { message, from: message.from, status: togetherStatus() });
    return { ok: true, message };
  }

  /* -------------------------- Discord -------------------------- */

  let discordSocket = null;
  let discordState = null;
  let discordRetry = null;

  function discordWrite(opcode, payload) {
    if (!discordSocket || discordSocket.destroyed) return false;
    const data = Buffer.from(JSON.stringify(payload), 'utf8');
    const header = Buffer.alloc(8);
    header.writeUInt32LE(opcode, 0);
    header.writeUInt32LE(data.length, 4);
    try { discordSocket.write(Buffer.concat([header, data])); return true; } catch (_) { return false; }
  }

  function discordConnect() {
    if (discordSocket && !discordSocket.destroyed) return;
    const clientId = getSettings().discordClientId || '1532382113821753354';
    const tryPipe = (index) => {
      if (index > 9) return;
      const socket = net.createConnection('\\\\.\\pipe\\discord-ipc-' + index);
      socket.setEncoding('utf8');
      socket.on('connect', () => {
        discordSocket = socket;
        discordWrite(0, { v: 1, client_id: clientId });
        if (discordState) discordWrite(1, {
          cmd: 'SET_ACTIVITY',
          args: { pid: process.pid, activity: discordState },
          nonce: crypto.randomUUID(),
        });
      });
      socket.on('error', () => {
        try { socket.destroy(); } catch (_) {}
        if (discordSocket === socket) discordSocket = null;
        if (index < 9) tryPipe(index + 1);
      });
      socket.on('close', () => {
        if (discordSocket === socket) discordSocket = null;
        if (getSettings().discordEnabled && !discordRetry) {
          discordRetry = setTimeout(() => { discordRetry = null; discordConnect(); }, 10000);
        }
      });
    };
    tryPipe(0);
  }

  function discordUpdate(payload) {
    const settings = getSettings();
    if (!settings.discordEnabled) {
      discordState = null;
      if (discordSocket) { discordWrite(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: null }, nonce: crypto.randomUUID() }); }
      return { ok: true, enabled: false };
    }
    const track = payload && payload.track;
    const playing = Boolean(payload && payload.playing);
    if (!track) {
      discordState = null;
      discordWrite(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: null }, nonce: crypto.randomUUID() });
      return { ok: true };
    }
    const start = Date.now() - Math.max(0, Number(payload.position || 0));
    const end = track.duration ? start + Number(track.duration) : undefined;
    discordState = {
      details: String(track.title || 'Трек').slice(0, 128),
      state: String(track.artist || '').slice(0, 128),
      timestamps: { start, ...(end ? { end } : {}) },
      assets: {
        large_image: track.cover ? 'music' : undefined,
        large_text: 'meoWWave',
      },
      instance: false,
    };
    if (!discordSocket) discordConnect();
    discordWrite(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: discordState }, nonce: crypto.randomUUID() });
    return { ok: true, enabled: true };
  }

  /* -------------------------- Трей и горячие клавиши -------------------------- */

  let tray = null;

  function trayIcon() {
    const logo = path.join(app.getAppPath(), 'assets', 'logo.png');
    if (fs.existsSync(logo)) return nativeImage.createFromPath(logo).resize({ width: 32, height: 32 });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#1a1622"/><path d="M5 18c3-6 6-9 9-9 3 0 4 4 7 4 2 0 3-1 5-3" fill="none" stroke="#a9a4ff" stroke-width="2.6" stroke-linecap="round"/></svg>';
    return nativeImage.createFromDataURL('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'));
  }

  // Preserve existing registrations if a proposed key is already owned by another app.
  const shortcuts = require('./hotkeys');
  let activeKeys = new Map(), unavailableKeys = [], lastRegistration;
  function registerKeys(settings, strict=false) {
    const keys=shortcuts.normalize(settings.hotkeys);
    const wanted=new Map();
    if (settings.globalHotkeys) {
      for (const [action,combo] of Object.entries(keys.global)) {
        if (combo && !wanted.has(combo)) wanted.set(combo,action);
      }
    }
    const signature=JSON.stringify([...wanted]);
    if (signature===lastRegistration && (!strict || !unavailableKeys.length)) return [];
    const added=[], failed=[];
    for (const [combo,action] of wanted) {
      if (activeKeys.has(combo)) continue;
      let ok=false;
      try {
        ok=globalShortcut.register(combo,()=>{
          const bound=activeKeys.get(combo);
          if (bound) send('volna:hotkey',{action:bound,combo});
        });
      } catch (_) {}
      if (ok) added.push(combo);
      else failed.push({action,combo});
    }
    if (failed.length && strict) {
      for (const combo of added) globalShortcut.unregister(combo);
      return failed;
    }
    for (const combo of activeKeys.keys()) if (!wanted.has(combo)) globalShortcut.unregister(combo);
    for (const {combo} of failed) wanted.delete(combo);
    activeKeys=wanted;
    unavailableKeys=failed;
    lastRegistration=signature;
    return failed;
  }

  ipcMain.handle('volna:hotkey-status',()=>unavailableKeys);
  ipcMain.handle('volna:configure-hotkeys',(_event,patch)=>{
    const hotkeys=shortcuts.normalize(patch?.hotkeys);
    for (const scope of ['local','global']) {
      for (const [action,combo] of Object.entries(hotkeys[scope])) {
        if (patch?.hotkeys?.[scope]?.[action]!==combo || shortcuts.conflict(hotkeys,scope,action,combo)) {
          return {ok:false,error:'Проверьте сочетания клавиш и повторяющиеся назначения.'};
        }
      }
    }
    const before=getSettings();
    const settings={globalHotkeys:patch.globalHotkeys===true,hotkeys};
    const failed=registerKeys(settings,true);
    if (failed.length) return {ok:false,failed};
    try {
      saveSettings(settings);
      return {ok:true};
    } catch (_) {
      registerKeys(before);
      return {ok:false,error:'Не удалось записать настройки.'};
    }
  });

  function applySystemSettings(settings) {
    const s = settings || getSettings();
    registerKeys(s);

    if (s.discordEnabled && !discordSocket) discordConnect();
    if (!s.discordEnabled && discordSocket) {
      discordState = null;
      discordWrite(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: null }, nonce: crypto.randomUUID() });
    }
  }

  setSettingsHook((settings) => applySystemSettings(settings));

  app.whenReady().then(() => {
    try {
      const image = trayIcon();
      tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image);
      tray.setToolTip('meoWWave');
      const buildMenu = () => Menu.buildFromTemplate([
        { label: 'meoWWave', enabled: false },
        { type: 'separator' },
        { label: 'Показать / скрыть', click: () => {
          const window = getMainWindow();
          if (!window) return;
          if (window.isVisible()) window.hide(); else { window.show(); window.focus(); }
        } },
        { label: 'Играть / пауза', click: () => send('volna:hotkey', { action: 'play' }) },
        { label: 'Следующий трек', click: () => send('volna:hotkey', { action: 'next' }) },
        { type: 'separator' },
        { label: 'Настройки', click: () => send('volna:hotkey', { action: 'settings' }) },
        { label: 'Выход', click: () => { app.isQuitting = true; app.quit(); } },
      ]);
      tray.setContextMenu(buildMenu());
      tray.on('click', () => {
        const window = getMainWindow();
        if (window && window.isVisible()) window.focus();
        else if (window) window.show();
      });
    } catch (error) {
      logOnce('tray', '[volna] tray failed', error);
    }
    applySystemSettings(getSettings());
  });

  app.on('will-quit', () => {
    // Второй экземпляр вызывает quit до app.whenReady(): globalShortcut ещё недоступен.
    try {
      if (app.isReady()) globalShortcut.unregisterAll();
    } catch (_) {}
    if (discordRetry) clearTimeout(discordRetry);
    try {
      togetherLeave();
    } catch (_) {}
  });

  async function getSimilarTracks(trackId) {
    const id = String(trackId || '').replace(/^\d+:/, '');
    if (!id) return [];
    try {
      const json = result(await apiFetch('/tracks/' + encodeURIComponent(id) + '/similar')) || {};
      const raws = arr(json.similarTracks || json.tracks || (Array.isArray(json) ? json : []));
      return raws.map((item) => normalizeTrack(item && item.track ? item.track : item)).filter(Boolean);
    } catch (_) {
      try {
        const data = result(await apiFetch('/tracks/' + encodeURIComponent(id) + '/similar')) || {};
        return arr(data.similarTracks || data).map((item) => normalizeTrack(item && item.track ? item.track : item)).filter(Boolean);
      } catch (_) { return []; }
    }
  }

  /* -------------------------- IPC -------------------------- */

  const handle = (name, fn) => ipcMain.handle(name, async (_event, payload) => {
    try { return await fn(payload || {}); }
    catch (error) { return fail(error); }
  });

  handle('volna:search-full', async (payload) => ok(await searchFull(payload.text)));
  handle('volna:get-album', async (payload) => ok(await getAlbum(payload.albumId)));
  handle('volna:get-artist', async (payload) => ok(await getArtist(payload.artistId)));
  handle('volna:get-similar-tracks', async (payload) => ok(await getSimilarTracks(payload.trackId)));
  handle('volna:get-saved', async payload => ok(await savedItems(payload.kind)));
  handle('volna:get-library', async () => ok(await getLibrary()));
  handle('volna:set-like', async (payload) => ok(await setLike(payload.trackId, payload.bucket, Boolean(payload.remove))));
  handle('volna:set-collection-like', async (payload) => ok(await setCollectionLike(payload.kind, payload.id, Boolean(payload.remove))));
  handle('volna:get-playlists', async () => ok(await getPlaylists()));
  handle('volna:get-playlist', async (payload) => ok(await getPlaylist(payload.kind)));
  handle('volna:create-playlist', async (payload) => ok(await createPlaylist(payload.title, payload.visibility)));
  handle('volna:update-playlist', async (payload) => ok(await playlistChange(payload.kind, payload)));
  handle('volna:playlist-tracks', async (payload) => ok(await playlistTracks(payload.kind, payload.trackIds, payload.action)));
  handle('volna:playlist-recommendations', async (payload) => ok(await playlistRecommendations(payload.kind)));
  handle('volna:wave-feedback', async (payload) => {
    const type = String(payload.type || 'like');
    if (type === 'like' || type === 'dislike') {
      await setLike(payload.trackId, type === 'dislike' ? 'dislikes' : 'likes', false);
    } else {
      const station = encodeURIComponent(payload.station || 'user:onyourwave');
      const batchId = payload.batchId || (getWaveBatch && getWaveBatch());
      const query = batchId ? '?batch-id=' + encodeURIComponent(batchId) : '';
      await postJson('/rotor/station/' + station + '/feedback' + query, {
        type, from: 'volna', trackId: payload.trackId || undefined,
        totalPlayedSeconds: payload.totalPlayedSeconds,
        timestamp: new Date().toISOString(),
      });
    }
    return ok(true);
  });
  handle('volna:censor-ids', async () => ok(Object.keys(await censorMap())));
  handle('volna:censor-map', async () => ok(await censorMap()));
  handle('volna:censor-titles', async (payload) => ok(await censorTitles(payload.ids)));
  handle('volna:ai-artist', async (payload) => ok(await aiArtistInfo(payload.id)));
  handle('volna:ai-track', async (payload) => ok(await aiTrackInfo(payload.id)));
  handle('volna:get-lyrics', async (payload) => ok(await getLyrics(payload.track, payload.source)));
  handle('volna:genius-check', async (payload) => ok(await geniusCheck(payload.token || getSettings().geniusToken)));
  handle('volna:genius-search', async (payload) => {
    const data = await geniusGet(payload.token || getSettings().geniusToken, '/search?q=' + encodeURIComponent(payload.query || ''));
    return ok(arr(data.hits || data).map(geniusHit).filter(Boolean));
  });
  handle('volna:genius-song', async (payload) => ok(await geniusSong(payload.token || getSettings().geniusToken, payload.id)));
  handle('volna:genius-artist', async (payload) => ok(await geniusArtist(payload.token || getSettings().geniusToken, payload.id)));
  handle('volna:export-library', async (payload) => exportLibrary(payload));
  handle('volna:import-library', async (payload) => importLibrary(payload));

  handle('volna:together-status', async () => ok(togetherStatus()));
  handle('volna:together-host', async (payload) => ok(togetherHost(payload)));
  handle('volna:together-join', async (payload) => ok(togetherJoin(payload)));
  handle('volna:together-leave', async () => ok(togetherLeave()));
  handle('volna:together-send', async (payload) => togetherSend(payload));
  handle('volna:together-handoff', async (payload) => togetherSend(Object.assign({}, payload, { t: 'handoff' })));
  handle('volna:together-log-path', async () => ok(TOGETHER_LOG));

  handle('volna:discord-update', async (payload) => ok(discordUpdate(payload)));
  handle('volna:open-log', async (payload) => {
    const error = await shell.openPath(String(payload.path || TOGETHER_LOG));
    return ok(!error);
  });

  return {
    togetherStatus,
    applySystemSettings,
  };
};
