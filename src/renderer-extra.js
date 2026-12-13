'use strict';

(function () {
  const app = window.__volnaApp;
  if (!app) return;

  const {
    state, api, audio, audioEls, deck, $, $$, icon, escapeHtml, escapeAttr, toast, formatTime, formatBytes, coverStyle,
    emptyState, trackRow, applyAppearance, switchView, playTrack, playNext, findTrack,
    toggleFavorite, toggleDislike, scheduleSettingsSave, renderCurrentView, renderSearch, closeDeviceModal,
    applyTranslations, setCustomLanguage, isDisliked, updateRangeFill,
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
  state.visualizer = { analyser: null };
  state.waveBars = { frame: null, levels: [], data: null, waveData: null, bars: [], host: null, bass: 0, pulse: 0, beatAt: 0 };
  state.fullscreenOpen = false;
  state.fullscreenLyrics = false;
  state.fsSwitchTimer = null;
  state.censorReady = false;
  state.aiCache = new Map();
  state.artistPage = null;
  state.lastTogetherSync = 0;

  /* ------------------------------------------------------------------ */
  /* Утилиты                                                             */
  /* ------------------------------------------------------------------ */

  /* Единый формат подписей ползунков: %, с, мин, px — как в настройках. */
  function settingLabel(key, value) {
    return state.hooks.settingLabel ? state.hooks.settingLabel(key, value) : String(value);
  }

  function head(eyebrow, title, subtitle, actions) {
    return '<div class="section-head"><div><div class="eyebrow">' + escapeHtml(eyebrow) + '</div>' +
      '<h1 class="page-title">' + escapeHtml(title) + '</h1>' +
      (subtitle ? '<p class="page-subtitle">' + escapeHtml(subtitle) + '</p>' : '') +
      '</div>' + (actions ? '<div class="action-row" style="margin-top:0">' + actions + '</div>' : '') + '</div>';
  }

  let decodeEffectRafExtra = 0;
  function runDecodeEffectOnView(rootEl) {
    const rootNode = rootEl || view;
    if (!rootNode) return;
    const textNodes = [];
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, null);
    let current;
    while ((current = walker.nextNode())) {
      const value = current.nodeValue || '';
      if (value.trim() && current.parentElement && !current.parentElement.closest('script,style,textarea,input,[contenteditable]')) {
        textNodes.push(current);
      }
    }
    if (!textNodes.length) return;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя0123456789';
    const duration = 500;
    const start = performance.now();
    const originals = textNodes.map((node) => node.nodeValue);
    let raf = 0;
    if (typeof decodeEffectRafExtra === 'number') cancelAnimationFrame(decodeEffectRafExtra);
    function tick(now) {
      const t = Math.min(1, (now - start) / duration);
      for (let i = 0; i < textNodes.length; i += 1) {
        const original = originals[i];
        let out = '';
        for (let j = 0; j < original.length; j += 1) {
          const ch = original[j];
          if (ch === '\n' || ch === ' ' || ch === '\t') { out += ch; continue; }
          const reveal = t * 1.7 + j / Math.max(1, original.length) * 0.45;
          out += (reveal >= 1 || t >= 1) ? ch : alphabet[Math.floor(Math.random() * alphabet.length)];
        }
        textNodes[i].nodeValue = out;
      }
      if (t < 1) raf = requestAnimationFrame(tick);
    }
    decodeEffectRafExtra = raf;
    raf = requestAnimationFrame(tick);
  }

  function panel(title, body, wide, category) {
    return '<section class="panel' + (wide ? ' panel-wide' : '') + '" data-category="' + escapeAttr(category || 'system') + '">' +
      '<h2 class="panel-title">' + escapeHtml(title) + '</h2>' + body + '</section>';
  }

  function rows(tracks, listName) {
    if (!tracks || !tracks.length) return emptyState({ icon: icon('note'), title: 'Пока пусто', text: 'Здесь появятся треки.' });
    return '<div class="track-list">' + tracks.slice(0, 300).map((track, index) => trackRow(track, index, listName)).join('') + '</div>';
  }

  function clampNumber(value, fallback, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function colorToRgb(value) {
    const text = String(value == null ? '' : value).trim();
    const short = /^#([0-9a-f]{3})$/i.exec(text);
    if (short) return short[1].split('').map((char) => parseInt(char + char, 16));
    const long = /^#([0-9a-f]{6})$/i.exec(text);
    if (long) return [0, 2, 4].map((index) => parseInt(long[1].slice(index, index + 2), 16));
    const functional = /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+)\s*%?)?\s*\)$/i.exec(text);
    if (functional) return [0, 1, 2].map((index) => clampNumber(functional[index + 1], 0, 0, 255));
    return [255, 255, 255];
  }

  function hexToRgba(hex, alpha) {
    const [red, green, blue] = colorToRgb(hex);
    let opacity = clampNumber(alpha, 255, 0, 255);
    if (opacity > 1) opacity /= 255;
    return 'rgba(' + red + ', ' + green + ', ' + blue + ', ' + Math.round(opacity * 1000) / 1000 + ')';
  }

  function rgbaToHexAlpha(value) {
    const text = String(value == null ? '' : value).trim();
    const functional = /^rgba?\(\s*[\d.]+\s*[, ]\s*[\d.]+\s*[, ]\s*[\d.]+(?:\s*[,/]\s*([\d.]+)\s*(%)?)?\s*\)$/i.exec(text);
    let alpha = 100;
    if (functional && functional[1] != null) {
      const raw = clampNumber(functional[1], 100, 0, functional[2] ? 100 : 1);
      alpha = functional[2] ? raw : Math.round(raw * 100);
    }
    const hex = '#' + colorToRgb(text).map((channel) => channel.toString(16).padStart(2, '0')).join('');
    return { hex, alpha: Math.round(clampNumber(alpha, 100, 0, 100)) };
  }

  app.hexToRgba = hexToRgba;
  app.rgbaToHexAlpha = rgbaToHexAlpha;

  function rgbChannels(value) {
    const text = String(value == null ? '' : value).trim();
    const plain = /^([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)$/.exec(text);
    if (plain) return [0, 1, 2].map((index) => clampNumber(plain[index + 1], 0, 0, 255));
    return colorToRgb(text);
  }

  function relativeLuminance(channels) {
    const linear = channels.map((channel) => {
      const value = clampNumber(channel, 0, 0, 255) / 255;
      return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  }

  /* Палитра обложки: картинка приходит из main через data URL, поэтому
     canvas в renderer не загрязняется и getImageData работает без CORS. */
  let paletteToken = 0;
  let lastPaletteCover = '';
  let paletteAppearanceGuard = false;

  function rgbToHsl(rgb) {
    const channels = rgb.map((value) => clampNumber(value, 0, 0, 255) / 255);
    const max = Math.max(channels[0], channels[1], channels[2]);
    const min = Math.min(channels[0], channels[1], channels[2]);
    const lightness = (max + min) / 2;
    let hue = 0;
    let saturation = 0;
    if (max !== min) {
      const delta = max - min;
      saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
      if (max === channels[0]) hue = (channels[1] - channels[2]) / delta + (channels[1] < channels[2] ? 6 : 0);
      else if (max === channels[1]) hue = (channels[2] - channels[0]) / delta + 2;
      else hue = (channels[0] - channels[1]) / delta + 4;
      hue /= 6;
    }
    return { hue, saturation, lightness };
  }

  function hslToRgb(hue, saturation, lightness) {
    const wrap = (value) => ((value % 1) + 1) % 1;
    const h = wrap(hue);
    const s = clampNumber(saturation, 0, 0, 1);
    const l = clampNumber(lightness, 0, 0, 1);
    if (s <= 0) {
      const grey = Math.round(l * 255);
      return [grey, grey, grey];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (t) => {
      const x = wrap(t);
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)].map((value) => Math.round(value * 255));
  }

  function tuneColor(rgb, lightness, maxSaturation) {
    const { hue, saturation } = rgbToHsl(rgb);
    return hslToRgb(hue, Math.min(saturation, maxSaturation == null ? 0.7 : maxSaturation), lightness);
  }

  function mixRgb(first, second, amount) {
    const t = clampNumber(amount, 0.5, 0, 1);
    return first.map((value, index) => Math.round(value * (1 - t) + second[index] * t));
  }

  function colorContrast(first, second) {
    const a = relativeLuminance(first);
    const b = relativeLuminance(second);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  function readableTextFor(background) {
    const light = [247, 247, 248];
    const dark = [11, 11, 17];
    return colorContrast(background, light) >= colorContrast(background, dark) ? light : dark;
  }

  function mutedTextFor(textRgb, background) {
    let result = mixRgb(textRgb, background, 0.18);
    let amount = 0.18;
    while (colorContrast(result, background) > 3.2 && amount < 0.58) {
      amount += 0.06;
      result = mixRgb(textRgb, background, amount);
    }
    return result;
  }

  // offset сдвигает светлоту роли: акцент — ближе к исходному цвету,
  // второй — светлее, третий — глубже. Оттенок всегда остаётся с обложки.
  function vividAccent(rgb, background, light, offset) {
    const shift = Number(offset) || 0;
    const { hue, saturation, lightness } = rgbToHsl(rgb);
    // Серый остаётся серым: насыщенность не выдумываем, если её нет на обложке.
    const sat = saturation < 0.1 ? saturation : Math.min(0.92, Math.max(0.42, saturation));
    // Держимся исходной светлоты: сначала пробуем оттенки рядом с ней.
    const offsets = [0, 0.06, -0.06, 0.12, -0.12, 0.18, -0.18, 0.24, -0.24]
      .map((value) => clampNumber(lightness + value + shift, 0.92, 0.16, 0.9))
      .sort((a, b) => Math.abs(a - (lightness + shift)) - Math.abs(b - (lightness + shift)));
    for (const candidateLightness of offsets) {
      const candidate = hslToRgb(hue, sat, candidateLightness);
      if (colorContrast(candidate, background) >= 3) return candidate;
    }
    const fallback = colorContrast(hslToRgb(hue, sat, 0.2), background) > colorContrast(hslToRgb(hue, sat, 0.88), background) ? 0.2 : 0.88;
    return hslToRgb(hue, sat, fallback);
  }

  // Три акцента не должны слиться в один: если оттенки слишком близки,
  // разводим их по светлоте, сохраняя тон обложки.
  function accentDistance(a, b) {
    const dr = a[0] - b[0];
    const dg = a[1] - b[1];
    const db = a[2] - b[2];
    return Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db) / 255;
  }

  function distinctAccent(rgb, background, light, offset, taken) {
    const first = vividAccent(rgb, background, light, offset);
    if (!taken.length || taken.every((color) => accentDistance(color, first) >= 0.14)) return first;
    const { hue, saturation, lightness } = rgbToHsl(rgb);
    const sat = saturation < 0.1 ? saturation : Math.min(0.92, Math.max(0.42, saturation));
    const ladder = [];
    for (let value = 0.18; value <= 0.9; value += 0.04) ladder.push(value);
    ladder.sort((a, b) => Math.abs(a - lightness) - Math.abs(b - lightness));
    let best = null;
    let bestScore = Infinity;
    for (const value of ladder) {
      const candidate = hslToRgb(hue, sat, value);
      if (colorContrast(candidate, background) < 3) continue;
      const minDistance = Math.min(...taken.map((color) => accentDistance(color, candidate)));
      if (minDistance >= 0.14) return candidate;
      const score = 0.14 - minDistance + Math.abs(value - lightness) * 0.2;
      if (score < bestScore) { bestScore = score; best = candidate; }
    }
    return best || first;
  }
  function coverModeValue(value) {
    if (value === true) return 'dark';
    return value === 'light' || value === 'dark' ? value : 'off';
  }

  async function extractPalette(dataUrl) {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const side = 96;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, side, side);
    const pixels = context.getImageData(0, 0, side, side).data;
    const buckets = new Map();
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] < 160) continue;
      const red = pixels[index];
      const green = pixels[index + 1];
      const blue = pixels[index + 2];
      const key = (red >> 3) + ',' + (green >> 3) + ',' + (blue >> 3);
      const slot = buckets.get(key) || { count: 0, red: 0, green: 0, blue: 0 };
      slot.count++; slot.red += red; slot.green += green; slot.blue += blue;
      buckets.set(key, slot);
    }
    const ranked = Array.from(buckets.values())
      .map((slot) => ({
        rgb: [Math.round(slot.red / slot.count), Math.round(slot.green / slot.count), Math.round(slot.blue / slot.count)],
        count: slot.count,
      }))
      .sort((a, b) => b.count - a.count);
    const clusters = [];
    ranked.forEach((entry) => {
      const near = clusters.find((cluster) =>
        Math.abs(cluster.rgb[0] - entry.rgb[0]) + Math.abs(cluster.rgb[1] - entry.rgb[1]) + Math.abs(cluster.rgb[2] - entry.rgb[2]) < 60);
      if (near) {
        const total = near.count + entry.count;
        near.rgb = near.rgb.map((value, index) => Math.round((value * near.count + entry.rgb[index] * entry.count) / total));
        near.count = total;
      } else if (clusters.length < 8) {
        clusters.push({ rgb: entry.rgb.slice(), count: entry.count });
      }
    });
    clusters.sort((a, b) => b.count - a.count);
    const total = clusters.reduce((sum, cluster) => sum + cluster.count, 0) || 1;
    return clusters.map((cluster) => ({ rgb: cluster.rgb, share: cluster.count / total }));
  }

  // Три цвета темы — только те, что реально есть на обложке.
  // Выбираются сочетающиеся оттенки: близкие по кругу или дополняющие,
  // заметные по площади и достаточно насыщенные.
  function pickCoverColors(clusters) {
    const fallback = [[235, 235, 240], [120, 90, 180], [60, 120, 140]];
    if (!clusters || !clusters.length) return fallback;

    const distance = (a, b) => {
      const dr = a[0] - b[0];
      const dg = a[1] - b[1];
      const db = a[2] - b[2];
      return Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db) / 255;
    };
    const hueDistance = (a, b) => {
      const d = Math.abs(a - b) % 1;
      return Math.min(d, 1 - d);
    };
    const harmony = (a, b) => {
      const d = hueDistance(a.h, b.h);
      if (d <= 0.10) return 1;
      if (d <= 0.18) return 0.8;
      if (d >= 0.28 && d <= 0.38) return 0.72;
      if (d >= 0.44 && d <= 0.56) return 0.62;
      return 0.25;
    };

    const pool = clusters
      .map((cluster) => {
        const hsl = rgbToHsl(cluster.rgb);
        return { rgb: cluster.rgb.slice(), share: cluster.share, h: hsl.hue, s: hsl.saturation, l: hsl.lightness };
      })
      // Совсем чёрные и совсем белые пятна — это фон и блики, а не цвет темы.
      .filter((cluster) => cluster.share >= 0.006 && !(cluster.l < 0.07 && cluster.s < 0.25) && !(cluster.l > 0.97 && cluster.s < 0.15))
      .sort((a, b) => b.share - a.share);
    if (!pool.length) return fallback;

    // Цветные пятна в приоритете: у них есть собственный оттенок.
    const colourful = pool.filter((cluster) => cluster.s >= 0.1 && cluster.l > 0.08 && cluster.l < 0.94);
    // Если цветных мало — добираем реальными, пусть и приглушёнными цветами обложки.
    const source = colourful.length >= 3 ? colourful : pool;
    const base = source.slice().sort((a, b) => (b.s * 2.4 + b.share * 0.8) - (a.s * 2.4 + a.share * 0.8))[0];
    const chosen = [base];

    while (chosen.length < 3) {
      let best = null;
      let bestScore = -Infinity;
      for (const candidate of source) {
        if (chosen.some((color) => color.rgb.join() === candidate.rgb.join())) continue;
        const minDistance = Math.min(...chosen.map((color) => distance(color.rgb, candidate.rgb)));
        if (minDistance < 0.07) continue;
        const score = harmony(chosen[0], candidate) + candidate.share * 1.2 + candidate.s * 0.35 + Math.min(0.5, minDistance) * 0.8;
        if (score > bestScore) { bestScore = score; best = candidate; }
      }
      if (!best) break;
      chosen.push(best);
    }

    // На обложке меньше трёх цветных пятен: берём оттенки уже найденных
    // цветов — тот же тон, другая светлота, без новых красок.
    while (chosen.length < 3) {
      const previous = chosen[chosen.length - 1];
      const step = chosen.length === 1 ? 0.2 : -0.24;
      const lightness = Math.max(0.14, Math.min(0.86, previous.l + step));
      chosen.push({ rgb: hslToRgb(previous.h, previous.s, lightness), h: previous.h, s: previous.s, l: lightness });
    }

    return chosen.map((color) => color.rgb);
  }

  // Роли трёх цветов обложки:
  // 1) accent    — главный акцент: play, прогресс, активные элементы;
  // 2) accent-2  — градиенты кнопок, активный пункт, сайдбар;
  // 3) accent-3  — свечение обоев, подложки обложек, тени.
  // Четвёртый оттенок приложение получает как светлый тон третьего,
  // поэтому новых цветов «из головы» не появляется.
  function setCoverColors(colors, mode) {
    const root = document.documentElement;
    const light = mode === 'light';
    const palette = (Array.isArray(colors) ? colors : [colors]).map((color) => (Array.isArray(color) ? color : colorToRgb(color)));
    const main = palette[0];
    const second = palette[1] || main;
    const third = palette[2] || second;

    const background = light ? tuneColor(main, 0.94, 0.42) : tuneColor(main, 0.055, 0.55);
    const backgroundAlt = light ? tuneColor(second, 0.87, 0.46) : tuneColor(second, 0.10, 0.55);
    const surface = light ? tuneColor(main, 0.985, 0.3) : tuneColor(main, 0.14, 0.5);
    const surfaceAlt = light ? tuneColor(second, 0.96, 0.34) : tuneColor(second, 0.18, 0.5);
    const player = light ? tuneColor(second, 0.97, 0.36) : tuneColor(second, 0.12, 0.52);

    const accent = vividAccent(main, background, light, 0);
    const accent2 = distinctAccent(second, background, light, light ? -0.1 : 0.14, [accent]);
    const accent3 = distinctAccent(third, background, light, light ? 0.12 : -0.16, [accent, accent2]);
    const accentInk = readableTextFor(accent);
    const textRgb = readableTextFor(background);
    const text = 'rgb(' + textRgb.join(', ') + ')';
    const textMutedRgb = mutedTextFor(textRgb, background);
    const borderRgb = mixRgb(textRgb, background, light ? 0.7 : 0.62);

    const accentRgb = accent.join(', ');
    const accent2Rgb = accent2.join(', ');
    const accent3Rgb = accent3.join(', ');
    state.coverThemeColors = {
      text,
      textMuted: 'rgb(' + textMutedRgb.join(', ') + ')',
      background: 'rgb(' + background.join(', ') + ')',
      backgroundAlt: 'rgb(' + backgroundAlt.join(', ') + ')',
      surface: 'rgba(' + surface.join(', ') + ', ' + (light ? '0.9' : '0.62') + ')',
      surfaceAlt: 'rgba(' + surfaceAlt.join(', ') + ', ' + (light ? '0.97' : '0.88') + ')',
      border: 'rgba(' + borderRgb.join(', ') + ', 0.45)',
      sidebar: 'rgba(' + accent2Rgb + ', ' + (light ? '0.08' : '0.06') + ')',
      sidebarButton: 'transparent',
      sidebarButtonHover: 'rgba(' + accent2Rgb + ', ' + (light ? '0.16' : '0.14') + ')',
      sidebarButtonActive: 'rgb(' + accentRgb + ')',
      accent: 'rgb(' + accentRgb + ')',
      accent2: 'rgb(' + accent2Rgb + ')',
      accent3: 'rgb(' + accent3Rgb + ')',
      player: 'rgba(' + player.join(', ') + ', ' + (light ? '0.97' : '0.9') + ')',
      playerText: text,
      lyricsBg: 'rgba(' + third.join(', ') + ', ' + (light ? '0.12' : '0.10') + ')',
      lyricsText: 'rgba(' + textRgb.join(', ') + ', 0.42)',
      lyricsActive: 'rgb(' + accentRgb + ')',
    };
    root.style.setProperty('--cover-rgb', accentRgb);
    root.style.setProperty('--cover-2-rgb', accent2Rgb);
    root.style.setProperty('--cover-3-rgb', accent3Rgb);
    root.style.setProperty('--cover-4-rgb', accent3Rgb);
    root.style.setProperty('--cover-ink', 'rgb(' + accentInk.join(', ') + ')');
    paletteAppearanceGuard = true;
    try { app.applyAppearance(); } finally { paletteAppearanceGuard = false; }
    if (state.fullscreenOpen) renderFullscreen();
    if (state.view === 'lyrics') renderCurrentView();
  }

  async function applyCoverPalette(track) {
    const root = document.documentElement;
    const mode = coverModeValue(state.settings.coverTheme);
    const cover = track && !track.localPath ? track.cover : '';
    const derived = track && track.derivedColors;
    const hasDerived = Boolean(derived && (derived.accent || derived.average || derived.waveText || derived.miniPlayer));
    if (mode === 'off' || (!cover && !hasDerived)) {
      paletteToken++;
      lastPaletteCover = '';
      state.coverThemeColors = null;
      root.style.removeProperty('--cover-rgb');
      root.style.removeProperty('--cover-2-rgb');
      root.style.removeProperty('--cover-3-rgb');
      root.style.removeProperty('--cover-4-rgb');
      app.applyAppearance();
      return;
    }
    if (hasDerived) {
      const accent = colorToRgb(derived.accent || derived.average);
      const average = colorToRgb(derived.average || derived.accent);
      const third = colorToRgb(derived.waveText || derived.miniPlayer || derived.accent);
      setCoverColors([accent, average, third], mode);
    }
    if (!cover || (cover === lastPaletteCover && !hasDerived && state.coverThemeColors)) return;
    const token = ++paletteToken;
    lastPaletteCover = cover;
    try {
      const result = await api.fetchImageDataUrl(cover);
      if (!result || !result.ok || token !== paletteToken) return;
      const clusters = await extractPalette(result.dataUrl);
      if (token !== paletteToken) return;
      setCoverColors(pickCoverColors(clusters), mode);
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

  const EQ_FREQUENCIES = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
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

  function graphParam(param, value, context) {
    if (!param) return;
    if (param.setTargetAtTime) param.setTargetAtTime(value, context.currentTime, 0.02);
    else param.value = value;
  }

  function applyAudioGraph() {
    if (state.audioGraph) return state.audioGraph;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      const context = new AudioContextClass();
      const elements = Array.isArray(audioEls) && audioEls.length ? audioEls : [audio.element || audio];
      const gain = context.createGain();
      const deckSources = [];
      const deckGains = [];
      elements.forEach((el, idx) => {
        const src = context.createMediaElementSource(el);
        const dg = context.createGain();
        const initial = deck && Array.isArray(deck.levels) ? Number(deck.levels[idx] ?? (idx === 0 ? 1 : 0)) : (idx === 0 ? 1 : 0);
        dg.gain.value = clampNumber(initial, idx === 0 ? 1 : 0, 0, 1);
        src.connect(dg);
        dg.connect(gain);
        deckSources.push(src);
        deckGains.push(dg);
      });
      const filters = EQ_FREQUENCIES.map((frequency) => {
        const filter = context.createBiquadFilter();
        filter.type = 'peaking';
        filter.frequency.value = frequency;
        filter.Q.value = 1;
        filter.gain.value = 0;
        return filter;
      });
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.8;
      let tail = gain;
      filters.forEach((filter) => { tail.connect(filter); tail = filter; });
      tail.connect(analyser);
      analyser.connect(context.destination);
      state.audioGraph = { context, source: deckSources[0], deckSources, deckGains, gain, filters, analyser };
      state.visualizer.analyser = analyser;
      if (context.state === 'suspended') context.resume().catch(() => {});
      setEqualizer(state.settings.equalizerEnabled, state.settings.equalizerBands);
      return state.audioGraph;
    } catch (error) {
      toast('Не удалось включить обработку звука: ' + error.message, true);
      return null;
    }
  }

  function setGraphVolume(value) {
    const level = clampNumber(value, 1, 0, 1);
    const graph = applyAudioGraph();
    if (graph) {
      if (graph.context.state === 'suspended') graph.context.resume().catch(() => {});
      graphParam(graph.gain.gain, level, graph.context);
    } else {
      audio.volume = level;
    }
  }

  function setDeckLevel(index, value) {
    const level = clampNumber(value, 1, 0, 1);
    const graph = applyAudioGraph();
    if (!graph || !graph.deckGains || !graph.deckGains[index]) return;
    if (graph.context.state === 'suspended') graph.context.resume().catch(() => {});
    const param = graph.deckGains[index].gain;
    const now = graph.context.currentTime;
    try {
      param.cancelScheduledValues(now);
      param.setValueAtTime(level, now);
    } catch (_) {
      param.value = level;
    }
  }

  function fadeDecks(outIndex, inIndex, seconds) {
    const graph = applyAudioGraph();
    if (!graph || !graph.deckGains || !graph.deckGains[outIndex] || !graph.deckGains[inIndex]) return;
    const duration = Math.max(0.3, Number(seconds) || 1);
    const schedule = () => {
      const now = graph.context.currentTime;
      const outParam = graph.deckGains[outIndex].gain;
      const inParam = graph.deckGains[inIndex].gain;
      const segments = 24;
      try {
        outParam.cancelScheduledValues(now);
        inParam.cancelScheduledValues(now);
        outParam.setValueAtTime(1, now);
        inParam.setValueAtTime(0, now);
        for (let i = 1; i <= segments; i += 1) {
          const p = i / segments;
          const t = now + p * duration;
          outParam.linearRampToValueAtTime(Math.cos(p * 0.5 * Math.PI), t);
          inParam.linearRampToValueAtTime(Math.sin(p * 0.5 * Math.PI), t);
        }
      } catch (_) {
        outParam.value = 0;
        inParam.value = 1;
      }
    };
    if (graph.context.state === 'suspended') {
      graph.context.resume().then(schedule).catch(schedule);
    } else {
      schedule();
    }
  }

  function resumeAudioContext() {
    window.__rdResume = 'no-call';
    const graph = state.audioGraph ? state.audioGraph : applyAudioGraph();
    if (graph && graph.context) {
      const c = graph.context;
      window.__rdResume = 'state:' + c.state;
      if (c.state !== 'running') {
        c.resume()
          .then(() => { window.__rdResume = 'ok:' + c.state; })
          .catch((e) => { window.__rdResume = 'err:' + e.message; });
      }
    } else {
      window.__rdResume = 'no-graph';
    }
  }

  function setEqualizer(enabled, bands) {
    const graph = applyAudioGraph();
    if (!graph) return;
    const values = Array.isArray(bands) ? bands : [];
    graph.filters.forEach((filter, index) => {
      const band = clampNumber(values[index], 0, -12, 12);
      graphParam(filter.frequency, EQ_FREQUENCIES[index], graph.context);
      graphParam(filter.gain, enabled ? band : 0, graph.context);
    });
  }

  app.setGraphVolume = setGraphVolume;
  app.setEqualizer = setEqualizer;
  app.resumeAudioContext = resumeAudioContext;
  app.loadLyrics = loadLyrics;
  app.syncLyrics = syncLyrics;
  app.armLyricsAutoScroll = armLyricsAutoScroll;
  app.openSoundModal = openSoundModal;
  app.closeSoundModal = closeSoundModal;
  app.openFullscreen = openFullscreen;
  app.closeFullscreen = closeFullscreen;
  app.toggleFullscreenLyrics = toggleFullscreenLyrics;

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
          smallButton('playlist-play', icon('play'), ' data-kind="' + escapeAttr(item.kind) + '" aria-label="Слушать плейлист"') +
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
    const value = result.value || {};
    state.artistPage = Object.assign({}, value, { id });
    state.catalogItem = value.artist;
    const tracks = [].concat(value.tracks || [], value.topTracks || [], value.chartTracks || [])
      .filter((track, index, list) => track && list.findIndex((item) => String(item.id) === String(track.id)) === index);
    setCatalog(tracks, 'artist');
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

  function artistSection(title, body, wide) {
    if (!body) return '';
    return '<section class="section artist-section' + (wide ? ' is-wide' : '') + '">' +
      '<h2 class="panel-title">' + escapeHtml(title) + '</h2>' + body + '</section>';
  }

  // Лайки коллекций: исполнители, альбомы, плейлисты.
  function collectionKey(kind, id) { return String(kind || 'artist') + ':' + String(id || ''); }
  function collectionLikes() {
    if (!Array.isArray(state.settings.collectionLikes)) state.settings.collectionLikes = [];
    return state.settings.collectionLikes;
  }
  function isCollectionLiked(kind, id) { return collectionLikes().includes(collectionKey(kind, id)); }
  function toggleCollectionLike(kind, id) {
    const key = collectionKey(kind, id);
    if (!id) return false;
    const list = collectionLikes();
    const index = list.indexOf(key);
    const remove = index >= 0;
    if (remove) list.splice(index, 1); else list.push(key);
    scheduleSettingsSave();
    if (state.authed && api.setCollectionLike) {
      api.setCollectionLike({ kind: kind === 'playlist' ? 'playlists' : kind === 'album' ? 'albums' : 'artists', id, remove }).catch(() => {});
    }
    return !remove;
  }
  function collectionHeart(kind, id) {
    const liked = isCollectionLiked(kind, id);
    return '<button type="button" class="icon-button collection-like' + (liked ? ' is-active' : '') +
      '" data-extra-action="collection-like" data-kind="' + escapeAttr(kind) + '" data-id="' + escapeAttr(id) +
      '" aria-label="В любимое" title="В любимое">' + icon(liked ? 'heartFill' : 'heart') + '</button>';
  }
  function artistCards(items, action) {
    const kind = action === 'open-album' ? 'album' : action === 'open-playlist' ? 'playlist' : 'artist';
    return '<div class="artist-cards-grid">' + items.slice(0, 12).map((item) => {
      const id = item.id || item.artistId || item.kind || '';
      const extra = action === 'open-playlist'
        ? ' data-kind="' + escapeAttr(item.kind || id) + '"'
        : ' data-id="' + escapeAttr(id) + '"';
      const title = item.title || item.name || '';
      const sub = action === 'open-album'
        ? [item.year, item.artist].filter(Boolean).join(' · ') || 'Альбом'
        : action === 'open-playlist' ? 'Плейлист' : 'Исполнитель';
      const isRound = action === 'open-artist';
      return '<div class="artist-tile">' +
        '<button type="button" class="artist-tile-body" data-extra-action="' + escapeAttr(action) + '"' + extra + '>' +
        '<div class="artist-tile-cover' + (isRound ? ' is-round' : '') + '" style="' + coverStyle(item.cover || item.image) + '"></div>' +
        '<span class="artist-tile-title">' + escapeHtml(title) + '</span>' +
        '<span class="artist-tile-sub">' + escapeHtml(sub) + '</span></button>' +
        (id ? '<div class="artist-tile-like">' + collectionHeart(kind, id) + '</div>' : '') +
        '</div>';
    }).join('') + '</div>';
  }
  function renderArtistPage() {
    const page = state.artistPage || {};
    const item = page.artist || state.catalogItem || {};
    const name = item.name || 'Исполнитель';
    const cover = item.cover || item.image || '';
    const tracks = Array.isArray(page.tracks) ? page.tracks : [];
    const top = Array.isArray(page.topTracks) && page.topTracks.length ? page.topTracks : tracks.slice(0, 10);
    const albums = Array.isArray(page.albums) ? page.albums : [];
    const playlists = Array.isArray(page.playlists) ? page.playlists : [];
    const chart = Array.isArray(page.chartTracks) ? page.chartTracks : [];
    const collabs = Array.isArray(page.collabs) ? page.collabs : [];
    const similar = Array.isArray(page.similar) ? page.similar : [];
    const stats = page.stats && typeof page.stats === 'object' ? page.stats : {};
    const genres = (Array.isArray(item.genres) ? item.genres : Array.isArray(page.genres) ? page.genres : []).slice(0, 4);
    const description = String(item.description || page.description || (page.profile && page.profile.description) || '').trim();

    const metaParts = [];
    const listeners = Number(stats.lastMonthListeners || stats.listeners || 0);
    if (listeners > 0) metaParts.push(listeners.toLocaleString('ru-RU') + ' слушателей в месяц');
    const likesCount = Number(stats.likesCount || stats.likes || 0);
    if (likesCount > 0) metaParts.push(likesCount.toLocaleString('ru-RU') + ' лайков');
    if (tracks.length) metaParts.push(tracks.length + ' треков');
    if (albums.length) metaParts.push(albums.length + ' альбомов');

    const genreHtml = genres.length ? '<div class="artist-genres">' + genres.map((genre) =>
      '<span class="artist-genre-pill">' + escapeHtml(typeof genre === 'string' ? genre : (genre.name || '')) + '</span>').join('') + '</div>' : '';

    const avatarHtml = cover
      ? '<div class="artist-cover" style="' + coverStyle(cover) + '"></div>'
      : '<div class="artist-cover artist-cover-fallback">' + escapeHtml(String(name).slice(0, 1).toUpperCase()) + '</div>';

    const topBtn = top.length
      ? '<button type="button" class="small-button artist-btn-primary" data-extra-action="artist-play-top">' + icon('play') + '<span>Слушать</span></button>'
      : '';
    const waveBtn = item.id
      ? '<button type="button" class="small-button" data-extra-action="artist-wave" data-id="' + escapeAttr(item.id) + '">' + icon('together') + '<span>Моя волна</span></button>'
      : '';

    const hero = '<div class="artist-topbar">' +
      '<button type="button" class="small-button" data-extra-action="back-home">' + icon('chevronLeft') + '<span>Назад</span></button></div>' +
      '<section class="artist-hero">' + avatarHtml +
      '<div class="artist-hero-copy">' +
      '<div class="eyebrow">Исполнитель</div>' +
      '<h1 class="page-title artist-name">' + escapeHtml(name) + '</h1>' +
      (metaParts.length ? '<p class="artist-meta-line">' + escapeHtml(metaParts.join(' · ')) + '</p>' : '') +
      genreHtml +
      '<div class="artist-actions">' + topBtn + waveBtn + (item.id ? collectionHeart('artist', item.id) : '') + '</div>' +
      '</div></section>';

    const chartHtml = chart.length ? '<div class="chart-list">' + chart.slice(0, 15).map((track, index) =>
      '<div class="chart-row">' +
      '<span class="chart-rank">' + (index + 1) + '</span>' +
      '<button type="button" class="chart-cover" style="' + coverStyle(track.cover) + '" data-action="play" data-track-id="' + escapeAttr(track.id) + '" data-list="artist" aria-label="Играть"></button>' +
      '<div class="chart-copy"><strong>' + escapeHtml(track.title || '') + '</strong><small>' + escapeHtml(track.artist || name) + '</small></div>' +
      '<span class="chart-duration">' + formatTime(track.duration) + '</span></div>').join('') + '</div>' : '';

    const aboutHtml = description ? '<div class="artist-about-card">' + escapeHtml(description) + '</div>' : '';
    const showAllTracks = tracks.length > top.length;

    return '<div class="artist-page">' + hero +
      artistSection('Популярные треки', top.length ? rows(top, 'artist') : '<p class="artist-empty">Треки не найдены.</p>', true) +
      artistSection('Альбомы и релизы', albums.length ? artistCards(albums, 'open-album') : '') +
      artistSection('Похожие исполнители', similar.length ? artistCards(similar, 'open-artist') : '') +
      artistSection('Плейлисты', playlists.length ? artistCards(playlists, 'open-playlist') : '') +
      artistSection('Чарт месяца', chartHtml) +
      artistSection('Коллаборации', collabs.length ? artistCards(collabs, 'open-artist') : '') +
      artistSection('Об исполнителе', aboutHtml) +
      (showAllTracks ? artistSection('Все треки', rows(tracks, 'artist'), true) : '') +
      '</div>';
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

  function armLyricsAutoScroll(host) {
    if (!host || host.dataset.lyricsScrollArmed === '1') return;
    host.dataset.lyricsScrollArmed = '1';
    let timer = null;
    const markScrolling = () => {
      host.dataset.userScrolling = '1';
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        delete host.dataset.userScrolling;
        delete host.dataset.scrolledActiveIndex;
        syncLyrics(audio.currentTime * 1000);
      }, 3000);
    };
    host.addEventListener('wheel', markScrolling, { passive: true });
    host.addEventListener('touchstart', markScrolling, { passive: true });
  }

  function lyricTimeline() {
    const lines = lyricsLines();
    if (!lines.length) return { times: [] };
    const raw = lines.map((line) => {
      const value = line && line.time;
      if (value == null || value === '') return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    });
    const timed = raw.filter((value) => value != null);
    const trackDuration = Number(state.current && state.current.duration) || 0;
    const duration = Number(audio.duration) || (trackDuration > 1000 ? trackDuration / 1000 : trackDuration) || 0;
    let scale = 1;
    if (duration > 0 && timed.length) {
      const maxTimed = Math.max.apply(null, timed);
      if (maxTimed > duration * 1.6) scale = 0.001;
    }
    if (timed.length >= 2 && Math.max.apply(null, timed) > 0) {
      const times = raw.map((value) => (Number.isFinite(value) ? value * scale : null));
      for (let index = 0; index < times.length; index += 1) {
        if (times[index] != null) continue;
        let previous = index - 1;
        while (previous >= 0 && times[previous] == null) previous -= 1;
        let next = index + 1;
        while (next < times.length && times[next] == null) next += 1;
        if (previous >= 0 && next < times.length) {
          times[index] = times[previous] + ((times[next] - times[previous]) * (index - previous)) / (next - previous);
        } else if (previous >= 0) {
          times[index] = times[previous];
        } else if (next < times.length) {
          times[index] = times[next];
        } else {
          times[index] = index;
        }
      }
      return { times };
    }
    /* Текст без таймкодов (Яндекс/Genius): распределяем строки по
       длительности трека, чтобы строки всё равно шли за песней. */
    const start = 4;
    const span = Math.max(12, (duration || 180) - start - 6);
    return { times: lines.map((_, index) => start + (span * index) / Math.max(1, lines.length - 1)) };
  }

  function syncLyrics(positionMs) {
    const lines = lyricsLines();
    if (!lines.length) return;
    const seconds = Number(positionMs) / 1000;
    if (!Number.isFinite(seconds)) return;
    const timeline = lyricTimeline().times;
    let active = -1;
    for (let index = 0; index < lines.length; index += 1) {
      const time = Number(timeline[index]);
      if (!Number.isFinite(time)) continue;
      if (time > seconds + 0.15) break;
      active = index;
    }
    [$('#lyrics-lines'), $('#fs-lyrics-lines'), $('#mobile-lyrics-lines')].forEach((host) => {
      if (!host) return;
      const buttons = Array.from(host.querySelectorAll('.lyric-line, .fs-lyric-line'));
      buttons.forEach((button, index) => button.classList.toggle('is-active', index === active));
      if (host.dataset.userScrolling) {
        host.dataset.scrolledActiveIndex = String(active);
        return;
      }
      if (host.dataset.scrolledActiveIndex === String(active)) return;
      host.dataset.scrolledActiveIndex = String(active);
      if (active < 0 || !buttons[active]) return;
      const behavior = state.settings.animations === false ? 'auto' : 'smooth';
      if (host.scrollHeight > host.clientHeight + 4) {
        const hostBox = host.getBoundingClientRect();
        const nodeBox = buttons[active].getBoundingClientRect();
        const top = nodeBox.top - hostBox.top + host.scrollTop - host.clientHeight / 2 + nodeBox.height / 2;
        host.scrollTo({ top: Math.max(0, top), behavior });
      } else {
        buttons[active].scrollIntoView({ block: 'center', inline: 'nearest', behavior });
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
  /* Маленький визуализатор в такт музыке                                */
  /* ------------------------------------------------------------------ */

  function waveBarElements(host) {
    const tracker = state.waveBars;
    if (tracker.host !== host) {
      tracker.bars = Array.from(host.querySelectorAll('i'));
      tracker.levels = new Array(tracker.bars.length).fill(0.2);
      tracker.host = host;
    }
    return tracker.bars;
  }

  function updateWaveBars() {
    const host = $('.wave-bars');
    if (!host || state.fullscreenOpen) return;
    const bars = waveBarElements(host);
    if (!bars.length) return;
    const analyser = state.visualizer.analyser;
    if (!analyser) { host.classList.remove('is-live'); return; }
    host.classList.add('is-live');
    if (audio.paused) {
      bars.forEach((bar) => { bar.style.height = '22%'; bar.style.opacity = '0.42'; });
      return;
    }

    const tracker = state.waveBars;
    if (!tracker.data || tracker.data.length !== analyser.frequencyBinCount) {
      tracker.data = new Uint8Array(analyser.frequencyBinCount);
    }
    const data = tracker.data;
    analyser.getByteFrequencyData(data);
    const waveMode = state.settings.visualizerMode === 'wave';
    let waveData = null;
    if (waveMode) {
      if (!tracker.waveData || tracker.waveData.length !== analyser.fftSize) {
        tracker.waveData = new Uint8Array(analyser.fftSize);
      }
      waveData = tracker.waveData;
      analyser.getByteTimeDomainData(waveData);
    }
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

    bars.forEach((bar, index) => {
      const from = Math.floor(Math.pow(index / bars.length, 1.55) * (data.length - 4)) + 1;
      const to = Math.max(from + 1, Math.floor(Math.pow((index + 1) / bars.length, 1.55) * (data.length - 4)) + 2);
      let value = 0;
      if (waveMode && waveData) {
        const waveFrom = Math.floor((index / bars.length) * waveData.length);
        const waveTo = Math.max(waveFrom + 1, Math.floor(((index + 1) / bars.length) * waveData.length));
        for (let i = waveFrom; i < waveTo; i += 1) value += Math.abs((waveData[i] || 128) - 128) / 128;
        value /= waveTo - waveFrom;
      } else {
        let sum = 0;
        for (let i = from; i < to; i += 1) sum += data[i] || 0;
        value = sum / (to - from) / 255;
      }
      const boost = tracker.pulse * (index < 4 ? 0.26 : 0.1);
      const target = Math.min(1, 0.07 + value * 0.92 + boost);
      tracker.levels[index] += (target - tracker.levels[index]) * 0.34;
      bar.style.height = Math.round(10 + tracker.levels[index] * 90) + '%';
      bar.style.opacity = String(0.48 + tracker.levels[index] * 0.5);
    });
  }

  function stopWaveBars() {
    if (state.waveBars.frame) cancelAnimationFrame(state.waveBars.frame);
    state.waveBars.frame = null;
  }

  function waveBarLoop() {
    if (audio.paused || document.hidden || state.fullscreenOpen) { stopWaveBars(); return; }
    updateWaveBars();
    state.waveBars.frame = requestAnimationFrame(waveBarLoop);
  }

  function startWaveBars() {
    applyAudioGraph();
    if (!state.waveBars.frame && !audio.paused && !document.hidden && !state.fullscreenOpen) {
      state.waveBars.frame = requestAnimationFrame(waveBarLoop);
    }
  }

  audio.addEventListener('play', startWaveBars);
  audio.addEventListener('pause', () => { stopWaveBars(); updateWaveBars(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopWaveBars();
    else startWaveBars();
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

  function renderQueuePage() {
    const queue = Array.isArray(state.queue) ? state.queue : [];
    const current = state.current;
    if (!queue.length) {
      return head('Очередь', 'Очередь', 'Сюда попадают треки, которые заиграют следующими') +
        emptyState({ icon: icon('queue'), title: 'Очередь пуста', text: 'Включите трек — и очередь появится здесь.' });
    }
    const currentIndex = queue.findIndex((track) => current && String(track.id) === String(current.id));
    const currentRow = currentIndex >= 0
      ? '<div class="queue-current"><div class="queue-current-label">Сейчас играет</div>' + trackRow(queue[currentIndex], currentIndex, 'queue') + '</div>' + (currentIndex + 1 < queue.length ? '<div class="queue-next-label">Дальше</div>' : '')
      : '';
    const nextRows = currentIndex >= 0
      ? queue.slice(currentIndex + 1).map((track, index) => trackRow(track, currentIndex + 1 + index, 'queue')).join('')
      : queue.map((track, index) => trackRow(track, index, 'queue')).join('');
    const similarTrack = current || queue[0] || null;
    const similarButton = state.similarTracksLoading
      ? '<button type="button" class="small-button" disabled>Загружаю похожие…</button>'
      : (similarTrack ? '<button type="button" class="small-button" data-extra-action="queue-similar" data-track-id="' + escapeAttr(similarTrack.id) + '">Похожие</button>' : '');
    const actions = similarTrack ? similarButton : '';
    return head('Очередь', 'Очередь', queue.length + ' треков' + (current ? ' · играет: ' + escapeHtml(current.artist || '') + ' — ' + escapeHtml(current.title) : ''), actions) +
      panel('Список воспроизведения',
        '<div class="queue-page">' + currentRow + '<div class="track-list">' + nextRows + '</div></div>' +
        (state.similarTracks && state.similarTracks.length ? '<div class="queue-next-label">Похожие треки</div><div class="track-list">' + state.similarTracks.map((track, index) => trackRow(track, index, 'queue')).join('') + '</div>' : ''), true);
  }

  function renderHistoryPage() {
    const history = Array.isArray(state.history) ? state.history : [];
    if (!history.length) {
      return head('История', 'История прослушивания', 'Треки, которые вы слушали совсем недавно') +
        emptyState({ icon: icon('history'), title: 'Пока пусто', text: 'Включите трек — и он появится в истории.' });
    }
    return head('История', 'История прослушивания', history.length + ' треков · последние прослушивания') +
      panel('Недавние треки', '<div class="track-list">' + history.map((track, index) => trackRow(track, index, 'history')).join('') + '</div>', true);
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

  function accountInitials(name) {
    return String(name || '').trim().split(/\s+/).slice(0, 2)
      .map((part) => part.charAt(0)).join('').toUpperCase() || 'В';
  }

  function openAccountModal() {
    closeSelectMenu();
    const host = $('#overlay-host');
    if (!host) return;
    const user = state.user;
    const authed = Boolean(state.authed && user);
    const guest = Boolean(state.guest);
    const avatar = authed
      ? '<div class="account-avatar"' + (user.avatar ? ' style="background-image:url(\'' + escapeAttr(user.avatar) + '\')"' : '') + '>' +
        (user.avatar ? '' : escapeHtml(accountInitials(user.name))) + '</div>'
      : '<div class="account-avatar">' + (guest ? 'Г' : 'В') + '</div>';
    const name = authed
      ? escapeHtml(user.name) + (user.plus ? '<span class="plus-badge">PLUS</span>' : '')
      : (guest ? 'Гостевой режим' : 'Вы не вошли');
    const status = authed
      ? '@' + escapeHtml(user.login || 'yandex')
      : (guest ? 'Доступны поиск, радио и превью треков' : 'Войдите по коду или включите гостевой режим');
    const actions = authed
      ? '<button type="button" class="small-button danger" data-extra-action="account-logout">Выйти из аккаунта</button>'
      : '<button type="button" class="small-button" data-extra-action="account-login">Войти по коду</button>' +
        '<button type="button" class="small-button" data-extra-action="account-guest">' +
        (guest ? 'Выйти из гостя' : 'Слушать как гость') + '</button>';
    host.innerHTML = '<div class="modal-backdrop" data-extra-action="close-account-modal">' +
      '<div class="modal account-modal" role="dialog" aria-modal="true" aria-label="Аккаунт">' +
      '<div class="modal-head"><div><h2>Аккаунт</h2>' +
      '<p class="sound-head-sub">Вход, гостевой режим и токен</p></div>' +
      '<button type="button" class="mini-button" data-extra-action="close-account-modal" aria-label="Закрыть">' +
      icon('close') + '</button></div>' +
      '<div class="account-card-modal">' + avatar +
      '<div><div class="account-name">' + name + '</div><div class="account-login">' + status + '</div></div></div>' +
      '<div class="account-modal-actions">' + actions + '</div>' +
      '<div class="account-modal-token"><input id="token-input" class="text-input" type="password" placeholder="Или вставьте OAuth-токен" autocomplete="off">' +
      '<button type="button" class="small-button" data-extra-action="account-token">Применить</button></div>' +
      '<p class="account-modal-hint">Токен хранится локально. Вход по коду откроет окно с кодом и ссылкой на Яндекс.</p>' +
      '</div></div>';
  }

  function openSoundModal() {
    const host = $('#overlay-host');
    if (!host) return;
    closeSelectMenu();
    const s = state.settings;
    const clampNumber = app.clampNumber || ((value, fallback, min, max) => Math.min(max, Math.max(min, Number(value) || fallback)));
    const EQ_FREQUENCIES = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
    const EQ_PRESET_LABELS = {
      flat: 'Плоский', bass: 'Бас', treble: 'Высокие', vocal: 'Вокал',
      pop: 'Поп', rock: 'Рок', electronic: 'Электро', acoustic: 'Акустика',
    };
    const eqBands = Array.isArray(s.equalizerBands) ? s.equalizerBands : EQ_PRESETS.flat.slice();

    const rangeFill = (value, min, max) => {
      const percent = max === min ? 0 : ((Number(value) - min) / (max - min)) * 100;
      return Math.max(0, Math.min(100, percent)) + '%';
    };

    const soundRow = (name, hint, control) =>
      '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name + '</div>' +
      (hint ? '<div class="setting-hint">' + hint + '</div>' : '') + '</div>' + control + '</div>';

    const sliderRow = (name, hint, key, min, max, value, label) =>
      soundRow(name, hint,
        '<div class="setting-control"><input class="slider" type="range" min="' + min + '" max="' + max +
        '" value="' + value + '" style="--fill:' + rangeFill(value, min, max) + '" data-setting="' + key +
        '"><span class="setting-value" data-value-for="' + key + '">' + label + '</span></div>');

    const speedValue = clampNumber(Math.round((Number(s.speed) || 1) * 100), 100, 50, 300);
    const crossfadeValue = clampNumber(s.crossfade, 0, 0, 12);
    const trimValue = clampNumber(s.trimSilence, 0, 0, 15);
    const sleepValue = clampNumber(s.sleepMinutes, 0, 0, 180);

    const presetButtons = Object.keys(EQ_PRESET_LABELS).map((key) =>
      '<button type="button" class="eq-preset' + (s.equalizerPreset === key ? ' is-on' : '') +
      '" data-eq-preset="' + key + '">' + EQ_PRESET_LABELS[key] + '</button>').join('');

    const eqBandHtml = EQ_FREQUENCIES.map((frequency, index) => {
      const value = clampNumber(eqBands[index], 0, -12, 12);
      const label = frequency >= 1000 ? (frequency / 1000) + 'k' : String(frequency);
      return '<div class="eq-band">' +
        '<span class="eq-gain" data-eq-value="' + index + '">' + (value > 0 ? '+' : '') + value + '</span>' +
        '<div class="eq-band-track"><input class="slider eq-slider" type="range" min="-12" max="12" step="1" value="' +
        value + '" style="--fill:' + rangeFill(value, -12, 12) + '" data-eq-band="' + index +
        '" aria-label="' + label + ' Гц"></div>' +
        '<span class="eq-freq">' + label + '</span>' +
        '</div>';
    }).join('');

    host.innerHTML = '<div class="modal-backdrop" data-extra-action="close-sound-modal">' +
      '<div class="modal sound-modal" role="dialog" aria-modal="true" aria-label="Звук и эквалайзер">' +
      '<div class="modal-head sound-head"><div><h2>Звук и эквалайзер</h2>' +
      '<p class="sound-head-sub">Качество, скорость и обработка звука</p></div>' +
      '<button type="button" class="mini-button" data-extra-action="close-sound-modal" aria-label="Закрыть">' +
      icon('close') + '</button></div>' +
      '<div class="sound-modal-body">' +
      '<section class="sound-section"><div class="sound-section-title">Воспроизведение</div>' +
      soundRow('Качество', 'Для загрузки и воспроизведения',
        '<select class="select" data-setting="quality">' +
        '<option value="lossless"' + ((s.quality || 'hq') === 'lossless' ? ' selected' : '') + '>Максимальное</option>' +
        '<option value="hq"' + ((s.quality || 'hq') === 'hq' ? ' selected' : '') + '>Высокое</option>' +
        '<option value="nq"' + (s.quality === 'nq' ? ' selected' : '') + '>Обычное</option></select>') +
      sliderRow('Скорость', 'От 0.5x до 3x', 'speed', 50, 300, speedValue, settingLabel('speed', speedValue)) +
      sliderRow('Кроссфейд', 'Плавный переход между треками', 'crossfade', 0, 12, crossfadeValue, settingLabel('crossfade', crossfadeValue)) +
      sliderRow('Обрезка тишины', '', 'trimSilence', 0, 15, trimValue, settingLabel('trimSilence', trimValue)) +
      sliderRow('Таймер сна', '', 'sleepMinutes', 0, 180, sleepValue, settingLabel('sleepMinutes', sleepValue)) +
      '</section>' +
      '<section class="sound-section"><div class="sound-section-title">Эквалайзер</div>' +
      '<div class="eq-toolbar">' +
      '<button type="button" class="eq-power' + (s.equalizerEnabled ? ' is-on' : '') + '" data-eq-power>' +
      (s.equalizerEnabled ? 'Включён' : 'Выключен') + '</button>' +
      '<div class="eq-presets">' + presetButtons + '</div>' +
      '<button type="button" class="eq-reset" data-eq-reset>Сброс</button>' +
      '</div>' +
      '<div class="eq-bands' + (s.equalizerEnabled ? '' : ' is-off') + '">' + eqBandHtml + '</div>' +
      '<p class="eq-hint">Полосы от 60 Гц до 16 кГц. Значения применяются сразу и сохраняются автоматически.</p>' +
      '</section>' +
      '</div></div></div>';
    enhanceSelects(host);
    host.querySelectorAll('input[type="range"]').forEach((input) => {
      const min = Number(input.min || 0);
      const max = Number(input.max || 100);
      const value = Number(input.value || 0);
      const percent = max === min ? 0 : Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
      input.style.setProperty('--fill', percent + '%');
    });
  }

  function fadeOutOverlay() {
    const host = $('#overlay-host');
    if (!host) return;
    const backdrop = host.querySelector('.modal-backdrop');
    if (backdrop && !backdrop.classList.contains('is-closing')) {
      backdrop.classList.add('is-closing');
      setTimeout(() => {
        if (host.contains(backdrop)) host.innerHTML = '';
      }, 180);
      return;
    }
    if (!backdrop) host.innerHTML = '';
  }

  function closeSoundModal() {
    closeSelectMenu();
    fadeOutOverlay();
  }

  function updateSoundModalState() {
    const host = $('#overlay-host');
    const modal = host && host.querySelector('.sound-modal');
    if (!modal) return;
    const settings = state.settings;
    const power = modal.querySelector('[data-eq-power]');
    if (power) {
      power.classList.toggle('is-on', Boolean(settings.equalizerEnabled));
      power.textContent = settings.equalizerEnabled ? 'Включён' : 'Выключен';
    }
    modal.querySelectorAll('[data-eq-preset]').forEach((button) => {
      button.classList.toggle('is-on', button.dataset.eqPreset === settings.equalizerPreset);
    });
    const bands = modal.querySelector('.eq-bands');
    if (bands) bands.classList.toggle('is-off', !settings.equalizerEnabled);
  }

  function settingsExtra() {
    const s = state.settings;
    const toggle = (name, key, hint) => '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name +
      '</div><div class="setting-hint">' + hint + '</div></div><input type="checkbox" class="switch" data-setting="' + key + '"' +
      (s[key] ? ' checked' : '') + '></div>';
    const select = (name, key, options, hint) => '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name +
      '</div>' + (hint ? '<div class="setting-hint">' + hint + '</div>' : '') + '</div><select class="select" data-setting="' + key + '">' + options + '</select></div>';
    const slider = (name, key, min, max, value, label) => '<div class="setting-row"><div class="setting-copy"><div class="setting-name">' + name +
      '</div></div><div class="setting-control"><input class="slider" type="range" min="' + min + '" max="' + max +
      '" value="' + value + '" data-setting="' + key + '"><span class="setting-value" data-value-for="' + key + '">' + label + '</span></div></div>';
    const options = (values, labels, current) => values.map((value) =>
      '<option value="' + escapeAttr(value) + '"' + (current === value ? ' selected' : '') + '>' +
      escapeHtml(labels[value] || value) + '</option>').join('');

    const colorRow = (name, key) => {
      const parsed = rgbaToHexAlpha((s.themeColors && s.themeColors[key]) || '#ffffff');
      return '<div class="setting-row color-row"><div class="setting-copy"><div class="setting-name">' + name +
        '</div><div class="setting-hint">Откройте палитру и выберите цвет; ползунок — прозрачность</div></div>' +
        '<div class="color-control">' +
        '<input type="color" class="color-picker" data-color-group="themeColors" data-color-key="' + escapeAttr(key) + '" value="' + parsed.hex + '">' +
        '<input type="range" class="color-alpha" min="0" max="100" value="' + parsed.alpha + '" data-color-alpha="' + escapeAttr(key) + '">' +
        '<span class="color-hex" data-color-hex="' + escapeAttr(key) + '">' + parsed.hex.toUpperCase() + ' · ' + parsed.alpha + '%</span></div></div>';
    };
    const presetList = app.allThemePresets ? app.allThemePresets() : {};
    const presetOrder = ['mono', 'mono-light', 'liquid-glass', 'liquid-glass-light', 'glass-md3e', 'md3e-dark', 'md3e', 'dark', 'violet', 'mint', 'cream'];
    const presetKeys = Object.keys(presetList).sort((a, b) => {
      const left = presetOrder.indexOf(a);
      const right = presetOrder.indexOf(b);
      if (left !== -1 || right !== -1) return (left === -1 ? presetOrder.length : left) - (right === -1 ? presetOrder.length : right);
      return String(presetList[a].label || a).localeCompare(String(presetList[b].label || b), 'ru');
    });
    const presetOptions = presetKeys.map((id) =>
      '<option value="' + escapeAttr(id) + '"' + (s.themePreset === id ? ' selected' : '') + '>' +
      escapeHtml(presetList[id].label || id) + '</option>').join('');
    const layoutKeys = [['cover', 'Обложка'], ['title', 'Название'], ['artist', 'Исполнитель'], ['progress', 'Прогресс'],
      ['shuffle', 'Перемешивание'], ['repeat', 'Повтор'], ['volume', 'Громкость'],
      ['like', 'Лайк']];
    const layoutToggles = layoutKeys.map(([key, label]) => '<label class="chip-toggle" title="Показать или скрыть: ' + escapeAttr(label) + '">' +
      '<input type="checkbox" data-layout="' + key + '"' + (s.playerLayout && s.playerLayout[key] !== false ? ' checked' : '') + '> ' + label + '</label>').join('');

    const uiStyleCurrent = ['liquid-glass', 'md3e', 'glass-md3e'].includes(s.uiTheme) ? s.uiTheme : 'classic';
    const uiStyleCards = [
      ['classic', 'Классический', 'Строгий чёрно-белый стиль meoWWave'],
      ['liquid-glass', 'Apple Liquid Glass', 'Полупрозрачное стекло, блики и SF-типографика Apple'],
      ['md3e', 'MD3E (Material 3)', 'Тональные карточки и выразительные формы Material 3'],
      ['glass-md3e', 'Glass + MD3E', 'Гибрид: выразительные формы Material 3 + жидкое стекло'],
    ].map(([id, title, sub]) =>
      '<button type="button" class="ui-style-card' + (uiStyleCurrent === id ? ' is-on' : '') +
      '" data-extra-action="set-ui-theme" data-ui-theme="' + id + '">' +
      '<span class="ui-style-preview ui-style-preview-' + id + '"><i></i><i></i></span>' +
      '<span class="ui-style-name">' + title + '</span>' +
      '<span class="ui-style-sub">' + sub + '</span></button>').join('');

    return panel('Темы и стиль интерфейса',
      '<p class="panel-text">Выберите дизайн-систему — классическую, Apple Liquid Glass или Material Design 3 Expressive (MD3E) — и при желании настройте цветовую палитру.</p>' +
      '<div class="ui-style-grid">' + uiStyleCards + '</div>' +
      select('Цветовой пресет', 'themePreset', presetOptions) +
      select('Тема по обложке', 'coverTheme',
        '<option value="off"' + (coverModeValue(s.coverTheme) === 'off' ? ' selected' : '') + '>Выключено</option>' +
        '<option value="light"' + (coverModeValue(s.coverTheme) === 'light' ? ' selected' : '') + '>Светлая</option>' +
        '<option value="dark"' + (coverModeValue(s.coverTheme) === 'dark' ? ' selected' : '') + '>Тёмная</option>',
        'Светлая берёт светлые яркие цвета обложки, тёмная — тёмные яркие') +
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
      toggle('Звук запуска', 'startupSound', 'Короткий аккорд при старте приложения') +
      toggle('Басовые звуки интерфейса', 'uiSounds', 'Мягкий тактильный отклик при кликах и переключениях') +
      toggle('Тонкие полосы прокрутки', 'thinScrollbars', 'Компактный вид скроллбаров') +
      '<div class="setting-row" style="flex-direction:column;align-items:stretch;gap:10px"><div class="setting-copy"><div class="setting-name">Форма обложек</div><div class="setting-hint">9 выразительных фигур (Apple, Material 3 и декоративные)</div></div>' +
      '<div class="cover-shape-grid">' +
      [['square', 'Квадрат'], ['rounded', 'Скругл.'], ['squircle', 'Скверкл'], ['circle', 'Круг'], ['cookie', 'Печенье'], ['clover', 'Клевер'], ['hex', 'Гекса'], ['diamond', 'Ромб'], ['heart', 'Сердце']].map(([id, lbl]) =>
        '<button type="button" class="cover-shape-card' + ((s.coverShape || 'rounded') === id ? ' is-on' : '') + '" data-extra-action="set-cover-shape" data-shape="' + id + '">' +
        '<span class="cover-shape-demo shape-demo-' + id + '"></span><span>' + lbl + '</span></button>').join('') +
      '</div></div>' +
      select('Плотность списков', 'listDensity', options(['comfortable', 'compact'],
        { comfortable: 'Свободно', compact: 'Компактно' }, s.listDensity === 'compact' ? 'compact' : 'comfortable')) +
      toggle('Показывать обложки', 'showCovers', 'Скрыть для минималистичного вида'), true, 'appearance') +

      panel('Элементы плеера',
        '<p class="panel-text">Отмеченные элементы видны в плеере. Окно «Звук и эквалайзер» открывается кнопкой на плеере или кнопкой ниже.</p>' +
        '<div class="chip-row">' + layoutToggles + '</div>' +
        '<div class="action-row">' + smallButton('open-sound', 'Звук и эквалайзер') + smallButton('player-layout-reset', 'Сбросить раскладку') + '</div>', true, 'player') +

      panel('Цензура и AI-музыка',
        toggle('Обход цензуры', 'censorBypass', 'Подменять треки незацензуренной версией из FckCensorData') +
        toggle('Метка цензуры', 'showCensorshipMarker', 'Отмечать треки из FckCensorData. Выключается отдельно от подмены.') +
        toggle('Скрывать AI-музыку', 'hideAiMusic', 'Скрывать треки с меткой slopless') +
        toggle('Автодизлайк AI', 'aiAutoDislike', 'Ставить дизлайк и переключать') +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Слова для замены</div><div class="setting-hint">Через запятую</div></div>' +
        '<input class="text-input" data-setting="censorWords" value="' + escapeAttr(Array.isArray(s.censorWords) ? s.censorWords.join(', ') : String(s.censorWords || '')) + '"></div>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Замены</div><div class="setting-hint">Слово = замена или id = https://… для своей аудиозамены</div></div>' +
        '<input class="text-input" data-setting="censorReplacements" value="' + escapeAttr(Object.keys(s.censorReplacements || {}).map((key) => key + '=' + s.censorReplacements[key]).join(', ')) + '"></div>' +
        '<div class="action-row">' + smallButton('apply-censor', 'Применить замены') + '</div>', false, 'library') +

      panel('Тексты и Genius',
        select('Источник текста', 'lyricsSource', options(['auto', 'yandex', 'lrclib', 'genius'],
          { auto: 'Авто', yandex: 'Яндекс', lrclib: 'LRCLIB', genius: 'Genius' }, s.lyricsSource || 'auto')) +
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
        toggle('Автоматическая проверка обновлений', 'autoCheckUpdates', 'Раз в сутки, при запуске') +
        toggle('Режим слабого ПК', 'lowSpecMode', 'Отключает тяжёлые блюры, анимации и ставит видео-обои на паузу') +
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
    const words = (Array.isArray(state.settings.censorWords) ? state.settings.censorWords : String(state.settings.censorWords || '').split(',')).map((w) => String(w).trim()).filter(Boolean);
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

  /* ------------------------------------------------------------------ */
  /* Тематические выпадающие списки                                      */
  /* ------------------------------------------------------------------ */

  let openSelectMenu = null;
  let openSelectTrigger = null;

  function closeSelectMenu() {
    if (openSelectMenu) openSelectMenu.remove();
    if (openSelectTrigger) {
      openSelectTrigger.classList.remove('is-open');
      openSelectTrigger.setAttribute('aria-expanded', 'false');
    }
    openSelectMenu = null;
    openSelectTrigger = null;
  }

  function syncThemedSelect(select) {
    const trigger = select.__themedTrigger;
    if (!trigger) return;
    const label = trigger.querySelector('.themed-select-label');
    if (!label) return;
    const option = select.options[select.selectedIndex];
    label.textContent = option ? option.textContent : '';
    trigger.title = option ? option.textContent : '';
  }

  function openThemedSelect(select, trigger) {
    if (openSelectTrigger === trigger) { closeSelectMenu(); return; }
    closeSelectMenu();
    const menu = document.createElement('div');
    menu.className = 'themed-select-menu';
    menu.setAttribute('role', 'listbox');
    Array.from(select.options).forEach((option) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'themed-select-option' + (option.selected ? ' is-selected' : '');
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', option.selected ? 'true' : 'false');
      item.textContent = option.textContent;
      item.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        closeSelectMenu();
        if (select.value === option.value) return;
        select.value = option.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      menu.appendChild(item);
    });
    document.body.appendChild(menu);
    const rect = trigger.getBoundingClientRect();
    const width = Math.max(rect.width, 150);
    menu.style.minWidth = width + 'px';
    menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    const height = menu.offsetHeight;
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
    menu.style.top = top + 'px';
    openSelectMenu = menu;
    openSelectTrigger = trigger;
    trigger.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    const selected = menu.querySelector('.is-selected');
    if (selected && typeof selected.scrollIntoView === 'function') selected.scrollIntoView({ block: 'nearest' });
  }

  function enhanceSelects(root) {
    $$('select.select', root || document).forEach((select) => {
      if (select.dataset.themedSelect === '1') return;
      select.dataset.themedSelect = '1';
      select.classList.add('select-native');
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'select themed-select';
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      const label = document.createElement('span');
      label.className = 'themed-select-label';
      trigger.appendChild(label);
      select.insertAdjacentElement('afterend', trigger);
      select.__themedTrigger = trigger;
      syncThemedSelect(select);
      select.addEventListener('change', () => syncThemedSelect(select));
      trigger.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openThemedSelect(select, trigger);
      });
    });
  }

  document.addEventListener('pointerdown', (event) => {
    if (!openSelectMenu) return;
    if (openSelectMenu.contains(event.target)) return;
    if (openSelectTrigger && openSelectTrigger.contains(event.target)) return;
    closeSelectMenu();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && openSelectMenu) {
      event.preventDefault();
      closeSelectMenu();
    }
  }, true);
  window.addEventListener('resize', closeSelectMenu);
  window.addEventListener('scroll', (event) => {
    if (!openSelectMenu) return;
    if (event.target && openSelectMenu.contains(event.target)) return;
    closeSelectMenu();
  }, true);

  if (window.MutationObserver) {
    const selectObserver = new MutationObserver((records) => {
      if (openSelectTrigger && !openSelectTrigger.isConnected) closeSelectMenu();
      records.forEach((record) => {
        record.addedNodes.forEach((node) => {
          if (!node || node.nodeType !== 1) return;
          if (node.matches && node.matches('select.select')) enhanceSelects(node.parentNode || document);
          else if (node.querySelector && node.querySelector('select.select')) enhanceSelects(node);
        });
      });
    });
    selectObserver.observe(document.body, { childList: true, subtree: true });
  }

  function afterRender(name, root) {
    if (!root) return;
    closeSelectMenu();
    enhanceSelects(root);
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
    armLyricsAutoScroll($('#lyrics-lines'));
    armLyricsAutoScroll($('#fs-lyrics-lines'));
    armLyricsAutoScroll($('#mobile-lyrics-lines'));
    if (typeof app.syncCurrentRow === 'function') app.syncCurrentRow();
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
  /* Обновления                                                           */
  /* ------------------------------------------------------------------ */

  let updateProgressSubscribed = false;

  function ensureUpdateProgressListener() {
    if (updateProgressSubscribed || !api.onUpdateProgress) return;
    updateProgressSubscribed = true;
    api.onUpdateProgress((data) => {
      const wrap = $('#update-progress-wrap');
      const fill = $('#update-progress-fill');
      const text = $('#update-progress-text');
      const btn = $('[data-extra-action="update-install"]');
      if (!wrap) return;
      wrap.hidden = false;
      const pct = Math.min(100, Math.max(0, Number(data && data.percent) || 0));
      if (fill) fill.style.width = pct + '%';
      if (text) text.textContent = String((data && data.text) || (pct + '%'));
      if (data && data.stage === 'error') {
        wrap.classList.add('is-error');
        if (btn) { btn.disabled = false; btn.textContent = 'Повторить обновление'; }
      }
    });
  }

  function openUpdateModal(info) {
    const host = $('#overlay-host');
    if (!host || !info) return;
    if (host.firstElementChild) {
      setTimeout(() => openUpdateModal(info), 1500);
      return;
    }
    ensureUpdateProgressListener();
    state.updateInfo = info;
    const notes = info.notes
      ? '<div class="update-notes-box">' + escapeHtml(info.notes) + '</div>'
      : '';
    const canSelfUpdate = Boolean(api.installUpdate && (info.installerUrl || info.zipUrl));
    const installBtn = canSelfUpdate
      ? '<button type="button" class="small-button onboarding-primary" data-extra-action="update-install">Обновить сейчас</button>'
      : (info.installerUrl ? '<button type="button" class="small-button onboarding-primary" data-extra-action="update-download">Скачать обновление</button>' : '');
    const release = info.url
      ? '<button type="button" class="small-button" data-extra-action="update-release">Открыть релиз</button>'
      : '';
    host.innerHTML = '<div class="modal-backdrop" data-extra-action="close-update-modal">' +
      '<div class="modal account-modal update-modal" role="dialog" aria-modal="true" aria-label="Обновление">' +
      '<div class="modal-head"><div><h2>Доступно обновление</h2>' +
      '<p class="sound-head-sub">Новая версия v' + escapeHtml(info.version || '') + ' (сейчас v' + escapeHtml(state.version || '') + ')</p></div>' +
      '<button type="button" class="mini-button" data-extra-action="close-update-modal" aria-label="Закрыть">' +
      icon('close') + '</button></div>' + notes +
      '<div id="update-progress-wrap" class="update-progress-wrap" hidden>' +
      '<div class="update-progress-track"><div id="update-progress-fill" class="update-progress-fill"></div></div>' +
      '<div id="update-progress-text" class="update-progress-text">Подготовка…</div></div>' +
      '<div class="account-modal-actions">' + installBtn + release +
      '<button type="button" class="small-button" data-extra-action="close-update-modal">Позже</button>' +
      '<button type="button" class="small-button danger" data-extra-action="update-skip">Пропустить</button>' +
      '</div></div></div>';
  }

  function updateStatusNode() {
    return $('#update-status');
  }

  function normalizeUpdate(result) {
    const data = result && Object.prototype.hasOwnProperty.call(result, 'value') ? result.value : result;
    if (!data || typeof data !== 'object') return { available: false, error: '' };
    if (result && result.ok === false) return { available: false, error: result.error || '' };
    const available = Boolean(data.available || data.updateAvailable ||
      (data.version && !data.current && !data.latest));
    return {
      available,
      version: String(data.version || data.latest || data.latestVersion || ''),
      notes: String(data.notes || data.changelog || data.description || '').slice(0, 1200),
      url: String(data.url || data.releaseUrl || data.pageUrl || ''),
      installerUrl: String(data.installerUrl || data.downloadUrl || data.exeUrl || data.assetUrl || ''),
      zipUrl: String(data.zipUrl || ''),
      error: String(data.error || ''),
    };
  }

  async function checkUpdates(options) {
    const silent = Boolean(options && options.silent);
    const status = updateStatusNode();
    if (status && !silent) {
      status.className = 'update-status is-loading';
      status.textContent = 'Проверяю…';
    }
    if (!api.checkUpdates) {
      if (status && !silent) { status.className = 'update-status is-error'; status.textContent = 'Проверка обновлений недоступна'; }
      return { available: false, error: 'Проверка обновлений недоступна' };
    }
    try {
      const result = await api.checkUpdates();
      const info = normalizeUpdate(result);
      if (status && !silent) {
        status.className = 'update-status' + (info.error ? ' is-error' : '');
        if (info.error) {
          status.textContent = 'Не удалось проверить обновления: ' + info.error;
        } else if (!info.available) {
          status.textContent = 'Версия актуальная';
        } else if (state.settings.skipVersion === info.version) {
          status.textContent = 'Версия ' + info.version + ' пропущена';
        } else {
          state.updateInfo = info;
          const release = info.url
            ? '<button type="button" class="small-button" data-extra-action="open-url" data-url="' + escapeAttr(info.url) + '">Открыть релиз</button>' : '';
          const installBtn = api.installUpdate && (info.installerUrl || info.zipUrl)
            ? '<button type="button" class="small-button onboarding-primary" data-extra-action="update-open-modal">Обновить сейчас</button>'
            : (info.installerUrl ? '<button type="button" class="small-button" data-extra-action="open-url" data-url="' + escapeAttr(info.installerUrl) + '">Скачать установщик</button>' : '');
          status.innerHTML = '<div class="update-offer"><strong>Доступна версия v' + escapeHtml(info.version || '') + '</strong>' +
            (info.notes ? '<span class="update-notes">' + escapeHtml(info.notes.slice(0, 260)) + '</span>' : '') +
            '<span class="action-row" style="margin-top:0">' + installBtn + release + '</span></div>';
        }
      }
      return info;
    } catch (error) {
      if (status && !silent) { status.className = 'update-status is-error'; status.textContent = 'Ошибка проверки обновлений: ' + error.message; }
      return { available: false, error: error.message };
    }
  }

  async function checkUpdatesAuto() {
    if (!state.settings.autoCheckUpdates) return null;
    state.settings.lastUpdateCheckAt = Date.now();
    scheduleSettingsSave();
    const info = await checkUpdates({ silent: true });
    if (info.available && info.version && state.settings.skipVersion !== info.version) {
      openUpdateModal(info);
    }
    return info;
  }

  app.checkUpdatesAuto = checkUpdatesAuto;

  /* ------------------------------------------------------------------ */
  /* Действия                                                            */
  /* ------------------------------------------------------------------ */

  function handleAction(action, element) {
    if (action === 'set-cover-shape') {
      const shape = String((element && element.dataset ? element.dataset.shape : '') || 'rounded');
      state.settings.coverShape = shape;
      applyAppearance();
      scheduleSettingsSave();
      if (state.view === 'settings') {
        const top = view.scrollTop;
        renderCurrentView();
        view.scrollTop = top;
      }
      return true;
    }
    if (action === 'set-ui-theme') {
      const styleId = String((element && element.dataset ? element.dataset.uiTheme : '') || 'classic');
      const normalized = ['liquid-glass', 'md3e', 'glass-md3e'].includes(styleId) ? styleId : 'classic';
      const coverActive = coverModeValue(state.settings.coverTheme) !== 'off';
      const currentPreset = String(state.settings.themePreset || 'mono');
      const isMatchingPreset =
        (normalized === 'liquid-glass' && (currentPreset === 'liquid-glass' || currentPreset === 'liquid-glass-light')) ||
        (normalized === 'md3e' && (currentPreset === 'md3e' || currentPreset === 'md3e-dark')) ||
        (normalized === 'glass-md3e' && currentPreset === 'glass-md3e') ||
        (normalized === 'classic' && !['liquid-glass', 'liquid-glass-light', 'md3e', 'md3e-dark', 'glass-md3e'].includes(currentPreset));
      if (!coverActive && !isMatchingPreset && app.applyThemePreset) {
        const targetPreset = normalized === 'liquid-glass' ? 'liquid-glass' : (normalized === 'md3e' ? 'md3e-dark' : (normalized === 'glass-md3e' ? 'glass-md3e' : 'mono'));
        app.applyThemePreset(targetPreset);
      } else {
        state.settings.uiTheme = normalized;
        applyAppearance();
        if (coverActive && state.hooks.coverPaletteToggle) state.hooks.coverPaletteToggle();
        scheduleSettingsSave();
        if (state.view === 'settings') {
          const top = view.scrollTop;
          renderCurrentView();
          view.scrollTop = top;
        }
      }
      return true;
    }
    if (action === 'open-onboarding') {
      openOnboarding(true);
      return true;
    }
    if (action === 'onboarding-next') {
      if (onboardingStepIndex >= 3) { finishOnboarding(); return true; }
      onboardingStepIndex += 1;
      onboardingRender();
      return true;
    }
    if (action === 'onboarding-prev') {
      onboardingStepIndex = Math.max(0, onboardingStepIndex - 1);
      onboardingRender();
      return true;
    }
    if (action === 'onboarding-theme') {
      const id = String((element && element.dataset ? element.dataset.onboardingTheme : '') || 'classic');
      const normalized = ['liquid-glass', 'md3e', 'glass-md3e'].includes(id) ? id : 'classic';
      const coverActive = coverModeValue(state.settings.coverTheme) !== 'off';
      if (coverActive) {
        state.settings.uiTheme = normalized;
        applyAppearance();
        if (state.hooks.coverPaletteToggle) state.hooks.coverPaletteToggle();
        scheduleSettingsSave();
      } else if (app.applyThemePreset) {
        const presetId = normalized === 'classic' ? 'mono' : (normalized === 'md3e' ? 'md3e-dark' : normalized);
        app.applyThemePreset(presetId);
      }
      onboardingRender();
      return true;
    }
    if (action === 'onboarding-tone') {
      const tone = String((element && element.dataset ? element.dataset.tone : '') || 'dark');
      const style = state.settings.uiTheme || 'classic';
      let presetId = tone === 'light' ? 'mono-light' : 'mono';
      if (style === 'liquid-glass') presetId = tone === 'light' ? 'liquid-glass-light' : 'liquid-glass';
      else if (style === 'md3e') presetId = tone === 'light' ? 'md3e' : 'md3e-dark';
      if (app.applyThemePreset) app.applyThemePreset(presetId);
      onboardingRender();
      return true;
    }
    if (action === 'onboarding-cover') {
      const mode = String((element && element.dataset ? element.dataset.coverMode : '') || 'off');
      state.settings.coverTheme = ['light', 'dark'].includes(mode) ? mode : 'off';
      applyAppearance();
      if (state.hooks.coverPaletteToggle) state.hooks.coverPaletteToggle();
      scheduleSettingsSave();
      onboardingRender();
      return true;
    }
    if (action === 'onboarding-quality') {
      const q = String((element && element.dataset ? element.dataset.quality : '') || 'hq');
      state.settings.quality = ['lossless', 'hq', 'nq'].includes(q) ? q : 'hq';
      scheduleSettingsSave();
      onboardingRender();
      return true;
    }
    if (action === 'onboarding-crossfade') {
      const sec = Math.min(12, Math.max(0, Number(element && element.dataset ? element.dataset.crossfade : 0) || 0));
      state.settings.crossfade = sec;
      scheduleSettingsSave();
      onboardingRender();
      return true;
    }
    if (action === 'onboarding-toggle') {
      const key = String((element && element.dataset ? element.dataset.key : '') || '');
      if (['autoCheckUpdates', 'minimizeToTray', 'startupAnimation'].includes(key)) {
        state.settings[key] = !state.settings[key];
        applyAppearance();
        scheduleSettingsSave();
        onboardingRender();
      }
      return true;
    }
    if (action === 'onboarding-login') {
      finishOnboarding();
      if (app.login) app.login();
      return true;
    }
    if (action === 'onboarding-guest') {
      finishOnboarding();
      if (app.enterGuest) app.enterGuest();
      return true;
    }
    if (action === 'onboarding-skip' || action === 'onboarding-finish' || action === 'onboarding-close') {
      finishOnboarding();
      return true;
    }
    if (action === 'collection-like') {
      const kind = element && element.dataset ? element.dataset.kind : '';
      const id = element && element.dataset ? element.dataset.id : '';
      const liked = toggleCollectionLike(kind, id);
      if (element) {
        element.classList.toggle('is-active', liked);
        element.innerHTML = icon(liked ? 'heartFill' : 'heart');
      }
      return true;
    }
    if (action === 'artist-play-top') {
      const page = state.artistPage || {};
      const list = (Array.isArray(page.topTracks) && page.topTracks.length) ? page.topTracks : (Array.isArray(page.tracks) ? page.tracks : []);
      if (list.length) playTrack(list[0], list, { force: true });
      return true;
    }
    if (action === 'artist-wave') {
      const id = element && element.dataset ? element.dataset.id : '';
      if (id && app.startSeedWave) app.startSeedWave('artist', id);
      return true;
    }
    if (action === 'open-sound') {
      openSoundModal();
      return true;
    }
    if (action === 'update-open-modal') {
      if (state.updateInfo) openUpdateModal(state.updateInfo);
      return true;
    }
    if (action === 'update-install') {
      const info = state.updateInfo;
      if (!info || !api.installUpdate) return true;
      ensureUpdateProgressListener();
      const wrap = $('#update-progress-wrap');
      const text = $('#update-progress-text');
      if (wrap) { wrap.hidden = false; wrap.classList.remove('is-error'); }
      if (text) text.textContent = 'Подготовка к загрузке…';
      if (element) { element.disabled = true; element.textContent = 'Обновляю…'; }
      api.installUpdate({
        installerUrl: info.installerUrl,
        zipUrl: info.zipUrl,
        version: info.version,
      }).then((res) => {
        if (res && res.ok === false) {
          toast('Не удалось обновить: ' + (res.error || 'ошибка'), true);
          if (element) { element.disabled = false; element.textContent = 'Повторить обновление'; }
        }
      }).catch((err) => {
        toast('Не удалось обновить: ' + (err && err.message || err), true);
        if (element) { element.disabled = false; element.textContent = 'Повторить обновление'; }
      });
      return true;
    }
    if (action === 'update-download') {
      const url = state.updateInfo && state.updateInfo.installerUrl;
      if (url && api.openExternal) api.openExternal(url);
      return true;
    }
    if (action === 'update-release') {
      const url = state.updateInfo && state.updateInfo.url;
      if (url && api.openExternal) api.openExternal(url);
      return true;
    }
    if (action === 'update-skip') {
      if (state.updateInfo && state.updateInfo.version) {
        state.settings.skipVersion = state.updateInfo.version;
        scheduleSettingsSave();
        toast('Версия ' + state.updateInfo.version + ' пропущена');
      }
      fadeOutOverlay();
      return true;
    }
    if (action === 'account-login') {
      if (overlay) overlay.innerHTML = '';
      if (app.login) app.login();
      return true;
    }
    if (action === 'account-guest') {
      fadeOutOverlay();
      if (app.enterGuest) app.enterGuest();
      return true;
    }
    if (action === 'account-logout') {
      fadeOutOverlay();
      if (app.logout) app.logout();
      return true;
    }
    if (action === 'account-token') {
      const input = overlay ? overlay.querySelector('#token-input') : null;
      const token = input ? input.value.trim() : '';
      if (!token) {
        toast('Вставьте токен', true);
        return true;
      }
      api.setToken(token).then((result) => {
        if (result && result.authed) {
          state.authed = true;
          state.user = result.user;
          state.guest = false;
          if (app.updateAuthUI) app.updateAuthUI();
          toast('Токен принят');
          fadeOutOverlay();
          if (app.loadHome) app.loadHome();
          if (state.view === 'settings') renderCurrentView();
        } else {
          toast((result && result.error) || 'Токен не подошёл', true);
        }
      }).catch(() => toast('Не удалось проверить токен', true));
      return true;
    }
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
    if (action === 'check-updates') {
      checkUpdates();
      return true;
    }
    if (action === 'settings-jump') {
      const category = element.dataset.category || 'all';
      state.settings.settingsCategory = category;
      scheduleSettingsSave();
      $$('.settings-index [data-extra-action="settings-jump"]', view).forEach((button) => {
        button.classList.toggle('is-active', button.dataset.category === category);
      });
      const target = document.getElementById('settings-' + category);
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
        textGradientFrom: '#ffffff', textGradientTo: '#bdbdbd', textGradientAngle: 120,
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
    if (action === 'queue-similar') {
      const track = state.current;
      if (!track) { toast('Сначала включите трек', true); return true; }
      state.similarTracksLoading = true;
      state.similarTracks = state.similarTracks || [];
      renderCurrentView();
      api.getSimilarTracks(track.id).then((result) => {
        state.similarTracksLoading = false;
        state.similarTracks = result && result.ok && Array.isArray(result.value) ? result.value : [];
        if (!state.similarTracks.length) toast('Похожих треков не нашлось', true);
        if (state.view === 'queue') renderCurrentView();
      }).catch(() => {
        state.similarTracksLoading = false;
        toast('Не удалось загрузить похожие', true);
        if (state.view === 'queue') renderCurrentView();
      });
      return true;
    }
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
    if (action === 'close-overlay') { overlay.innerHTML = ''; return true; }
    if (action === 'open-stats') { state.view = 'stats'; app.setActiveNav(''); renderCurrentView(); return true; }
    if (action === 'stats-reset') { localStorage.removeItem('volna:stats'); renderCurrentView(); return true; }
    if (action === 'player-layout-reset') {
      state.settings.playerLayout = { cover: true, title: true, artist: true, progress: true, shuffle: true, repeat: true, eq: true, volume: true, like: true, dislike: true };
      scheduleSettingsSave();
      applyAppearance();
      renderCurrentView();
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
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Полноэкранный плеер: обложка слева, синхронный текст справа        */
  /* ------------------------------------------------------------------ */

  function ensureFsWave() {
    const host = $('#fs-wave');
    if (!host || host.childElementCount) return;
    let html = '';
    for (let index = 0; index < 44; index += 1) {
      const height = 18 + Math.round(Math.abs(Math.sin(index * 1.7)) * 72);
      html += '<i style="--h:' + height + ';--d:' + (index % 12) + '"></i>';
    }
    host.innerHTML = html;
  }

  function updateFullscreenProgress() {
    const bar = $('#fs-progress');
    const current = $('#fs-time-current');
    const total = $('#fs-time-total');
    const duration = Number(audio.duration) || 0;
    const seeking = Boolean(bar && state.seekingProgress && state.seekingInput === bar);
    if (current && !seeking) current.textContent = formatTime(audio.currentTime * 1000);
    if (total) total.textContent = formatTime(duration * 1000);
    if (bar && duration && !seeking) {
      bar.value = String(Math.round((audio.currentTime / duration) * 1000));
      updateRangeFill(bar);
    }
  }

  function renderFullscreen() {
    const host = $('#fullscreen-player');
    if (!host || !state.fullscreenOpen) return;
    const track = state.current;
    const cover = $('#fs-cover');
    if (cover) cover.style.cssText = track ? coverStyle(track.cover) : '';
    const backdrop = $('#fs-backdrop');
    if (backdrop) backdrop.style.backgroundImage = track && track.cover ? 'url("' + track.cover + '")' : 'none';
    ensureFsWave();
    const title = $('#fs-title');
    const artist = $('#fs-artist');
    if (title) title.textContent = track ? track.title : 'Ничего не играет';
    if (artist) artist.textContent = track ? (track.artist || 'Неизвестный исполнитель') : 'Включите трек';
    const play = $('#fs-play');
    if (play) play.innerHTML = icon(audio.paused ? 'play' : 'pause');
    const like = $('#fs-like');
    if (like) {
      const liked = track && (state.favorites.has(String(track.id) + ':likes') || state.favorites.has(String(track.id)));
      const label = like.querySelector('span');
      if (label) label.textContent = liked ? 'В любимом' : 'В любимое';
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
      repeat.innerHTML = icon(state.settings.repeat === 'one' ? 'repeatOne' : 'repeat');
    }
    updateFullscreenProgress();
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
    delete host.dataset.scrolledActiveIndex;
    armLyricsAutoScroll(host);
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
    const visualizer = $('#visualizer');
    if (visualizer) visualizer.classList.toggle('visualizer-hidden', should);
    if (should) {
      stopWaveBars();
      renderFullscreen();
      renderLyricsOverlay();
      if (state.fullscreenLyrics && !state.lyrics && state.current && !state.current.localPath) loadLyrics(true);
    } else {
      startWaveBars();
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
      if (app.togglePlayPause) app.togglePlayPause();
      renderFullscreen();
    });
    const fsPrev = $('#fs-prev');
    if (fsPrev) fsPrev.addEventListener('click', () => playNext(-1));
    const fsNext = $('#fs-next');
    if (fsNext) fsNext.addEventListener('click', () => playNext(1));
    const fsProgress = $('#fs-progress');
    if (fsProgress) fsProgress.addEventListener('input', (event) => {
      if (!audio.duration) return;
      const seconds = (Number(event.target.value) / 1000) * audio.duration;
      audio.currentTime = seconds;
      updateRangeFill(fsProgress);
      const label = $('#fs-time-current');
      if (label) label.textContent = formatTime(seconds * 1000);
    });
    const fsLike = $('#fs-like');
    if (fsLike) fsLike.addEventListener('click', () => { if (state.current) toggleFavorite(state.current); renderFullscreen(); });
    const fsDislike = $('#fs-dislike');
    if (fsDislike) fsDislike.addEventListener('click', () => { if (state.current) toggleDislike(state.current); renderFullscreen(); });
    const fsText = $('#fs-text');
    if (fsText) fsText.addEventListener('click', toggleFullscreenLyrics);
    const fsShuffle = $('#fs-shuffle');
    if (fsShuffle) fsShuffle.addEventListener('click', () => {
      if (app.toggleShuffleMode) app.toggleShuffleMode();
      renderFullscreen();
    });
    const fsRepeat = $('#fs-repeat');
    if (fsRepeat) fsRepeat.addEventListener('click', () => {
      if (app.cycleRepeatMode) app.cycleRepeatMode();
      renderFullscreen();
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
  /* Первый запуск: окно настройки (онбординг)                         */
  /* ------------------------------------------------------------------ */

  let onboardingStepIndex = 0;

  function onboardingRender() {
    if (!overlay) return;
    const s = state.settings;
    const currentStyle = ['liquid-glass', 'md3e', 'glass-md3e'].includes(s.uiTheme) ? s.uiTheme : 'classic';
    const currentPreset = String(s.themePreset || 'mono');
    const isLightTone = ['mono-light', 'liquid-glass-light', 'md3e', 'cream'].includes(currentPreset);
    const coverMode = coverModeValue(s.coverTheme);
    const quality = s.quality || 'hq';
    const crossfade = Number(s.crossfade) || 0;

    let stepHtml = '';
    if (onboardingStepIndex === 0) {
      stepHtml = '<div class="onboarding-step onboarding-welcome">' +
        '<div class="onboarding-logo"><img src="assets/logo.png" alt="meoWWave"></div>' +
        '<h3 class="onboarding-title">Добро пожаловать в meoWWave</h3>' +
        '<p class="onboarding-text">Давайте за минуту настроим внешний вид, звук и обновления под тебя. Всё это можно поменять позже в «Настройках».</p>' +
        '</div>';
    } else if (onboardingStepIndex === 1) {
      const styleCards = [
        ['classic', 'Классический', 'Строгий чёрно-белый минимализм meoWWave'],
        ['liquid-glass', 'Apple Liquid Glass', 'Стеклянные поверхности, блики и SF-типографика'],
        ['md3e', 'MD3E (Material 3)', 'Тональные контейнеры и Expressive-формы'],
        ['glass-md3e', 'Glass + MD3E', 'Гибрид стекла Liquid Glass и форм Material 3'],
      ].map(([id, title, sub]) =>
        '<button type="button" class="theme-choice' + (currentStyle === id ? ' is-on' : '') +
        '" data-extra-action="onboarding-theme" data-onboarding-theme="' + id + '">' +
        '<span class="theme-choice-name">' + title + '</span>' +
        '<span class="theme-choice-sub">' + sub + '</span></button>').join('');
      const tonePills = '<div class="onboarding-row"><span class="onboarding-label">Палитра</span><div class="onboarding-pills">' +
        '<button type="button" class="onboarding-pill' + (!isLightTone && coverMode === 'off' ? ' is-on' : '') + '" data-extra-action="onboarding-tone" data-tone="dark">Тёмная</button>' +
        '<button type="button" class="onboarding-pill' + (isLightTone && coverMode === 'off' ? ' is-on' : '') + '" data-extra-action="onboarding-tone" data-tone="light">Светлая</button>' +
        '</div></div>';
      const coverPills = '<div class="onboarding-row"><span class="onboarding-label">Тема по обложке</span><div class="onboarding-pills">' +
        [['off', 'Выкл'], ['dark', 'Тёмная'], ['light', 'Светлая']].map(([m, lbl]) =>
          '<button type="button" class="onboarding-pill' + (coverMode === m ? ' is-on' : '') + '" data-extra-action="onboarding-cover" data-cover-mode="' + m + '">' + lbl + '</button>').join('') +
        '</div></div>';
      stepHtml = '<div class="onboarding-step">' +
        '<h3 class="onboarding-title">Стиль интерфейса</h3>' +
        '<p class="onboarding-text">Изменения видны сразу на фоне — выбери то, что ближе.</p>' +
        '<div class="onboarding-choices">' + styleCards + '</div>' +
        tonePills + coverPills + '</div>';
    } else if (onboardingStepIndex === 2) {
      const qPills = [['lossless', 'Максимальное'], ['hq', 'Высокое'], ['nq', 'Обычное']].map(([val, lbl]) =>
        '<button type="button" class="onboarding-pill' + (quality === val ? ' is-on' : '') + '" data-extra-action="onboarding-quality" data-quality="' + val + '">' + lbl + '</button>').join('');
      const cfPills = [[0, 'Выкл'], [3, '3 с'], [6, '6 с']].map(([val, lbl]) =>
        '<button type="button" class="onboarding-pill' + (crossfade === val ? ' is-on' : '') + '" data-extra-action="onboarding-crossfade" data-crossfade="' + val + '">' + lbl + '</button>').join('');
      const toggleItem = (key, title, hint) =>
        '<button type="button" class="onboarding-toggle' + (s[key] !== false && Boolean(s[key]) ? ' is-on' : '') + '" data-extra-action="onboarding-toggle" data-key="' + key + '">' +
        '<span><strong>' + title + '</strong><small>' + hint + '</small></span>' +
        '<span class="onboarding-check">' + (s[key] !== false && Boolean(s[key]) ? 'Вкл' : 'Выкл') + '</span></button>';
      stepHtml = '<div class="onboarding-step">' +
        '<h3 class="onboarding-title">Звук и поведение</h3>' +
        '<div class="onboarding-row"><span class="onboarding-label">Качество звука</span><div class="onboarding-pills">' + qPills + '</div></div>' +
        '<div class="onboarding-row"><span class="onboarding-label">Кроссфейд</span><div class="onboarding-pills">' + cfPills + '</div></div>' +
        '<div class="onboarding-toggles">' +
        toggleItem('autoCheckUpdates', 'Автопроверка обновлений', 'Показывать окно при выходе новой версии') +
        toggleItem('minimizeToTray', 'Сворачивать в трей', 'Закрытие окна оставляет музыку в фоне') +
        toggleItem('startupAnimation', 'Анимация запуска', 'Быстрый полёт кота по дуге при старте') +
        '</div></div>';
    } else {
      const authBlock = state.authed
        ? '<p class="onboarding-text">Аккаунт Яндекса уже подключён — полные треки и «Моя волна» готовы.</p>'
        : '<p class="onboarding-text">Войди в аккаунт Яндекса для полных треков и библиотеки, либо начни в гостевом режиме (поиск и превью).</p>' +
          '<div class="onboarding-auth-row">' +
          '<button type="button" class="small-button" data-extra-action="onboarding-login">Войти по коду</button>' +
          '<button type="button" class="small-button" data-extra-action="onboarding-guest">Слушать как гость</button>' +
          '</div>';
      stepHtml = '<div class="onboarding-step">' +
        '<h3 class="onboarding-title">Всё готово!</h3>' +
        authBlock +
        '<p class="onboarding-text">При желании этот мастер всегда можно открыть снова в «Настройки → О приложении».</p>' +
        '</div>';
    }

    const dots = [0, 1, 2, 3].map((i) => '<span class="onboarding-dot' + (i === onboardingStepIndex ? ' is-on' : '') + '"></span>').join('');
    const leftBtn = onboardingStepIndex === 0
      ? '<button type="button" class="small-button" data-extra-action="onboarding-skip">Пропустить</button>'
      : '<button type="button" class="small-button" data-extra-action="onboarding-prev">Назад</button>';
    const nextAction = onboardingStepIndex >= 3 ? 'onboarding-finish' : 'onboarding-next';
    const nextText = onboardingStepIndex === 0 ? 'Начать настройку' : (onboardingStepIndex >= 3 ? 'Готово' : 'Далее');

    overlay.innerHTML =
      '<div class="modal-backdrop onboarding-backdrop" data-extra-action="onboarding-close">' +
      '<div class="onboarding-window" role="dialog" aria-modal="true" aria-label="Первоначальная настройка">' +
      '<div class="onboarding-head"><div class="onboarding-kicker">meoWWave · первый запуск</div>' +
      '<div class="onboarding-dots">' + dots + '</div>' +
      '<button type="button" class="mini-button" data-extra-action="onboarding-close" aria-label="Закрыть">' + icon('close') + '</button></div>' +
      stepHtml +
      '<div class="onboarding-actions">' + leftBtn +
      '<button type="button" class="small-button onboarding-primary" data-extra-action="' + nextAction + '">' + nextText + '</button>' +
      '</div></div></div>';
  }

  function openOnboarding(force) {
    if (!force && state.settings.onboardingDone) return;
    if (!overlay) return;
    onboardingStepIndex = 0;
    onboardingRender();
  }

  function finishOnboarding() {
    state.settings.onboardingDone = true;
    scheduleSettingsSave();
    fadeOutOverlay();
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
    if (['library', 'lyrics', 'together', 'stats', 'artist', 'album', 'playlist'].includes(name)) {
      if (name === 'library') {
        view.innerHTML = renderLibrary();
        if (!state.libraryLoaded) ensureLibrary().then(() => { if (state.view === 'library') renderCurrentView(); });
      } else if (name === 'lyrics') {
        view.innerHTML = renderLyricsPage(); loadLyrics(); syncLyrics(audio.currentTime * 1000);
      } else if (name === 'together') {
        view.innerHTML = renderTogether();
      } else if (name === 'stats') {
        view.innerHTML = renderStats();
      } else if (name === 'artist') {
        view.innerHTML = renderArtistPage();
      } else {
        view.innerHTML = renderCatalogPage(name);
      }
      return true;
    }
    return false;
  };
  state.hooks.afterRender = afterRender;
  state.hooks.syncThemedSelect = syncThemedSelect;
  state.hooks.settingsExtra = settingsExtra;
  state.hooks.openSoundModal = openSoundModal;
  state.hooks.closeSoundModal = closeSoundModal;
  state.hooks.openAccountModal = openAccountModal;
  state.hooks.afterBoot = function () { setTimeout(openOnboarding, 2300); };
  state.hooks.syncEqPresetUI = updateSoundModalState;
  state.hooks.action = handleAction;
  state.hooks.searchDone = searchDone;
  state.hooks.setGraphVolume = setGraphVolume;
  state.hooks.setDeckLevel = setDeckLevel;
  state.hooks.fadeDecks = fadeDecks;
  state.hooks.setEqualizer = setEqualizer;
  state.hooks.resumeAudioContext = resumeAudioContext;
  state.hooks.checkUpdatesAuto = checkUpdatesAuto;
  state.hooks.openFullscreen = openFullscreen;
  state.hooks.closeFullscreen = closeFullscreen;
  state.hooks.toggleFullscreenLyrics = toggleFullscreenLyrics;
  state.hooks.loadLyrics = loadLyrics;
  state.hooks.syncLyrics = syncLyrics;
  state.hooks.armLyricsAutoScroll = armLyricsAutoScroll;
  // Для проверок и отладки: палитра обложки доступна снаружи.
  state.hooks.extractPalette = extractPalette;
  state.hooks.pickCoverColors = pickCoverColors;
  state.hooks.setCoverColors = setCoverColors;
  state.hooks.coverPalette = applyCoverPalette;
  state.hooks.coverPaletteToggle = () => {
    lastPaletteCover = '';
    applyCoverPalette(state.current);
  };

  state.hooks.trackChange = (track, playing) => {
    applyCoverPalette(track);
    if (String(state.lyricsTrack || '') !== String(track && track.id || '')) {
      state.lyrics = null;
      state.lyricsTrack = null;
      state.geniusSong = null;
    }
    if (state.fullscreenOpen) {
      renderFullscreen();
      renderLyricsOverlay();
      animateFullscreenSwitch();
      if (state.fullscreenLyrics) loadLyrics(true);
    }
    if (state.view === 'lyrics') renderCurrentView();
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
      }).catch(() => {});
    }
  };

  state.hooks.timeupdate = (position) => {
    syncLyrics(position);
    updateWaveBars();
    if (state.fullscreenOpen) updateFullscreenProgress();
    const now = Date.now();
    if (now - state.lastTogetherSync > 2500) {
      state.lastTogetherSync = now;
      broadcastTogether({ t: 'position', position, playing: !audio.paused });
    }
  };

  state.hooks.appearance = () => {
    if (coverModeValue(state.settings.coverTheme) !== 'off' && state.current && !state.coverThemeColors) applyCoverPalette(state.current);
    applyTranslations(document);
    syncEqVisibility();
    if (!paletteAppearanceGuard && state.current && state.current.cover !== lastPaletteCover) {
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
    if (target.dataset.extraAction === 'onboarding-close') {
      if (target.classList.contains('modal-backdrop') && event.target !== target) return;
      finishOnboarding();
      return;
    }
    if (target.dataset.extraAction === 'close-sound-modal') {
      if (target.classList.contains('modal-backdrop') && event.target !== target) return;
      closeSoundModal();
      return;
    }
    if (target.dataset.extraAction === 'close-account-modal') {
      if (target.classList.contains('modal-backdrop') && event.target !== target) return;
      fadeOutOverlay();
      return;
    }
    if (target.dataset.extraAction === 'close-update-modal') {
      if (target.classList.contains('modal-backdrop') && event.target !== target) return;
      fadeOutOverlay();
      return;
    }
    if (target.dataset.extraAction === 'close-overlay') {
      if (event.target !== target || !target.classList.contains('modal-backdrop')) return;
      if (target.querySelector('[data-device-modal]')) {
        if (api.cancelDeviceLogin) api.cancelDeviceLogin().catch(() => {});
        const status = target.querySelector('#device-code-status');
        if (status) status.textContent = 'Отмена…';
        return;
      }
      fadeOutOverlay();
      return;
    }
    handleAction(target.dataset.extraAction, target);
  });

  overlay.addEventListener('click', (event) => {
    const preset = event.target.closest('[data-eq-preset]');
    if (preset) {
      const key = preset.dataset.eqPreset;
      state.settings.equalizerPreset = key;
      state.settings.equalizerBands = (EQ_PRESETS[key] || EQ_PRESETS.flat).slice();
      if (state.hooks.syncEqualizerSliders) state.hooks.syncEqualizerSliders();
      updateSoundModalState();
      if (state.hooks.applyEqualizerSettings) state.hooks.applyEqualizerSettings();
      if (state.hooks.saveSettingsSoon) state.hooks.saveSettingsSoon();
      return;
    }
    const power = event.target.closest('[data-eq-power]');
    if (power) {
      state.settings.equalizerEnabled = !state.settings.equalizerEnabled;
      updateSoundModalState();
      if (state.hooks.applyEqualizerSettings) state.hooks.applyEqualizerSettings();
      if (state.hooks.saveSettingsSoon) state.hooks.saveSettingsSoon();
      return;
    }
    const reset = event.target.closest('[data-eq-reset]');
    if (reset) {
      state.settings.equalizerPreset = 'flat';
      state.settings.equalizerBands = EQ_PRESETS.flat.slice();
      if (state.hooks.syncEqualizerSliders) state.hooks.syncEqualizerSliders();
      updateSoundModalState();
      if (state.hooks.applyEqualizerSettings) state.hooks.applyEqualizerSettings();
      if (state.hooks.saveSettingsSoon) state.hooks.saveSettingsSoon();
    }
  });

  view.addEventListener('input', (event) => {
    const target = event.target;
    const key = target.dataset.colorKey || target.dataset.colorAlpha;
    if (!key) return;
    const picker = view.querySelector('[data-color-group="themeColors"][data-color-key="' + key + '"]');
    const alpha = view.querySelector('[data-color-alpha="' + key + '"]');
    const label = view.querySelector('[data-color-hex="' + key + '"]');
    if (!picker || !alpha || !label) return;
    label.textContent = picker.value.toUpperCase() + ' · ' + clampNumber(alpha.value, 100, 0, 100) + '%';
  });

  view.addEventListener('change', (event) => {
    const target = event.target;
    if (!target.dataset.layout) return;
    const layout = Object.assign({}, state.settings.playerLayout || {}, { [target.dataset.layout]: target.checked });
    state.settings.playerLayout = layout;
    scheduleSettingsSave();
    applyAppearance();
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

  function syncEqVisibility() {
    const button = $('#player-eq');
    if (!button) return;
    const layout = state.settings.playerLayout || {};
    button.style.display = layout.eq === false ? 'none' : '';
  }

  syncEqVisibility();

  if (api.reportError) {
    const reported = new Map();
    let reportedThisMinute = 0;
    let minuteStartedAt = Date.now();
    const reportOnce = (payload) => {
      const message = String(payload.message || '').slice(0, 300);
      const now = Date.now();
      if (now - minuteStartedAt >= 60000) { minuteStartedAt = now; reportedThisMinute = 0; }
      if (reported.has(message) && now - reported.get(message) < 5000) return;
      if (reportedThisMinute >= 10) return;
      reported.set(message, now);
      reportedThisMinute++;
      api.reportError(payload);
    };
    window.addEventListener('error', (event) => reportOnce({
      message: event.message,
      stack: event.error && event.error.stack,
      source: event.filename,
    }));
    window.addEventListener('unhandledrejection', (event) => reportOnce({
      message: 'Unhandled rejection: ' + String(event.reason && (event.reason.message || event.reason)),
      stack: event.reason && event.reason.stack,
    }));
  }

  if (Array.isArray(audioEls)) audioEls.forEach((el) => { el.volume = 1; });
  else audio.volume = 1;
  setGraphVolume((Number(state.settings.volume) || 100) / 100);
  setEqualizer(state.settings.equalizerEnabled, state.settings.equalizerBands);
  refreshTogether();

  if (state.view === 'settings') renderCurrentView();

  // Басовые звуки интерфейса (как в MawGram): мягкий тактильный отклик через Web Audio.
  let uiAudioCtx = null;
  function playUiSound(isToggle) {
    if (!state.settings.uiSounds) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!uiAudioCtx) uiAudioCtx = new Ctx();
      if (uiAudioCtx.state === 'suspended') uiAudioCtx.resume().catch(() => {});
      const now = uiAudioCtx.currentTime;
      const osc = uiAudioCtx.createOscillator();
      const gain = uiAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isToggle ? 175 : 140, now);
      osc.frequency.exponentialRampToValueAtTime(isToggle ? 82 : 56, now + 0.055);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.13, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      osc.connect(gain);
      gain.connect(uiAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    } catch (_) {}
  }
  document.addEventListener('click', (event) => {
    if (!state.settings.uiSounds) return;
    const hit = event.target && event.target.closest ? event.target.closest('.nav-item, .small-button, .play-button, .fs-play, .switch, .ui-style-card, .cover-shape-card, .onboarding-pill') : null;
    if (!hit) return;
    playUiSound(hit.classList.contains('switch'));
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    const wpVideo = document.querySelector('#wallpaper .wallpaper-video');
    if (!wpVideo) return;
    if (document.hidden || state.settings.lowSpecMode) wpVideo.pause();
    else wpVideo.play().catch(() => {});
  });
})();
