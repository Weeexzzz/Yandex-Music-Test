'use strict';

(function () {
  const app = window.__volnaApp;
  if (!app) return;

  const {
    state, api, audio, audioEls, deck, $, $$, icon, escapeHtml, escapeAttr, toast, formatTime, formatBytes, coverStyle,
    emptyState, trackRow, trackTotalDuration, trackTableHeading, applyAppearance, switchView, playTrack, playNext, findTrack,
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
  state.waveBars = { frame: null, lastFrame: 0, host: null };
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

  function rows(tracks, listName, showColumns = false) {
    if (!tracks || !tracks.length) return emptyState({ icon: icon('note'), title: 'Пока пусто', text: 'Здесь появятся треки.' });
    return '<div class="track-list' + (showColumns ? ' detailed-tracks' : '') + '">' +
      (showColumns ? trackTableHeading() : '') + tracks.slice(0, state.catalogVisible || 300).map((track, index) => trackRow(track, index, listName)).join('') + '</div>' +
      (tracks.length > (state.catalogVisible || 300) ? '<button class="small-button" data-more-catalog>Показать ещё</button>' : '');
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
    let alpha = text.toLowerCase() === 'transparent' ? 0 : 100;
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
  }

  async function applyCoverPalette(track) {
    const root = document.documentElement;
    const mode = coverModeValue(state.settings.coverTheme);
    const cover = track?.cover || '';
    const derived = track && track.derivedColors;
    const hasDerived = Boolean(derived && (derived.accent || derived.average || derived.waveText || derived.miniPlayer));
    if (mode === 'off' || (!cover && !hasDerived)) {
      if (!lastPaletteCover && !state.coverThemeColors) return;
      paletteToken++;
      lastPaletteCover = '';
      state.coverThemeColors = null;
      root.style.removeProperty('--cover-ink');
      root.style.removeProperty('--cover-rgb');
      root.style.removeProperty('--cover-2-rgb');
      root.style.removeProperty('--cover-3-rgb');
      root.style.removeProperty('--cover-4-rgb');
      app.applyAppearance();
      return;
    }
    const signature = cover || ('derived:' + track.id);
    if (signature === lastPaletteCover) return;
    lastPaletteCover = signature;
    const token = ++paletteToken;
    if (hasDerived) {
      const accent = colorToRgb(derived.accent || derived.average);
      const average = colorToRgb(derived.average || derived.accent);
      const third = colorToRgb(derived.waveText || derived.miniPlayer || derived.accent);
      setCoverColors([accent, average, third], mode);
    }
    if (!cover) return;
    try {
      const result = cover.startsWith('data:image/') ? {ok:true, dataUrl:cover} : await api.fetchImageDataUrl(cover);
      if (token !== paletteToken) return;
      if (!result?.ok) throw Error('cover unavailable');
      const clusters = await extractPalette(result.dataUrl);
      if (token !== paletteToken) return;
      setCoverColors(pickCoverColors(clusters), mode);
    } catch (_) {
      if (token !== paletteToken || hasDerived) return;
      state.coverThemeColors = null;
      for (const key of ['rgb','2-rgb','3-rgb','4-rgb','ink']) root.style.removeProperty('--cover-'+key);
      app.applyAppearance();
    }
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
      analyser.fftSize = 4096;
      analyser.minDecibels = -95;
      analyser.maxDecibels = -23;
      analyser.smoothingTimeConstant = 0.64;
      let tail = gain;
      filters.forEach((filter) => { tail.connect(filter); tail = filter; });
      tail.connect(analyser);
      analyser.connect(context.destination);
      state.audioGraph = { context, source: deckSources[0], deckSources, deckGains, gain, filters, analyser };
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

  const playlistKey = item => item.ownerUid && item.kind ? item.ownerUid + ':' + item.kind : '';
  const isOwn = item => String(state.user?.uid) === item.ownerUid;
  const playlistRef = item => isOwn(item) ? item.kind : playlistKey(item);
  const buckets = ['artists', 'albums', 'playlists'];
  let account;
  function checkAccount() {
    const uid = state.authed && state.user?.uid;
    if (account && account.uid === uid) return account;
    state.library = { tracks: [], dislikes: [], artists: [], albums: [] };
    state.playlists = [];
    state.libraryLoaded = false;
    state.librarySyncIssue = false;
    account = { uid, playlistCache:new Map(), own: [], playlists: [], pending: new Set(), ready: new Set(), requests: {}, likes: new Set() };
    return account;
  }

  function updateHearts() {
    for (const el of view.querySelectorAll('.collection-like')) {
      const { kind, id } = el.dataset;
      const liked = isCollectionLiked(kind, id);
      el.classList.toggle('is-active', liked);
      el.setAttribute('aria-pressed', String(liked));
      el.title = liked ? 'Убрать из коллекции' : 'Сохранить в коллекцию';
      el.setAttribute('aria-label', el.title);
      el.innerHTML = icon(liked ? 'heartFill' : 'heart');
    }
  }

  function mergePlaylists(ctx) {
    const list = new Map();
    for (const item of [...ctx.own, ...ctx.playlists]) list.set(playlistKey(item), item);
    state.playlists = [...list.values()];
    state.hooks.refreshShortcuts?.();
  }

  function readSaved(ctx, bucket) {
    if (ctx.requests[bucket]) return ctx.requests[bucket];
    const kind = bucket.slice(0,-1);
    ctx.requests[bucket] = (async () => {
      const result = await api.getSaved(bucket);
      if (ctx !== checkAccount()) return;
      if (!result?.ok) throw new Error(result?.error || 'Не удалось загрузить коллекцию');
      const items = result.value;
      for (const key of ctx.likes) if (key.startsWith(kind + ':')) ctx.likes.delete(key);
      for (const item of items) ctx.likes.add(collectionKey(kind, kind === 'playlist' ? playlistKey(item) : item.id));
      if (bucket === 'playlists') {
        ctx.playlists = items;
        mergePlaylists(ctx);
      } else state.library[bucket] = items;
      ctx.ready.add(bucket);
      updateHearts();
    })().finally(() => { delete ctx.requests[bucket]; });
    return ctx.requests[bucket];
  }

  function primeHearts() {
    const ctx = checkAccount();
    for (const bucket of buckets) if (!ctx.ready.has(bucket)) readSaved(ctx, bucket).catch(() => {});
  }

  async function ensureLibrary() {
    if (!state.authed || state.libraryLoaded) return;
    const ctx = checkAccount();
    if (ctx.loading) return ctx.loading;
    ctx.playlistCache.clear();
    ctx.loading = (async () => {
      const results = await Promise.allSettled([
        ...buckets.map(bucket => readSaved(ctx, bucket)),
        api.getPlaylists().then(result => {
          if (ctx !== checkAccount()) return;
          if (!result?.ok) throw new Error(result?.error || 'Не удалось загрузить плейлисты');
          ctx.own = result.value;
          mergePlaylists(ctx);
        }),
        api.getLibrary().then(result => {
          if (ctx !== checkAccount()) return;
          if (!result?.ok) throw new Error(result?.error || 'Не удалось загрузить треки');
          Object.assign(state.library, result.value);
        })
      ]);
      if (ctx !== checkAccount()) return;
      state.libraryLoaded = true;
      const failed = results.find(res => res.status === 'rejected');
      state.librarySyncIssue = Boolean(failed);
      if (failed) toast('Коллекция обновлена частично. ' + failed.reason.message, true);
    })().finally(() => { ctx.loading = null; });
    return ctx.loading;
  }

  function isCollectionLiked(kind, id) {
    return state.authed && checkAccount().likes.has(collectionKey(kind, id));
  }

  async function toggleCollectionLike(kind, id, button) {
    if (!state.authed) return toast('Войдите в Яндекс Музыку, чтобы сохранить', true);
    const ctx = checkAccount();
    const key = collectionKey(kind, id);
    const bucket = kind + 's';
    if (!id || ctx.pending.has(key)) return;
    ctx.pending.add(key);
    button.disabled = true;
    try {
      if (!ctx.ready.has(bucket) || ctx.requests[bucket]) await readSaved(ctx, bucket);
      if (ctx !== checkAccount()) return;
      const remove = ctx.likes.has(key);
      const response = await api.setCollectionLike({ kind: bucket, id, remove });
      if (ctx !== checkAccount()) return;
      if (!response?.ok) throw new Error(response?.error || 'Не удалось сохранить изменение');
      if (ctx.requests[bucket]) await ctx.requests[bucket].catch(() => {});
      if (ctx !== checkAccount()) return;
      if (remove) ctx.likes.delete(key); else ctx.likes.add(key);
      updateHearts();
      toast(remove ? 'Убрано из коллекции' : 'Сохранено · '+'Яндекс Музыка');
      if (state.view === 'library') {
        await readSaved(ctx, bucket);
        if (state.view === 'library' && ctx === checkAccount()) renderCurrentView();
      }
    } catch (error) {
      if (ctx === checkAccount()) toast(error.message, true);
    } finally {
      ctx.pending.delete(key);
      button.disabled = false;
    }
  }


  function renderLibrary() {
    if (!state.authed) return gate('Коллекция', 'note', 'Треки, альбомы и плейлисты вашего аккаунта.');
    const sections = [
      ['tracks', 'Треки', state.library.tracks.length],
      ['albums', 'Альбомы', state.library.albums.length],
      ['artists', 'Артисты', state.library.artists.length],
      ['playlists', 'Плейлисты', state.playlists.length],
      ['dislikes', 'Дизлайки', state.library.dislikes.length],
    ];
    const tabBar = '<div class="tab-bar collection-tabs" aria-label="Разделы коллекции">' + sections.map(([key, label, count]) => {
      const active = state.libraryTab === key;
      return '<button type="button" class="tab-button' + (active ? ' is-active' : '') + '" aria-pressed="' + active +
        '" data-extra-action="library-tab" data-tab="' + key + '">' + label +
        ((state.libraryLoaded || count) ? ' <span class="collection-tab-count">' + count.toLocaleString('ru-RU') + '</span>' : '') +
        '</button>';
    }).join('') + '</div>';
    let body = '';
    if (state.libraryTab === 'tracks' || state.libraryTab === 'dislikes') {
      const tracks = state.hooks.filterLibrary(state.libraryTab === 'tracks' ? state.library.tracks : state.library.dislikes);
      setCatalog(tracks, 'catalog');
      body = rows(tracks, 'catalog', true) +
        '<div class="action-row">' +
        smallButton('export-likes', 'Экспорт лайков') +
        smallButton('export-dislikes', 'Экспорт дизлайков') +
        smallButton('import-likes', 'Импорт из txt/csv') + '</div>';
    } else if (state.libraryTab === 'albums') {
      body = state.library.albums.length
        ? artistCards(state.hooks.filterLibrary(state.library.albums), 'open-album', state.library.albums.length)
        : emptyState({ icon: icon('note'), title: 'Нет альбомов', text: 'Ставьте лайки альбомам — они появятся здесь.' });
    } else if (state.libraryTab === 'artists') {
      body = state.library.artists.length
        ? artistCards(state.hooks.filterLibrary(state.library.artists), 'open-artist', state.library.artists.length)
        : emptyState({ icon: icon('note'), title: 'Нет исполнителей', text: 'Лайкайте артистов, чтобы увидеть их здесь.' });
    } else {
      const hidden = new Set(state.settings.hiddenPlaylists || []);
      const visible = state.hooks.filterLibrary(state.playlists.filter((item) => !hidden.has(playlistRef(item))));
      body = (visible.length
        ? '<div class="library-list">' + visible.map((item) =>
          '<div class="library-item">' +
          '<button type="button" class="library-cover" style="' + coverStyle(item.cover) + '" aria-label="Открыть плейлист" data-extra-action="open-playlist" data-kind="' + escapeAttr(playlistKey(item)) + '"></button>' +
          '<div class="library-copy"><button type="button" class="library-title-button" data-extra-action="open-playlist" data-kind="' +
          escapeAttr(playlistKey(item)) + '">' + escapeHtml(item.title) + '</button><small>' + state.hooks.countTracks(item.trackCount) + ' · ' +
          (!isOwn(item) ? 'сохранённый' : item.visibility === 'public' ? 'публичный' : 'приватный') + '</small></div>' +
          '<div class="library-actions">' +
          smallButton('playlist-play', icon('play'), ' data-kind="' + escapeAttr(playlistRef(item)) + '" aria-label="Слушать плейлист"') +
          state.hooks.pinButton(item) + smallButton('playlist-hide', 'Скрыть', ' data-kind="' + escapeAttr(playlistRef(item)) + '"') +
          (isOwn(item) ? smallButton('playlist-rename', 'Название', ' data-kind="' + escapeAttr(item.kind) + '"') +
          smallButton('playlist-visibility', 'Видимость', ' data-kind="' + escapeAttr(item.kind) + '" data-visibility="' + escapeAttr(item.visibility || 'private') + '"') +
          smallButton('playlist-delete', 'Удалить', ' data-kind="' + escapeAttr(item.kind) + '"') : collectionHeart('playlist', playlistKey(item))) +
          smallButton('playlist-export', 'Экспорт', ' data-kind="' + escapeAttr(playlistKey(item)) + '"') +
          '</div></div>').join('') + '</div>'
        : emptyState({ icon: icon('note'), title: 'Плейлистов пока нет', text: 'Создайте первый плейлист прямо здесь.' })) +
        '<div class="action-row">' + smallButton('playlist-create', 'Создать плейлист') +
        smallButton('import-playlist-file', 'Импорт плейлиста') + smallButton('playlist-import', 'Импорт лайков') +
        (hidden.size ? smallButton('playlist-show-hidden', 'Показать скрытые (' + hidden.size + ')') : '') + '</div>';
    }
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
            '<button type="button" class="library-menu-item" data-extra-action="library-menu-playlist" data-kind="' + escapeAttr(playlistKey(item)) + '">' +
            '<span class="library-menu-cover" style="' + coverStyle(item.cover) + '"></span><span>' + escapeHtml(item.title) + '</span>' +
            '<small>' + state.hooks.countTracks(item.trackCount) + '</small></button>').join('')
          : '<p class="panel-text">Плейлистов пока нет.</p>') +
        '</div></div></div>'
      : '';
    const syncStatus = !state.libraryLoaded ? 'Синхронизация…'
      : state.librarySyncIssue ? 'Обновлено частично' : 'Яндекс Музыка'+' · синхронизировано';
    return '<section class="collection-page" data-layout-mode="' + state.hooks.libraryLayout() + '"><header class="music-page-heading">' +
      '<div class="music-page-copy"><div class="music-label"><h1 class="page-title music-page-title">Коллекция</h1>' +
      '<p class="collection-caption" role="status">' + syncStatus + '</p></div></div>' +
      '<div class="music-page-tools">' + smallButton('library-menu', state.libraryMenuOpen ? 'Скрыть обзор' : 'Всё сохранённое',
        ' aria-expanded="' + state.libraryMenuOpen + '"') + smallButton('refresh-library', 'Обновить') + '</div></header>' +
      menu + tabBar + (state.libraryLoaded ? state.hooks.libraryTools() + body : '<p class="collection-caption">Загружаю сохранённое…</p>') + '</section>';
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
  }

  function playlistData(kind) {
    const ctx = checkAccount();
    const key = String(kind).includes(':') ? String(kind) : ctx.uid + ':' + kind;
    const cache = ctx.playlistCache;
    const entry = cache.get(key);
    if (entry && entry.until > Date.now()) return entry.request;
    if (cache.size >= 12) cache.delete(cache.keys().next().value);
    const next = {until:Infinity};
    next.request = api.getPlaylist(key).catch(()=>null).then(result=>{
      next.until = result?.ok && result.value.tracks?.length ? Date.now()+60000 : 0;
      return result;
    });
    cache.set(key,next);
    return next.request;
  }
  state.hooks.warmPlaylist = playlistData;
  async function openPlaylist(kind) {
    const ctx = checkAccount();
    const pending = {kind:String(kind)};
    ctx.opening = pending;
    state.hooks.markShortcut?.();
    const result = await playlistData(kind);
    if (ctx !== checkAccount() || ctx.opening !== pending) return;
    ctx.opening = null;
    if (!result?.ok) {
      state.hooks.markShortcut?.();
      toast(result?.error || 'Не удалось открыть плейлист', true);
      return;
    }
    state.catalogItem = result.value.playlist;
    setCatalog(result.value.tracks, 'playlist');
    state.catalogVisible = 300;
    state.view = 'playlist';
    app.setActiveNav('');
    renderCurrentView();
  }


  function renderCatalogPage(kind) {
    const item = state.catalogItem || {};
    const title = item.title || item.name || 'Каталог';
    let actions = smallButton('back-home', 'Назад');
    if (kind === 'album') actions += collectionHeart('album', item.id);
    if (kind === 'playlist') {
      if (isOwn(item)) actions += smallButton('playlist-recommend', 'Рекомендации') + smallButton('playlist-add-current', 'Добавить текущий');
      else actions += collectionHeart('playlist', playlistKey(item));
      actions += smallButton('playlist-export', 'Экспорт', ' data-kind="' + escapeAttr(playlistKey(item)) + '"');
    }
    const tracks = state.catalogTracks;
    const cover = item.cover || item.image;
    const duration = trackTotalDuration(tracks);
    const meta = [item.artist, item.year, state.hooks.countTracks(tracks.length), duration].filter(Boolean).join(' · ');
    const play = tracks.length ? '<button type="button" class="small-button primary-button" data-extra-action="catalog-play">' +
      icon('play') + '<span>Слушать</span></button>' : '';
    return '<section class="catalog-page"><header class="music-page-heading">' +
      (cover ? '<div class="catalog-cover" style="' + coverStyle(cover) + '"></div>' : '') +
      '<div class="music-page-copy"><div class="music-label"><div class="eyebrow">' + (kind === 'album' ? 'Альбом' : 'Плейлист') + '</div>' +
      '<h1 class="page-title music-page-title">' + escapeHtml(title) + '</h1>' +
      '<p class="collection-caption">' + escapeHtml(meta) + '</p></div></div></header>' +
      '<div class="music-page-tools">' + play + actions + '</div>' +
      (item.description ? '<p class="collection-caption">' + escapeHtml(item.description) + '</p>' : '') +
      rows(tracks, state.catalogListName || 'catalog', true) + '</section>';
  }

  function artistSection(title, body, wide) {
    if (!body) return '';
    return '<section class="section artist-section' + (wide ? ' is-wide' : '') + '">' +
      '<h2 class="panel-title">' + escapeHtml(title) + '</h2>' + body + '</section>';
  }

  // Лайки коллекций: исполнители, альбомы, плейлисты.
  function collectionKey(kind, id) { return String(kind || 'artist') + ':' + String(id || ''); }
  function collectionHeart(kind, id) {
    if (!id) return '';
    const liked = isCollectionLiked(kind, id);
    const label = liked ? 'Убрать из коллекции' : 'Сохранить в коллекцию';
    return '<button type="button" class="icon-button collection-like' + (liked ? ' is-active' : '') +
      '" data-extra-action="collection-like" data-kind="' + escapeAttr(kind) + '" data-id="' + escapeAttr(id) +
      '" aria-pressed="' + liked + '" aria-label="' + label + '" title="' + label + '">' + icon(liked ? 'heartFill' : 'heart') + '</button>';
  }
  function artistCards(items, action, limit = 12) {
    const kind = action === 'open-album' ? 'album' : action === 'open-playlist' ? 'playlist' : 'artist';
    return '<div class="artist-cards-grid">' + items.slice(0, limit).map((item) => {
      const id = kind === 'playlist' ? playlistKey(item) : item.id || item.artistId || '';
      const extra = action === 'open-playlist'
        ? ' data-kind="' + escapeAttr(id) + '"'
        : ' data-id="' + escapeAttr(id) + '"';
      const title = item.title || item.name || '';
      const sub = action === 'open-album'
        ? [item.artist, item.year, item.trackCount ? state.hooks.countTracks(item.trackCount) : ''].filter(Boolean).join(' · ') || 'Альбом'
        : action === 'open-playlist' ? 'Плейлист' : 'Исполнитель';
      return '<div class="artist-tile">' +
        '<button type="button" class="artist-tile-body" data-extra-action="' + escapeAttr(action) + '"' + extra + '>' +
        '<div class="artist-tile-cover" style="' + coverStyle(item.cover || item.image) + '"></div>' +
        '<span class="artist-tile-label"><span class="artist-tile-title" title="' + escapeAttr(title) + '">' + escapeHtml(title) + '</span>' +
        '<span class="artist-tile-sub" title="' + escapeAttr(sub) + '">' + escapeHtml(sub) + '</span></span></button>' +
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

    const profileStats = [
      [Number(stats.lastMonthListeners || stats.listeners), 'Слушатели за месяц'],
      [Number(stats.likesCount || stats.likes), 'Лайки'],
      [Number(stats.tracksCount || tracks.length), 'Треки'],
      [Number(stats.albumsCount || albums.length), 'Альбомы'],
    ].filter(([value]) => value > 0);
    const statsHtml = profileStats.length ? '<dl class="artist-profile-stats">' + profileStats.map(([value, label]) =>
      '<div><dt>' + label + '</dt><dd>' + value.toLocaleString('ru-RU') + '</dd></div>').join('') + '</dl>' : '';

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
      statsHtml +
      genreHtml +
      '<div class="artist-actions">' + topBtn + waveBtn + (item.id ? collectionHeart('artist', item.id) : '') + '</div>' +
      '</div></section>';

    const chartHtml = chart.length ? '<div class="chart-list">' + chart.slice(0, 15).map((track, index) =>
      '<div class="chart-row">' +
      '<span class="chart-rank">' + (index + 1) + '</span>' +
      '<button type="button" class="chart-cover" style="' + coverStyle(track.cover) + '" data-action="play" data-track-id="' + escapeAttr(track.id) + '" data-list="artist" aria-label="Играть"></button>' +
      '<div class="chart-copy"><strong>' + escapeHtml(track.title || '') + csrBadge(track) + '</strong><small>' + escapeHtml(track.artist || name) + '</small></div>' +
      '<span class="chart-duration">' + formatTime(track.duration) + '</span></div>').join('') + '</div>' : '';

    const aboutHtml = description ? '<div class="artist-about-card">' + escapeHtml(description) + '</div>' : '';
    const showAllTracks = tracks.length > top.length;

    return '<div class="artist-page">' + hero +
      artistSection('Популярные треки', top.length ? rows(top, 'artist', true) : '<p class="artist-empty">Треки не найдены.</p>', true) +
      artistSection('Альбомы и релизы', albums.length ? artistCards(albums, 'open-album') : '') +
      artistSection('Похожие исполнители', similar.length ? artistCards(similar, 'open-artist') : '') +
      artistSection('Плейлисты', playlists.length ? artistCards(playlists, 'open-playlist') : '') +
      artistSection('Чарт месяца', chartHtml) +
      artistSection('Коллаборации', collabs.length ? artistCards(collabs, 'open-artist') : '') +
      artistSection('Об исполнителе', aboutHtml) +
      (showAllTracks ? artistSection('Все треки', rows(tracks, 'artist', true), true) : '') +
      '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* Страница: Тексты и Genius                                           */
  /* ------------------------------------------------------------------ */

  function lyricsLines() {
    return (state.lyrics && state.lyrics.lines) || [];
  }

  function lyricMarkup(line) {
    const text = String(line.text || '');
    const tokens = [...text.matchAll(/<(\d{1,3}):(\d{2}(?:[.:]\d{1,3})?)>([^<]*)/g)];
    if (!tokens.length) return escapeHtml(text);
    return escapeHtml(text.slice(0,tokens[0].index)) + tokens.map(match => {
      const at = Number(match[1])*60 + Number(match[2].replace(':','.'));
      return '<span class="lyric-word" data-at="' + at + '">' + escapeHtml(match[3]) + '</span>';
    }).join('');
  }
  let lyricsRequest = 0;
  function renderLyricsTools() {
    const tools = $('#fs-lyrics-tools .fs-lyrics-options');
    if (!tools) return;
    const sources = ['auto', 'lrclib', 'yandex', 'genius'];
    const sourceButtons = sources.map((source) =>
      '<button type="button" class="tab-button' + ((state.settings.lyricsSource || 'auto') === source ? ' is-active' : '') +
      '" data-extra-action="lyrics-source" data-source="' + source + '">' +
      ({ auto: 'Авто', lrclib: 'LRCLIB', yandex: 'Яндекс', genius: 'Genius' }[source]) + '</button>').join('');
    tools.innerHTML = '<div class="tab-bar">' + sourceButtons +
        '<button class="tab-button" data-extra-action="load-lrc">Открыть LRC</button>' +
        '<button class="tab-button" data-extra-action="offset-minus" title="Показать текст позже">−0,1 с</button>' +
        '<button class="tab-button" data-extra-action="offset-reset" title="Сброс сдвига" id="offset-value">' + (state.lyricOffset || 0).toFixed(1) + ' с</button>' +
        '<button class="tab-button" data-extra-action="offset-plus" title="Показать текст раньше">+0,1 с</button></div>' +
        '<div class="action-row">' + smallButton('lyrics-reload', 'Обновить текст') +
        smallButton('genius-search-current', 'Найти на Genius') +
        (state.settings.geniusToken ? smallButton('genius-clear-cache', 'Очистить кэш Genius') : '') + '</div>' +
        (state.geniusSong ? renderGeniusSong(state.geniusSong) : '') +
        (state.geniusResults ? '<div class="section"><h3 class="panel-title">Genius: результаты</h3><div class="library-list">' +
          state.geniusResults.map((hit) => '<div class="library-item"><div class="library-copy"><strong>' + escapeHtml(hit.title) + '</strong><small>' + escapeHtml(hit.artist) + '</small></div>' +
          '<div class="library-actions">' + smallButton('genius-open-song', 'Открыть', ' data-id="' + escapeAttr(hit.id) + '"') +
          smallButton('genius-open-artist', 'Артист', ' data-id="' + escapeAttr(hit.artistId) + '"') + '</div></div>').join('') + '</div></div>' : '');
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
    if (!track || track.localPath) return;
    const requestedId = track.id;
    if (!force && (String(state.lyricsTrack) === String(requestedId) ||
        String(state.lyricsPending) === String(requestedId))) return;
    const request = ++lyricsRequest;
    state.lyricsPending = requestedId;
    state.lyricsLoading = true;
    state.lyricsError = '';
    if (state.fullscreenOpen) renderLyricsOverlay();
    let result;
    try {
      if (state.settings.lyricsSource === 'genius') {
        await geniusSearchCurrent();
        result = {ok:false, error:'Выберите песню в результатах Genius'};
      } else result = await api.getLyrics({track,source:state.settings.lyricsSource || 'auto'});
    } catch (error) { result = {ok:false,error:error.message}; }
    if (request !== lyricsRequest) return;
    state.lyricsPending = null;
    state.lyricsLoading = false;
    if (String(state.current?.id) !== String(requestedId)) return;
    if (result && result.ok) {
      state.lyrics = result.value;
      state.lyricsTrack = requestedId;
    } else {
      state.lyrics = null;
      state.lyricsTrack = requestedId;
      state.lyricsError = (result && result.error) || 'Текст недоступен';
    }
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

  let timelineCache;
  function lyricTimeline() {
    const lines=lyricsLines();
    const duration=Number(audio.duration)||state.current?.duration;
    if(timelineCache?.lines!==lines || timelineCache.duration!==duration || timelineCache.length!==lines.length){
      timelineCache={lines,duration,length:lines.length,value:buildTimeline()};
    }
    return timelineCache.value;
  }
  function buildTimeline() {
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
    if (timed.length) {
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
    if (!state.fullscreenOpen || !state.fullscreenLyrics) return;
    const lines = lyricsLines();
    if (!lines.length) return;
    const seconds = Number(positionMs) / 1000 + (state.lyricOffset || 0);
    if (!Number.isFinite(seconds)) return;
    const timeline = lyricTimeline().times;
    let active = -1;
    for (let index = 0; index < lines.length; index += 1) {
      const time = Number(timeline[index]);
      if (!Number.isFinite(time)) continue;
      if (time > seconds + 0.15) break;
      active = index;
    }
    const host = $('#fs-lyrics-lines');
    if (!host) return;
    const buttons=host.children;
    const previous=buttons[host.dataset.activeLine];
    if(previous!==buttons[active]){
      previous?.classList.remove('is-active');
      buttons[active]?.classList.add('is-active');
      host.dataset.activeLine=String(active);
    }else if(previous && !previous.classList.contains('is-active')) previous.classList.add('is-active');
    if (buttons[active]) {
      const words = [...buttons[active].querySelectorAll('.lyric-word')];
      for (const word of words) word.classList.toggle('heard', Number(word.dataset.at) <= seconds);
    }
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
    if (state.fullscreenLyrics) renderLyricsTools();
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
    if (state.fullscreenOpen) renderLyricsOverlay();
  }

  /* ------------------------------------------------------------------ */
  /* Маленький визуализатор в такт музыке                                */
  /* ------------------------------------------------------------------ */


  function spectrumBands(analyser, sampleRate, count) {
    const resolutions = sampleRate / analyser.fftSize;
    const low = 45;
    const high = Math.min(12000, sampleRate / 2);
    const bins = analyser.frequencyBinCount;
    return Array.from({ length: count }, (_, index) => {
      const start = Math.floor(low * Math.pow(high / low, index / count) / resolutions);
      const end = Math.ceil(low * Math.pow(high / low, (index + 1) / count) / resolutions);
      const from = Math.min(bins - 1, Math.max(1, start));
      return [from, Math.min(bins, Math.max(from + 1, end))];
    });
  }

  function visualizerHost() {
    return state.fullscreenOpen ? $('#fs-wave') : $('#player-spectrum');
  }

  function updateWaveBars() {
    const host = visualizerHost();
    const analyser = state.audioGraph?.analyser;
    if (!host || !analyser || audio.paused) return;

    const tracker = state.waveBars;
    if (tracker.host !== host || tracker.analyser !== analyser) {
      tracker.host = host;
      tracker.analyser = analyser;
      tracker.bars = Array.from(host.children);
      tracker.drawn = new Array(tracker.bars.length);
      tracker.levels = Array(tracker.bars.length).fill(.12);
      tracker.bands = spectrumBands(analyser, state.audioGraph.context.sampleRate, tracker.bars.length);
      tracker.spectrum = new Uint8Array(analyser.frequencyBinCount);
      tracker.waveform = new Uint8Array(analyser.fftSize);
    }

    const waveMode = state.settings.visualizerMode === 'wave';
    if (waveMode) analyser.getByteTimeDomainData(tracker.waveform);
    else analyser.getByteFrequencyData(tracker.spectrum);

    for(let index=0; index<tracker.bars.length; index++){
      let magnitude;
      if (waveMode) {
        const samples = tracker.waveform;
        const from = Math.floor(index * samples.length / tracker.bars.length);
        const to = Math.floor((index + 1) * samples.length / tracker.bars.length);
        let sum = 0;
        for (let sample = from; sample < to; sample++) sum += ((samples[sample] - 128) / 128) ** 2;
        magnitude = Math.min(1, Math.sqrt(sum / Math.max(1, to - from)) * 3);
      } else {
        const [from, to] = tracker.bands[index];
        let peak = 0;
        let sum = 0;
        for (let bin = from; bin < to; bin++) {
          const sample = tracker.spectrum[bin] / 255;
          peak = Math.max(peak, sample);
          sum += sample;
        }
        magnitude = (.62 * peak) + (.38 * sum / (to - from));
      }

      const target = .025 + .975 * Math.pow(magnitude, .82);
      const level = tracker.levels[index];
      const next = level + (target - level) * (target > level ? .65 : .29);
      tracker.levels[index] = next;
      const value=next.toFixed(3);
      if(tracker.drawn[index]!==value){
        tracker.bars[index].style.setProperty('--wave-level',value);
        tracker.drawn[index]=value;
      }
    }
  }

  function stopWaveBars() {
    const tracker = state.waveBars;
    if (tracker.frame) cancelAnimationFrame(tracker.frame);
    tracker.frame = null;
    tracker.host = null;
    tracker.lastFrame = 0;
  }

  function waveBarLoop(now) {
    const tracker = state.waveBars;
    if (!state.settings.showWave || audio.paused || document.hidden) { stopWaveBars(); return; }
    const interval = state.settings.lowSpecMode ? 42 : 28;
    if (now - tracker.lastFrame >= interval) {
      tracker.lastFrame = now;
      updateWaveBars();
    }
    tracker.frame = requestAnimationFrame(waveBarLoop);
  }

  function startWaveBars() {
    if (!state.settings.showWave || state.waveBars.frame || audio.paused || document.hidden || !applyAudioGraph()) return;
    state.waveBars.frame = requestAnimationFrame(waveBarLoop);
  }

  audio.addEventListener('play', startWaveBars);
  audio.addEventListener('playing', startWaveBars);
  audio.addEventListener('pause', stopWaveBars);
  audio.addEventListener('ended', stopWaveBars);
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
    return head('Очередь', 'Очередь', state.hooks.countTracks(queue.length) + (current ? ' · играет: ' + escapeHtml(current.artist || '') + ' — ' + escapeHtml(current.title) : ''), actions) +
      panel('Список воспроизведения',
        '<div class="queue-page">' + currentRow + '<div class="track-list">' + nextRows + '</div></div>' +
        (state.similarTracks && state.similarTracks.length ? '<div class="queue-next-label">Похожие треки</div><div class="track-list">' + state.similarTracks.map((track, index) => trackRow(track, index, 'similar')).join('') + '</div>' : ''), true);
  }

  function renderHistoryPage() {
    const history = Array.isArray(state.history) ? state.history : [];
    if (!history.length) {
      return head('История', 'История прослушивания', 'Треки, которые вы слушали совсем недавно') +
        emptyState({ icon: icon('history'), title: 'Пока пусто', text: 'Включите трек — и он появится в истории.' });
    }
    return head('История', 'История прослушивания', state.hooks.countTracks(history.length) + ' · последние прослушивания') +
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

  const statsView = {period:7, page:0, rank:'tracks'};
  const statsNumber = new Intl.NumberFormat('ru-RU');
  const shortDate = new Intl.DateTimeFormat('ru-RU',{day:'numeric', month:'short'});
  const fullDate = new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const statsGlyph = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 10v4m4-8v12m4-15v18m4-13v8m4-6v4"/></svg>';

  function listeningTime(seconds) {
    const n = Math.max(0,Math.floor(seconds));
    const hours = Math.floor(n/3600), minutes = Math.floor(n/60)%60;
    if (hours) return statsNumber.format(hours)+' ч '+String(minutes).padStart(2,'0')+' мин';
    if (minutes) return minutes+' мин';
    return n+' с';
  }
  function playsLabel(n) {
    const suffix = n%100>=11 && n%100<=14 ? 'ий' : n%10===1 ? 'ие' : n%10>=2 && n%10<=4 ? 'ия' : 'ий';
    return statsNumber.format(n)+' прослушиван'+suffix;
  }
  function profileStatsHint() {
    const day = app.readStats()[app.statsDate()];
    return day?.seconds ? 'Сегодня · '+listeningTime(day.seconds)+' · '+playsLabel(day.tracks) : 'Время, треки и исполнители';
  }
  function profileStatsLink() {
    return `<button type="button" class="profile-stats-link" data-extra-action="account-stats">
      ${statsGlyph}<span><strong>Статистика</strong><small>${profileStatsHint()}</small></span>${icon('forward')}</button>`;
  }
  function statsRange() {
    const data = app.readStats();
    const now = new Date();
    const dateAt = offset => new Date(now.getFullYear(),now.getMonth(),now.getDate()-offset,12);
    const today = app.statsDate(now);
    const keys = Object.keys(data).filter(k=>/^\d{4}-\d\d-\d\d$/.test(k) && k<=today && data[k]?.seconds>0).sort().reverse();
    const start = statsView.period ? app.statsDate(dateAt(statsView.period-1)) : '';
    const active = keys.filter(k=>k>=start);
    const days = statsView.period ? Array.from({length:statsView.period},(_,i)=>app.statsDate(dateAt(i))) : active;
    const songs = new Map(), artists = new Map();
    function add(map,key,name,artist,count) {
      if (!name || !(Number(count)>0)) return;
      const item = map.get(key) || {name,artist,count:0,id:String(key).replace(/^track:/,'')};
      item.count+=Number(count);
      map.set(key,item);
    }
    let seconds=0, plays=0;
    for (const key of active) {
      const day = data[key];
      seconds += Number(day.seconds);
      plays += Number(day.tracks) || 0;
      // Preserve older profiles, whose daily totals only stored names.
      for (const [name,n] of Object.entries(day.topTracks || {})) add(songs,name,name,'',n);
      for (const [name,n] of Object.entries(day.topArtists || {})) add(artists,name,name,'',n);
      for (const [id,song] of Object.entries(day.songs || {})) {
        add(songs,id,song.title,song.artist,song.count);
        const artist = song.artist.split(',')[0].trim();
        add(artists,artist,artist,'',song.count);
      }
    }
    const rank = [...(statsView.rank==='tracks'?songs:artists).values()].sort((a,b)=>b.count-a.count || a.name.localeCompare(b.name,'ru'));
    return {data,today,yesterday:app.statsDate(dateAt(1)),days,active,seconds,plays,rank,hasData:!!keys.length};
  }

  function statsBody() {
    const {data,today,yesterday,days,active,seconds,plays,rank,hasData} = statsRange();
    const metric = (name,value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    const totals = `<dl class="listen-summary">
      ${metric('Время прослушивания',listeningTime(seconds))}
      ${metric('Прослушивания',statsNumber.format(plays))}
      ${metric('Активные дни',active.length)}
      ${metric('В среднем за активный день',listeningTime(active.length ? seconds/active.length : 0))}
    </dl>`;
    if (!active.length) return totals + `<div class="listen-empty">${statsGlyph}
      <strong>${hasData?'За этот период прослушиваний нет':'Здесь появится твоя статистика'}</strong>
      ${hasData?'<button type="button" data-extra-action="stats-period" data-period="0">Показать всё время</button>':'<button type="button" data-extra-action="stats-home">К музыке</button>'}</div>`;
    const max = active.reduce((n,k)=>Math.max(n,data[k].seconds),1);
    const lastPage = Math.ceil(days.length/7)-1;
    const page = statsView.page = Math.min(lastPage,Math.max(0,statsView.page));
    const slice = days.slice(page*7,page*7+7);
    const week = slice.map(key=>{
      const day=data[key], date=new Date(key+'T12:00:00');
      const label=key===today?'Сегодня':key===yesterday?'Вчера':shortDate.format(date);
      const n = Number(day?.tracks)||0;
      return `<li class="listen-day${day?.seconds?'':' silent'}" title="${fullDate.format(date)} · ${playsLabel(n)}">
        <time datetime="${key}">${label}</time>
        <span class="listen-meter"><i style="width:${(day?.seconds||0)/max*100}%"></i></span>
        <strong>${day?.seconds?listeningTime(day.seconds):'—'}</strong>
        <span>${statsNumber.format(n)}</span></li>`;
    }).join('');
    const top = rank.slice(0,10).map(({id,name,artist,count},i)=>`<li title="${escapeAttr([name,artist,playsLabel(count)].filter(Boolean).join(' · '))}">
      <span class="listen-rank">${i+1}</span><div>${statsView.rank==='tracks'?csrTitle({id,title:name,artist}):'<strong>'+escapeHtml(name)+'</strong>'}${artist?' <small>'+escapeHtml(artist)+'</small>':''}</div>
      <span>${statsNumber.format(count)}</span></li>`).join('');
    const tab = (key,name)=>`<button type="button" data-extra-action="stats-rank" data-rank="${key}" aria-pressed="${statsView.rank===key}">${name}</button>`;
    return totals+`<div class="listen-grid">
      <section><header><h2>По дням</h2>${lastPage?`<div class="listen-pages">
        <button data-extra-action="stats-page" aria-label="Раньше" data-step="1" ${page===lastPage?'disabled':''}>${icon('back')}</button>
        <span>${page+1} / ${lastPage+1}</span>
        <button data-extra-action="stats-page" aria-label="Позже" data-step="-1" ${page===0?'disabled':''}>${icon('forward')}</button></div>`:''}</header>
        <div class="listen-day listen-labels"><span>Дата</span><span></span><span>Время</span><span>Запуски</span></div>
        <ol>${week}</ol></section>
      <section><header><h2>Топ-10</h2><div class="listen-tabs">${tab('tracks','Треки')}${tab('artists','Артисты')}</div></header>
        <ol class="listen-top" aria-label="По числу прослушиваний" tabindex="0">${top || '<li>Пока нет данных</li>'}</ol></section>
    </div><footer><span>Статистика на этом устройстве</span><button type="button" data-extra-action="stats-reset">Сбросить статистику</button></footer>`;
  }

  function renderStats() {
    const periods = [[7,'7 дней'],[30,'30 дней'],[0,'Всё время']];
    return `<div class="listen-page"><header><h1>Статистика</h1>
      <div class="listen-tabs" aria-label="Период">${periods.map(([n,label])=>
        `<button type="button" data-extra-action="stats-period" data-period="${n}" aria-pressed="${statsView.period===n}">${label}</button>`).join('')}
      </div></header><div class="listen-body">${statsBody()}</div></div>`;
  }

  function refreshStats(keepScroll=true) {
    const link = $('.profile-stats-link',overlay);
    if (link) link.querySelector('small').textContent = profileStatsHint();
    const body = $('.listen-body',view);
    if (!body) return;
    const scroll = $('.listen-top',body)?.scrollTop || 0;
    const focus = [...body.querySelectorAll('button,.listen-top')].indexOf(document.activeElement);
    const html = statsBody();
    if (body._content===html) return;
    body.innerHTML = html;
    body._content = html;
    const top = $('.listen-top',body);
    if (keepScroll && top) top.scrollTop=scroll;
    if (focus>=0) body.querySelectorAll('button,.listen-top')[focus]?.focus({preventScroll:true});
  }
  state.hooks.refreshStats = refreshStats;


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
    const name = authed
      ? escapeHtml(user.name) + (user.plus ? '<span class="plus-badge">PLUS</span>' : '')
      : (guest ? 'Гостевой режим' : 'Вы не вошли');
    const status = authed
      ? (user.login ? '@' + escapeHtml(user.login) + ' · ' : '') + 'Яндекс Музыка'
      : (guest ? 'Доступны поиск, радио и превью треков' : 'Войдите по коду или включите гостевой режим');
    const actions = authed
      ? '<button type="button" class="small-button danger" data-extra-action="account-logout">Выйти из аккаунта</button>'
      : '<button type="button" class="small-button" data-extra-action="account-login">Войти через Яндекс</button>' +
        '<button type="button" class="small-button" data-extra-action="account-guest">' +
        (guest ? 'Выйти из гостя' : 'Слушать как гость') + '</button>';
    const prefs=state.hooks.localProfile();
    const s=state.settings;
    const jump=(action,title,subtitle)=>`<button type="button" class="profile-jump" data-extra-action="account-${action}">
      <span><strong>${title}</strong><small>${subtitle}</small></span>${icon('forward')}</button>`;
    const count=n=>n ? statsNumber.format(n)+' '+(n%100>=11 && n%100<=14?'плейлистов':n%10===1?'плейлист':n%10>=2 && n%10<=4?'плейлиста':'плейлистов') : '';
    const linkCount=(length,fallback)=>length ? state.hooks.countTracks(length) : fallback;
    const toggle=(key,name)=>`<label class="profile-field"><span>${name}</span><input aria-label="${name}" class="switch" type="checkbox" data-setting="${key}" ${s[key]?'checked':''}></label>`;
    const field=(key,name,placeholder)=>`<label class="profile-field"><span>${name}</span><input type="text" class="text-input" data-setting="${key}" value="${escapeAttr(s[key]||'')}" placeholder="${escapeAttr(placeholder)}"></label>`;
    host.innerHTML=`<div class="modal-backdrop world-backdrop">
      <section class="modal account-modal profile-dialog world" role="dialog" aria-modal="true" aria-label="Профиль">
      ${worldBar('Профиль','close-account-modal')}
      <div class="world-scroll"><div class="profile-layout">
        <aside>
          <div class="profile-identity surface">
            <div class="account-card-modal"><div class="account-avatar"></div>
            <div><div class="account-name">${name}</div><div class="account-login">${status}</div></div></div>
            <div class="profile-photo-line"><span data-avatar-source></span>
            ${authed ? smallButton('refresh-profile','Обновить') : ''}
            ${authed && prefs.avatar?smallButton('select-avatar',prefs.photoSource==='local'?'Фото Яндекса':'Своё фото'):''}</div>
          </div>
          ${profileStatsLink()}
          <div class="surface access-panel"><h3>Яндекс Музыка</h3>
            <div class="account-modal-actions">${actions}</div>
            <details><summary>Вход по токену</summary>` +


      '<div class="account-modal-token"><input id="token-input" class="text-input" type="password" placeholder="Или вставьте OAuth-токен" autocomplete="off">' +
      '<button type="button" class="small-button" data-extra-action="account-token">Применить</button></div>' +
      '<p class="account-modal-hint">Токен хранится локально. Подтвердите вход в Яндекс в браузере.</p>' +
        `</details></div>
        </aside>
        <div class="profile-body">
          <section><h2>Моя музыка</h2><div class="profile-links">
          ${authed?jump('library','Коллекция',count(state.playlists.length)||'Альбомы, артисты и плейлисты'):''}
          ${authed||guest?jump('likes','Любимое',linkCount(state.likes.length,'Любимые треки')):''}
          ${jump('history','История',linkCount(state.history.length,'Недавно слушали'))}
          ${jump('downloads','Скачано',linkCount(state.downloads.length,'Музыка на устройстве'))}
          ${authed?jump('dislikes','Не нравится',linkCount(state.library?.dislikes?.length,'Скрытые треки')):''}
          </div></section>
          <section class="surface profile-fields"><header><h2>Слушать вместе</h2>${smallButton('profile-room','Открыть комнату')}</header>
            ${field('togetherNick','Ник в комнате',prefs.name||user?.name||'Гость')}
            ${toggle('togetherEnabled','Показывать «Вместе» в меню')}
          </section>
          <section class="surface profile-fields"><h2>Активность в Discord</h2>
            ${toggle('discordEnabled','Показывать текущий трек')}
            ${field('discordClientId','Discord Client ID','По умолчанию')}
          </section>
          <button type="button" class="profile-wizard" data-extra-action="open-onboarding">Пройти настройку заново ${icon('forward')}</button>
        </div></div></div></section></div>`;
    focusWorld();

    state.hooks.paintProfile();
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
    host.querySelectorAll('input[type="range"]').forEach(updateRangeFill);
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


  const THEME_COLOR_GROUPS = [
    ['Окно и панели', [['background','Основной фон'],['backgroundAlt','Фон второго плана'],['surface','Панели'],['surfaceAlt','Плотные панели и окна'],['border','Границы']]],
    ['Текст и акцент', [['text','Основной текст'],['textMuted','Дополнительный текст'],['accent','Акцент и кнопка воспроизведения']]],
    ['Боковое меню', [['sidebar','Боковая панель'],['sidebarButton','Кнопки меню'],['sidebarButtonHover','Наведение'],['sidebarButtonActive','Активная кнопка меню']]],
    ['Плеер и текст песни', [['player','Фон плеера'],['playerText','Текст плеера'],['lyricsBg','Фон строк на странице текста'],['lyricsText','Текст песни'],['lyricsActive','Активная строка']]],
  ];
  let themeConfigReturnFocus;

  function updateThemeConfigurator() {
    const button = $('[data-extra-action="open-theme-config"]', view);
    const automatic = coverModeValue(state.settings.coverTheme) !== 'off';
    if (button) {
      button.disabled = automatic;
      const hint = $('#theme-config-hint', view);
      if (hint) hint.textContent = automatic ? 'Выключите тему по обложке, чтобы изменить цвета.' : 'Цвет и прозрачность каждого элемента в отдельном окне.';
    }
    if (automatic && $('.theme-config', overlay)) closeThemeConfigurator();
  }

  function openThemeConfigurator(trigger) {
    if (coverModeValue(state.settings.coverTheme) !== 'off') return;
    closeSelectMenu();
    themeConfigReturnFocus = trigger;
    const rows = THEME_COLOR_GROUPS.map(([group, entries], index) =>
      '<details class="theme-config-group"' + (index === 0 ? ' open' : '') + '><summary>' + group + '</summary>' +
      entries.map(([key, label]) => {
        const parsed = rgbaToHexAlpha(key==='accent' ? getComputedStyle(document.documentElement).getPropertyValue('--accent') : state.settings.themeColors?.[key] ?? '#ffffff');
        const alpha = key !== 'accent';
        return '<div class="theme-config-row"><label for="palette-' + key + '">' + label + '</label>' +
          '<div class="theme-config-controls"><input id="palette-' + key + '" type="color" class="color-picker" data-color-key="' + key + '"' +
          ' value="' + parsed.hex + '">' +
          (alpha ? '<input type="range" class="color-alpha" min="0" max="100" value="' + parsed.alpha +
            '" data-color-alpha="' + key + '" aria-label="Непрозрачность: ' + label + '">' : '') +
          '<span class="color-hex" data-color-hex="' + key + '">' + parsed.hex.toUpperCase() + (alpha ? ' · ' + parsed.alpha + '%' : '') + '</span></div></div>';
      }).join('') + '</details>').join('');
    overlay.innerHTML = '<div class="modal-backdrop" data-extra-action="close-theme-config">' +
      '<section class="modal theme-config" role="dialog" aria-modal="true" aria-labelledby="theme-config-title">' +
      '<header class="modal-head"><div><h2 id="theme-config-title">Конфигуратор темы</h2><p class="sound-head-sub">Цвета применяются и сохраняются сразу.</p></div>' +
      '<button type="button" class="mini-button" data-extra-action="close-theme-config" aria-label="Закрыть">' + icon('close') + '</button></header>' +
      '<div class="theme-config-layout"><div class="theme-config-preview" aria-label="Предпросмотр темы">' +
      '<div class="theme-preview-sidebar"><span>Главное</span><span>Коллекция</span></div>' +
      '<div class="theme-preview-content"><strong>Любимое</strong><small>Название трека</small></div>' +
      '<div class="theme-preview-player"><span>' + icon('play') + '</span>Сейчас играет</div>' +
      '</div><div class="theme-config-options">' + rows + '</div></div></section></div>';
    const modal = $('.theme-config', overlay);
    modal.querySelector('button').focus();
    app.paintRanges(modal);
    modal.addEventListener('toggle', () => app.paintRanges(modal), true);
  }

  function closeThemeConfigurator() {
    fadeOutOverlay();
    themeConfigReturnFocus?.focus();
    themeConfigReturnFocus = null;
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

    const presetList = app.allThemePresets ? app.allThemePresets() : {};
    const presetOrder = ['mono', 'mono-light', 'liquid-glass', 'liquid-glass-light', 'glass-md3e', 'md3e-dark', 'md3e', 'dark', 'violet', 'mint', 'cream'];
    const presetKeys = Object.keys(presetList).sort((a, b) => {
      const left = presetOrder.indexOf(a);
      const right = presetOrder.indexOf(b);
      if (left !== -1 || right !== -1) return (left === -1 ? presetOrder.length : left) - (right === -1 ? presetOrder.length : right);
      return String(presetList[a].label || a).localeCompare(String(presetList[b].label || b), 'ru');
    });
    const autoColors=coverModeValue(s.coverTheme)!=='off';
    const presetOptions = (autoColors?'<option disabled selected value="">Выключено</option>':'') + presetKeys.map((id) =>
      '<option value="' + escapeAttr(id) + '"' + (!autoColors && s.themePreset === id ? ' selected' : '') + '>' +
      escapeHtml(presetList[id].label || id) + '</option>').join('');
    const layoutKeys = [['cover', 'Обложка'], ['title', 'Название'], ['artist', 'Исполнитель'], ['progress', 'Прогресс'],
      ['shuffle', 'Перемешивание'], ['repeat', 'Повтор'], ['volume', 'Громкость'],
      ['like', 'Лайк'], ['dislike','Дизлайк'], ['eq','Эквалайзер']];
    const layoutToggles = layoutKeys.map(([key, label]) => '<label class="chip-toggle" title="Показать или скрыть: ' + escapeAttr(label) + '">' +
      '<input type="checkbox" data-layout="' + key + '"' + (s.playerLayout?.[key] !== false ? ' checked' : '') + '> ' + label + '</label>').join('');

    const uiStyleCurrent = ['liquid-glass', 'md3e', 'glass-md3e'].includes(s.uiTheme) ? s.uiTheme : 'liquid-glass';
    const uiStyleCards = [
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
      '<p class="panel-text">Стиль меняет форму кнопок и панелей. Цвета настраиваются отдельно.</p>' +
      '<div class="ui-style-grid">' + uiStyleCards + '</div>' +
      select('Цветовой пресет', 'themePreset', presetOptions, 'Выбор пресета отключает тему по обложке и заменяет ручную палитру.') +
      select('Тема по обложке', 'coverTheme',
        '<option value="off"' + (coverModeValue(s.coverTheme) === 'off' ? ' selected' : '') + '>Выключено</option>' +
        '<option value="light"' + (coverModeValue(s.coverTheme) === 'light' ? ' selected' : '') + '>Светлая</option>' +
        '<option value="dark"' + (coverModeValue(s.coverTheme) === 'dark' ? ' selected' : '') + '>Тёмная</option>',
        'Светлая берёт светлые яркие цвета обложки, тёмная — тёмные яркие') +
      toggle('Анимация запуска', 'startupAnimation', 'Котик прыгает к логотипу и открывает окно волной') +
      '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Ручная палитра</div>' +
      '<div id="theme-config-hint" class="setting-hint">' + (coverModeValue(s.coverTheme) === 'off'
        ? 'Цвет и прозрачность каждого элемента в отдельном окне.' : 'Выключите тему по обложке, чтобы изменить цвета.') +
      '</div></div>' + smallButton('open-theme-config', 'Открыть конфигуратор', coverModeValue(s.coverTheme) !== 'off' ? ' disabled' : '') +
      '</div>', true, 'appearance') +

      panel('Интерфейс',
      slider('Масштаб интерфейса', 'uiScale', 80, 150, s.uiScale || 100, (s.uiScale || 100) + '%') +
      toggle('Плавные анимации', 'animations', 'Отключите для максимальной отзывчивости') +
      toggle('Звук запуска', 'startupSound', 'Мягкий звук в момент приземления котика') +
      toggle('Басовые звуки интерфейса', 'uiSounds', 'Мягкий тактильный отклик при кликах и переключениях') +
      select('Форма обложки', 'coverShape', app.coverShapeGroups.map(group =>
        '<optgroup label="' + escapeAttr(group.label) + '">' +
        group.shapes.map(([id, label]) => '<option value="' + id + '"' + ((s.coverShape || 'rounded') === id ? ' selected' : '') +
          '>' + label + '</option>').join('') + '</optgroup>').join(''),
        'Применяется к плееру и спискам') +
      select('Вращение обложек', 'coverMotion', options(['playing', 'hover', 'off'],
        { playing: 'При воспроизведении', hover: 'При наведении', off: 'Выключено' }, s.coverMotion || 'playing'),
        'В главном, нижнем и полноэкранном плеере') +
      select('Плотность списков', 'listDensity', options(['comfortable', 'compact'],
        { comfortable: 'Свободно', compact: 'Компактно' }, s.listDensity === 'compact' ? 'compact' : 'comfortable')) +
      toggle('Показывать обложки', 'showCovers', 'Скрыть для минималистичного вида'), true, 'appearance') +

      panel('Элементы плеера',
        '<p class="panel-text">Отмеченные элементы видны в плеере. Окно «Звук и эквалайзер» открывается кнопкой на плеере или кнопкой ниже.</p>' +
        toggle('Визуализатор', 'showWave', 'Движение в такт музыке на фоне плеера') +
        select('Вид визуализатора', 'visualizerMode', options(['bars','wave'],
          {bars:'Спектр частот',wave:'Звуковая волна'},s.visualizerMode || 'bars')) +
        '<div class="chip-row">' + layoutToggles + '</div>' +
        '<div class="action-row">' + smallButton('open-sound', 'Звук и эквалайзер') + smallButton('player-layout-reset', 'Сбросить раскладку') + '</div>', true, 'player') +

      (panel('Цензура и AI-музыка',
        (state.authed ? toggle('Обход цензуры', 'censorBypass', 'Подменять треки незацензуренной версией из FckCensorData') : '') +
        (state.authed ? toggle('Метка csr', 'showCensorshipMarker', 'Отмечать треки из FckCensorData. Выключается отдельно от подмены.') : '') +
        toggle('Проверять метки AI', 'checkAiBadges', 'Проверять видимые и играющие треки по ID через Slopless') +
        toggle('Скрывать AI-музыку', 'hideAiMusic', 'Скрывать треки с меткой slopless') +
        toggle('Автодизлайк AI', 'aiAutoDislike', 'Ставить дизлайк и переключать') +
        (state.authed ? '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Слова для замены</div><div class="setting-hint">Через запятую</div></div>' +
        '<input class="text-input" data-setting="censorWords" value="' + escapeAttr(Array.isArray(s.censorWords) ? s.censorWords.join(', ') : String(s.censorWords || '')) + '"></div>' +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Замены</div><div class="setting-hint">Слово = замена или id = https://… для своей аудиозамены</div></div>' +
        '<input class="text-input" data-setting="censorReplacements" value="' + escapeAttr(Object.keys(s.censorReplacements || {}).map((key) => key + '=' + s.censorReplacements[key]).join(', ')) + '"></div>' +
        '<div class="action-row">' + smallButton('apply-censor', 'Применить замены') + '</div>' : ''), false, 'library')) +

      panel('Тексты и Genius',
        select('Источник текста', 'lyricsSource', options(['auto', 'yandex', 'lrclib', 'genius'],
          { auto: 'Авто', yandex: 'Яндекс', lrclib: 'LRCLIB', genius: 'Genius' }, s.lyricsSource || 'auto')) +
        '<div class="setting-row"><div class="setting-copy"><div class="setting-name">Genius token</div><div class="setting-hint">Client access token</div></div>' +
        '<input class="text-input" type="password" data-setting="geniusToken" value="' + escapeAttr(s.geniusToken || '') + '"></div>' +
        '<div class="action-row">' + smallButton('genius-check', 'Проверить токен') + '</div>', false, 'text') +

      panel('Система',
        toggle('Автоматическая проверка обновлений', 'autoCheckUpdates', 'Раз в сутки, при запуске') +
        toggle('Режим слабого ПК', 'lowSpecMode', 'Отключает тяжёлые блюры, анимации и ставит видео-обои на паузу') +
        toggle('Сворачивать в трей', 'minimizeToTray', 'Кнопка закрытия скрывает окно'), false, 'system');
  }

  /* ------------------------------------------------------------------ */
  /* Цензура и 정책 треков                                               */
  /* ------------------------------------------------------------------ */

  const trackId = t => String(t.id).split(':')[0];
  const pendingAi = new Map(), retryAi = new Map();
  function retryLater(id,ms) {
    if (retryAi.size>=1000) retryAi.delete(retryAi.keys().next().value);
    retryAi.set(id,Date.now()+ms);
  }
  const aiEnabled=()=>(state.settings.checkAiBadges || state.settings.hideAiMusic || state.settings.aiAutoDislike);
  const isAi = track => Boolean(track.ai || state.aiCache.get(trackId(track)));
  async function checkAi(track) {
    if (!track?.id || track.localPath) return false;
    const id = trackId(track);
    if (isAi(track) || !aiEnabled() || !/^\d+$/.test(id) || state.aiCache.has(id) || retryAi.get(id)>Date.now()) return isAi(track);
    if (!pendingAi.has(id)) {
      const job = api.aiTrack(id).then(result=>{
        const info = result?.ok && result.value;
        if (!info || info.known===false) {
          retryLater(id,300000);
          return false;
        }
        const positive = info.ai === true;
        state.aiCache.set(id,positive);
        if (state.aiCache.size>4000) state.aiCache.delete(state.aiCache.keys().next().value);
        return positive;
      }).catch(()=>{retryLater(id,30000);return false;}).finally(()=>pendingAi.delete(id));
      pendingAi.set(id,job);
    }
    return pendingAi.get(id);
  }

  // Check visible rows only. A score for one song never labels the entire artist.
  const visibleRows = new Set(), rowTracks = new WeakMap();
  let activeChecks = 0;
  function paintAi(row,track) {
    const positive = isAi(track);
    row.classList.toggle('is-hidden-track',Boolean(state.settings.hideAiMusic && positive));
    if (positive) markAi(row,{ai:true});
    else row.querySelector('.ai-mark')?.remove();
  }
  function pumpAi() {
    while (activeChecks<3 && visibleRows.size && aiEnabled()) {
      const row = visibleRows.values().next().value;
      visibleRows.delete(row);
      aiObserver.unobserve(row);
      const track = rowTracks.get(row);
      if (!track || !row.isConnected) continue;
      activeChecks++;
      checkAi(track).then(()=>{
        if (row.isConnected && rowTracks.get(row)===track) paintAi(row,track);
      }).finally(()=>{activeChecks--;pumpAi();});
    }
  }
  const aiObserver = new IntersectionObserver(entries=>{
    for (const entry of entries) {
      if (entry.isIntersecting) visibleRows.add(entry.target);
      else visibleRows.delete(entry.target);
    }
    pumpAi();
  });
  function playerAi(track) {
    const title = $('#player-title');
    if (!title || !track || !isAi(track) || title.querySelector('.ai-mark')) return;
    markAi(title,{ai:true});
  }
  state.hooks.playerAi = playerAi;
  state.hooks.isAi = isAi;
  let checkingPlayback;
  async function checkPlaying(track) {
    if (checkingPlayback===track) return;
    checkingPlayback=track;
    try {
      if (!await checkAi(track) || state.current!==track || !aiEnabled()) return;
      playerAi(track);
      for (const row of view.querySelectorAll('.track-row[data-track-id], .track-card[data-track-id]')) {
        if (row.dataset.trackId.split(':')[0]===trackId(track)) paintAi(row,track);
      }
      if (!audio.paused && state.settings.aiAutoDislike && !isDisliked(track)) toggleDislike(track);
    } finally { if (checkingPlayback===track) checkingPlayback=null; }
  }


  function trackPolicy(track) {
    if (!track) return null;
    if(!state.authed || state.guest)return {title:track.title,artist:track.artist,marked:false,ai:isAi(track)};
    let title = String(track.title || '');
    let artist = String(track.artist || '');
    const replacements = state.settings.censorReplacements || {};
    const words = (Array.isArray(state.settings.censorWords) ? state.settings.censorWords : String(state.settings.censorWords || '').split(',')).map((w) => String(w).trim()).filter(Boolean);
    const id = trackId(track);
    let marked = state.censorIds.has(id) || /^https?:\/\//i.test(replacements[id] || replacements[track.id] || '');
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
    return { title, artist, marked, ai: isAi(track) };
  }

  function csrVisible(track){
    return !!(track && state.authed && !state.guest &&
      state.settings.showCensorshipMarker!==false && trackPolicy(track)?.marked);
  }
  function csrBadge(track){
    return csrVisible(track)?'<span class="censor-mark" title="В Яндекс Музыке эта версия отмечена как цензурированная"><span>csr</span></span>':'';
  }
  function csrTitle(track){
    return `<strong data-csr-id="${escapeAttr(String(track.id))}">${escapeHtml(trackPolicy(track).title)}${csrBadge(track)}</strong>`;
  }
  function paintCsr(node,track){
    if(!node)return;
    const mark=node.querySelector('.censor-mark');
    if(!csrVisible(track))mark?.remove();
    else if(!mark)node.insertAdjacentHTML('beforeend',csrBadge(track));
  }
  function syncCsr(){
    for(const node of $$('#player-title,#mobile-title,#fs-title,#side-now-title'))paintCsr(node,state.current);
    for(const node of $$('[data-csr-id]'))paintCsr(node,{id:node.dataset.csrId,title:node.firstChild?.textContent});
    for(const node of $$('.track-row[data-track-id],.track-card[data-track-id]')){
      const title=node.querySelector('.row-title,.track-card-title');
      paintCsr(title,rowTracks.get(node)||{id:node.dataset.trackId,title:title?.firstChild?.textContent});
    }
  }
  Object.assign(state.hooks,{csrTitle,csrBadge,paintCsr,syncCsr});


  function trackMarkerHost(element) {
    const copy = element.querySelector('.row-copy');
    if (!copy) return element.querySelector('.row-actions') || element;
    let flags = copy.querySelector('.row-flags');
    if (!flags) {
      flags = document.createElement('span');
      flags.className = 'row-flags';
      copy.appendChild(flags);
    }
    return flags;
  }

  function markAi(element, policy) {
    if (!policy || !policy.ai || element.querySelector('.ai-mark')) return;
    const mark = document.createElement('span');
    mark.className = 'ai-mark';
    mark.textContent = 'AI';
    mark.title = 'Возможно, AI-музыка (slopless)';
    trackMarkerHost(element).appendChild(mark);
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
    if (select.dataset.setting === 'coverShape' && option) label.prepend(coverShapeSample(option.value));
    trigger.title = option ? option.textContent : '';
  }

  function coverShapeSample(shape) {
    const sample = document.createElement('span');
    sample.className = 'cover-shape-demo shape-demo-' + shape;
    sample.setAttribute('aria-hidden', 'true');
    return sample;
  }

  function openThemedSelect(select, trigger) {
    if (openSelectTrigger === trigger) { closeSelectMenu(); return; }
    closeSelectMenu();
    const menu = document.createElement('div');
    menu.className = 'themed-select-menu';
    menu.setAttribute('role', 'listbox');
    const shapes = select.dataset.setting === 'coverShape';
    if (shapes) menu.classList.add('cover-shape-menu');
    Array.from(select.options).forEach((option) => {
      if(option.disabled)return;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'themed-select-option' + (option.selected ? ' is-selected' : '');
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', option.selected ? 'true' : 'false');
      item.textContent = option.textContent;
      if(select.dataset.setting==='themePreset'){
        const colors=app.allThemePresets()[option.value]?.colors||{};
        const sample=document.createElement('span');
        sample.className='palette-dots';
        for(const color of [colors.bg || colors.background || '#090910',colors.accent || '#def5cb',colors.text || '#ffffff']){
          const dot=document.createElement('i');dot.style.backgroundColor=color;sample.append(dot);
        }
        item.prepend(sample);
      }
      if (shapes) item.prepend(coverShapeSample(option.value));
      item.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        closeSelectMenu();
        trigger.focus();
        if (select.value === option.value && select.dataset.setting !== 'themePreset') return;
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
    if (event.key === 'Escape' && $('.theme-config', overlay)) {
      event.preventDefault();
      closeThemeConfigurator();
      return;
    }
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
    refreshTrackFlags(root);
    armLyricsAutoScroll($('#fs-lyrics-lines'));
    if (typeof app.syncCurrentRow === 'function') app.syncCurrentRow();
  }

  function refreshTrackFlags(root=view) {
    aiObserver.disconnect();
    visibleRows.clear();
    $$('.track-row[data-track-id], .track-card[data-track-id]', root).forEach((element) => {
      const id = element.dataset.trackId;
      if (!id) return;
      const list = element.querySelector('.row-play, .track-card-play')?.dataset.list;
      const track = (list ? findTrack(id, list) : null) || findTrack(id);
      if (!track) return;
      const policy = trackPolicy(track);
      if (!policy) return;
      rowTracks.set(element,track);
      paintAi(element,track);
      if ((state.settings.checkAiBadges || state.settings.hideAiMusic) && !policy.ai && !track.localPath) aiObserver.observe(element);
      const titleNode = element.querySelector('.row-title, .track-card-title, #player-title');
      const artistNode = element.querySelector('.row-artist, .track-card-artist, #player-artist');
      if (titleNode && policy.title !== track.title) titleNode.textContent = policy.title;
      if (artistNode && policy.artist !== track.artist) artistNode.textContent = policy.artist;
      paintCsr(titleNode,track);
    });
  }
  state.hooks.refreshTrackFlags = refreshTrackFlags;

  /* ------------------------------------------------------------------ */
  /* Поиск: альбомы, артисты, плейлисты                                  */
  /* ------------------------------------------------------------------ */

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
    if (action === 'open-theme-config') {
      openThemeConfigurator(element);
      return true;
    }
    if (action === 'close-theme-config') {
      closeThemeConfigurator();
      return true;
    }
    if (action === 'set-ui-theme') {
      const styleId = String((element && element.dataset ? element.dataset.uiTheme : '') || 'liquid-glass');
      const normalized = ['liquid-glass', 'md3e', 'glass-md3e'].includes(styleId) ? styleId : 'liquid-glass';
      state.settings.uiTheme = normalized;
      applyAppearance();
      scheduleSettingsSave();
      for (const card of view.querySelectorAll('[data-extra-action="set-ui-theme"]')) {
        const selected = card.dataset.uiTheme===normalized;
        card.classList.toggle('is-on',selected);
        card.setAttribute('aria-pressed',String(selected));
      }
      return true;
    }
    if (action === 'open-onboarding') {
      openOnboarding(true);
      return true;
    }
    if (action === 'onboarding-next') {
      if (onboardingStepIndex >= steps.length-1) { finishOnboarding(); return true; }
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
      const id = String((element && element.dataset ? element.dataset.onboardingTheme : '') || 'liquid-glass');
      const normalized = ['liquid-glass', 'md3e', 'glass-md3e'].includes(id) ? id : 'liquid-glass';
      state.settings.uiTheme = normalized;
      applyAppearance();
      scheduleSettingsSave();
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
      if (app.flushSettings) app.flushSettings();
      else scheduleSettingsSave();
      onboardingRender();
      return true;
    }
    if(action === 'setup-choice'){
      const {key,value}=element.dataset;
      const option=wizardOptions[key]?.find(([id])=>String(id)===value);
      if(option){state.settings[key]=option[0];applyAppearance();scheduleSettingsSave();onboardingRender();}
      return true;
    }
    if(action==='refresh-profile'){element.disabled=true; Promise.resolve(state.hooks.refreshProfile()).finally(()=>element.disabled=false);return true;}
    if(action==='select-avatar'){state.hooks.selectAvatar();return true;}
    if(action==='profile-room'){fadeOutOverlay();switchView('together');refreshTogether();return true;}
    if(action==='account-dislikes'){fadeOutOverlay();state.libraryTab='dislikes';switchView('library');return true;}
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
      toggleCollectionLike(kind, id, element);
      return true;
    }
    if (action === 'catalog-play') {
      const tracks = state.catalogTracks;
      if (tracks.length) playTrack(tracks[0], tracks, { force: true, keepOrder: true });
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
    if (['account-library', 'account-likes', 'account-downloads','account-history','account-stats'].includes(action)) {
      fadeOutOverlay();
      if(action==='account-library') state.libraryTab='tracks';
      switchView(action.slice('account-'.length));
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
          app.loadLikes();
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
      state.hooks.askName('Название пресета темы', 'Моя тема', app.saveThemePreset);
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
      if (target) target.scrollIntoView({ behavior: document.body.classList.contains('no-animations') ? 'instant' : 'smooth', block: 'start' });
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
    if (action === 'library-tab') { state.hooks.clearFilter(); state.libraryTab = element.dataset.tab; renderCurrentView(); return true; }
    if (action === 'library-menu') { state.libraryMenuOpen = !state.libraryMenuOpen; renderCurrentView(); return true; }
    if (action === 'library-menu-section') {
      state.hooks.clearFilter();
      state.libraryTab = element.dataset.tab;
      state.libraryMenuOpen = false;
      renderCurrentView();
      return true;
    }
    if (action === 'library-menu-playlist') { openPlaylist(element.dataset.kind); return true; }
    if (action === 'refresh-library') { switchView('library'); return true; }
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
      openPlaylist(element.dataset.uid + ':' + element.dataset.kind);
      return true;
    }
    if (action === 'back-home') { const back = $('#go-back'); if (back && !back.disabled) back.click(); else switchView('home'); return true; }
    if (action === 'playlist-play') {
      playlistData(element.dataset.kind).then((data) => {
        if (data && data.ok && data.value.tracks.length) playTrack(data.value.tracks[0], data.value.tracks);
      });
      return true;
    }
    if (action === 'import-playlist-file') { state.hooks.importPlaylist(); return true; }
    if (action === 'playlist-create' || action === 'playlist-rename') {
      const create = action === 'playlist-create';
      state.hooks.askName(create ? 'Создать плейлист' : 'Новое название', create ? 'Новый плейлист' : '', async title => {
        const response = create ? await api.createPlaylist({title,visibility:'private'}) : await api.updatePlaylist({kind:element.dataset.kind,title});
        if (!response?.ok) return toast(response?.error || 'Не удалось сохранить плейлист',true);
        state.libraryLoaded = false;
        await ensureLibrary();
        if (state.view === 'library') renderCurrentView();
        toast('Плейлист сохранён');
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
      state.hooks.refreshShortcuts();
      scheduleSettingsSave();
      renderCurrentView();
      return true;
    }
    if (action === 'playlist-show-hidden') { state.settings.hiddenPlaylists = []; state.hooks.refreshShortcuts(); scheduleSettingsSave(); renderCurrentView(); return true; }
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
        if (result?.ok) checkAccount().playlistCache.clear();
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
    if (action.startsWith('offset-')) {
      state.lyricOffset = action === 'offset-reset' ? 0 : Math.round(((state.lyricOffset || 0) + (action === 'offset-plus' ? .1 : -.1))*10)/10;
      $('#offset-value').textContent = state.lyricOffset.toFixed(1)+' с';
      syncLyrics(audio.currentTime*1000);
      return true;
    }
    if (action === 'load-lrc') {
      const track = state.current;
      if (!track) { toast('Сначала выберите трек'); return true; }
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.lrc,.txt';
      input.onchange = async () => {
        const file = input.files[0];
        if (!file || file.size > 1048576) return toast('Выберите файл до 1 МБ');
        const lines = state.hooks.readLrc(await file.text());
        if (track !== state.current) return;
        if (!lines.length) return toast('В файле нет строк с таймкодами');
        ++lyricsRequest;
        Object.assign(state,{lyrics:{source:'LRC',lines},lyricsPending:null,lyricsTrack:track.id,lyricsLoading:false,lyricsError:''});
        if (state.fullscreenOpen) renderLyricsOverlay();
      };
      input.click();
      return true;
    }
    if (action === 'lyrics-reload') { loadLyrics(true); return true; }
    if (action === 'lyrics-source') {
      state.settings.lyricsSource = element.dataset.source;
      state.lyrics = null;
      state.lyricsTrack = null;
      scheduleSettingsSave();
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
    if (action === 'open-url') { api.openExternal(element.dataset.url); return true; }
    if (action === 'close-overlay') { overlay.innerHTML = ''; return true; }
    if (action === 'stats-home') { switchView('home'); return true; }
    if (action === 'open-stats') { switchView('stats'); return true; }
    if (action === 'stats-period') {
      statsView.period = Number(element.dataset.period);
      statsView.page = 0;
      for (const button of view.querySelectorAll('.listen-tabs [data-period]')) {
        button.setAttribute('aria-pressed',String(Number(button.dataset.period)===statsView.period));
      }
      refreshStats(false);
      return true;
    }
    if (action === 'stats-page') {
      statsView.page += Number(element.dataset.step);
      refreshStats();
      return true;
    }
    if (action === 'stats-rank') {
      statsView.rank = element.dataset.rank;
      refreshStats(false);
      return true;
    }
    if (action === 'stats-reset') {
      if (confirm('Сбросить статистику прослушиваний на этом устройстве за всё время? История и любимые треки сохранятся.')) {
        try {
          app.resetStats();
          toast('Статистика сброшена');
        } catch { toast('Не удалось сбросить статистику',true); }
      }
      return true;
    }

    if (action === 'player-layout-reset') {
      state.settings.playerLayout = { cover: true, title: true, artist: true, progress: true, shuffle: true, repeat: true, eq: true, volume: true, like: true, dislike: true };
      scheduleSettingsSave();
      applyAppearance();
      renderCurrentView();
      return true;
    }
    if (action === 'apply-censor') {
      for (const key of ['censorWords','censorReplacements']) {
        const input = view.querySelector('[data-setting="'+key+'"]');
        input?.dispatchEvent(new Event('change', {bubbles:true}));
      }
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
    host.replaceChildren(...Array.from({ length: 96 }, () => document.createElement('i')));
  }

  function updateFullscreenProgress() {
    const bar = $('#fs-progress');
    const current = $('#fs-time-current');
    const total = $('#fs-time-total');
    const duration = Number(audio.duration) || 0;
    const seeking = Boolean(bar && state.seekingProgress && state.seekingInput === bar);
    const elapsed=formatTime(audio.currentTime*1000),end=formatTime(duration*1000);
    if(current && !seeking && current.textContent!==elapsed)current.textContent=elapsed;
    if(total && total.textContent!==end)total.textContent=end;
    if (bar && duration && !seeking) {
      bar.value = String(Math.round((audio.currentTime / duration) * 1000));
      updateRangeFill(bar);
    }
  }

  function renderFullscreen() {
    state.hooks.syncVinyl?.();
    const host = $('#fullscreen-player');
    if (!host || !state.fullscreenOpen) return;
    const track = state.current;
    const cover = $('#fs-cover');
    if (cover) {
      const url = track && cover.dataset.missingId===String(track.id) ? 'assets/logo.png' : track?.cover;
      cover.style.backgroundImage = url ? 'url(' + JSON.stringify(url) + ')' : '';
    }
    const backdrop = $('#fs-backdrop');
    if (backdrop) backdrop.style.backgroundImage = track && track.cover ? 'url("' + track.cover + '")' : 'none';
    ensureFsWave();
    const title = $('#fs-title');
    const artist = $('#fs-artist');
    if (title) title.textContent = track ? track.title : 'Ничего не играет';
    paintCsr(title,track);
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

  let renderedLyrics;
  function renderLyricsOverlay() {
    const host = $('#fs-lyrics-lines');
    const tools = $('#fs-lyrics-tools');
    if (tools && !state.fullscreenLyrics) tools.open = false;
    if (state.fullscreenLyrics) renderLyricsTools();
    if (!host) return;
    const lines = lyricsLines();
    const source = $('#fs-lyrics-source');
    if (source) {
      source.textContent = state.lyricsLoading
        ? 'Ищу текст…'
        : (state.lyrics && state.lyrics.source ? state.lyrics.source : (state.settings.lyricsSource || 'auto'));
    }
    // Preserve the actual nodes and scroll position across playback updates.
    const content = lines.length ? lines : state.lyricsError || '';
    if (renderedLyrics?.host === host && renderedLyrics.content === content) {
      syncLyrics(audio.currentTime * 1000);
      return;
    }
    renderedLyrics = {host, content};
    delete host.dataset.activeLine;
    host.innerHTML = lines.length
      ? lines.map((line, index) =>
        '<button type="button" class="fs-lyric-line" data-index="' + index + '" style="--i:' + Math.min(index, 18) + '"' +
        (line.time != null ? ' data-time="' + line.time + '"' : '') + '>' + lyricMarkup(line) + '</button>').join('')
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
    if (!should) $('#fs-lyrics-tools').open = false;
    if (should) state.fullscreenLyrics = showLyrics === undefined ? false : Boolean(showLyrics);
    else state.fullscreenLyrics = false;
    host.classList.toggle('is-open', should);
    host.classList.toggle('show-lyrics', should && state.fullscreenLyrics);
    host.setAttribute('aria-hidden', should ? 'false' : 'true');
    document.body.classList.toggle('fullscreen-player-open', should);
    if (!should) state.hooks.syncVinyl?.();

    if (should) {
      renderFullscreen();
      startWaveBars();
      renderLyricsOverlay();
      if (state.fullscreenLyrics && !state.lyrics && state.current && !state.current.localPath) loadLyrics();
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
    if (state.fullscreenLyrics && !state.lyrics && state.current && !state.current.localPath) loadLyrics();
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
    const tools = $('#fs-lyrics-tools');
    tools.addEventListener('click', event => {
      const button = event.target.closest('[data-extra-action]');
      if (!button) return;
      const action = button.dataset.extraAction;
      if (action === 'genius-open-artist') closeFullscreen();
      handleAction(action, button);
      if (['genius-open-song','load-lrc','lyrics-reload'].includes(action)) tools.open = false;
    });
    document.addEventListener('pointerdown', event => {
      if (tools.open && !tools.contains(event.target)) tools.open = false;
    });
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
    if(closeFs){
      const toolbar=document.createElement('div');
      toolbar.className='fs-toolbar';
      closeFs.before(toolbar);
      toolbar.append(closeFs);
      closeFs.addEventListener('click',closeFullscreen);
    }
    if (host) host.addEventListener('click', (event) => {
      if (event.target === host) closeFullscreen();
    });
    const lyricsHost = $('#fs-lyrics-lines');
    if (lyricsHost) lyricsHost.addEventListener('click', (event) => {
      const button = event.target.closest('.fs-lyric-line[data-time]');
      if (button) audio.currentTime = Math.max(0,Number(button.dataset.time) - (state.lyricOffset || 0));
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.fullscreenOpen) {
        if (tools.open) tools.open = false;
        else closeFullscreen();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Первый запуск: окно настройки (онбординг)                         */
  /* ------------------------------------------------------------------ */

  let onboardingStepIndex = 0;

  const steps=['Знакомство','Оформление','Плеер','Звук','Запуск','Вход'];
  function worldBar(label,close) {
    return `<header class="world-bar"><img src="assets/logo.png" alt=""><b>meoWWave</b><span>${label}</span>
      <button type="button" data-extra-action="${close}" title="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header>`;
  }
  function focusWorld(previous) {
    const world=overlay.querySelector('.world');
    const buttons=[...world.querySelectorAll('button')];
    const matching=previous && buttons.find(b=>JSON.stringify({...b.dataset})===previous);
    (matching || world.querySelector('[data-extra-action="onboarding-next"],[data-extra-action="onboarding-login"],[data-extra-action="onboarding-finish"]') || world.querySelector('.edit-local-profile,.profile-stats-link') || world.querySelector('.world-bar>button')).focus({preventScroll:true});
  }
  overlay.addEventListener('keydown',e=>{
    const world=e.target.closest('.world');
    if (!world || document.querySelector('dialog[open]')) return;
    if (e.key==='Escape') {
      e.preventDefault();e.stopPropagation();
      world.querySelector('.world-bar>button').click();
    }
    if(e.key==='Tab'){
      const items=[...world.querySelectorAll('button:not(:disabled),input,summary')].filter(n=>n.getClientRects().length);
      if(e.shiftKey && e.target===items[0]){e.preventDefault();items.at(-1)?.focus();}
      if(!e.shiftKey && e.target===items.at(-1)){e.preventDefault();items[0]?.focus();}
    }
  });
  const wizardOptions={
    coverShape:app.coverShapeGroups.flatMap(g=>g.shapes),
    coverMotion:[['playing','При воспроизведении'],['hover','При наведении'],['off','Без вращения']],
    listDensity:[['comfortable','Свободно'],['compact','Компактно']],
    fullscreenStyle:[['cover','Обложка'],['vinyl','Винил'],['dj','DJ-винил'],['cassette','Кассета'],['reel','Катушки'],['cd','CD']],
    quality:[['nq','Обычное'],['hq','Высокое'],['lossless','Максимальное']],
    crossfade:[[0,'Без перехода'],[3,'3 с'],[6,'6 с'],[9,'9 с'],[12,'12 с']],
    visualizerMode:[['bars','Спектр'],['wave','Волна']]
  };
  let demoScene, demoAudio;
  function releaseDemo(){
    demoScene?.destroy();
    demoScene=null;
    demoAudio?.close().catch(()=>{});
    demoAudio=null;
  }
  function previewSetup(){
    const node=overlay.querySelector('.setup-preview');
    releaseDemo();
    if(!node)return;
    const s=state.settings,n=onboardingStepIndex;
    const cover='<div class="sample-art cover-shape-demo"><img src="assets/logo.png" alt=""></div>';
    const track=(title,artist,time)=>`<div class="sample-row">${s.showCovers?cover:''}<span><b>${title}</b><small>${artist}</small></span><small>${time}</small></div>`;
    if(n===1){
      node.dataset.tone=coverModeValue(s.coverTheme);
      node.classList.toggle('tight',s.listDensity==='compact');
      node.innerHTML=track('Полночь','Моя волна','3:42')+track('Тёплый свет','Любимое','2:57');
    }
    if(n===2){
      const mode=s.fullscreenStyle||'cover';
      const label=wizardOptions.fullscreenStyle.find(([id])=>id===mode)?.[1]||'Обложка';
      const waves=s.showWave?`<div class="sample-wave">${Array.from({length:27},(_,i)=>`<i style="height:${Math.round(15+80*Math.abs(Math.sin(i*(s.visualizerMode==='wave'?.2:1.75))))}%;animation-delay:-${i*61}ms"></i>`).join('')}</div>`:'';
      node.innerHTML=`<div class="sample-player" data-spin="${escapeAttr(s.coverMotion)}">${cover}<div><b>${label}</b><small>${wizardOptions.coverShape.find(([id])=>id===s.coverShape)?.[1]||'Обложка'}</small>${waves}</div></div>`;
      if(mode!=='cover'){
        const stage=document.createElement('div');stage.className='demo-stage';node.prepend(stage);
        const fallback=()=>{if(stage.isConnected)stage.textContent='Для 3D нужен WebGL';};
        import('./assets/vinyl/scene.mjs').then(mod=>{
          if(!stage.isConnected)return;
          demoScene=mod.createPlayer(stage,{state:{settings:s,current:{id:'example',duration:180000}},audio:app.audio,audioEls:[],api:app.api},fallback,mode);
          demoScene.sync(true);
        }).catch(fallback);
      }
    }
    if(n===3){
      const seconds=Number(s.crossfade)||0;
      const text={lossless:'Без потерь · больше трафика',hq:'Высокое · баланс качества и трафика',nq:'Обычное · экономия трафика'};
      node.innerHTML=`<b>${text[s.quality]||'Качество звука'}</b><div class="sample-fade" style="--overlap:${Math.min(36,seconds*3)}%"><span>Трек 1</span><span>Трек 2</span></div>
        <small>${seconds?'Второй трек начнётся за '+seconds+' с до конца первого.':'Следующий трек начнётся после первого.'}</small>
        <button type="button" class="small-button" data-tone-demo>Послушать переход</button>`;
      const play=node.querySelector('[data-tone-demo]');
      play.onclick=()=>{
        if(demoAudio){previewSetup();return;}
        const ctx=demoAudio=new AudioContext(),start=ctx.currentTime+.05;
        const overlap=seconds/4,span=1.3+overlap;
        play.textContent='Остановить пример'+(seconds?' · ускорено в 4 раза':'');
        for(const second of [false,true]){
          const osc=ctx.createOscillator(),gain=ctx.createGain(),t=start+(second?1.3:0);
          osc.frequency.value=second?329.63:261.63;
          gain.gain.setValueAtTime(0,t);
          gain.gain.linearRampToValueAtTime(.055,t+(second&&overlap?overlap:.09));
          gain.gain.setValueAtTime(.055,t+span-(!second&&overlap?overlap:.12));
          gain.gain.linearRampToValueAtTime(0,t+span);
          osc.connect(gain);gain.connect(ctx.destination);
          if(second)osc.onended=()=>{if(ctx===demoAudio)previewSetup()};
          osc.start(t);osc.stop(t+span);
        }
      };
    }
    if(n===4){
      const labels=['Заставка','Продолжить трек','Закрыть окно'];
      const notes=[s.startupAnimation?'Прыжок котика':'Без заставки',s.autostart?'С последней позиции':'Оставить на паузе',s.minimizeToTray?'Свернуть в трей':'Завершить работу'];
      node.innerHTML=labels.map((v,i)=>`<div class="sample-row"><small>${v}</small><b>${notes[i]}</b></div>`).join('')+`<small>${s.lowSpecMode?'Экономный режим · эффекты отключены':s.animations?'Плавные переходы':'Мгновенные переходы'} · ${s.autoCheckUpdates?'Автопроверка обновлений':'Ручные обновления'}</small>`;
    }
  }
  overlay.addEventListener('change',e=>{
    if(e.target.matches('.wizard [data-setting]'))previewSetup();
  });
  new MutationObserver(()=>{if(!overlay.querySelector('.setup-preview'))releaseDemo()}).observe(overlay,{childList:true});


  function onboardingRender() {
    const s=state.settings, n=onboardingStepIndex;
    const previous=overlay.querySelector('.wizard button:focus');
    const focus=previous && JSON.stringify({...previous.dataset});
    const old=overlay.querySelector('.wizard');
    const same=Number(old?.dataset.step)===n;
    const scroll=same?old.querySelector('.world-scroll').scrollTop:0;
    const choice=(title,rows,current,attrs)=>`<div class="setup-group"><strong>${title}</strong><div class="setup-options">${rows.map(([id,text])=>`<button type="button" ${attrs(id)} aria-pressed="${id===current}">${text}</button>`).join('')}</div></div>`;
    const options=(key,title)=>choice(title,wizardOptions[key],s[key]??wizardOptions[key][0][0],id=>`data-extra-action="setup-choice" data-key="${key}" data-value="${id}"`);
    const toggle=(key,text)=>`<label class="profile-field"><span>${text}</span><input type="checkbox" class="switch" aria-label="${text}" data-setting="${key}" ${s[key]?'checked':''}></label>`;
    const cover=coverModeValue(s.coverTheme);
    let title,content;
    if(n===0){
      title='Добро пожаловать в meoWWave';
      content=`<p>Выбери оформление, настрой плеер и звук, затем войди в Яндекс Музыку или продолжи как гость. Любой параметр можно изменить позже.</p>
        <div class="welcome-art"><img src="assets/logo.png" alt=""><div><strong>Твоя музыка</strong><small>Любимые треки, плейлисты и Моя волна</small></div></div>`;
    }else if(n===1){
      title='Как будет выглядеть приложение?';
      content=choice('Стиль интерфейса',[['liquid-glass','Liquid Glass'],['md3e','Material 3'],['glass-md3e','Glass + MD3E']],s.uiTheme,id=>`data-extra-action="onboarding-theme" data-onboarding-theme="${id}"`)
        +choice('Палитра',[['dark','Тёмная'],['light','Светлая']],['mono-light','liquid-glass-light','md3e','cream'].includes(s.themePreset)?'light':'dark',id=>`data-extra-action="onboarding-tone" data-tone="${id}"`)
        +choice('Цвета по обложке трека',[['off','Выключены'],['dark','Тёмные'],['light','Светлые']],cover,id=>`data-extra-action="onboarding-cover" data-cover-mode="${id}"`)
        + options('listDensity','Плотность списков')+toggle('showCovers','Обложки в списках');
    }else if(n===2){
      title='Выбери вид плеера';
      content=options('fullscreenStyle','Полноэкранный режим')+options('coverShape','Форма обложки')
        +options('coverMotion','Вращение обложки')+toggle('showWave','Визуализатор в плеере')+options('visualizerMode','Вид визуализатора');
    }else if(n===3){
      title='Настрой звучание';
      content=options('quality','Качество воспроизведения и загрузок')+options('crossfade','Плавный переход между треками')
        +toggle('uiSounds','Звуки интерфейса')+toggle('startupSound','Звук при запуске')
        +toggle('preferLocalFiles','Предпочитать локальные файлы');
    }else if(n===4){
      title='Запуск и работа в фоне';
      content=toggle('startupAnimation','Заставка с котиком')+toggle('animations','Плавные анимации')
        +toggle('autostart','Возобновлять музыку при запуске')+toggle('minimizeToTray','Сворачивать в трей при закрытии')
        +toggle('lowSpecMode','Уменьшить нагрузку на компьютер')+toggle('autoCheckUpdates','Проверять обновления при запуске');
    }else{
      title=state.authed?'Всё готово':'Подключи музыку';
      content=state.authed?`<p>Яндекс Музыка · Твой профиль — ${escapeHtml(state.user?.name||'Слушатель')}.</p>`:
        `<p>Войди по коду, чтобы открыть свою коллекцию и Мою волну. В гостевом режиме доступны поиск и короткие фрагменты песен.</p>
        <div class="setup-options">${smallButton('onboarding-login','Войти через Яндекс')}${state.guest?'':smallButton('onboarding-guest','Слушать как гость')}</div>`;
    }
    const last=n===steps.length-1;
    overlay.innerHTML=`<div class="modal-backdrop world-backdrop"><section class="modal world wizard" role="dialog" aria-modal="true" aria-label="Настройка meoWWave" data-step="${n}">
      ${worldBar('Первоначальная настройка','onboarding-close')}
      <div class="world-scroll"><div class="setup-layout">
      <aside><ol aria-label="Этапы настройки">${steps.map((label,i)=>`<li ${i===n?'aria-current="step"':''} class="${i<n?'passed':''}"><b>${i<n?'✓':i+1}</b><span>${label}</span></li>`).join('')}</ol>${n>0 && n<5?'<div class="setup-preview" aria-label="Пример"></div>':''}</aside>
      <div class="setup-content">
        <small>Шаг ${n+1} из ${steps.length}</small><h1>${title}</h1>
        ${content}
        <footer>${smallButton(n?'onboarding-prev':'onboarding-skip',n?'Назад':'Пропустить')}
        ${smallButton(last?'onboarding-finish':'onboarding-next',last?(!state.authed&&!state.guest?'Войти позже':'Готово'):n?'Далее':'Начать настройку')}</footer>
      </div></div></div></section></div>`;
    const world=overlay.querySelector('.wizard');
    if(old)world.parentElement.classList.add('setup-next');
    previewSetup();
    if(same)world.classList.add('same-step');
    world.querySelector('.world-scroll').scrollTop=scroll;
    focusWorld(same && focus);
  }



  function openOnboarding(force) {
    if (!force && state.settings.onboardingDone) return;
    if(!overlay || (!force && overlay.children.length))return;
    onboardingStepIndex = 0;
    onboardingRender();
  }

  function finishOnboarding() {
    state.settings.onboardingDone = true;
    app.flushSettings();
    if(state.view==='settings')app.renderSettings();
    fadeOutOverlay();
  }

  /* ------------------------------------------------------------------ */
  /* Хуки и события                                                      */
  /* ------------------------------------------------------------------ */

  Object.assign(state.hooks, { artistCards, openAlbum, openArtist, openPlaylist, checkAccount, playlistKey, playlistRef, mergePlaylists, trackPolicy });
  state.hooks.renderView = (name) => {
    if (name === 'queue' || name === 'history') {
      view.innerHTML = name === 'queue' ? renderQueuePage() : renderHistoryPage();
      return true;
    }
    if (name === 'mix') { state.hooks.showMix(); return true; }
    if (['artist','album','playlist','search'].includes(name) && state.authed) primeHearts();
    if (name === 'search') {
      renderSearch();
      return true;
    }
    if (['library', 'together', 'stats', 'artist', 'album', 'playlist'].includes(name)) {
      if (name === 'library') {
        checkAccount();
        view.innerHTML = renderLibrary();
        state.hooks.compactPlaylistActions();
        if (state.authed && !state.libraryLoaded) ensureLibrary().then(() => { if (state.view === 'library' && state.libraryLoaded) renderCurrentView(); });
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
  state.hooks.updateThemeConfigurator = updateThemeConfigurator;
  state.hooks.syncThemedSelect = syncThemedSelect;
  state.hooks.settingsExtra = settingsExtra;
  state.hooks.openSoundModal = openSoundModal;
  state.hooks.closeSoundModal = closeSoundModal;
  state.hooks.openAccountModal = openAccountModal;
  state.hooks.openOnboarding=openOnboarding;
  state.hooks.afterBoot = function () {
    if (coverModeValue(state.settings.coverTheme) !== 'off' && state.current) {
      applyCoverPalette(state.current);
    }
  };
  state.hooks.syncEqPresetUI = updateSoundModalState;
  state.hooks.action = handleAction;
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
    ++paletteToken;
    lastPaletteCover = '';
    applyCoverPalette(state.current);
  };

  let lastPlaybackId;
  state.hooks.trackChange = (track, playing) => {
    const playbackId = String(track?.id ?? '');
    const changed = playbackId !== lastPlaybackId;
    lastPlaybackId = playbackId;
    applyCoverPalette(track);
    if (state.offsetTrack !== track?.id) { state.offsetTrack = track?.id; state.lyricOffset = 0; }
    if (String(state.lyricsTrack || '') !== String(track && track.id || '')) {
      state.lyrics = null;
      state.lyricsTrack = null;
      state.lyricsError = '';
      state.geniusResults = null;
      state.geniusSong = null;
    }
    if (state.fullscreenOpen) {
      renderFullscreen();
      if (changed) {
        renderLyricsOverlay();
        animateFullscreenSwitch();
      }
      if (state.fullscreenLyrics) loadLyrics();
    }
    if (['queue','history'].includes(state.view)) renderCurrentView();
    broadcastTogether({
      t: 'state',
      track: track ? { id: track.id, title: track.title, artist: track.artist, cover: track.cover, duration: track.duration } : null,
      queueIds: state.queue.map((item) => item.id),
      position: audio.currentTime * 1000,
      playing,
    });
    if (playing && track && aiEnabled()) checkPlaying(track).catch(()=>{});
  };

  state.hooks.timeupdate = (position) => {
    syncLyrics(position);
    if (state.fullscreenOpen) updateFullscreenProgress();
    const now = Date.now();
    if (now - state.lastTogetherSync > 2500) {
      state.lastTogetherSync = now;
      broadcastTogether({ t: 'position', position, playing: !audio.paused });
    }
  };

  state.hooks.appearance = () => {
    if (!paletteAppearanceGuard && coverModeValue(state.settings.coverTheme)!=='off' && state.current) applyCoverPalette(state.current);
    applyTranslations(document);
    syncEqVisibility();
    $('.nav-item[data-view="together"]').hidden=state.settings.togetherEnabled===false;
    document.body.classList.toggle('show-spectrum',!!state.settings.showWave);
    document.body.dataset.spectrumMode=state.settings.visualizerMode || 'bars';
    if (state.settings.showWave) startWaveBars();
    else if (state.waveBars.frame) stopWaveBars();
  };

  view.addEventListener('click', (event) => {
    const target = event.target.closest('[data-extra-action]');
    if (!target) return;
    event.preventDefault();
    handleAction(target.dataset.extraAction, target);
  });

  overlay.addEventListener('click', (event) => {
    const target = event.target.closest('[data-extra-action]');
    if (!target) return;
    if (target.dataset.extraAction === 'onboarding-close') {
      if (target.classList.contains('modal-backdrop') && event.target !== target) return;
      finishOnboarding();
      return;
    }
    if (target.dataset.extraAction === 'close-theme-config') {
      if (target.classList.contains('modal-backdrop') && event.target !== target) return;
      closeThemeConfigurator();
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


