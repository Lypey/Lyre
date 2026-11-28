'use strict';
// Lyre's island: a notch at the top of the screen with the song playing in Lyre or Spotify,
// a calendar + timer, quick controls and status widgets. island.html#settings is its settings window.
const TAURI = window.__TAURI__;
const invoke = TAURI?.core?.invoke ?? (async () => { throw new Error('not in Lyre'); });
const emit = (n, p) => TAURI?.event?.emit(n, p);
const listen = (n, f) => TAURI?.event?.listen(n, e => f(e.payload));
const win = TAURI?.window?.getCurrentWindow?.();
const $ = s => document.querySelector(s);

// ================= settings (shared by both windows; gp.* like the rest of Lyre's settings) =================
const KEY = 'gp.island';
const DEF = {
  on: true, mode: 'fixed', open: 'hover', songPeek: true, h24: true, seconds: false,
  theme: 'dark', opacity: 94, accent: '#1ed760', radius: 14,
  source: 'both', pillArt: true, bars: true,
  weather: true, city: '', unit: 'c', left: ['weather', 'ram'], right: ['battery', 'cpu'],
  calendar: true, controls: true, hud: true,
};
const WIDGETS = { weather: 'Weather', cpu: 'CPU', ram: 'RAM', disk: 'Disk', battery: 'Battery', volume: 'Volume', date: 'Date' };
const load = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEF }; } };
let C = load();
function save(patch) { C = { ...C, ...patch }; localStorage.setItem(KEY, JSON.stringify(C)); emit('island-settings', C); }

// tiny element helper: h('div', { class: 'x', onclick }, ...children)
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false).map(k => k instanceof Node ? k : document.createTextNode(k)));
  return el;
}
const P = {
  play: 'M8 5v14l11-7z', pause: 'M6 5h4v14H6zm8 0h4v14h-4z', next: 'M5 6l8.5 6L5 18zm10 0h2.5v12H15z', prev: 'M19 6l-8.5 6L19 18zM6.5 6H9v12H6.5z',
  music: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3z', cal: 'M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2zM5 9h14v11H5z',
  grid: 'M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z', vol: 'M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z',
  gear: 'M19.1 12.9a7 7 0 0 0 0-1.8l2-1.6a.5.5 0 0 0 .1-.6l-1.9-3.3a.5.5 0 0 0-.6-.2l-2.4 1a7 7 0 0 0-1.6-.9l-.4-2.5a.5.5 0 0 0-.5-.4h-3.8a.5.5 0 0 0-.5.4l-.4 2.5a7 7 0 0 0-1.6.9l-2.4-1a.5.5 0 0 0-.6.2L2.7 8.9a.5.5 0 0 0 .1.6l2 1.6a7 7 0 0 0 0 1.8l-2 1.6a.5.5 0 0 0-.1.6l1.9 3.3c.1.2.4.3.6.2l2.4-1c.5.4 1 .7 1.6.9l.4 2.5c0 .2.2.4.5.4h3.8c.2 0 .4-.2.5-.4l.4-2.5a7 7 0 0 0 1.6-.9l2.4 1c.2.1.5 0 .6-.2l1.9-3.3a.5.5 0 0 0-.1-.6zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z',
  left: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z', right: 'M8.6 7.4 10 6l6 6-6 6-1.4-1.4 4.6-4.6z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v3h-2zm0 19h2v3h-2zM1 11h3v2H1zm19 0h3v2h-3zM4.2 2.8l2.1 2.1-1.4 1.4-2.1-2.1zm14.9 14.9 2.1 2.1-1.4 1.4-2.1-2.1zM2.8 19.8l2.1-2.1 1.4 1.4-2.1 2.1zM17.7 4.9l2.1-2.1 1.4 1.4-2.1 2.1z',
  moon: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z', cloud: 'M19 18H7a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 19 18z',
  rain: 'M18 14H7a4.5 4.5 0 1 1 1-8.9A5.5 5.5 0 0 1 18.4 7 3.5 3.5 0 0 1 18 14zM8 16l-1.5 4h1.6L9.6 16zm4 0-1.5 4h1.6l1.5-4zm4 0-1.5 4h1.6l1.5-4z',
  snow: 'M18 14H7a4.5 4.5 0 1 1 1-8.9A5.5 5.5 0 0 1 18.4 7 3.5 3.5 0 0 1 18 14zM8 17h2v2H8zm4 2h2v2h-2zm4-2h2v2h-2z', bolt: 'M18 12H7a4.5 4.5 0 1 1 1-8.9A5.5 5.5 0 0 1 18.4 5 3.5 3.5 0 0 1 18 12zM12 13l-3 5h3l-1 4 4-6h-3l1.5-3z',
  fog: 'M3 8h18v2H3zm2 4h14v2H5zm-2 4h18v2H3z', notch: 'M2 5h20v3h-5.5l-1.5 3H9L7.5 8H2z', open: 'M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  info: 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', island: 'M3 4h18v3a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z', puzzle: 'M20 11h-1.5V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5h-4a2 2 0 0 0-2 2v3.8h1.5a2.7 2.7 0 0 1 0 5.4H1.5V20a2 2 0 0 0 2 2h3.8v-1.5a2.7 2.7 0 0 1 5.4 0V22h3.8a2 2 0 0 0 2-2v-4H20a2.5 2.5 0 0 0 0-5z',
};
const svg = (n, cls) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); if (cls) s.setAttribute('class', cls); s.innerHTML = `<path d="${P[n]}"/>`; return s; };
const fmt = s => !isFinite(s) || s < 0 ? '0:00' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function applyLook() {
  const r = document.documentElement;
  r.classList.toggle('light', C.theme === 'light');
  const a = clamp(C.opacity, 30, 100) / 100;
  r.style.setProperty('--bg', C.theme === 'light' ? `rgba(246,246,248,${a})` : `rgba(0,0,0,${a})`);
  r.style.setProperty('--acc', C.accent);
  r.style.setProperty('--r', C.radius + 'px');
}

