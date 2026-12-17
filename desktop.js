'use strict';

(() => {
  const app = window.__volnaApp;
  const {state, hooks, api, $, $$, icon, escapeHtml: esc, escapeAttr: attr, coverStyle, toast,
    switchView, trackRow, playTrack, formatTime, renderCurrentView} = app;
  const view = $('#view');
  const shell = $('.app-shell');
  const search = $('#search-input');
  const goBack = $('#go-back');
  const goForward = $('#go-forward');

  for (const nav of $$('.nav-item')) {
    nav.title = nav.textContent.trim();
    nav.setAttribute('aria-label', nav.title);
  }
  $('.nav').append($('.nav-item[data-view="likes"]'));
  $('#prev-button').before($('#dislike-button'));
  $('#next-button').after($('.action-like'));
  $('#fs-prev').before($('#fs-dislike'));
  $('#fs-next').after($('#fs-like'));
  $('#player-cover').onkeydown=event=>{
    if (event.key==='Enter'||event.key===' ') {
      event.preventDefault();
      event.currentTarget.click();
    }
  };
  const backdropBars = $('.wave-bars');
  backdropBars.id='player-spectrum';
  backdropBars.replaceChildren(...Array.from({length:96},()=>document.createElement('i')));
  $('#player').prepend(backdropBars);
  $('.side-card').insertAdjacentHTML('beforeend',icon('history'));
  for (const button of $$('button[title]')) {
    if (!button.textContent.trim() && !button.hasAttribute('aria-label')) button.setAttribute('aria-label', button.title);
  }
  $('#desk-queue').onclick = showQueue;
  $('.side-card').title = 'История прослушивания';
  $('.side-card').onclick = () => switchView('history');
  const railToggle=$('#rail-toggle');
  const railKey='meoWWave:expandedSidebar';
  function showSidebarLabels(expanded){
    shell.classList.toggle('rail-open',expanded);
    railToggle.setAttribute('aria-expanded',String(expanded));
    railToggle.title=expanded?'Свернуть боковую панель':'Развернуть боковую панель';
    railToggle.setAttribute('aria-label',railToggle.title);
  }
  let expandedOnStart=false;
  try { expandedOnStart=localStorage.getItem(railKey)==='1'; }catch{}
  showSidebarLabels(expandedOnStart);
  railToggle.onclick=()=>{
    const expanded=!shell.classList.contains('rail-open');
    showSidebarLabels(expanded);
    try { localStorage.setItem(railKey,expanded?'1':'0'); }catch{}
  };
  $('.side-card').insertAdjacentHTML('beforeend','<span class="rail-history">История</span>');
  $('.side-logo').onclick = () => switchView('home');
  $('.side-card').setAttribute('role','button');
  $('.side-card').tabIndex = 0;
  $('.side-card').onkeydown = e => { if (e.key === 'Enter') switchView('history'); };

  // Store references to the selected catalog entry, not snapshots of the playing queue.
  let routes = [], cursor = -1;
  const routeKeys = ['catalogItem','catalogTracks','artistPage','catalogListName'];
  function route() {
    const name = state.view;
    const data = {};
    if (['album','playlist','artist'].includes(name)) for (const key of routeKeys) data[key] = state[key];
    if (name === 'mix') data.openMix = state.openMix;
    return {name, data, identity: data.catalogItem || data.openMix, scroll: 0};
  }
  function displayRoute() {
    if (account) account.opening = null;
    markShortcut();
    shell.dataset.page = state.view;
    document.body.classList.toggle('is-home-view', state.view === 'home');
    view.classList.remove('is-scroll-locked');
    goBack.disabled = cursor < 1;
    goForward.disabled = cursor >= routes.length - 1;

    if (state.view === 'search' && document.activeElement !== search) search.focus();
  }
  function desktopRoute() {
    const last = routes[cursor], next = route();
    if (!last || next.name !== last.name || next.identity !== last.identity) {
      if (last) last.scroll = view.scrollTop;
      routes.splice(cursor + 1, Infinity, next);
      if (routes.length > 40) routes.shift();
      cursor = routes.length - 1;
      view.scrollTop = 0;
    }
    displayRoute();
  }
  function travel(delta) {
    const next = routes[cursor + delta];
    if (!next) return;
    routes[cursor].scroll = view.scrollTop;
    cursor += delta;
    Object.assign(state, next.data, {view: next.name});
    app.setActiveNav(next.name);
    renderCurrentView();
    view.scrollTop = next.scroll;
  }
  goBack.onclick = () => travel(-1);
  goForward.onclick = () => travel(1);
  window.addEventListener('mouseup', e => {
    if ((e.button === 3 || e.button === 4) && !state.fullscreenOpen && !$('#overlay-host').children.length) travel(e.button === 3 ? -1 : 1);
  });
  function openMusicLink(text) {
    let url;
    try { url = new URL(text.trim()); } catch { return false; }
    if (!/^music\.yandex\.(ru|com|kz|by|uz)$/.test(url.hostname)) return false;
    const path = url.pathname.replace(/\/$/, '');
    const album = path.match(/^\/album\/(\d+)(?:\/track\/(\d+))?$/);
    const artist = path.match(/^\/artist\/(\d+)$/);
    const playlist = path.match(/^\/users\/(\d+)\/playlists\/(\d+)$/);
    if (artist) hooks.openArtist(artist[1]);
    else if (playlist) hooks.openPlaylist(playlist[1] + ':' + playlist[2]);
    else if (album) hooks.openAlbum(album[1]).then(() => {
      if (state.view !== 'album' || !album[2]) return;
      const row = view.querySelector(`.track-row[data-track-id="${album[2]}"]`);
      row?.scrollIntoView({block:'center'});
      row?.querySelector('.row-play')?.focus({preventScroll:true});
    });
    else toast('Вставьте ссылку на альбом, артиста или плейлист с числовым ID');
    return true;
  }

  let account;
  function desktopAccount() {
    shell.classList.toggle('signed-in', state.authed);
    $('#profile-card').title = state.user?.name || 'Профиль';
    const ctx = hooks.checkAccount();
    if (ctx === account) return;
    account = ctx;
    resetDesktop();
    routes = []; cursor = -1;
    mixes = [];
    checkCycle();
    state.openMix = null;
    refreshShortcuts();
    if (!state.authed) return;
    Promise.allSettled([api.getPlaylists(), api.getSaved('playlists')]).then(([own,saved]) => {
      if (ctx !== account || state.libraryLoaded || ctx.loading) return;
      if (own.value?.ok) ctx.own = own.value.value;
      if (saved.value?.ok && !ctx.ready.has('playlists')) ctx.playlists = saved.value.value;
      hooks.mergePlaylists(ctx);
    });
  }
  function markShortcut() {
    const pending = account?.opening?.kind;
    const selected = pending || (state.view==='playlist' && state.catalogItem ? hooks.playlistKey(state.catalogItem) : '');
    for (const btn of $$('#shortcuts button')) {
      const match = btn.dataset.shortcut === selected;
      if (match) btn.setAttribute('aria-current','page');
      else btn.removeAttribute('aria-current');
      if (match && pending) btn.setAttribute('aria-busy','true');
      else btn.removeAttribute('aria-busy');
    }
  }
  hooks.markShortcut = markShortcut;
  let warmTimer, lastShortcuts;
  $('#shortcuts').addEventListener('pointerover',e=>{
    const button=e.target.closest('[data-shortcut]');
    clearTimeout(warmTimer);
    if (button) warmTimer=setTimeout(()=>{
      if (button.matches(':hover')) hooks.warmPlaylist(button.dataset.shortcut);
    },180);
  });
  $('#shortcuts').addEventListener('pointerleave',()=>clearTimeout(warmTimer));
  function refreshShortcuts() {
    const hidden = new Set(state.settings.hiddenPlaylists || []);
    const rank = item => { const i = pins.indexOf(hooks.playlistKey(item)); return i<0 ? Infinity : i; };
    const markup = state.playlists.slice().sort((a,b)=>rank(a)-rank(b)).filter(p => hooks.playlistKey(p) && !hidden.has(hooks.playlistRef(p))).slice(0, 30).map(p =>
      `<button title="${attr(p.title)}" aria-label="${attr(p.title)}" class="${Number.isFinite(rank(p))?'pinned':''}" data-shortcut="${attr(hooks.playlistKey(p))}"><span class="shortcut-cover" style="${coverStyle(p.cover)}">${p.cover ? '' : icon('note')}</span><span class="rail-playlist">${esc(p.title || 'Плейлист')}</span></button>`).join('');
    if (lastShortcuts!==markup) {
      lastShortcuts=markup;
      $('#shortcuts').innerHTML = markup;
    }
    markShortcut();
  }
  $('#shortcuts').onclick = e => {
    const btn = e.target.closest('[data-shortcut]');
    if (btn) hooks.openPlaylist(btn.dataset.shortcut);
  };

  // Daily ordering is deterministic for a given date, account and track set.
  function hash(text) {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  }
  let mixes = [];
  // Prefer mood cues in the track metadata, then use style and artist.
  const moods = [
    ['Тихий час', /lo[\s-]?fi|ambient|chill|relax|sleep|спокой|медитац|колыбельн|акустик|acoustic|piano|classical|instrumental/],
    ['Меланхолия', /sad|heartbreak|lonely|груст|разлук|тоск[аи]|сл[её]зы|одинок|печал|emo\b|slowed/],
    ['На танцпол', /dance|disco|house|techno|trance|edm|club|party|танц|вечерин|drum.?and.?bass|electronic/],
    ['На максимуме', /metal|hardcore|punk|rock|phonk|drift|workout|драйв|рок\b|спорт|speed up|sped up/],
    ['После полуночи', /night|ноч[ьи]|midnight|jazz|blues|soul|r.?n.?b|r&b|downtempo|dark/],
    ['Влюблённость', /love|romantic|любов|люблю|влюбл|поцелу/],
    ['В ритме улиц', /^(?:rus)?rap$|\brap\b|hip.?hop|drill|trap|рэп|хип.?хоп/],
    ['Лёгкое утро', /morning|утро|солнц|лето|summer|happy|indie|pop|reggae|folk|latin/]
  ];
  function moodOf(track) {
    for (const cue of [track.mood, track.title, track.genre]) {
      if (!cue) continue;
      const match = moods.find(([,pattern]) => pattern.test(genreKey(cue)));
      if (match) return match[0];
    }
    return genreKey(track.genre) || '';
  }
  let discovery;
  // At most six similarity lookups per 12-hour cycle, independent of the radio queue.
  async function enrichMixes(ctx, anchors) {
    while (anchors.length && discovery === ctx) {
      const [mood, track] = anchors.shift();
      try {
        const response = await api.getSimilarTracks(identity(track));
        if (discovery !== ctx) return;
        if (response?.ok && Array.isArray(response.value)) {
          for (const t of response.value.slice(0,40)) {
            if (t?.id) ctx.related.set(identity(t), {track:t,mood});
          }
        }
      } catch { /* The locally available recommendations still work. */ }
    }
    if (discovery === ctx && --ctx.pending === 0) refreshMixes();
  }

  const mixPeriod=12*60*60*1000;
  let mixTimer, mixCycle, vibeRequest=0;
  function cycle(){
    const now=Date.now();
    let start=Number(read('mixStart',0));
    if(!Number.isFinite(start)||start<=0||start>now){start=now;save('mixStart',now)}
    const slot=Math.floor((now-start)/mixPeriod);
    return {seed:keyFor('mixes')+':'+(start+slot*mixPeriod),next:start+(slot+1)*mixPeriod};
  }
  function checkCycle(){
    clearTimeout(mixTimer);
    const {seed,next}=cycle();
    if(seed!==mixCycle){
      mixCycle=seed;
      discovery=null;
      refreshMixes();
    }
    mixTimer=setTimeout(checkCycle,Math.max(250,next-Date.now()+50));
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && state.booted)checkCycle()});
  window.addEventListener('focus',()=>{if(state.booted)checkCycle()});

  const vibes=[
    ['Спокойный вечер','Инди, дрим-поп и чилл',/chill|dream.?pop|indie|acoustic|downtempo|soft|calm|relax|lo.?fi|инди|спокой|акустик|романт/],
    ['В движении','Дэнс и электроника',/dance|electro|edm|house|phonk|techno|drum.?n|dubstep|trance|workout|энерги|танц|электро/],
    ['Для концентрации','Эмбиент и инструментал',/ambient|instrumental|piano|lo.?fi|focus|classical|soundtrack|neoclass|эмбиент|инструментал|фортепиано|без слов/],
    ['Новые имена','Незнакомые исполнители',null]
  ];
  async function openVibe(button){
    const index=Number(button.dataset.vibe),[mood,,pattern]=vibes[index];
    const request=++vibeRequest,owner=account;
    const valid=t=>t?.id && !t.localPath && t.available!==false && !app.isDisliked(t) && !(state.settings.hideAiMusic&&hooks.isAi(t));
    const fits=t=>!pattern||pattern.test(genreKey([t.genre,t.mood,t.title,t.album].join(' ')));
    const library=state.history.concat(state.likes).filter(valid);
    const familiar=new Set(library.flatMap(t=>[artistOf(t),...(t.artistsIds||[]).map(String)]));
    const heard=new Set([...played.flat(),...library.flatMap(recentKey)]);
    const pool=library.concat(state.myWave,rawWave).filter(valid);
    const seed=cycle().seed+mood;
    const rank=t=>hash(seed+identity(t));
    const selected=new Map();
    for(const t of pool.filter(fits).sort((a,b)=>rank(a)-rank(b))){
      if(!selected.has(artistOf(t)))selected.set(artistOf(t),t);
      if(selected.size===3)break;
    }
    button.setAttribute('aria-busy','true');
    const caption=button.querySelector('small');
    caption.textContent='Подбираю треки…';
    try{
      const similar=await Promise.all([...selected.values()].map(async t=>{
        try{
          const d=await Promise.race([api.getSimilarTracks(identity(t)),new Promise(r=>setTimeout(r,4500))]);
          return d?.ok&&Array.isArray(d.value)?d.value:[];
        }catch{return []}
      }));
      if(owner!==account||request!==vibeRequest||!button.isConnected)return;
      const seen=new Set(), candidates=[];
      for(const t of state.myWave.concat(similar.flat(),rawWave,library)){
        if(!valid(t)||!fits(t)||same(t,state.current))continue;
        const keys=recentKey(t);
        if(keys.some(k=>seen.has(k)))continue;
        const known=keys.some(k=>heard.has(k));
        if(!pattern && (known||familiar.has(artistOf(t))||(t.artistsIds||[]).some(a=>familiar.has(String(a)))))continue;
        keys.forEach(k=>seen.add(k));
        candidates.push({t,score:(known?2:0)+rank(t)/4294967296});
      }
      candidates.sort((a,b)=>a.score-b.score);
      const tracks=[];
      while(tracks.length<30 && candidates.length){
        const i=candidates.findIndex(({t})=>!tracks.slice(-3).some(prev=>artistOf(t)===artistOf(prev)));
        tracks.push(candidates.splice(Math.max(i,0),1)[0].t);
      }
      if(!tracks.length)return toast('Пока нет подходящих треков. Попробуйте позже.');
      const artists=[...new Set(tracks.map(t=>t.artist).filter(Boolean))].slice(0,4).join(', ');
      state.openMix={number:index+1,mood,tracks,artists,image:tracks.find(t=>t.cover)?.cover,vibe:true};
      switchView('mix');
    }finally{button.removeAttribute('aria-busy');caption.textContent=vibes[index][1]}
  }
  view.addEventListener('click',e=>{
    const button=e.target.closest('[data-vibe]');
    if(button&&!button.hasAttribute('aria-busy'))openVibe(button).catch(()=>toast('Не удалось собрать подборку',true));
  });


  function buildMixes() {
    const seed = cycle().seed;
    const known = new Set(played.flat()), blocked = new Set(), seen = new Set();
    const groups = new Map(), artistMood = new Map();
    const add = (set,t) => {if (t?.id) for (const k of recentKey(t)) set.add(k);};
    const has = (set,t) => set.has(identity(t)) || set.has(recording(t));
    for (const t of state.history) add(known,t);
    add(known,state.current);
    for (const t of state.dislikes || []) add(blocked,t);
    for (const key of state.favorites) {
      if (String(key).endsWith(':dislikes')) blocked.add(String(key).split(':')[0]);
      else known.add(String(key).split(':')[0]);
    }
    const valid = t => t?.id && t.available!==false && !app.isDisliked(t) && !has(blocked,t)
      && !has(seen,t) && !(state.settings.hideAiMusic && hooks.isAi(t));
    const ranks = new Map();
    function rank(t) {
      if (!ranks.has(t.id)) ranks.set(t.id,hash(seed + ':' + t.id));
      return ranks.get(t.id);
    }
    const byRank = (a,b) => rank(a) - rank(b);
    for (const t of state.likes) {
      add(known,t);
      if (!valid(t)) continue;
      add(seen,t);
      const mood = moodOf(t) || (t.artist || '').split(',')[0].trim();
      if (!mood) continue;
      artistMood.set(artistOf(t),mood);
      if (!groups.has(mood)) groups.set(mood,{mood,liked:[],fresh:[]});
      groups.get(mood).liked.push(t);
    }
    const candidates = [...groups.values()].sort((a,b)=>b.liked.length-a.liked.length);
    for (const group of candidates) group.liked.sort(byRank);
    if (state.authed && candidates.length && discovery?.seed !== seed) {
      discovery = {seed,related:new Map(),pending:2};
      const anchors = candidates.slice(0,6).map(g=>[g.mood,g.liked[0]]);
      enrichMixes(discovery,anchors);
      enrichMixes(discovery,anchors);
    }
    const related = discovery?.related || new Map();
    for (const t of [...related.values()].map(v=>v.track).concat(rawWave,state.myWave)) {
      if (!valid(t) || has(known,t)) continue;
      const mood = moodOf(t) || related.get(identity(t))?.mood || artistMood.get(artistOf(t));
      const group = groups.get(mood);
      if (!group) continue;
      add(seen,t);
      group.fresh.push(t);
    }
    return candidates.filter(g=>g.fresh.length).slice(0,6).map(({mood,liked,fresh},i)=>{
      fresh.sort(byRank);
      const pairs = Math.min(15,liked.length,fresh.length);
      const tracks = [], start = hash(seed + mood) % 2;
      for (let n=0;n<pairs;n++) {
        for (const source of start ? [fresh,liked] : [liked,fresh]) {
          const last = tracks.at(-1);
          const j = last ? source.findIndex((t,k)=>k>=n && artistOf(t)!==artistOf(last)) : n;
          if (j>n) [source[n],source[j]]=[source[j],source[n]];
          tracks.push(source[n]);
        }
      }
      const artists = [...new Set(tracks.map(t=>hooks.trackPolicy(t)?.artist).filter(Boolean))].slice(0,5).join(', ');
      return {number:i+1,mood,tracks,artists,image:tracks.find(t=>t.cover)?.cover};
    });
  }

  const colors = ['#136582','#998025','#505584','#615565','#2c3777','#996043'];
  function artwork(m) {
    return `<span class="mix-cover" style="--mix:${colors[m.number-1]}">
      <i style="${coverStyle(m.image)}"></i>
      <b>MIX <span>${m.number}</span></b></span>`;
  }
  function refreshMixes() {
    const rail = $('#mix-rail');
    if (!rail) return;
    mixes = buildMixes();
    const left = rail.scrollLeft;
    rail.innerHTML = mixes.map((m,i) => `<button class="mix-tile" data-mix="${i}" title="${attr(m.artists)}">
      ${artwork(m)}<strong>${esc(m.mood)}</strong><small>${esc(m.artists)}</small></button>`).join('');
    rail.scrollLeft = left;
    $('#mix-section').hidden = !mixes.length;
    arrows();
  }
  function arrows() {
    const rail = $('#mix-rail');
    if (!rail) return;
    $('#mix-prev').disabled = rail.scrollLeft < 2;
    $('#mix-next').disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2;
  }
  new ResizeObserver(arrows).observe(view);
  function showMix() {
    const mix = state.openMix;
    if (!mix) return;
    view.innerHTML = `<div class="mix-detail">${artwork(mix)}<div>
      <div class="eyebrow">${mix.vibe?'По настроению':'Микс дня '+mix.number}</div><h1 class="page-title">${esc(mix.mood)}</h1>
      <p>${esc(mix.artists)} · ${app.trackTotalDuration(mix.tracks)}</p>
      <button class="wave-play" data-desk="mix-play">${icon('play')}Слушать</button></div></div>
      <div class="track-list">${mix.tracks.map((t,i)=>trackRow(t,i,'mix')).join('')}</div>`;
  }


  function desktopPlayback(playing) {
    const play = $('#wave-play');
    const info = $('#seed-info span');
    if (info) {
      const seed=state.waveSeed;
      const label=seed ? [seed.type==='artist'?'Волна по исполнителю':'Волна по треку',seed.title,seed.artist].filter(Boolean).join(' · ') : '';
      info.parentElement.hidden=!label;
      if (info.textContent!==label) {info.textContent=label;info.title=label}
    }
    const active = playing && state.waveQueue && state.current;
    if (play && !play.disabled) play.innerHTML = active
      ? icon('pause') + '<span>Пауза</span>' : icon('play') + '<span>Слушать</span>';
  }
  function desktopHome() {
    const ready = state.authed || state.guest;
    const loading = state.loadingHome || (ready && !state.myWave.length && !state.desktopLoaded);
    view.innerHTML = `<div class="dashboard">
      <div class="hero-wave" aria-hidden="true"><svg viewBox="0 0 1100 330" preserveAspectRatio="none">
        ${Array.from({length:14},(_,i)=>`<path style="--phase:${-i*.12}s" d="M-400 190 C-50 ${40+i*18} 70 ${350-i*10} 400 180 S810 ${20+i*20} 1110 165 S1510 300 1700 100"/>`).join('')}
      </svg></div>
      <div class="wave-hero"><h1>Моя<span>волна</span></h1><div id="seed-info" hidden><span></span><button type="button" id="seed-clear" aria-label="Вернуться к обычной волне" title="Вернуться к обычной волне">${icon('close')}</button></div>
        <div class="wave-actions">${ready ? `<button id="wave-play" class="wave-play" data-desk="play" ${loading?'disabled':''}>${loading?'Загрузка…':''}</button>
          <button class="wave-config" data-desk="tune" aria-label="Настроить волну" title="Настроить волну">${icon('tune')}</button>` :
          `<button class="wave-play" data-action="login">Войти через Яндекс</button><button class="wave-config" data-action="guest">Слушать как гость</button>`}</div>
      </div>
      ${ready ? `<section id="mix-section" hidden><div class="desk-head"><h2>Ваши <em>миксы</em></h2>
        <button class="route" id="mix-prev" aria-label="Предыдущие миксы">${icon('back')}</button><button class="route" id="mix-next" aria-label="Следующие миксы">${icon('forward')}</button></div>
        <div id="mix-rail"></div></section>
        <section id="recent-shelf" class="recommendations"></section>` : `<section class="welcome"><h2>Ваша музыка в <em>meoWWave</em></h2><p>Войдите в Яндекс Музыку, чтобы слушать полные треки и открыть коллекцию.</p><p>Гостям доступны поиск и короткие фрагменты.</p></section>`}
    </div>`;
    if (ready) {
      refreshMixes();
      refreshRecent();
      const rail = $('#mix-rail');
      rail.onscroll = arrows;
      $('#mix-prev').onclick = () => rail.scrollBy({left:-rail.clientWidth*.8});
      $('#mix-next').onclick = () => rail.scrollBy({left:rail.clientWidth*.8});
      desktopPlayback(!app.audio.paused);
      $('#seed-clear').onclick=async event=>{
        const button=event.currentTarget;
        if (!state.waveSeed || state.loadingHome) return;
        const revision=++state.waveRevision, current=state.current;
        state.loadingHome=true;
        button.disabled=true;
        const tracks=await requestWaveBatch(false,revision).catch(()=>[]);
        if (revision!==state.waveRevision) return;
        state.loadingHome=false;
        button.disabled=false;
        if (current!==state.current) return;
        if (!tracks.length) return toast('Обычная волна пока недоступна. Попробуйте ещё раз.');
        state.waveSeed=null;
        state.myWave=tracks;
        state.waveAutoLoadFailures=state.waveAutoLoadNextAt=0;
        if (state.view==='home') desktopHome();
        playTrack(tracks[0],tracks,{force:true,keepOrder:true});
      };
    }
  }

  const popup = document.createElement('div');
  popup.className = 'desk-menu';
  popup.setAttribute('popover','auto');
  document.body.append(popup);
  function menu(anchor, options) {
    popup.replaceChildren();
    for (const [label, run] of options) {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = () => { popup.hidePopover(); run(); };
      popup.append(b);
    }
    popup.showPopover();
    const rect = anchor.getBoundingClientRect();
    popup.style.left = Math.max(8,Math.min(rect.left,innerWidth-popup.offsetWidth-8))+'px';
    popup.style.top = (rect.bottom + popup.offsetHeight + 14 < innerHeight ? rect.bottom + 6 : Math.max(8,rect.top-popup.offsetHeight-6))+'px';
    popup.firstChild.focus();
  }
  function playWave() {
    if (state.waveQueue && state.current && app.audio.src) {
      if (app.audio.ended) app.playNext(1,'manual');
      else app.togglePlayPause();
      return;
    }
    hooks.startPersonalWave();
  }
  hooks.startPersonalWave=async()=>{
    if (state.loadingHome) return;
    const heard=new Set(played.flat());
    for (const track of state.history) {
      heard.add(identity(track));
      heard.add(recording(track));
    }
    // Returning from an album or a playlist must not restart the old wave.
    const remaining=state.myWave.filter(t=>!heard.has(identity(t)) && !heard.has(recording(t)) &&
      t.available!==false && !app.isDisliked(t) && !(state.settings.hideAiMusic && hooks.isAi(t)));
    if (remaining.length) state.myWave=remaining;
    else {
      const session=account, previous=state.current;
      if (state.waveSeed) {
        const seed=state.waveSeed;
        return app.startSeedWave(seed.type,seed.id,seed);
      }
      await app.loadHome();
      if (account!==session || previous!==state.current || state.loadingHome) return;
    }
    if (!state.myWave.length) return toast('Новых треков пока нет. Измените настройки волны.');
    if (state.view==='home') desktopHome();
    playTrack(state.myWave[0],state.myWave,{force:true,keepOrder:true});
  };

  function trackMenu(anchor,t) {
    const options = [
      ['Включить следующим', () => {
        if (!state.current) return playTrack(t,[t]);
        if (String(state.current.id) === String(t.id)) return toast('Трек уже играет');
        const list = state.queue.filter(item => String(item.id) !== String(t.id));
        list.splice(list.findIndex(item => String(item.id) === String(state.current.id))+1, 0, t);
        const wave = state.waveQueue;
        app.setQueue(state.current,list,true);
        state.waveQueue = wave;
        app.savePlayback();
        refreshDrawer();
        toast('Трек добавлен в очередь');
      }],
      ['Волна по треку', () => app.startSeedWave('track',t.id,t)],
      [app.isFavorite(t) ? 'Убрать из любимого' : 'В любимое', () => app.toggleFavorite(t)],
      ['Скачать', () => app.downloadTrack(t)]
    ];
    if (t.artistId) options.push(['Исполнитель',()=>hooks.openArtist(t.artistId)]);
    if (t.albumId) options.push(['Открыть альбом',()=>hooks.openAlbum(t.albumId)]);
    if (t.albumId) options.push(['Скопировать ссылку', () => api.copyText('https://music.yandex.ru/album/'+t.albumId+'/track/'+t.id)]);
    menu(anchor,options);
  }
  view.addEventListener('click', e => {
    const btn = e.target.closest('[data-mix],[data-desk]');
    if (!btn) return;
    if (btn.dataset.mix != null) {
      state.openMix = mixes[Number(btn.dataset.mix)];
      switchView('mix');
    }
    else if (btn.dataset.desk === 'mix-play') {
      const tracks = state.openMix.tracks;
      playTrack(tracks[0],tracks,{force:true,keepOrder:true});
    } else if (btn.dataset.desk === 'play') playWave();
    else if (btn.dataset.desk === 'history') switchView('history');
    else if (btn.dataset.desk === 'tune') radioDialog();
  });
  function waveActions(btn) {
      const options = [['Обновить рекомендации', async () => {
        if (state.loadingHome) return;
        await api.resetWaveSession();
        state.waveQueue = false;
        await app.loadHome();
      }]];
      if (state.current && !state.current.localPath) options.push(['Волна по текущему треку',()=>app.startSeedWave('track',state.current.id)]);
      if (state.likes.length) options.push(['Волна по любимому треку', () => app.startSeedWave('track',state.likes[Math.floor(Math.random()*state.likes.length)].id)]);
      options.push(['Перемешать рекомендации', () => {
        if (!state.myWave.length) return;
        state.myWave = state.myWave.slice();
        for (let i=state.myWave.length-1;i>0;i--) {
          const j = Math.floor(Math.random()*(i+1));
          [state.myWave[i],state.myWave[j]] = [state.myWave[j],state.myWave[i]];
        }
        desktopHome();
        playTrack(state.myWave[0],state.myWave,{force:true,keepOrder:true});
      }]);
      menu(btn, options);
  }

  Object.assign(hooks,{desktopHome, desktopRoute, desktopAccount, desktopPlayback, refreshMixes, refreshShortcuts, showMix, openMusicLink});

  hooks.readLrc = text => {
    const rows = [];
    for (const raw of text.split(/\r?\n/)) {
      const marks = [...raw.matchAll(/\[(\d{1,3}):(\d{2}(?:[.:]\d{1,3})?)\]/g)];
      const line = raw.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g,'').trim();
      if (!line) continue;
      for (const mark of marks) {
        rows.push({time:Number(mark[1])*60 + Number(mark[2].replace(':','.')), text:line});
      }
    }
    return rows.sort((a,b)=>a.time-b.time);
  };

  function dialog(title, body) {
    const node = document.createElement('dialog');
    node.className = 'desk-dialog';
    node.innerHTML = '<header><h2>'+esc(title)+'</h2><button class="route" aria-label="Закрыть">'+icon('close')+'</button></header>'+body;
    node.querySelector('header button').onclick = () => node.close();
    node.onclose = () => node.remove();
    document.body.append(node);
    node.showModal();
    return node;
  }
  hooks.askName = (title, value, submit) => {
    const node = dialog(title, '<form><input class="text-input" maxlength="100" required placeholder="Название" value="'+attr(value)+'"><button class="wave-play">Сохранить</button></form>');
    const input = node.querySelector('input');
    input.select();
    node.querySelector('form').onsubmit = event => {
      event.preventDefault();
      if (!input.value.trim()) return;
      node.close();
      submit(input.value.trim());
    };
  };

  // Per-account presentation stays local. The remote profile is never changed.
  const profileKey = () => 'meoWWave:profile:'+(state.user?.uid || 'guest');
  function profile() {
    try { return JSON.parse(localStorage.getItem(profileKey())) || {}; } catch { return {}; }
  }
  let lastPhotoKey, syncInFlight;
  const avatarCacheKey = ()=>'meoWWave:photo:' + state.user?.uid;
  function paintAvatar() {
    const prefs=profile(), user=state.authed && state.user;
    const name=prefs.name || user?.name || (state.guest ? 'Гость':'Вход');
    const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0)).join('').toUpperCase();
    const local=prefs.avatar && prefs.photoSource==='local';
    let cached='';
    if(user?.uid) try { cached=localStorage.getItem(avatarCacheKey()) || ''; } catch {}
    const src=local ? prefs.avatar : user?.avatar || cached;
    const button=$('#profile-card');
    $('#side-user-name').textContent=name;
    button.title=name;
    button.setAttribute('aria-label','Профиль · '+name);
    for(const node of [$('#side-avatar'),$('.profile-dialog .account-avatar')]){
      if(!node)continue;
      if(src && node.firstElementChild?.getAttribute('src')===src)continue;
      node.style.backgroundImage='none';
      node.textContent=initials;
      if(!src)continue;
      const img=new Image();
      img.alt='';
      img.referrerPolicy='no-referrer';
      img.onerror=()=>{
        if(!node.contains(img))return;
        node.textContent=initials;
        const label=node.closest('.profile-identity')?.querySelector('[data-avatar-source]');
        if(label)label.textContent='Фото недоступно';
      };
      img.src=src;
      node.replaceChildren(img);
    }
    const source=$('[data-avatar-source]');
    if(source)source.textContent=local?'Своё фото':src?'Фото Яндекса':'Инициалы';
  }
  function syncPhoto(force=false) {
    const user=state.user;
    if(!state.authed || !user?.uid) {lastPhotoKey=null;return;}
    const key=profileKey();
    if (!force && lastPhotoKey===key) return;
    if (syncInFlight?.user===user) return force ? syncInFlight.job.then(()=>state.user===user && syncPhoto(true)) : syncInFlight.job;
    lastPhotoKey=key;
    const job=(async()=>{
      try{
        if(force){
          const status=await api.authStatus();
          if(state.user!==user || !status?.authed || String(status.user?.uid)!==String(user.uid)) throw Error();
          Object.assign(user,status.user);
        }
        const data=await api.profilePhoto() || (user.avatar ? {uid:user.uid,avatar:user.avatar} : null);
        if(state.user!==user || key!==profileKey())return;
        if(!data || String(data.uid)!==String(user.uid))throw Error();
        user.avatar=data.avatar;
        try {
          if(data.avatar) localStorage.setItem(avatarCacheKey(),data.avatar);
          else localStorage.removeItem(avatarCacheKey());
        }catch{}
        if(force)toast(data.avatar?'Профиль обновлён':'В профиле нет фото');
      }catch{
        if(force && state.user===user) toast('Фото профиля недоступно. Проверьте подключение и доступ к фото.',true);
      }finally{
        if(state.user===user){
          paintAvatar();
          if(force && $('.profile-dialog'))hooks.openAccountModal();
        }
      }
    })();
    syncInFlight={user,job};
    job.finally(()=>{if(syncInFlight?.job===job)syncInFlight=null;});
    return job;
  }
  hooks.refreshProfile=()=>syncPhoto(true);
  hooks.localProfile=profile;
  hooks.selectAvatar=()=>{
    const prefs=profile();
    if(!prefs.avatar)return;
    prefs.photoSource=prefs.photoSource==='local'?'yandex':'local';
    localStorage.setItem(profileKey(),JSON.stringify(prefs));
    hooks.openAccountModal();
  };
  hooks.paintProfile = () => {
    const prefs=profile();
    const card=$('.account-card-modal');
    paintAvatar();
    syncPhoto();
    if (!card || card.nextElementSibling?.classList.contains('edit-local-profile')) return;
    if (prefs.name) card.querySelector('.account-name').firstChild.textContent = prefs.name;

    if (prefs.banner) {
      card.style.backgroundImage = 'url("'+prefs.banner+'")';
      card.classList.add('has-banner');
    }
    if (prefs.bio) {
      const bio = document.createElement('p');
      bio.textContent = prefs.bio;
      card.querySelector('.account-login').after(bio);
    }
    const edit = document.createElement('button');
    edit.className = 'small-button edit-local-profile';
    edit.textContent = 'Оформить профиль';
    edit.onclick = editProfile;
    card.after(edit);
  };
  function editProfile() {
    const currentKey = profileKey();
    const draft = profile();
    const node = dialog('Оформление профиля', 
      '<p>Изменения видны только на этом устройстве.</p><form>'+
      '<label>Имя<input class="text-input" name="nickname" maxlength="48" placeholder="'+attr(state.user?.name || 'Гость')+'" value="'+attr(draft.name || '')+'"></label>'+
      '<label>О себе<input class="text-input" name="bio" maxlength="160" value="'+attr(draft.bio || '')+'"></label>'+
      '<label>Аватар<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" name="avatar"></label>'+
      '<label>Обложка<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" name="banner"></label>'+
      '<div class="action-row"><button class="wave-play">Сохранить</button><button type="button" class="wave-config">Сбросить</button></div><output></output></form>');
    const form = node.querySelector('form');
    function save(value) {
      if (currentKey !== profileKey()) return node.close();
      localStorage.setItem(currentKey, JSON.stringify(value));
      node.close();
      $('#overlay-host').replaceChildren();
      app.updateAuthUI();
      hooks.openAccountModal();
    }
    form.querySelector('[type=button]').onclick = () => save({});
    form.onsubmit = async e => {
      e.preventDefault();
      const fields = form.elements;
      draft.name = fields.nickname.value.trim();
      draft.bio = fields.bio.value.trim();
      try {
        for (const key of ['avatar','banner']) {
          const file = fields[key].files[0];
          if (!file) continue;
          if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 1350000) throw Error('Выберите PNG, JPEG, GIF или WebP до 1,3 МБ');
          if(key==='avatar') draft.photoSource='local';
          draft[key] = await new Promise((resolve,reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
        }
        if (node.open) save(draft);
      } catch (error) { form.querySelector('output').textContent = error.message || 'Не удалось сохранить профиль'; }
    };
  }

  // Match playlist exports by artist and title and show the result before saving.
  function csvRow(line,sep) {
    const cells = [''];
    let quoted = false;
    for (let i=0;i<line.length;i++) {
      const c = line[i];
      if (c === '"') {
        if (quoted && line[i+1] === '"') { cells[cells.length-1] += '"'; i++; }
        else quoted = !quoted;
      } else if (c === sep && !quoted) cells.push('');
      else cells[cells.length-1] += c;
    }
    return cells.map(v=>v.trim());
  }
  hooks.importRows = text => {
    const lines = text.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if (!lines.length) return [];
    if (lines[0].startsWith('#EXTM3U')) return lines.filter(x=>x.startsWith('#EXTINF:')).map(x=>x.slice(x.indexOf(',')+1));
    const sep = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';
    const headers = csvRow(lines[0],sep).map(x=>x.toLowerCase());
    const title = headers.findIndex(x=>['track name','track title','title','название','трек'].includes(x));
    const artist = headers.findIndex(x=>['artist name(s)','artist name','artists','artist','исполнитель','артист'].includes(x));
    if (title < 0) return lines.filter(x=>!x.startsWith('#'));
    return lines.slice(1).map(row=>{
      const fields = csvRow(row,sep);
      return [fields[artist],fields[title]].filter(Boolean).join(' ');
    }).filter(Boolean);
  };
  hooks.importPlaylist = () => {
    const ctx = account;
    const node = dialog('Импорт плейлиста',
      '<p>Выберите экспорт CSV, M3U или TXT со строками «Исполнитель — Трек». Поиск по названиям выполнит Яндекс Музыка.</p>'+
      '<input type="file" accept=".csv,.m3u,.m3u8,.txt"><input class="text-input" placeholder="Название плейлиста" maxlength="100">'+
      '<output role="status"></output><section></section><button class="wave-play" disabled>Сохранить в коллекции</button>');
    const file = node.querySelector('[type=file]'), title = node.querySelector('.text-input');
    const status = node.querySelector('output'), results = node.querySelector('section'), save = node.querySelector('.wave-play');
    const matched = new Map();
    let created;
    file.onchange = async () => {
      const input = file.files[0];
      if (!input) return;
      file.disabled = save.disabled = true;
      results.replaceChildren();
      matched.clear();
      title.value = input.name.replace(/\.[^.]+$/,'').slice(0,100);
      try {
        if (input.size > 2*1024*1024) throw Error('Размер файла превышает 2 МБ');
        const queries = [...new Set(hooks.importRows(await input.text()))];
        if (!queries.length) throw Error('Нет названий треков');
        for (const [i,query] of queries.entries()) {
          if (!node.open || ctx !== account) return;
          status.textContent = 'Поиск '+(i+1)+' из '+queries.length;
          const response = await api.search(query);
          const track = response.ok && response.tracks?.[0];
          if (track && !matched.has(track.id)) {
            const row = document.createElement('label');
            const check = document.createElement('input');
            check.type = 'checkbox'; check.checked = true;
            row.append(check,document.createTextNode(track.artist+' — '+track.title));
            row.title = query;
            results.append(row);
            matched.set(track.id,check);
          }
          await new Promise(done=>setTimeout(done,150));
        }
        status.textContent = 'Найдено '+matched.size+' из '+queries.length+'. Проверьте совпадения перед сохранением.';
        save.disabled = !matched.size;
      } catch(error) { status.textContent = error.message; }
      finally { file.disabled = false; }
    };
    save.onclick = async () => {
      const ids = [...matched].filter(([,box])=>box.checked).map(([id])=>id);
      if (!ids.length || !title.value.trim()) { status.textContent = 'Укажите название и выберите треки'; return; }
      if (ctx !== account) return node.close();
      save.disabled = file.disabled = true;
      try {
        if (!created) {
          const result = await api.createPlaylist({title:title.value.trim(),visibility:'private'});
          if (!result.ok || !result.value?.kind) throw Error(result.error || 'Не удалось создать плейлист');
          created = result.value.kind;
          title.disabled = true;
        }
        if (ctx !== account) return node.close();
        const result = await api.playlistTracks({kind:created,trackIds:ids.reverse(),action:'add'});
        if (!result.ok) throw Error(result.error || 'Ошибка добавления треков');
        node.close();
        switchView('library');
        toast('Плейлист сохранён');
      } catch(error) {
        status.textContent = (created ? 'Плейлист создан. ' : '') + error.message;
        save.disabled = false; file.disabled = !!created;
      }
    };
  };



  // Personal preferences are scoped to the currently signed-in account.
  const keyFor = name => 'meoWWave:' + name + ':' + (state.authed ? state.user?.uid || state.user?.login : 'guest');
  function read(name, fallback) {
    try { return JSON.parse(localStorage.getItem(keyFor(name))) ?? fallback; }
    catch { return fallback; }
  }
  function save(name, value) {
    try { localStorage.setItem(keyFor(name), JSON.stringify(value)); }
    catch { toast('Нет места для сохранения настроек',true); }
  }
  const same = (a,b) => !!a && !!b && String(a.id) === String(b.id);
  const identity = track => String(track.id).split(':')[0];
  const artistOf = track => String(track.artistId || track.artist || '').toLocaleLowerCase().split(',')[0];
  const trackName = track => artistOf(track) + '/' + String(track.title || '').trim().toLocaleLowerCase();
  let initialWave, radio, pins, queries, collectionView, likeSort, rawWave = [];
  let libraryFilter = '', librarySort = 'default', resultTab = 'all';
  function resetDesktop() {
    radio = read('radio',{variety:'balanced',genre:''});
    played = read('wavePlayed',[]).filter(Array.isArray);
    offered = read('waveOffers',[]).filter(Array.isArray);
    pins = read('pins',[]);
    queries = read('queries',[]);
    collectionView = read('collectionView','grid');
    likeSort = read('likesSort','default');
    state.history = state.authed ? read('recent',[]) : [];
    initialWave = null;
    librarySort = 'default';
    state.searchResults = [];
    state.searchExtra = null;
    state.searchQuery = search.value = libraryFilter = '';
    state.loadingSearch = false;
    state.waveRevision = (state.waveRevision || 0)+1;
    discovery = null;
    rawWave = [];
    state.waveSeed=null;
    state.myWave = [];
    state.loadingHome = false;
    state.desktopLoaded = false;
    state.waveQueue = false;
    state.likes = [];
    state.loadingLikes = false;
    state.libraryTab = 'tracks';
    state.libraryMenuOpen = false;
    state.likesFilter = '';
    state.catalogItem = state.artistPage = null;
    state.catalogTracks = [];
    closeDrawer();
  }
  function recordPlay(track) {
    if (!track?.id || same(state.history[0],track)) return;
    if (!track.localPath) {
      const [id,name]=recentKey(track);
      played=[[id,name],...played.filter(pair=>pair[0]!==id && pair[1]!==name)].slice(0,300);
      save('wavePlayed',played);
    }
    state.history = [track,...state.history.filter(item=>!same(item,track) && trackName(item)!==trackName(track))].slice(0,80);
    if (state.authed) save('recent',state.history.filter(t=>!t.localPath).map(t=>({
      id:t.id, artist:t.artist, title:t.title, artistId:t.artistId, artistsIds:t.artistsIds,
      artists:t.artists, album:t.album, albumId:t.albumId, duration:t.duration, genre:t.genre,
      cover:/^https:/.test(t.cover) ? t.cover : '', explicit:t.explicit, ai:t.ai
    })));
    refreshRecent();
  }
  function refreshRecent() {
    const host = $('#recent-shelf');
    if (!host) return;
    host.hidden = !state.history.length;
    host.innerHTML = `<div class="desk-head"><h2>Недавно <em>слушали</em></h2>
      <button class="route" data-desk="history" title="Вся история">${icon('forward')}</button></div>
      <div class="recent-strip">${state.history.slice(0,12).map(t=>{
        const safe = hooks.trackPolicy(t);
        return `<button data-action="play" data-list="history" data-track-id="${attr(t.id)}">
          <span style="${coverStyle(t.cover)}">${icon('play')}</span>
          ${hooks.csrTitle(t)}<small>${esc(safe.artist)}</small></button>`;
      }).join('')}</div>`;
  }
  const genreKey = genre => String(genre || '').trim().toLowerCase();
  const recording = t => String(t.artist || t.artistId || '').split(',')[0].trim().toLowerCase()
    + '/' + String(t.title || '').toLowerCase().replace(/\s*(?:\(|\[|- )?(?:remaster(?:ed)?|radio edit|explicit|clean version)\b.*$/i,'').replace(/\s+/g,' ').trim();
  const matchesGenre = (t, prefs) => !prefs.genre || genreKey(t.genre) === genreKey(prefs.genre);
  const recentKey = t => [identity(t), recording(t)];
  let played = [], offered = [];
  function rememberWave(list) {
    const keys = list.slice(0,20).map(recentKey);
    const ids = new Set(keys.map(k=>k[0]));
    offered = keys.concat(offered.filter(k=>!ids.has(k[0]))).slice(0,140);
    save('waveOffers',offered);
  }

  function waveBatch(source, append=false, prefs=radio) {
    const target = append ? 16 : 24;
    const liked = new Set(), heard = new Set(), taken = new Set();
    const seenAt = new Map();
    const add = (set,t) => { if (t?.id) {set.add(identity(t));set.add(recording(t));} };
    for (const t of state.likes) add(liked,t);
    for (const t of state.history) add(heard,t);
    for (const [id,name] of played) {heard.add(id);heard.add(name);}
    for (let i=0;i<offered.length;i++) {
      for (const key of offered[i]) if (!seenAt.has(key)) seenAt.set(key,i);
    }
    add(taken,state.current);
    if (append) for (const t of state.myWave.concat(state.queue)) add(taken,t);
    const newSongs=[], favorites=[];
    function collect(t) {
      if (!t?.id || !matchesGenre(t,prefs) || t.available===false || app.isDisliked(t) ||
          (state.settings.hideAiMusic && hooks.isAi(t))) return;
      const id=identity(t), name=recording(t);
      if (taken.has(id) || taken.has(name) || heard.has(id) || heard.has(name)) return;
      const known=liked.has(id) || liked.has(name) || state.favorites.has(id) || state.favorites.has(id+':likes');
      if (known && prefs.variety==='fresh') return;
      taken.add(id);taken.add(name);
      const age=Math.min(seenAt.get(id) ?? Infinity,seenAt.get(name) ?? Infinity);
      const score=Number.isFinite(age) ? 141-age : 0;
      (known ? favorites : newSongs).push({t,score,artist:artistOf(t)});
    }
    source.forEach(collect);
    // Stable sort preserves station ranking among previously unseen tracks.
    for (const group of [newSongs,favorites]) group.sort((a,b)=>a.score-b.score);
    const result=[];
    const lastArtists=(append ? state.queue.slice(-4) : state.history.slice(0,4).reverse()).map(artistOf);
    const ratio={familiar:.75,balanced:.2,fresh:0}[prefs.variety] ?? .2;
    let count=0;
    while ((newSongs.length || favorites.length) && result.length<target) {
      const familiar=prefs.variety==='familiar';
      const wantFavorite=count < (familiar ? Math.round((result.length+1)*ratio) : Math.floor((result.length+1)*ratio));
      if(!newSongs.length && !wantFavorite && !familiar)break;
      let group = favorites.length && (wantFavorite || !newSongs.length) ? favorites : newSongs;
      const other = group===favorites ? newSongs : favorites;
      let index=group.findIndex(item=>!lastArtists.includes(item.artist));
      if (index<0) index=group.findIndex(item=>item.artist!==lastArtists.at(-1));
      if (index<0 && (group===favorites || familiar)) {
        const alternative=other.findIndex(item=>item.artist!==lastArtists.at(-1));
        if (alternative>=0) { group=other; index=alternative; }
      }
      const [{t,artist}]=group.splice(Math.max(0,index),1);
      if (group===favorites) count++;
      result.push(t);
      lastArtists.push(artist);
      if (lastArtists.length>4) lastArtists.shift();
    }
    return result;
  }

  // Keep unused recommendations for subsequent pages and short network outages.
  function prepareWave(input,append=false,prefs=radio) {
    const pool=(append ? rawWave.concat(input) : input).filter(t=>t && matchesGenre(t,prefs));
    rawWave=[...new Map(pool.filter(t=>t?.id).map(t=>[identity(t),t])).values()].slice(-450);
    const batch=waveBatch(rawWave,append,prefs);
    if (!append) initialWave=batch;
    if (batch.length && (append || state.likes.length)) rememberWave(batch);
    return batch;
  }

  async function requestWaveBatch(append,revision,prefs=radio) {
    const options={genre:prefs.genre};
    const incoming=[];
    const stale=()=>revision!==state.waveRevision;
    const query=async request=>{
      let timer;
      try {
        const response=await Promise.race([request(),new Promise(resolve=>{
          timer=setTimeout(()=>resolve(null),7200);
        })]);
        if (response?.ok && Array.isArray(response.tracks)) incoming.push(...response.tracks);
      } catch { /* Local candidates remain available. */ }
      finally { clearTimeout(timer); }
    };
    await query(()=>append ? api.getWaveMore(options) : api.getMyWave(options));
    if (stale()) return [];
    // Never use an unrelated library song to restart the station.
    const minimum=append ? 10 : 14;
    if(incoming.length && waveBatch(incoming,append,prefs).length<minimum){
      await query(()=>api.getWaveMore(options));
      if(stale())return [];
    }
    if(prefs.genre && waveBatch(incoming,append,prefs).length<minimum){
      const seeds=state.likes.concat(state.history,rawWave).filter(t=>t?.id && matchesGenre(t,prefs) && !t.localPath && !app.isDisliked(t));
      const start=seeds.length ? hash(cycle().seed+state.queue.length)%seeds.length : 0;
      const anchors=seeds.slice(start).concat(seeds.slice(0,start)).slice(0,3);
      await Promise.all(anchors.map(t=>query(async()=>{
        const d=await api.getSimilarTracks(identity(t));
        return {ok:d?.ok,tracks:d?.value};
      })));
      if(stale())return [];
      if(prefs.variety==='familiar')incoming.push(...seeds);
    }
    const sameGenre=genreKey(prefs.genre)===genreKey(radio.genre);
    if(!incoming.length && !sameGenre)return [];
    if(prefs.genre && !append && incoming.length && !waveBatch(incoming,append,prefs).length)return [];
    return prepareWave(incoming.length ? incoming : rawWave,append,prefs);
  }
  hooks.requestWaveBatch=requestWaveBatch;



  const genreLabels={
    rusrap:'Русский рэп',rap:'Рэп',ruspop:'Русская поп-музыка',pop:'Поп-музыка',electronics:'Электроника',
    alternative:'Альтернатива','local-indie':'Русское инди',phonkgenre:'Фонк',dance:'Танцевальная',
    rusrock:'Русский рок',punk:'Панк',indie:'Инди',foreignrap:'Зарубежный рэп',rnb:'Ритм-н-блюз',
    caucasian:'Кавказская музыка',hyperpopgenre:'Гиперпоп',rock:'Рок',metal:'Метал',jazz:'Джаз',blues:'Блюз',
    folk:'Фолк',classical:'Классика',ambient:'Эмбиент',soundtrack:'Саундтреки',house:'Хаус',techno:'Техно',
    reggae:'Регги',soul:'Соул',hiphop:'Хип-хоп',phonk:'Фонк',instrumental:'Инструментальная',estrada:'Эстрада',
    chanson:'Шансон',ruschanson:'Русский шансон',foreignpop:'Зарубежная поп-музыка',foreignrock:'Зарубежный рок',
    country:'Кантри',trance:'Транс',dubstep:'Дабстеп',hardrock:'Хард-рок',newage:'Нью-эйдж',world:'Музыка мира'
  };
  function radioDialog() {
    const styles = new Map();
    const labels=new Map();
    for (const t of rawWave.concat(state.likes)) {
      const key=genreKey(t.genre);
      if (!key) continue;
      if (!labels.has(key)) labels.set(key,t.genre.trim());
      const name=labels.get(key);
      styles.set(name,(styles.get(name)||0)+1);
    }
    const genres = [...styles].sort((a,b)=>b[1]-a[1]).slice(0,16).map(([name])=>name);
    if (radio.genre && !genres.includes(radio.genre)) {
      const index=genres.findIndex(g=>genreKey(g)===genreKey(radio.genre));
      if (index<0) genres.push(radio.genre); else genres[index]=radio.genre;
    }
    const choices = [['familiar','Знакомое','Приоритет любимым из рекомендаций'],['balanced','Баланс','До 20% любимых'],['fresh','Открытия','Без любимых']];
    const node = dialog('Моя волна',`<form class="radio-settings">
      <h3>Что включать чаще</h3><div class="radio-options">${choices.map(([value,name,hint])=>
        `<label><input type="radio" name="variety" value="${value}" ${value===radio.variety?'checked':''}><b>${name}</b><small>${hint}</small></label>`).join('')}</div>
      ${genres.length ? `<h3>Жанр треков</h3><div class="radio-styles">${['',...genres].map(g=>
        `<label><input type="radio" name="genre" value="${attr(g)}" ${g===radio.genre?'checked':''}>${esc(genreLabels[genreKey(g)] || g || 'Все жанры')}</label>`).join('')}</div>` : ''}
      <p>Пропускаем недавно прослушанные песни. Если выбрать жанр, в очередь попадут только треки этого жанра.</p>
      <div class="radio-actions"><button class="wave-config" type="button" data-more-radio>Другие действия</button>
      <button class="wave-play">${icon('play')}Применить и слушать</button></div></form>`);
    const form = node.querySelector('form');
    form.onsubmit = async event => {
      event.preventDefault();
      const prefs = {variety:form.elements.variety.value,genre:form.elements.genre?.value || ''};
      const session=account, revision=++state.waveRevision;
      state.loadingHome=true;
      const submit=form.querySelector('.wave-play');
      form.inert=true;
      submit.disabled=true;
      submit.textContent='Подбираю треки…';
      const cancel=()=>{
        if (revision===state.waveRevision) {
          state.waveRevision++;
          state.loadingHome=false;
        }
      };
      node.addEventListener('close',cancel,{once:true});
      const tracks=await requestWaveBatch(false,revision,prefs).catch(()=>[]);
      node.removeEventListener('close',cancel);
      form.inert=false;
      submit.disabled=false;
      submit.textContent='Применить и слушать';
      if (session!==account || revision!==state.waveRevision) return;
      state.loadingHome=false;
      if (!node.open) return;
      if (!tracks.length) {
        form.querySelector('p').textContent='Новых треков для этих настроек пока нет. Попробуйте другой жанр или режим.';
        return;
      }
      radio=prefs;
      save('radio',radio);
      node.close();
      state.desktopLoaded=true;
      state.waveSeed=null;
      state.myWave=tracks;
      state.waveAutoLoadNextAt=0;
      state.waveAutoLoadFailures=0;
      if (state.view==='home') desktopHome();
      playTrack(tracks[0],tracks,{force:true,keepOrder:true});
    };
    node.querySelector('[data-more-radio]').onclick = () => {
      node.close();
      waveActions($('.wave-config[data-desk=tune]'));
    };
  }
  function pinButton(item) {
    const key = hooks.playlistKey(item);
    const active = pins.includes(key);
    return `<button class="small-button pin-button" data-pin="${attr(key)}" aria-pressed="${active}">${active?'Открепить':'Закрепить'}</button>`;
  }
  function flipPin(id) {
    pins = pins.includes(id) ? pins.filter(p=>p!==id) : [id,...pins];
    save('pins',pins);
    refreshShortcuts();
    if (state.view==='library') renderCurrentView();
  }
  $('#shortcuts').addEventListener('contextmenu', e=>{
    const target=e.target.closest('[data-shortcut]');
    if (!target) return;
    e.preventDefault();
    const id=target.dataset.shortcut;
    menu(target,[[pins.includes(id)?'Открепить':'Закрепить наверху',()=>flipPin(id)],['Открыть плейлист',()=>hooks.openPlaylist(id)]]);
  });



  const orderLabels = {default:'По умолчанию',title:'По названию',artist:'По исполнителю',long:'Сначала длинные',short:'Сначала короткие'};
  const collator = new Intl.Collator('ru',{sensitivity:'base',numeric:true});
  function ordered(list,by) {
    if (!by || by==='default') return list;
    const label = item => String(item.title || item.name || '');
    return [...list].sort((a,b)=>{
      if (by==='long' || by==='short') return ((a.duration||0)-(b.duration||0))*(by==='short'?1:-1);
      if (by==='artist') return collator.compare(a.artist || '',b.artist || '') || collator.compare(label(a),label(b));
      return collator.compare(label(a),label(b));
    });
  }
  function sortButton(likes) {
    return `<button type="button" class="small-button" data-sort="${likes?'likes':'library'}">${icon('tune')}${esc(orderLabels[likes?likeSort:librarySort] || orderLabels.default)}</button>`;
  }
  function filterLibrary(list) {
    const terms = libraryFilter.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return ordered(terms.length ? list.filter(item=>{
      const content = [item.title,item.name,item.artist,item.album,item.year].join(' ').toLocaleLowerCase();
      return terms.every(t=>content.includes(t));
    }) : list,librarySort);
  }
  function libraryTools() {
    const tiles = ['albums','artists','playlists'].includes(state.libraryTab);
    return `<div class="catalog-tools"><label class="liked-filter">${icon('search')}<input type="search" autocomplete="off" id="library-filter" placeholder="Поиск в этом разделе" aria-label="Поиск в этом разделе" value="${attr(libraryFilter)}"></label>
      ${sortButton(false)}
      ${tiles ? `<div class="layout-options"><button data-layout="grid" aria-pressed="${collectionView==='grid'}" title="Сетка" aria-label="Сетка"><svg viewBox="0 0 20 20" fill="currentColor"><path d="M2 2h7v7H2zm9 0h7v7h-7zM2 11h7v7H2zm9 0h7v7h-7z"/></svg></button>
        <button data-layout="list" aria-pressed="${collectionView==='list'}" title="Список" aria-label="Список">${icon('queue')}</button></div>`:''}</div>`;
  }
  let filterTimer;
  view.addEventListener('input',e=>{
    if (e.target.id!=='library-filter') return;
    clearTimeout(filterTimer);
    const input=e.target;
    filterTimer=setTimeout(()=>{
      if (!input.isConnected || state.view!=='library') return;
      const position=input.selectionStart;
      libraryFilter=input.value;
      const focus = document.activeElement===input;
      renderCurrentView();
      if (focus && $('#library-filter')) {
        $('#library-filter').focus({preventScroll:true});
        $('#library-filter').setSelectionRange(position,position);
      }
    },120);
  });
  function searchLanding() {
    const history=queries.length ? `<section class="searching"><div class="desk-head"><h2>Недавние запросы</h2><button class="small-button" data-clear-search>Очистить</button></div>
      <div class="query-chips">${queries.map((q,i)=>`<span><button data-query-index="${i}">${icon('history')}${esc(q)}</button><button data-remove-query="${i}" aria-label="Убрать запрос">${icon('close')}</button></span>`).join('')}</div></section>`:'';
    const moods=vibes;
    const artists=new Map();
    for(const track of state.history.concat(state.likes)) {
      const name=hooks.trackPolicy(track)?.artist?.split(',')[0].trim();
      if(!name || artists.has(name)) continue;
      artists.set(name,track);
      if(artists.size===6) break;
    }
    const artistStrip=[...artists].map(([name,t])=>`<button type="button" class="discovery-artist" ${t.artistId?'data-action="open-artist" data-id="'+attr(t.artistId)+'"':'data-action="mood" data-query="'+attr(name)+'"'}>
        <span style="${coverStyle(t.cover)}">${t.cover?'':icon('note')}</span><strong>${esc(name)}</strong></button>`).join('');
    return `<section class="discover"><div class="section-head"><div><h1 class="page-title">Что послушаем?</h1>
      <p class="page-subtitle">Найдите трек, альбом, артиста или плейлист. Можно вставить ссылку Яндекс Музыки.</p></div></div>
      ${history}
      <section><h2>По настроению</h2><div class="mood-grid audio-genres">${moods.map(([label,sub,q],n)=>`<button type="button" class="mood-card" data-vibe="${n}">
          <svg viewBox="0 0 106 88" aria-hidden="true">${Array.from({length:11},(_,i)=>
            `<ellipse cx="${48+i}" cy="${27+i*3.4}" rx="${30+n*1.6-i*.65}" ry="${13+n*1.5}" transform="rotate(${(n-1.6)*26+i*5} 53 44)"/>`).join('')}</svg>
          <strong>${label}</strong><small>${sub}</small></button>`).join('')}</div></section>
      ${artistStrip?`<section><h2>Из вашей музыки</h2><div class="artist-strip">${artistStrip}</div></section>`:''}
      <div id="recent-shelf" class="recommendations"></div></section>`;
  }

  function rememberQuery(text) {
    const value=text.trim();
    if (!value || value.length>160 || /^https?:/i.test(value)) return;
    queries=[value,...queries.filter(item=>item.toLowerCase()!==value.toLowerCase())].slice(0,10);
    save('queries',queries);
  }
  function searchPage() {
    const query=state.searchQuery.trim();
    if (!query) {view.innerHTML=searchLanding();refreshRecent();return;}
    const header=`<div class="section-head"><h1 class="page-title">${esc(query)}</h1></div>`;
    if (state.loadingSearch) {
      view.innerHTML = header+'<div role="status" class="result-loading">Ищем музыку…</div>';
      return;
    }
    const items = Object.assign({artists:[],albums:[],playlists:[]},state.searchExtra,{tracks:state.searchResults});
    const names={all:'Все',tracks:'Треки',artists:'Артисты',albums:'Альбомы',playlists:'Плейлисты'};
    const keys=Object.keys(names).filter(k=>k==='all'||items[k]?.length);
    if (!keys.includes(resultTab)) resultTab='all';
    if (keys.length===1) {
      view.innerHTML=header+app.emptyState({icon:icon('search'),title:'Ничего не найдено',text:'Проверьте название трека или имя исполнителя.'});
      return;
    }
    const tabs=`<div class="tab-bar">${keys.map(k=>`<button data-result="${k}" class="tab-button ${k===resultTab?'is-active':''}">${names[k]}${k==='all'?'':' · '+items[k].length}</button>`).join('')}</div>`;
    const sections=keys.slice(1).filter(k=>resultTab==='all'||resultTab===k).map(k=>{
      const limit=resultTab==='all'?6:items[k].length;
      const section=k==='tracks' ? `<div class="track-list">${items[k].slice(0,limit).map((t,i)=>trackRow(t,i,'search')).join('')}</div>` :
        hooks.artistCards(items[k],{albums:'open-album',artists:'open-artist',playlists:'open-playlist'}[k],limit);
      return `<section class="result-section"><div class="desk-head"><h2>${names[k]}</h2>${limit<items[k].length?`<button class="small-button" data-result="${k}">Все · ${items[k].length}</button>`:''}</div>${section}</section>`;
    }).join('');
    view.innerHTML=header+tabs+sections;
  }
  view.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if (!button) return;
    const data=button.dataset;
    if (data.pin) flipPin(data.pin);
    if (button.matches('.layout-options [data-layout]')) {
      collectionView=data.layout;
      save('collectionView',collectionView);
      renderCurrentView();
    }
    if (data.sort) {
      const likes=data.sort==='likes', tracks=likes || ['tracks','dislikes'].includes(state.libraryTab);
      menu(button,Object.entries(orderLabels).filter(([id])=>tracks || id==='default'||id==='title'||(id==='artist'&&state.libraryTab==='albums')).map(([id,label])=>[label,()=>{
        if (likes) { likeSort=id;save('likesSort',id); }
        else librarySort=id;
        renderCurrentView();
      }]));
    }
    if (data.result) { resultTab=data.result;renderCurrentView();view.scrollTop=0; }
    if (data.queryIndex!=null) {
      search.value=queries[Number(data.queryIndex)];
      search.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    }
    if (data.clearSearch!=null || data.removeQuery!=null) {
      queries=data.clearSearch!=null?[]:queries.filter((_,i)=>i!==Number(data.removeQuery));
      save('queries',queries);
      renderCurrentView();
    }
  });
  Object.assign(hooks,{
    searchPage, rememberQuery, resetResults:()=>{resultTab='all';},
    sortLikes:list=>ordered(list,likeSort), sortButton, filterLibrary, libraryTools, pinButton,
    libraryLayout:()=>collectionView, clearFilter:()=>{libraryFilter='';librarySort='default';},
    recordPlay, prepareWave, refreshRecent
  });


  const trackForms = new Intl.PluralRules('ru');
  hooks.countTracks = value => {
    const n=Number(value)||0;
    return n.toLocaleString('ru-RU')+' '+({one:'трек',few:'трека'}[trackForms.select(n)]||'треков');
  };
  hooks.compactPlaylistActions = () => {
    if (libraryFilter.trim() && !view.querySelector('.library-list .library-item,.track-row,.artist-tile')) {
      const blank=view.querySelector('.empty-state,.artist-cards-grid');
      const message=document.createElement('p');
      message.className='no-matches';
      message.textContent='Совпадений нет. Попробуйте другой запрос.';
      if (blank) blank.replaceWith(message);
      else view.querySelector('.catalog-tools')?.after(message);
    }
    for (const btn of view.querySelectorAll('.library-title-button')) btn.title=btn.textContent;
    for (const group of view.querySelectorAll('.collection-page .library-item .library-actions')) {
      const controls=[...group.querySelectorAll('button:not([data-extra-action="playlist-play"],.collection-like)')];
      if (!controls.length || group.querySelector('[data-options]')) continue;
      const more=document.createElement('button');
      more.type='button';
      more.className='route';
      more.dataset.options='';
      more.title='Действия с плейлистом';
      more.setAttribute('aria-label',more.title);
      more.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
      more.onclick=()=>menu(more,controls.map(el=>[el.textContent.trim(),()=>el.click()]));
      controls.forEach(el=>el.hidden=true);
      group.append(more);
    }
  };
  hooks.refineWave = () => {
    if (state.waveQueue || !state.likes.length || state.myWave!==initialWave) return;
    state.myWave=waveBatch(rawWave);
    rememberWave(state.myWave);
    if (state.view==='home' && !rawWave.length && state.myWave.length) {desktopHome();return;}
  };
  view.addEventListener('click',event=>{
    if (!event.target.closest('[data-more-catalog]')) return;
    state.catalogVisible=(state.catalogVisible || 300)+300;
    renderCurrentView();
  });



  const drawer = document.createElement('aside');
  drawer.id = 'queue-drawer';
  drawer.inert = true;
  drawer.setAttribute('aria-label','Очередь воспроизведения');
  shell.append(drawer);
  $('#desk-queue').setAttribute('aria-controls',drawer.id);
  $('#desk-queue').setAttribute('aria-expanded','false');
  hooks.toggleQueue=showQueue;
  let pageSize = 60, moving = -1;
  function closeDrawer() {
    drawer.inert = true;
    $('#desk-queue').setAttribute('aria-expanded','false');
    shell.classList.remove('drawer-open');
  }
  function showQueue() {
    if (!drawer.inert) return closeDrawer();
    pageSize = 60;
    drawer.inert = false;
    $('#desk-queue').setAttribute('aria-expanded','true');
    shell.classList.add('drawer-open');
    refreshDrawer();

  }
  function refreshDrawer() {
    if (drawer.inert) return;
    const top=drawer.querySelector('.drawer-content')?.scrollTop || 0;
    const start=Math.max(0,state.queueIndex);
    const tracks=state.queue.slice(start,start+pageSize);
    const remaining = Math.max(0,state.queue.length-start-1);
    drawer.innerHTML=`<header><h2>Очередь</h2></header>
      <div class="drawer-content">${tracks.length?tracks.map((t,i)=>{
        const safe=hooks.trackPolicy(t);
        return (i===0?'<h3>Сейчас играет</h3>':i===1?`<h3>Дальше · ${remaining}</h3>`:'')+
        `<div class="drawer-row" data-position="${start+i}" draggable="${i>0}">
          <button data-jump class="drawer-play"><span style="${coverStyle(t.cover)}">${icon(i===0&&!app.audio.paused?'pause':'play')}</span>
          <span>${hooks.csrTitle(t)}<small>${esc(safe.artist)}</small></span></button>
          ${i===0?`<time>${formatTime(t.duration)}</time>`:`<button class="route" data-up title="Включить следующим" ${i===1?'disabled':''}>${icon('prev')}</button><button class="route" data-remove title="Убрать">${icon('close')}</button>`}
        </div>`;
      }).join(''):'<p>Включите трек или микс, чтобы увидеть очередь.</p>'}
      ${remaining>=pageSize?'<button class="small-button" data-extend>Ещё треки</button>':''}</div>`;
    drawer.querySelector('.drawer-content').scrollTop=top;
  }
  function moveQueued(from,to) {
    if (from<=state.queueIndex || to<=state.queueIndex || from===to || from>=state.queue.length || to>=state.queue.length) return;
    const [item]=state.queue.splice(from,1);
    state.queue.splice(to,0,item);
    if (!state.settings.shuffle) state.queueSource=state.queue.slice();
    app.savePlayback();
    refreshDrawer();
  }
  drawer.onclick = event => {
    const btn=event.target.closest('button');
    if (!btn) return;
    const index=Number(btn.closest('[data-position]')?.dataset.position);


    if (btn.hasAttribute('data-extend')) {pageSize+=60;refreshDrawer();}
    if (!state.queue[index]) return;
    if (btn.hasAttribute('data-up')) moveQueued(index,state.queueIndex+1);
    if (btn.hasAttribute('data-jump')) playTrack(state.queue[index],state.queue,{keepOrder:true});
    if (btn.hasAttribute('data-remove')) app.onAction('queue-remove',{dataset:{trackId:state.queue[index].id}});
  };
  drawer.ondragstart = e=>{
    moving=Number(e.target.closest('[data-position]')?.dataset.position);
    if (!(moving>state.queueIndex)) return e.preventDefault();
    e.dataTransfer.effectAllowed='move';
  };
  drawer.ondragover = e=>{
    const row=e.target.closest('[data-position]');
    if (moving<=state.queueIndex || !row || Number(row.dataset.position)<=state.queueIndex) return;
    e.preventDefault();
    for (const el of drawer.querySelectorAll('.drop-here')) el.classList.remove('drop-here');
    row.classList.add('drop-here');
  };
  drawer.ondrop = e=>{
    e.preventDefault();
    const row=e.target.closest('[data-position]');
    if (row) moveQueued(moving,Number(row.dataset.position));
    moving=-1;
  };
  drawer.ondragend = ()=>{moving=-1; drawer.querySelector('.drop-here')?.classList.remove('drop-here');};
  document.addEventListener('keydown',e=>{
    if (e.key==='Escape' && !drawer.inert && !state.fullscreenOpen && !document.querySelector(':popover-open,dialog[open],#overlay-host .modal')) closeDrawer();
  });
  const volume=$('#volume');
  let previousVolume=70;
  function adjustVolume(value) {
    volume.value=String(Math.min(100,Math.max(0,Math.round(value))));
    volume.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function mute() {
    if (Number(volume.value)>0) { previousVolume=Number(volume.value);adjustVolume(0); }
    else adjustVolume(previousVolume);
  }
  for(const area of $$('.volume-wrap,.fs-volume')) {
    const speaker=area.querySelector('svg');
    const btn=document.createElement('button');
    btn.className='mute-control';
    btn.title='Включить или выключить звук';
    btn.setAttribute('aria-label',btn.title);
    speaker.before(btn);
    btn.append(speaker);
    btn.onclick=mute;
    area.addEventListener('wheel',event=>{
      event.preventDefault();
      adjustVolume(Number(volume.value)-Math.sign(event.deltaY)*(event.shiftKey?1:4));
    },{passive:false});
  }
  function volumeState(value) {
    $$('.mute-control').forEach(button=>{
      button.setAttribute('aria-pressed',String(Number(value)===0));
      button.title=Number(value)===0?'Включить звук':'Громкость '+value+'%';
    });
  }
  const speedButton = document.createElement('button');
  speedButton.title='Скорость воспроизведения';
  speedButton.id='quick-speed';
  $('#desk-queue').before(speedButton);
  function speedState(){
    speedButton.textContent=(Number(state.settings.speed)||1)+'×';
    speedButton.classList.toggle('is-active',Number(state.settings.speed)!==1);
  }
  speedButton.onclick = ()=> menu(speedButton,[.5,.75,1,1.15,1.25,1.5,1.75,2,2.5,3].map(rate=>[
    (rate===Number(state.settings.speed)?'✓  ':'')+rate+'×',()=>{
      state.settings.speed=rate;
      app.applyAudioSettings();
      app.scheduleSettingsSave();
      if (state.view==='settings') renderCurrentView();
    }
  ]));
  const tooltip=document.createElement('output');
  tooltip.className='timeline-hint';
  tooltip.hidden=true;
  document.body.append(tooltip);
  for(const input of [$('#progress'),$('#fs-progress')]) {
    input.onpointermove = event=>{
      if (!state.current) return;
      const rect=input.getBoundingClientRect();
      const f=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
      const ms=Number.isFinite(app.audio.duration)?app.audio.duration*1000:state.current.duration;
      tooltip.textContent=formatTime(ms*f);
      tooltip.hidden=false;
      tooltip.style.left=event.clientX+'px';
      tooltip.style.top=rect.top-32+'px';
    };
    input.onpointerleave=input.onpointercancel=input.onblur=()=>{tooltip.hidden=true;};
  }
  function rowTrack(row) {
    const btn=row.querySelector('.row-play');
    return btn && app.findTrack(btn.dataset.trackId,btn.dataset.list);
  }
  view.addEventListener('contextmenu',event=>{
    const row=event.target.closest('.track-row');
    const track=row && rowTrack(row);
    if (!track) return;
    event.preventDefault();
    const {clientX:left,clientY:top}=event;
    trackMenu({getBoundingClientRect:()=>({left,top,bottom:top})},track);
  });
  view.addEventListener('click',event=>{
    const row=event.target.closest('.track-row');
    if (!row || event.target.closest('button,input,a,select,[data-extra-action]')) return;
    const t=rowTrack(row);
    if (event.target.closest('.row-album') && t?.albumId) hooks.openAlbum(t.albumId);
    else row.querySelector('.row-play')?.click();
  });
  $('#player-title').onclick=()=>state.current?.albumId?hooks.openAlbum(state.current.albumId):hooks.openFullscreen(true);
  $('#player-artist').onclick=()=>{if (state.current?.artistId) hooks.openArtist(state.current.artistId);};
  $('#player').addEventListener('contextmenu',e=>{
    if (!state.current || !e.target.closest('.player-track')) return;
    e.preventDefault();
    trackMenu($('.player-track'),state.current);
  });
  Object.assign(hooks,{refreshDrawer,volumeState,speedState});



  const keys=window.meowHotkeys;
  let bindings=keys.normalize(), unavailable=[], editor=null;
  function refreshKeyHints(){
    const hint=$('.search-box kbd');
    if(hint){
      hint.textContent=keys.format(bindings.local.search);
      hint.hidden=!bindings.local.search;
    }
    const summary=$('#hotkey-summary');
    if(summary) summary.textContent=hooks.hotkeySummary();
  }
  hooks.hotkeySummary=()=>{
    if(unavailable.length) return 'Windows не удалось назначить сочетаний: '+unavailable.length+'. Откройте настройки клавиш.';
    const count=scope=>Object.values(bindings[scope]).filter(Boolean).length;
    return 'В приложении · '+count('local')+'　 В фоновом режиме · '+(state.settings.globalHotkeys?count('global'):'выключено');
  };
  hooks.loadHotkeys=()=>{
    bindings=keys.normalize(state.settings.hotkeys);
    refreshKeyHints();
    if(state.settings.globalHotkeys) api.hotkeyStatus().then(result=>{
      if(!Array.isArray(result) || !result.length || !state.settings.globalHotkeys) return;
      unavailable=result;
      refreshKeyHints();
      toast('Часть горячих клавиш занята. Проверьте раздел «Горячие клавиши».',true);
    }).catch(()=>{});
  };

  function seekBy(delta){
    const audio=app.audio;
    if(!Number.isFinite(audio.duration) || !audio.duration) return;
    audio.currentTime=Math.max(0,Math.min(audio.duration,audio.currentTime+delta));
  }
  function inView(action){
    if(state.fullscreenOpen) hooks.openFullscreen(false);
    action();
  }
  const commands={
    play:()=>app.togglePlayPause(), prev:()=>app.playNext(-1), next:()=>app.playNext(1),
    backward:()=>seekBy(-10), forward:()=>seekBy(10),
    volumeDown:()=>adjustVolume(Number(volume.value)-5), volumeUp:()=>adjustVolume(Number(volume.value)+5),
    mute, shuffle:()=>app.toggleShuffleMode(), repeat:()=>app.cycleRepeatMode(),
    like:()=>$('.action-like').click(), dislike:()=>$('#dislike-button').click(),
    wave:()=>app.onAction('play-my-wave'),
    search:()=>inView(()=>{switchView('search');search.focus();search.select();}),
    settings:()=>inView(()=>switchView('settings')),
    lyrics:()=>state.fullscreenOpen?$('#fs-text').click():hooks.openFullscreen(true,true),
    fullscreen:()=>hooks.openFullscreen(!state.fullscreenOpen),
    queue:()=>inView(showQueue),
    pageBack:()=>inView(()=>travel(-1)), pageForward:()=>inView(()=>travel(1))
  };
  function localKey(event){
    if(event.defaultPrevented || event.isComposing || $('dialog[open],:popover-open,.themed-select-menu,#overlay-host .modal')) return;
    const target=event.target;
    if(target?.isContentEditable || target?.closest?.('input,textarea,select,[role=textbox]')) return;
    if(['Space','Enter'].includes(event.code) && target?.closest?.('button,[role=button],a') && target.matches(':focus-visible')) return;
    const combo=keys.fromEvent(event);
    if(!combo) return;
    const action=Object.keys(bindings.local).find(id=>bindings.local[id]===combo);
    if(!action) return;
    event.preventDefault();
    if(state.settings.globalHotkeys && Object.values(bindings.global).includes(combo) && !unavailable.some(x=>x.combo===combo)) return;
    if(event.repeat && !['volumeDown','volumeUp','backward','forward'].includes(action)) return;
    commands[action]();
  }
  document.addEventListener('keydown',localKey);
  if(api.onHotkey) api.onHotkey(payload=>{
    const action=payload?.action;
    if(!Object.hasOwn(commands,action)) return;
    if(editor?.node.open){
      if(editor.recording && payload.combo) editor.assign(payload.combo);
      return;
    }
    commands[action]();
  });
  view.addEventListener('click',event=>{
    if(event.target.closest('[data-keys-open]')) openKeys();
  });
  function openKeys(){
    if(editor?.node.open) return;
    const draft=keys.normalize(bindings);
    const node=dialog('Горячие клавиши',`
      <div class="key-scope"><button data-scope="local" aria-pressed="true">В приложении</button>
        <button data-scope="global" aria-pressed="false">В фоновом режиме</button></div>
      <div class="key-hint"><span></span><input type="checkbox" class="switch" aria-label="Глобальные горячие клавиши" ${state.settings.globalHotkeys?'checked':''}></div>
      <div class="key-list"></div>
      <div class="key-message" role="status" aria-live="polite"></div>
      <footer><button class="key-reset">По умолчанию</button><button class="key-cancel">Отмена</button>
        <button class="key-save">Сохранить</button></footer>`);
    node.classList.add('key-editor');
    const list=node.querySelector('.key-list'),message=node.querySelector('.key-message');
    const enabled=node.querySelector('.switch'),saveButton=node.querySelector('.key-save');
    let scope='local',saving=false;
    const session=editor={node,recording:null,assign};
    function say(text,error=false){
      message.classList.toggle('key-error',error);
      message.textContent=text;
    }
    function row(id){
      const combo=draft[scope][id];
      const listening=session.recording===id;
      const label=keys.labels[id];
      return `<div class="key-row${listening?' listening':''}">
        <span>${label}</span>
        <button class="key-combo" data-record="${id}" aria-label="${label}. ${keys.format(combo)||'Назначить'}" aria-pressed="${listening}">
          ${listening?'Нажмите клавиши…':combo ? combo.split('+').map(k=>'<kbd>'+esc(keys.format(k))+'</kbd>').join('<i>+</i>'):'<small>Назначить</small>'}
        </button>
        <button class="key-clear" data-clear="${id}" aria-label="Убрать сочетание для команды «${label}»" title="Убрать сочетание" ${!combo?'disabled':''}>${icon('close')}</button>
      </div>`;
    }
    function paint(focus){
      const top=list.scrollTop;
      for(const b of node.querySelectorAll('[data-scope]')) b.setAttribute('aria-pressed',String(b.dataset.scope===scope));
      node.querySelector('.key-hint span').textContent=scope==='global'?'Глобальные горячие клавиши работают и при свёрнутом окне.':'Выберите команду и нажмите новое сочетание. Раскладка клавиатуры не важна.';
      enabled.hidden=scope!=='global';
      list.innerHTML=keys.groups.map(([title,items])=>{
        const rows=items.filter(([id])=>Object.hasOwn(draft[scope],id));
        return rows.length?'<h3>'+title+'</h3>'+rows.map(([id])=>row(id)).join(''):'';
      }).join('');
      list.scrollTop=top;
      if(focus) list.querySelector('[data-record="'+focus+'"]')?.focus({preventScroll:true});
    }
    function conflictText(combo,taken){
      const where=taken.scope==='global'?'в фоновом режиме':'в приложении';
      return keys.format(combo)+' уже назначено для «'+keys.labels[taken.id]+'» '+where+'.';
    }
    function assign(combo){
      const id=session.recording;
      if(!id || saving) return;
      const issue=keys.problem(combo,scope);
      if(issue) return say(issue,true);
      const taken=keys.conflict(draft,scope,id,combo);
      if(taken) return say(conflictText(combo,taken),true);
      draft[scope][id]=combo;
      session.recording=null;
      paint(id);
      say('«'+keys.labels[id]+'» — '+(keys.format(combo)||'без сочетания'));
    }
    function cancelRecord(){
      if(!session.recording) return;
      const id=session.recording;
      session.recording=null;
      paint(id);say('');
    }
    function record(event){
      if(!node.open || !session.recording) return;
      event.stopImmediatePropagation();
      if(event.code==='Tab') {cancelRecord();return;}
      event.preventDefault();
      if(event.key==='Escape') return cancelRecord();
      if(event.repeat || event.isComposing || /^(Control|Shift|Alt|Meta)(Left|Right)$/.test(event.code)) return;
      const combo=keys.fromEvent(event);
      if(!combo) return say('Выберите букву, цифру, стрелку или функциональную клавишу.',true);
      assign(combo);
    }
    window.addEventListener('keydown',record,true);
    window.addEventListener('blur',cancelRecord);
    node.addEventListener('close',()=>{
      window.removeEventListener('keydown',record,true);
      window.removeEventListener('blur',cancelRecord);
      if(editor===session) editor=null;
    });
    node.addEventListener('cancel',event=>{
      if(saving || session.recording) {event.preventDefault();cancelRecord();}
    });
    node.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button || saving) return;
      const data=button.dataset;
      if(data.record){
        session.recording=session.recording===data.record?null:data.record;
        paint(data.record);
        say(session.recording?'Нажмите сочетание. Esc отменяет запись.':'');
      }else if(data.clear){
        session.recording=data.clear;
        assign('');
      }else if(data.scope){
        session.recording=null;scope=data.scope;paint();list.scrollTop=0;
        say(scope==='global' && unavailable.length?'Заняты в Windows — '+unavailable.map(x=>keys.format(x.combo)).join(', '):'',scope==='global' && !!unavailable.length);
      }else if(button.classList.contains('key-reset')){
        session.recording=null;
        draft[scope]=keys.defaults(scope);
        paint();say('Восстановлены стандартные сочетания этой вкладки.');
      }else if(button.classList.contains('key-cancel')) node.close();
    });
    enabled.onchange=()=>{ cancelRecord();say(enabled.checked?'Фоновые команды включатся после сохранения.':'Фоновые команды отключатся после сохранения.'); };
    saveButton.onclick=async()=>{
      if(saving) return;
      cancelRecord();
      for(const tab of ['local','global']) for(const [id,combo] of Object.entries(draft[tab])){
        const taken=keys.conflict(draft,tab,id,combo);
        if(taken){
          scope=tab;paint(id);list.querySelector('[data-record="'+id+'"]').scrollIntoView({block:'nearest'});
          return say(conflictText(combo,taken),true);
        }
      }
      saving=true;node.inert=true;
      try{
        if (state.saveTimer) app.flushSettings();
        const patch={globalHotkeys:enabled.checked,hotkeys:draft};
        const result=await api.configureHotkeys(patch);
        if(!result?.ok){
          if(result?.failed?.length){
            const {action,combo}=result.failed[0];
            scope='global';paint();
            list.querySelector('[data-record="'+action+'"]')?.scrollIntoView({block:'nearest'});
            return say(keys.format(combo)+' занято или недоступно в Windows. Выберите другое сочетание для «'+keys.labels[action]+'».',true);
          }
          return say(result?.error||'Не удалось сохранить горячие клавиши.',true);
        }
        bindings=draft;
        Object.assign(state.settings,patch);
        unavailable=[];
        refreshKeyHints();
        node.close();
        toast('Горячие клавиши сохранены');
      }catch(_){say('Не удалось сохранить горячие клавиши.',true);}
      finally{node.inert=false;saving=false;}
    };
    paint();
    if(unavailable.length) node.querySelector('[data-scope=global]').click();
  }




})();



window.__volnaApp.boot();
