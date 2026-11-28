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

  let dragging = false; // the volume slider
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
    if (!(S.open && S.tab === 'ctl')) soft(); // the controls panel only changes when you use it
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
  async function poll() {
    let st; try { st = await invoke('island_stats'); } catch { return; }
    S.stats = st;
    if (st.volume != null && lastVol != null && st.volume !== lastVol && C.hud && !S.open && !dragging) { S.hud = Date.now() + 1600; render(); setTimeout(render, 1650); }
    lastVol = st.volume;
    if (S.open && S.tab === 'ctl' && !dragging && st.volume != null) showVol(st.volume);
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
        const r = g.results?.[0]; if (!r) { S.wx = { err: 'City not found' }; return render(); }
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
  function timerTick() {
    if (T.end && Date.now() >= T.end) { T.end = 0; T.left = 0; T.done = true; chime(); peek('cal', 8000); }
  }
  setInterval(timerTick, 250);
  function chime() {
    try {
      const a = new AudioContext(), t = a.currentTime;
      [0, .35, .7].forEach((d, i) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = [880, 1108, 1318][i]; g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.25, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .5); o.connect(g).connect(a.destination); o.start(t + d); o.stop(t + d + .55); });
    } catch {}
  }

  // ---------- open / close, sizing ----------
  const SIZES = { music: [380, 168], cal: [430, 236], ctl: [380, 214] };
  const tabs = () => ['music', C.calendar && 'cal', C.controls && 'ctl'].filter(Boolean);
  let fitTok = 0, curW = 0, curH = 0, want = '';
  // the window grows before the island animates bigger and shrinks after it animates smaller;
  // winH < h when the island is tucked away (only a thin strip of window is left to catch the mouse)
  function size(w, h, winH = h) {
    const pw = parseFloat(isl.style.getPropertyValue('--w')) || w, ph = parseFloat(isl.style.getPropertyValue('--h')) || h;
    isl.style.setProperty('--w', w + 'px'); isl.style.setProperty('--h', h + 'px');
    const W = w + 24, k = W + 'x' + winH; // + the two ears
    if (k === want) return; want = k;
    const tok = ++fitTok, fit = (a, b) => { curW = a; curH = b; invoke('island_fit', { width: a, height: b }).catch(() => {}); };
    // the wobble overshoots by up to ~23% of the change: keep that much room until it settles (.75 s)
    const roomW = Math.ceil(Math.abs(w - pw) * .25), roomH = winH === h ? Math.ceil(Math.abs(h - ph) * .25) : 0;
    fit(Math.max(W + roomW, curW), Math.max(winH + roomH, curH));
    setTimeout(() => tok === fitTok && fit(W, winH), 780);
  }
  let peekT;
  function peek(tab, ms) { clearTimeout(peekT); setOpen(true, tab); peekT = setTimeout(() => { if (!S.hover) setOpen(false); }, ms); }
  function setOpen(v, tab) {
    S.open = v;
    if (v) S.tab = tabs().includes(tab) ? tab : S.tab in SIZES && tabs().includes(S.tab) ? S.tab : 'music';
    render();
  }
  let hoverT, leaveT;
  isl.addEventListener('mouseenter', () => {
    S.hover = true; clearTimeout(leaveT); clearTimeout(peekT);
    if (C.open === 'hover' && !S.open) hoverT = setTimeout(() => setOpen(true, current() ? 'music' : tabs()[1] || 'music'), 140);
    else if (isl.classList.contains('hidden')) render();
  });
  isl.addEventListener('mouseleave', () => { S.hover = false; clearTimeout(hoverT); leaveT = setTimeout(() => { if (!dragging) setOpen(false); }, 350); render(); });
  $('#pill').addEventListener('click', () => { if (!S.open) setOpen(true, current() ? 'music' : tabs()[1] || 'music'); });

  // ---------- rendering ----------
  const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(C.seconds && { second: '2-digit' }), hour12: !C.h24 });
  const battery = () => { const b = S.stats.battery; if (b == null) return null; return h('span', { class: 'w', title: `Battery ${b}%${S.stats.charging ? ', charging' : ''}` }, h('span', { class: `batt${b <= 20 ? ' low' : ''}${S.stats.charging ? ' chg' : ''}` }, h('i', { style: `width:${b}%` })), `${b}%`); };
  function widget(k) {
    const st = S.stats;
    if (k === 'weather') return S.wx?.t != null ? h('span', { class: 'w', title: S.wx.place }, svg(wxIcon(S.wx)), `${S.wx.t}°${C.unit.toUpperCase()}`) : null;
    if (k === 'battery') return battery();
    if (k === 'volume') return st.volume != null ? h('span', { class: 'w' }, svg('vol'), `${st.volume}%`) : null;
    if (k === 'date') return h('span', { class: 'w' }, new Date().toLocaleDateString([], { weekday: 'short', day: 'numeric' }));
    const v = st[k]; return v != null ? h('span', { class: 'w' }, h('b', {}, k === 'disk' ? 'C:' : k.toUpperCase()), `${v}%`) : null;
  }
  const bars = playing => h('span', { class: `bars${playing ? '' : ' paused'}` }, h('i'), h('i'), h('i'), h('i'));
  const progress = (pos, dur, onSeek) => h('div', { class: 'track', onclick: e => { const r = e.currentTarget.getBoundingClientRect(); onSeek(clamp((e.clientX - r.left) / r.width, 0, 1)); } }, h('i', { style: `width:${dur ? clamp(pos / dur, 0, 1) * 100 : 0}%` }));

  function pillRow() {
    const m = current(), hud = S.hud > Date.now() && S.stats.volume != null;
    if (hud) return [h('div', { class: 'hud' }, svg('vol'), progress(S.stats.volume, 100, () => {}), h('span', { class: 'clock' }, `${S.stats.volume}%`))];
    const timer = T.end ? h('span', { class: 'w' }, svg('cal'), fmt(tLeft())) : null;
    if (m?.playing) return [
      C.pillArt && (m.art ? h('img', { class: 'mini-art', src: m.art, alt: '' }) : h('span', { class: 'mini-art' })),
      h('span', { class: 'clock' }, clock()), timer, C.bars && bars(true)];
    return [h('div', { class: 'side' }, C.left.map(widget)), h('span', { class: 'clock' }, clock()), h('div', { class: 'side' }, timer, C.right.map(widget))];
  }

  function head() {
    const t = tabs();
    return h('div', { class: 'head' },
      h('div', { class: 'tabs' }, t.length > 1 && t.map(k => h('button', { class: `ib${S.tab === k ? ' on' : ''}`, title: { music: 'Music', cal: 'Calendar & timer', ctl: 'Controls' }[k], onclick: () => { S.tab = k; render(); } }, svg({ music: 'music', cal: 'cal', ctl: 'grid' }[k])))),
      h('span', { class: 'clock' }, clock()),
      h('div', { class: 'right' }, battery(), h('button', { class: 'ib', title: 'Island settings', onclick: () => invoke('island_settings') }, svg('gear'))));
  }

  function musicView() {
    const m = current();
    if (!m) return h('div', { class: 'view' }, h('div', { class: 'empty' }, h('div', {}, 'Nothing playing',
      h('div', { class: 'row' }, wants('lyre') && h('button', { class: 'chip', onclick: () => invoke('island_open_lyre') }, 'Open Lyre'), wants('spotify') && h('button', { class: 'chip', onclick: () => invoke('island_open_spotify') }, 'Open Spotify')))));
    const pos = posOf(m);
    return h('div', { class: 'view' },
      h('div', { class: 'music' },
        m.art ? h('img', { class: 'art', src: m.art, alt: '' }) : h('div', { class: 'art' }, svg('music')),
        h('div', { class: 'meta' },
          h('div', { class: 't ell', title: m.title }, m.title), h('div', { class: 'a ell' }, m.artist || 'Unknown artist'),
          h('button', { class: 'src', title: `Open ${m.src === 'lyre' ? 'Lyre' : 'Spotify'}`, onclick: () => invoke(m.src === 'lyre' ? 'island_open_lyre' : 'island_open_spotify') }, m.src === 'lyre' ? 'Lyre' : 'Spotify'),
          h('div', { class: 'ctl' },
            h('button', { title: 'Previous', onclick: () => control('prev') }, svg('prev')),
            h('button', { class: 'play', title: m.playing ? 'Pause' : 'Play', onclick: () => control('toggle') }, svg(m.playing ? 'pause' : 'play')),
            h('button', { title: 'Next', onclick: () => control('next') }, svg('next'))))),
      h('div', { class: 'prog' }, h('span', {}, fmt(pos)), progress(pos, m.dur, f => control('seek', f * m.dur)), h('span', {}, fmt(m.dur))));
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
    const left = tLeft(), run = !!T.end;
    const setT = s => { T.total = T.left = s; T.end = 0; T.done = false; render(); };
    return h('div', { class: 'view cal' },
      h('div', {},
        h('div', { class: 'cal-head' }, h('span', {}, M.toLocaleDateString([], { month: 'long', year: 'numeric' })),
          h('button', { class: 'ib', title: 'Previous month', onclick: () => { S.month = new Date(y, mo - 1, 1); render(); } }, svg('left')),
          h('button', { class: 'ib', title: 'Next month', onclick: () => { S.month = new Date(y, mo + 1, 1); render(); } }, svg('right'))),
        h('div', { class: 'days' }, ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => h('span', { class: 'dn' }, d)), cells)),
      h('div', { class: `timer${T.done ? ' done' : ''}` },
        h('div', { class: 'big' }, fmt(Math.ceil(left))),
        h('div', { class: 'row' },
          h('button', { class: 'chip pri', onclick: () => { if (run) { T.left = tLeft(); T.end = 0; } else if (T.left > 0) { T.end = Date.now() + T.left * 1000; T.done = false; } render(); } }, run ? 'Pause' : 'Start'),
          h('button', { class: 'chip', onclick: () => setT(T.total) }, 'Reset')),
        h('div', { class: 'presets' }, [5, 15, 25, 50].map(n => h('button', { onclick: () => setT(n * 60) }, `${n}m`)))));
  }

  function ctlView() {
    const vol = S.stats.volume, modes = ['fixed', 'smart', 'peek'];
    const volIn = h('input', { type: 'range', class: 'vol', min: 0, max: 100, step: 1, value: vol ?? 0, style: `--p:${vol ?? 0}%`, 'aria-label': 'Volume',
      oninput: e => setVol(+e.target.value), onpointerdown: () => { dragging = true; }, onpointerup: () => { dragging = false; }, onlostpointercapture: () => { dragging = false; },
      onwheel: e => { e.preventDefault(); setVol(clamp((S.stats.volume ?? 0) + (e.deltaY < 0 ? 2 : -2), 0, 100)); } });
    return h('div', { class: 'view' },
      h('div', { class: 'tiles' },
        h('button', { class: 'tile', onclick: () => { save({ mode: modes[(modes.indexOf(C.mode) + 1) % 3] }); render(); } }, svg('notch'), h('span', {}, h('b', {}, 'Notch mode'), h('small', {}, cap(C.mode)))),
        h('button', { class: `tile${C.theme === 'light' ? '' : ' off'}`, onclick: () => { save({ theme: C.theme === 'light' ? 'dark' : 'light' }); applyLook(); render(); } }, svg(C.theme === 'light' ? 'sun' : 'moon'), h('span', {}, h('b', {}, 'Theme'), h('small', {}, cap(C.theme)))),
        h('button', { class: 'tile off', onclick: () => invoke('island_open_lyre') }, svg('music'), h('span', {}, h('b', {}, 'Lyre'), h('small', {}, S.lyre?.playing ? 'Playing' : 'Open'))),
        h('button', { class: 'tile off', onclick: () => invoke('island_open_spotify') }, svg('open'), h('span', {}, h('b', {}, 'Spotify'), h('small', {}, S.sp ? (S.sp.playing ? 'Playing' : 'Paused') : 'Open')))),
      vol != null && h('div', { class: 'slide' }, svg('vol'), volIn, h('span', { class: 'vol-n' }, `${vol}%`)));
  }
  // moves the slider in place (rebuilding the panel mid-drag would drop the slider out from under the mouse)
  function showVol(v) { const el = panel.querySelector('.vol'); if (!el) return; if (+el.value !== v) el.value = v; el.style.setProperty('--p', v + '%'); panel.querySelector('.vol-n').textContent = v + '%'; }
  function setVol(v) { S.stats.volume = lastVol = v; showVol(v); invoke('set_volume', { v }).catch(() => {}); }

  function render() {
    applyLook();
    const m = current();
    const visible = C.mode === 'fixed' || S.open || S.hover || S.hud > Date.now() || (C.mode === 'smart' && (m?.playing || T.end || T.done));
    isl.classList.toggle('open', S.open);
    isl.classList.toggle('hidden', !visible);
    row.replaceChildren(...pillRow().flat().filter(Boolean));
    if (S.open) {
      const [w, ht] = SIZES[S.tab];
      panel.style.width = w + 'px';
      panel.replaceChildren(head(), { music: musicView, cal: calView, ctl: ctlView }[S.tab]());
      size(w, ht);
    } else {
      size(Math.max(row.offsetWidth, 120), 32, visible ? 32 : 6);
    }
  }
  // redraws that nobody asked for wait while a mouse button is down, so they can't swallow a click
  let down = false;
  addEventListener('pointerdown', () => { down = true; }, true);
  addEventListener('pointerup', () => setTimeout(() => { down = false; }), true);
  function soft() { if (!down) render(); }
  setInterval(() => { if (!S.open || S.tab === 'cal' && T.end || S.tab === 'music' && current()?.playing) soft(); }, 500); // clock, widgets, progress

  async function show() { if (!C.on) return win?.hide(); if (win && !(await win.isVisible())) win.show(); render(); }
  listen('island-settings', c => {
    const old = C; C = { ...DEF, ...c };
    if (old.city !== C.city || old.unit !== C.unit || old.weather !== C.weather) weather();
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
      toggle('bars', 'Playing animation', 'The little moving bars beside the clock.'),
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