if (location.hash === '#settings') settingsPage(); else island();

// ================= the island =================
function island() {
  const isl = $('#isl'), row = $('#row'), panel = $('#panel');
  isl.hidden = false;
  const S = {
    open: false, tab: 'music', hud: 0, hover: false,
    lyre: null, sp: null, spArt: '', spKey: '', last: null, // last: which source played most recently
    stats: {}, wx: null, month: new Date(),
    timer: { total: 300, left: 300, end: 0, done: false },
  };
  let dragging = false; // a volume slider is being dragged

  // ---------- music: Lyre (events from the main window) and Spotify (polled through Windows) ----------
  const wants = src => C.source === 'both' || C.source === src;
  function current() {
    const l = wants('lyre') && S.lyre?.title ? S.lyre : null, s = wants('spotify') && S.sp?.title ? S.sp : null;
    if (l?.playing) return l; if (s?.playing) return s;
    return (S.last === 'spotify' ? s || l : l || s) || null;
  }
  const posOf = m => m ? Math.min(m.dur || Infinity, m.pos + (m.playing ? (Date.now() - m.at) / 1000 : 0)) : 0;
  let songKey = '';
  function onMusic() {
    const m = current(), key = m ? `${m.src}|${m.title}|${m.artist}` : '';
    if (m?.playing) S.last = m.src;
    if (key && songKey && key !== songKey && C.songPeek && !S.open && !S.hover) peek('music', 4000);
    songKey = key;
    soft();
  }
  listen('lyre-now', p => { S.lyre = p && { ...p, src: 'lyre', at: Date.now() }; onMusic(); });

  function control(a, v) {
    const m = current(); if (!m) return;
    if (m.src === 'lyre') emit('island-cmd', { a, v });
    else invoke('spotify_control', { action: a, pos: v ?? null }).catch(() => {}).then(() => setTimeout(poll, 250));
    if (a === 'toggle') { m.pos = posOf(m); m.at = Date.now(); m.playing = !m.playing; render(); } // feels instant; the next update corrects it
    if (a === 'seek') { m.pos = v; m.at = Date.now(); render(); }
  }

  // ---------- system stats + Spotify, once a second ----------
  let lastVol = null;
  let polling = false;
  async function poll() {
    if (polling) return; // a slow answer must not stack up more calls behind it
    polling = true;
    let st; try { st = await invoke('island_stats'); } catch { return; } finally { polling = false; }
    if (dragging) { st.volume = S.stats.volume; if (st.spotify && S.sp) st.spotify.volume = S.sp.volume; } // the slider being dragged wins
    S.stats = st;
    if (st.volume != null && lastVol != null && st.volume !== lastVol && C.hud && !S.open) { S.hud = Date.now() + 1600; render(); setTimeout(render, 1650); }
    lastVol = st.volume;
    const sp = st.spotify;
    S.sp = sp && sp.title ? { ...sp, src: 'spotify', at: Date.now(), art: S.spArt } : null;
    const k = sp ? sp.title + '|' + sp.artist : '';
    if (k !== S.spKey) {
      S.spKey = k; S.spArt = '';
      if (k) setTimeout(() => invoke('spotify_art').then(a => { if (S.spKey === k) { S.spArt = a || ''; if (S.sp) S.sp.art = S.spArt; render(); } }).catch(() => {}), 400); // Spotify sets the cover a moment after the title
    }
    onMusic();
  }

  // ---------- weather (Open-Meteo, no account needed) ----------
  let wxPlace = null;
  async function weather() {
    if (!C.weather || !C.city.trim()) { S.wx = null; return render(); }
    try {
      if (wxPlace?.q !== C.city) {
        const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(C.city.trim())}`)).json();
        const r = g.results?.[0]; if (!r) { S.wx = null; return render(); }
        wxPlace = { q: C.city, lat: r.latitude, lon: r.longitude, name: r.name };
      }
      const j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${wxPlace.lat}&longitude=${wxPlace.lon}&current=temperature_2m,weather_code,is_day${C.unit === 'f' ? '&temperature_unit=fahrenheit' : ''}`)).json();
      S.wx = { t: Math.round(j.current.temperature_2m), code: j.current.weather_code, day: j.current.is_day, place: wxPlace.name };
    } catch { S.wx = null; } // offline: hide it until the next try
    render();
  }
  const wxIcon = w => { const c = w.code; return c === 0 || c === 1 ? (w.day ? 'sun' : 'moon') : c <= 3 ? 'cloud' : c <= 48 ? 'fog' : c >= 95 ? 'bolt' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : 'rain'; };

  // ---------- timer ----------
  const T = S.timer;
  const tLeft = () => T.end ? Math.max(0, (T.end - Date.now()) / 1000) : T.left;
  setInterval(() => { if (T.end && Date.now() >= T.end) { T.end = 0; T.left = 0; T.done = true; chime(); peek('cal', 8000); } }, 250);
  function chime() {
    try {
      const a = new AudioContext(), t = a.currentTime;
      [0, .35, .7].forEach((d, i) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = [880, 1108, 1318][i]; g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.25, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .5); o.connect(g).connect(a.destination); o.start(t + d); o.stop(t + d + .55); });
    } catch {}
  }

  // ---------- open / close ----------
  const SIZES = { music: [380, 168], cal: [430, 236], ctl: [380, 246] };
  const tabs = () => ['music', C.calendar && 'cal', C.controls && 'ctl'].filter(Boolean);
  // The window is a fixed see-through strip; only the island itself catches the mouse (see island.rs).
  let lastHit = '';
  function size(w, h, tucked) {
    isl.style.setProperty('--w', w + 'px'); isl.style.setProperty('--h', h + 'px');
    const r = dragging ? [0, 0, innerWidth, innerHeight] : [(innerWidth - w) / 2 - 12, 0, w + 24, tucked ? 6 : h]; // + the two ears
    const k = r.join(); if (k !== lastHit) { lastHit = k; invoke('island_hit', { x: r[0], y: r[1], w: r[2], h: r[3] }).catch(() => {}); }
  }
  let peekT;
  function peek(tab, ms) { clearTimeout(peekT); setOpen(true, tab); peekT = setTimeout(() => { if (!S.hover) setOpen(false); }, ms); }
  function setOpen(v, tab) {
    if (v && !S.open) isl.classList.remove('settled');
    S.open = v;
    if (v) S.tab = tabs().includes(tab) ? tab : tabs().includes(S.tab) ? S.tab : 'music';
    render();
  }
  // the wobble plays once as it opens; switching tabs while open just glides
  isl.addEventListener('transitionend', e => { if (e.target === isl && S.open) isl.classList.add('settled'); });
  const firstTab = () => current() ? 'music' : tabs()[1] || 'music';
  let hoverT, leaveT;
  isl.addEventListener('mouseenter', () => {
    S.hover = true; clearTimeout(leaveT); clearTimeout(peekT);
    if (C.open === 'hover' && !S.open) hoverT = setTimeout(() => setOpen(true, firstTab()), 140);
    render();
  });
  isl.addEventListener('mouseleave', () => {
    S.hover = false; clearTimeout(hoverT);
    leaveT = setTimeout(() => { if (!dragging && !S.hover) setOpen(false); }, 350);
    render();
  });
  $('#pill').addEventListener('click', () => { if (!S.open) setOpen(true, firstTab()); });

  // ---------- rendering ----------
  // Parts that change every tick (clock, progress, timer, sliders) are marked data-d and filled in place,
  // so the rest is only rebuilt when it really changes: no flicker, no lost hovers or clicks.
  const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(C.seconds && { second: '2-digit' }), hour12: !C.h24 });
  const dyn = (tag, d, props = {}) => h(tag, { ...props, 'data-d': d });
  const img = (src, cls) => h('img', { class: cls, src, alt: '' });
  const battery = () => { const b = S.stats.battery; if (b == null) return null; return h('span', { class: 'w', title: `Battery ${b}%${S.stats.charging ? ', charging' : ''}` }, h('span', { class: `batt${b <= 20 ? ' low' : ''}${S.stats.charging ? ' chg' : ''}` }, h('i', { style: `width:${b}%` })), h('span', { class: 'n' }, `${b}%`)); };
  function widget(k) {
    const st = S.stats;
    if (k === 'weather') return S.wx?.t != null ? h('span', { class: 'w', title: S.wx.place }, svg(wxIcon(S.wx)), `${S.wx.t}°${C.unit.toUpperCase()}`) : null;
    if (k === 'battery') return battery();
    if (k === 'volume') return st.volume != null ? h('span', { class: 'w' }, svg('vol'), h('span', { class: 'n' }, `${st.volume}%`)) : null;
    if (k === 'date') return h('span', { class: 'w' }, new Date().toLocaleDateString([], { weekday: 'short', day: 'numeric' }));
    const v = st[k]; return v != null ? h('span', { class: 'w' }, h('b', {}, k === 'disk' ? 'C:' : k.toUpperCase()), h('span', { class: 'n' }, `${v}%`)) : null;
  }
  const bars = (n, playing) => h('span', { class: `bars${playing ? '' : ' paused'}`, 'aria-hidden': 'true' }, Array.from({ length: n }, () => h('i')));
  const progress = (d, onSeek) => h('div', { class: 'track', onclick: e => { const r = e.currentTarget.getBoundingClientRect(); onSeek(clamp((e.clientX - r.left) / r.width, 0, 1)); } }, dyn('i', d));

  function pillRow() {
    const m = current(), hud = S.hud > Date.now() && S.stats.volume != null;
    if (hud) return [h('div', { class: 'hud' }, svg('vol'), progress('hud', () => {}), dyn('span', 'hudn', { class: 'clock n' }))];
    const timer = T.end ? h('span', { class: 'w' }, svg('cal'), dyn('span', 'timer')) : null;
    const playing = !!m?.playing;
    return [
      playing && C.pillArt && (m.art ? img(m.art, 'mini-art') : h('span', { class: 'mini-art' })),
      h('div', { class: 'side' }, C.left.map(widget)), dyn('span', 'clock', { class: 'clock' }), h('div', { class: 'side' }, timer, C.right.map(widget)),
      playing && C.bars && bars(4, true)];
  }

  function head() {
    const t = tabs();
    return h('div', { class: 'head' },
      h('div', { class: 'tabs' }, t.length > 1 && t.map(k => h('button', { class: `ib${S.tab === k ? ' on' : ''}`, title: { music: 'Music', cal: 'Calendar & timer', ctl: 'Controls' }[k], 'aria-label': { music: 'Music', cal: 'Calendar and timer', ctl: 'Controls' }[k], onclick: () => { S.tab = k; render(); } }, svg({ music: 'music', cal: 'cal', ctl: 'grid' }[k])))),
      dyn('span', 'clock', { class: 'clock' }),
      h('div', { class: 'right' }, battery(), h('button', { class: 'ib', title: 'Island settings', 'aria-label': 'Island settings', onclick: () => invoke('island_settings') }, svg('gear'))));
  }

  function musicView() {
    const m = current();
    if (!m) return h('div', { class: 'view' }, h('div', { class: 'empty' }, h('div', {}, 'Nothing playing',
      h('div', { class: 'row' }, wants('lyre') && h('button', { class: 'chip', onclick: () => invoke('island_open_lyre') }, 'Open Lyre'), wants('spotify') && h('button', { class: 'chip', onclick: () => invoke('island_open_spotify') }, 'Open Spotify')))));
    return h('div', { class: 'view' },
      h('div', { class: 'music' },
        m.art ? img(m.art, 'art') : h('div', { class: 'art' }, svg('music')),
        h('div', { class: 'meta' },
          h('div', { class: 't ell', title: m.title }, m.title), h('div', { class: 'a ell' }, m.artist || 'Unknown artist'),
          h('div', { class: 'src-row' },
            h('button', { class: 'src', title: `Open ${m.src === 'lyre' ? 'Lyre' : 'Spotify'}`, onclick: () => invoke(m.src === 'lyre' ? 'island_open_lyre' : 'island_open_spotify') }, m.src === 'lyre' ? 'Lyre' : 'Spotify'),
            C.bars && bars(5, m.playing)),
          h('div', { class: 'ctl' },
            h('button', { title: 'Previous', 'aria-label': 'Previous', onclick: () => control('prev') }, svg('prev')),
            h('button', { class: 'play', title: m.playing ? 'Pause' : 'Play', 'aria-label': m.playing ? 'Pause' : 'Play', onclick: () => control('toggle') }, svg(m.playing ? 'pause' : 'play')),
            h('button', { title: 'Next', 'aria-label': 'Next', onclick: () => control('next') }, svg('next'))))),
      h('div', { class: 'prog' }, dyn('span', 'pos'), progress('fill', f => { const c = current(); if (c?.dur) control('seek', f * c.dur); }), h('span', {}, fmt(m.dur))));
  }

  function calView() {
    const now = new Date(), M = S.month, y = M.getFullYear(), mo = M.getMonth();
    const first = (new Date(y, mo, 1).getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate(), prevDays = new Date(y, mo, 0).getDate();
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = i - first + 1, inM = d >= 1 && d <= days;
      if (i >= 35 && first + days <= 35) break;
      cells.push(h('i', { class: !inM ? 'out' : y === now.getFullYear() && mo === now.getMonth() && d === now.getDate() ? 'today' : null }, inM ? d : d < 1 ? prevDays + d : d - days));
    }
    const run = !!T.end;
    const setT = s => { T.total = T.left = s; T.end = 0; T.done = false; render(); };
    return h('div', { class: 'view cal' },
      h('div', {},
        h('div', { class: 'cal-head' }, h('span', {}, M.toLocaleDateString([], { month: 'long', year: 'numeric' })),
          h('button', { class: 'ib', title: 'Previous month', 'aria-label': 'Previous month', onclick: () => { S.month = new Date(y, mo - 1, 1); render(); } }, svg('left')),
          h('button', { class: 'ib', title: 'Next month', 'aria-label': 'Next month', onclick: () => { S.month = new Date(y, mo + 1, 1); render(); } }, svg('right'))),
        h('div', { class: 'days' }, ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => h('span', { class: 'dn' }, d)), cells)),
      h('div', { class: `timer${T.done ? ' done' : ''}` },
        dyn('div', 'timer', { class: 'big' }),
        h('div', { class: 'row' },
          h('button', { class: 'chip pri', onclick: () => { if (run) { T.left = tLeft(); T.end = 0; } else if (T.left > 0) { T.end = Date.now() + T.left * 1000; T.done = false; } render(); } }, run ? 'Pause' : 'Start'),
          h('button', { class: 'chip', onclick: () => setT(T.total) }, 'Reset')),
        h('div', { class: 'presets' }, [5, 15, 25, 50].map(n => h('button', { onclick: () => setT(n * 60) }, `${n}m`)))));
  }

  // ---------- volume: the playing music (Lyre's own volume, or Spotify in the Windows mixer) and the whole PC ----------
  const musicVol = () => { const m = current(); return m?.src === 'lyre' ? m.vol ?? null : m?.src === 'spotify' ? m.volume ?? null : null; };
  function setMusicVol(v) {
    const m = current(); if (!m) return;
    if (m.src === 'lyre') { m.vol = v; emit('island-cmd', { a: 'vol', v }); }
    else { m.volume = v; invoke('set_spotify_volume', { v }).catch(() => {}); }
    fill(panel);
  }
  function setSysVol(v) { S.stats.volume = lastVol = v; fill(panel); invoke('set_volume', { v }).catch(() => {}); }
  function slider(d, label, get, set) {
    const drag = v => { dragging = v; size(...sizeNow()); };
    return h('div', { class: 'slide' }, h('span', { class: 'ell' }, label),
      dyn('input', d, { type: 'range', class: 'vol', min: 0, max: 100, step: 1, 'aria-label': `${label} volume`,
        oninput: e => set(+e.target.value), onpointerdown: () => drag(true), onpointerup: () => drag(false), onlostpointercapture: () => drag(false),
        onwheel: e => { e.preventDefault(); set(clamp((get() ?? 0) + (e.deltaY < 0 ? 2 : -2), 0, 100)); } }),
      dyn('span', d + 'n', { class: 'n' }));
  }
  function ctlView() {
    const m = current(), modes = ['fixed', 'smart', 'peek'];
    return h('div', { class: 'view' },
      h('div', { class: 'tiles' },
        h('button', { class: 'tile', onclick: () => save({ mode: modes[(modes.indexOf(C.mode) + 1) % 3] }) }, svg('notch'), h('span', {}, h('b', {}, 'Notch mode'), h('small', {}, cap(C.mode)))),
        h('button', { class: `tile${C.theme === 'light' ? '' : ' off'}`, onclick: () => save({ theme: C.theme === 'light' ? 'dark' : 'light' }) }, svg(C.theme === 'light' ? 'sun' : 'moon'), h('span', {}, h('b', {}, 'Theme'), h('small', {}, cap(C.theme)))),
        h('button', { class: 'tile off', onclick: () => invoke('island_open_lyre') }, svg('music'), h('span', {}, h('b', {}, 'Lyre'), h('small', {}, S.lyre?.playing ? 'Playing' : 'Open'))),
        h('button', { class: 'tile off', onclick: () => invoke('island_open_spotify') }, svg('open'), h('span', {}, h('b', {}, 'Spotify'), h('small', {}, S.sp ? (S.sp.playing ? 'Playing' : 'Paused') : 'Open')))),
      musicVol() != null && slider('mvol', m.src === 'lyre' ? 'Lyre' : 'Spotify', musicVol, setMusicVol),
      S.stats.volume != null && slider('svol', 'System', () => S.stats.volume, setSysVol));
  }

  // fills the parts that change every tick
  function fill(root) {
    const m = current();
    for (const el of root.querySelectorAll('[data-d]')) {
      const d = el.dataset.d;
      if (d === 'clock') el.textContent = clock();
      else if (d === 'timer') el.textContent = fmt(Math.ceil(tLeft()));
      else if (d === 'pos') el.textContent = fmt(posOf(m));
      else if (d === 'fill') el.style.width = `${m?.dur ? clamp(posOf(m) / m.dur, 0, 1) * 100 : 0}%`;
      else if (d === 'hud') el.style.width = `${S.stats.volume ?? 0}%`;
      else if (d === 'hudn') el.textContent = `${S.stats.volume ?? 0}%`;
      else if (d === 'mvol' || d === 'svol') {
        const v = (d === 'mvol' ? musicVol() : S.stats.volume) ?? 0;
        if (!(dragging && document.activeElement === el) && +el.value !== v) el.value = v;
        el.style.setProperty('--p', el.value + '%');
      } else if (d === 'mvoln' || d === 'svoln') el.textContent = `${(d === 'mvoln' ? musicVol() : S.stats.volume) ?? 0}%`;
    }
  }
  // swaps in freshly built content only when it differs from what's shown
  const shown = new WeakMap();
  function put(box, kids) {
    const tmp = h('div', {}, kids), html = tmp.innerHTML;
    if (shown.get(box) !== html) { shown.set(box, html); box.replaceChildren(...tmp.childNodes); }
    fill(box);
  }
  const isVisible = () => C.mode === 'fixed' || S.open || S.hover || S.hud > Date.now() || (C.mode === 'smart' && !!(current()?.playing || T.end || T.done));
  const sizeNow = () => S.open ? [...SIZES[S.tab], false] : [Math.max(row.offsetWidth, 120), 32, !isVisible()];
  function render() {
    applyLook();
    isl.classList.toggle('open', S.open);
    isl.classList.toggle('hidden', !isVisible());
    put(row, pillRow().flat().filter(Boolean));
    if (S.open) {
      panel.style.width = SIZES[S.tab][0] + 'px';
      put(panel, [head(), { music: musicView, cal: calView, ctl: ctlView }[S.tab]()]);
    }
    size(...sizeNow());
  }
  // redraws that nobody asked for wait while a mouse button is down, so they can't swallow a click
  let down = false;
  addEventListener('pointerdown', () => { down = true; }, true);
  addEventListener('pointerup', () => setTimeout(() => { down = false; }), true);
  function soft() { if (!down) render(); }
  setInterval(soft, 500); // clock, widgets, progress

  // ---------- visualizer: the bars follow how loud the playing app (Lyre or Spotify) is right now ----------
  const lv = [0, 0, 0, 0, 0], hist = [];
  let busy = false, lo = 1, hi = 0;
  setInterval(async () => {
    const groups = document.querySelectorAll('.bars:not(.paused)');
    if (!groups.length || busy || document.hidden) return;
    busy = true;
    let l; try { l = await invoke('audio_levels', { src: current()?.src || 'lyre' }); } catch { l = [0, 0, 0]; } finally { busy = false; }
    const [p, L, R] = l;
    // scale to this song's own quiet and loud moments (they adapt within a few seconds), so the bars
    // move as much at 15% volume as at 100%, and loud, evenly mastered songs still show their beat
    hi = Math.max(p, hi * .99); lo = Math.min(p, lo * 1.01 + 1e-5); // relative steps: works the same for quiet and loud music
    const norm = x => p < .001 ? 0 : clamp((x - lo) / Math.max(hi - lo, hi * .1), 0, 1); // .001: silence
    hist.unshift(norm(p)); hist.length = 5;
    const now = [norm(L), hist[2] ?? 0, hist[0], hist[4] ?? 0, norm(R)]; // left, a moment ago, now, a little longer ago, right
    now.forEach((v, i) => { lv[i] = Math.max(v, lv[i] * .75); }); // jumps up fast, falls back smoothly
    for (const g of groups) g.querySelectorAll('i').forEach((e, i) => { e.style.transform = `scaleY(${(.15 + .85 * lv[(i + (g.children.length === 4 ? 1 : 0)) % 5]).toFixed(2)})`; });
  }, 50);

  async function show() { if (!C.on) return win?.hide(); if (win && !(await win.isVisible())) await win.show(); render(); }
  listen('island-settings', c => {
    const old = C; C = { ...DEF, ...c };
    if (old.city !== C.city || old.unit !== C.unit || old.weather !== C.weather) weather();
    if (S.open && !tabs().includes(S.tab)) S.tab = 'music';
    show();
  });
  show();
  emit('island-hello'); // Lyre answers with the song it has loaded
  setInterval(poll, 1000); poll();
  setInterval(weather, 15 * 60e3); weather();
}
const cap = s => s[0].toUpperCase() + s.slice(1);

// ================= settings window =================
function settingsPage() {
  document.body.classList.add('set');
  const root = $('#settings'); root.hidden = false;
  applyLook();
  let page = 'general';
  const toggle = (k, label, hint) => h('div', { class: 'sr' }, h('div', { class: 'txt' }, h('b', {}, label), hint && h('small', {}, hint)),
    h('button', { class: `sw${C[k] ? ' on' : ''}`, role: 'switch', 'aria-checked': String(!!C[k]), 'aria-label': label, onclick: () => { save({ [k]: !C[k] }); draw(); } }));
  const seg = (k, label, hint, opts) => h('div', { class: 'sr' }, h('div', { class: 'txt' }, h('b', {}, label), hint && h('small', {}, hint)),
    h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, opts.map(([v, l]) => h('button', { class: C[k] === v ? 'on' : null, role: 'radio', 'aria-checked': String(C[k] === v), onclick: () => { save({ [k]: v }); draw(); } }, l))));
  const range = (k, label, hint, min, max, unit) => { const val = h('span', { class: 'val' }, C[k] + unit);
    return h('div', { class: 'sr' }, h('div', { class: 'txt' }, h('b', {}, label), hint && h('small', {}, hint)),
      h('input', { type: 'range', min, max, value: C[k], 'aria-label': label, oninput: e => { save({ [k]: +e.target.value }); val.textContent = e.target.value + unit; applyLook(); } }), val); };
  const row = (label, hint, ...ctl) => h('div', { class: 'sr' }, h('div', { class: 'txt' }, h('b', {}, label), hint && h('small', {}, hint)), ...ctl);
  function widgets(side) {
    const list = C[side], free = Object.keys(WIDGETS).filter(k => !C.left.includes(k) && !C.right.includes(k));
    return h('div', { class: 'wid' }, h('span', { class: 'lbl' }, side),
      list.map((k, i) => h('span', { class: 'chip' }, WIDGETS[k],
        i > 0 && h('button', { title: 'Move left', 'aria-label': `Move ${WIDGETS[k]} left`, onclick: () => { const l = [...list]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; save({ [side]: l }); draw(); } }, '‹'),
        h('button', { title: `Move to the ${side === 'left' ? 'right' : 'left'} side`, 'aria-label': `Move ${WIDGETS[k]} to the other side`, onclick: () => { const o = side === 'left' ? 'right' : 'left'; save({ [side]: list.filter(x => x !== k), [o]: [...C[o], k] }); draw(); } }, '⇄'),
        h('button', { title: 'Remove', 'aria-label': `Remove ${WIDGETS[k]}`, onclick: () => { save({ [side]: list.filter(x => x !== k) }); draw(); } }, '×'))),
      free.length > 0 && h('select', { 'aria-label': `Add a widget on the ${side}`, onchange: e => { if (e.target.value) { save({ [side]: [...list, e.target.value] }); draw(); } } },
        h('option', { value: '' }, '+ Add'), free.map(k => h('option', { value: k }, WIDGETS[k]))));
  }
  const PAGES = {
    general: ['General', 'island', () => [
      h('h4', {}, 'Island'),
      toggle('on', 'Show the island', 'The notch at the top of your screen. It closes with Lyre.'),
      seg('mode', 'Notch mode', 'Fixed: always there. Smart: only while music or a timer is running. Peek: tucked away until you point at the top of the screen.', [['fixed', 'Fixed'], ['smart', 'Smart'], ['peek', 'Peek']]),
      seg('open', 'Open the island', 'How the island expands.', [['hover', 'On hover'], ['click', 'On click']]),
      toggle('songPeek', 'Show new songs', 'Opens the island for a few seconds when the song changes.'),
      h('h4', {}, 'Clock'),
      toggle('h24', '24-hour clock'), toggle('seconds', 'Show seconds')]],
    look: ['Appearance', 'sun', () => [
      h('h4', {}, 'Appearance & theme'),
      seg('theme', 'Theme mode', 'Colours of the island.', [['dark', 'Dark'], ['light', 'Light']]),
      range('opacity', 'Background opacity', 'Lower lets your wallpaper show through.', 30, 100, '%'),
      range('radius', 'Corner roundness', null, 6, 24, 'px'),
      row('Accent colour', 'Playing bars and switches.', h('input', { type: 'color', value: C.accent, 'aria-label': 'Accent colour', oninput: e => { save({ accent: e.target.value }); applyLook(); } }),
        h('button', { class: 'btn', onclick: () => { save({ accent: DEF.accent }); applyLook(); draw(); } }, 'Reset'))]],
    music: ['Music', 'music', () => [
      h('h4', {}, 'Now playing'),
      seg('source', 'Music from', 'The island shows whichever of these is playing.', [['both', 'Lyre & Spotify'], ['lyre', 'Lyre only'], ['spotify', 'Spotify only']]),
      toggle('pillArt', 'Album cover in the notch', 'While a song plays.'),
      toggle('bars', 'Visualizer', 'Bars that move with the music, beside the clock and on the music card.'),
      h('small', { class: 'mute', style: 'display:block;padding:6px 4px' }, 'Spotify: works with the Spotify app for Windows (desktop or Microsoft Store), no sign-in needed. Spotify in a web browser isn\'t shown.')]],
    modules: ['Modules', 'puzzle', () => [
      h('h4', {}, 'Weather'),
      toggle('weather', 'Weather', 'From Open-Meteo. Sends only the city name below.'),
      C.weather && row('City', 'For example London or Tokyo.', h('input', { type: 'text', value: C.city, maxlength: 80, placeholder: 'Your city', 'aria-label': 'City', onchange: e => save({ city: e.target.value.trim() }) })),
      C.weather && seg('unit', 'Units', null, [['c', '°C'], ['f', '°F']]),
      h('h4', {}, 'Status widgets'),
      h('div', { class: 'sr', style: 'flex-direction:column;align-items:stretch;gap:10px' }, widgets('left'), widgets('right')),
      h('h4', {}, 'Panels & overlays'),
      toggle('calendar', 'Calendar & timer', 'A month view and a countdown timer with a chime.'),
      toggle('controls', 'Controls', 'Notch mode, theme, Lyre, Spotify and the volume slider.'),
      toggle('hud', 'Volume overlay', 'Shows the volume in the island when it changes.')]],
    about: ['About', 'info', () => [
      h('div', { class: 'about' }, h('img', { src: 'lyre.svg', alt: '' }), h('div', {}, h('b', { style: 'font-size:16px' }, 'Lyre island'), h('div', { class: 'mute' }, 'Comes with Lyre. Shows what Lyre or Spotify is playing.'))),
      row('Settings', 'Put every island setting back to how it started.', h('button', { class: 'btn danger', onclick: () => { save({ ...DEF }); applyLook(); draw(); } }, 'Reset all')),
      row('Lyre', null, h('button', { class: 'btn', onclick: () => invoke('island_open_lyre') }, 'Open Lyre'))]],
  };
  function draw() {
    const main = root.querySelector('main'), top = main?.scrollTop || 0;
    root.replaceChildren(
      h('nav', {}, Object.entries(PAGES).map(([k, [name, ic]]) => h('button', { class: page === k ? 'on' : null, onclick: () => { page = k; draw(); } }, svg(ic), name))),
      h('main', {}, PAGES[page][2]()));
    root.querySelector('main').scrollTop = top;
  }
  draw();
}
