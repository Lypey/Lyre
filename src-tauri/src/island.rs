//! The island: a small always-on-top window at the top of the screen (ui/island.html).
//! Lyre's own song comes from the main window as events; Spotify is read through Windows' media controls.
//!
//! The window never changes size (resizing it mid-animation made the island jump and flicker).
//! It's a fixed see-through strip at the top of the screen that lets clicks through everywhere
//! except over the island itself: the page reports where the island is (`island_hit`) and a
//! small thread switches click-through on and off as the mouse moves in and out of it.
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// The island window's size in CSS pixels: room for the biggest panel plus its wobble.
const WIN_W: f64 = 600.0;
const WIN_H: f64 = 320.0;
/// Where the island is inside the window (x, y, width, height in CSS pixels).
static HIT: Mutex<(f64, f64, f64, f64)> = Mutex::new((0.0, 0.0, 0.0, 0.0));

/// When the island page last checked in (it asks for `island_stats` every second).
static BEAT: Mutex<Option<std::time::Instant>> = Mutex::new(None);
/// Set by `island_reopen`: the watchdog rebuilds the island on its next check.
static REOPEN: AtomicBool = AtomicBool::new(false);

/// Starts the island and the thread that runs hit-testing and the watchdog.
pub fn create(app: &AppHandle) -> tauri::Result<()> {
    build(app)?;
    let app = app.clone();
    std::thread::spawn(move || watch(app));
    Ok(())
}

/// Creates the island window without taking the focus from Lyre; the page hides it if the island is switched off.
fn build(app: &AppHandle) -> tauri::Result<()> {
    let w = WebviewWindowBuilder::new(app, "island", WebviewUrl::App("island.html".into()))
        .title("Lyre island")
        .inner_size(WIN_W, WIN_H)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .maximizable(false)
        .focused(false)
        .build()?;
    *BEAT.lock().unwrap() = Some(std::time::Instant::now());
    let _ = place(&w);
    let _ = w.set_ignore_cursor_events(true);
    Ok(())
}

/// Throws the island window away and makes a new one (a fresh page and WebView2 process).
fn rebuild(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("island") {
        let _ = w.destroy();
        // the label stays taken until the window is really gone
        for _ in 0..100 {
            if app.get_webview_window("island").is_none() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    }
    let _ = build(app);
}

/// Reopens the island from scratch (Lyre's settings: "Reopen island").
#[tauri::command]
pub fn island_reopen() {
    REOPEN.store(true, Ordering::Relaxed);
}

/// Pins the window to the top centre of its screen.
fn place(window: &WebviewWindow) -> Result<(), String> {
    let m = window.current_monitor().ok().flatten().or_else(|| window.primary_monitor().ok().flatten()).ok_or("no screen")?;
    let k = m.scale_factor();
    window.set_size(LogicalSize::new(WIN_W, WIN_H)).map_err(|e| e.to_string())?;
    let x = m.position().x + ((m.size().width as f64 - WIN_W * k) / 2.0).round() as i32;
    window.set_position(PhysicalPosition::new(x, m.position().y)).map_err(|e| e.to_string())
}

/// Lets the mouse reach the island only while it's over the island (about 30 checks a second),
/// and once a second makes sure the island is still alive: after long use its page can crash or
/// freeze (the see-through window then just looks gone), so a window that's showing but whose
/// page went quiet, or a window that vanished, is built again.
fn watch(app: AppHandle) {
    let (mut catching, mut n, mut pk, mut win) = (false, 0u32, None, None::<WebviewWindow>);
    loop {
        std::thread::sleep(std::time::Duration::from_millis(30));
        // the window's place and scale barely change: ask (a round trip to the UI thread) once a second
        if n % 33 == 0 {
            if app.get_webview_window("main").is_none() {
                return; // Lyre is closing
            }
            let quiet = BEAT.lock().unwrap().is_some_and(|t| t.elapsed() > std::time::Duration::from_secs(20));
            let w = app.get_webview_window("island");
            // a hidden island (switched off) is allowed to be quiet: hidden pages get their timers slowed down
            let dead = w.as_ref().is_none_or(|w| quiet && w.is_visible().unwrap_or(false));
            if REOPEN.swap(false, Ordering::Relaxed) || dead {
                rebuild(&app);
                catching = false;
            }
            win = app.get_webview_window("island");
            pk = win.as_ref().and_then(|w| w.inner_position().ok().zip(w.scale_factor().ok()));
        }
        n = n.wrapping_add(1);
        let Some(w) = &win else { continue };
        let (Ok(c), Some((p, k))) = (w.cursor_position(), pk) else { continue };
        let (x, y) = ((c.x - p.x as f64) / k, (c.y - p.y as f64) / k);
        let (hx, hy, hw, hh) = *HIT.lock().unwrap();
        let inside = x >= hx && x < hx + hw && y >= hy && y < hy + hh;
        if inside != catching && w.set_ignore_cursor_events(!inside).is_ok() {
            catching = inside;
        }
    }
}

/// Where the island is drawn right now (CSS pixels inside the island window).
#[tauri::command]
pub fn island_hit(x: f64, y: f64, w: f64, h: f64) {
    *HIT.lock().unwrap() = (x, y, w, h);
}

/// Opens (or focuses) the island settings window.
/// Async on purpose: building a window inside a sync command deadlocks on Windows (a frozen white window).
#[tauri::command]
pub async fn island_settings(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("island-settings") {
        let _ = w.unminimize();
        let _ = w.show();
        return w.set_focus().map_err(|e| e.to_string());
    }
    WebviewWindowBuilder::new(&app, "island-settings", WebviewUrl::App("island.html#settings".into()))
        .title("Island settings · Lyre")
        .inner_size(760.0, 580.0)
        .min_inner_size(560.0, 440.0)
        .theme(Some(tauri::Theme::Dark))
        .center()
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Brings the main Lyre window to the front.
#[tauri::command]
pub fn island_open_lyre(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Opens the Spotify app (or does nothing if it isn't installed).
#[tauri::command]
pub fn island_open_spotify() -> Result<(), String> {
    crate::oauth::open_browser("spotify:").map(|_| ()).map_err(|e| e.to_string())
}

#[derive(Serialize, Default)]
pub struct Spotify {
    title: String,
    artist: String,
    playing: bool,
    /// seconds
    pos: f64,
    dur: f64,
    /// Spotify's own volume in the Windows volume mixer, 0-100 (None while Spotify has no sound session)
    volume: Option<u32>,
}

/// Percentages; None where this PC doesn't have it (no battery) or it couldn't be read.
#[derive(Serialize, Default)]
pub struct Stats {
    cpu: Option<u32>,
    ram: Option<u32>,
    disk: Option<u32>,
    battery: Option<u32>,
    charging: bool,
    volume: Option<u32>,
    spotify: Option<Spotify>,
}

#[tauri::command]
pub async fn island_stats() -> Stats {
    *BEAT.lock().unwrap() = Some(std::time::Instant::now());
    #[cfg(windows)]
    return win::stats();
    #[cfg(not(windows))]
    Stats::default()
}

/// How loud the music is right now: [overall, left, right] peaks, 0-1, for the visualizer.
/// src "lyre" or "spotify": only that app's sound counts, on whichever output device it plays.
#[tauri::command]
pub async fn audio_levels(src: String) -> [f32; 3] {
    #[cfg(windows)]
    return win::levels(&src);
    #[cfg(not(windows))]
    {
        let _ = src;
        [0.0; 3]
    }
}

/// The Spotify song's cover as a data: URL.
#[tauri::command]
pub async fn spotify_art() -> Option<String> {
    #[cfg(windows)]
    return win::art().ok();
    #[cfg(not(windows))]
    None
}

/// action: "toggle" | "next" | "prev" | "seek" (pos in seconds)
#[tauri::command]
pub async fn spotify_control(action: String, pos: Option<f64>) -> Result<(), String> {
    #[cfg(windows)]
    return win::control(&action, pos.unwrap_or(0.0)).map_err(|e| e.to_string());
    #[cfg(not(windows))]
    Err(format!("{action} {pos:?}: Spotify controls need Windows"))
}

/// System (master) volume, 0-100.
#[tauri::command]
pub async fn set_volume(v: u32) -> Result<(), String> {
    #[cfg(windows)]
    return win::set_volume(v).map_err(|e| e.to_string());
    #[cfg(not(windows))]
    Err(format!("{v}: volume needs Windows"))
}

/// Spotify's volume in the Windows volume mixer, 0-100.
#[tauri::command]
pub async fn set_spotify_volume(v: u32) -> Result<(), String> {
    #[cfg(windows)]
    return win::set_spotify_volume(v).map_err(|e| e.to_string());
    #[cfg(not(windows))]
    Err(format!("{v}: volume needs Windows"))
}

#[cfg(windows)]
mod win {
    use super::*;
    use base64::Engine;
    use std::collections::HashMap;
    use std::time::{Duration, Instant};
    use windows::core::{Interface, Result};
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Sessions,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::DataReader;
    use windows::Win32::Foundation::{CloseHandle, E_FAIL, FILETIME};
    use windows::Win32::Media::Audio::Endpoints::{IAudioEndpointVolume, IAudioMeterInformation};
    use windows::Win32::Media::Audio::{
        eConsole, eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDevice, IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED};
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    use windows::Win32::System::Threading::GetSystemTimes;

    /// (idle, total) at the last reading; CPU use is the change since then.
    static CPU_LAST: Mutex<(u64, u64)> = Mutex::new((0, 0));
    const TICKS: f64 = 10_000_000.0; // TimeSpan / FILETIME units per second

    /// What the visualizer asked for last (which app, when) and the levels the meter thread read for it.
    static WANT: Mutex<Option<(String, Instant)>> = Mutex::new(None);
    static LEVELS: Mutex<[f32; 3]> = Mutex::new([0.0; 3]);
    /// Spotify's mixer volume, read at most every few seconds (finding it walks every sound session).
    static SPOTIFY_VOL: Mutex<Option<(Instant, Option<u32>)>> = Mutex::new(None);

    fn fail() -> windows::core::Error {
        windows::core::Error::from_hresult(E_FAIL)
    }

    fn ft(f: FILETIME) -> u64 {
        (f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64
    }

    fn cpu() -> Option<u32> {
        let (mut idle, mut kernel, mut user) = Default::default();
        unsafe { GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)) }.ok()?;
        let (idle, total) = (ft(idle), ft(kernel) + ft(user)); // kernel time includes idle time
        let mut last = CPU_LAST.lock().unwrap();
        let first = last.1 == 0;
        let (di, dt) = (idle.saturating_sub(last.0), total.saturating_sub(last.1));
        *last = (idle, total);
        (!first && dt > 0).then(|| 100 - (di * 100 / dt).min(100) as u32)
    }

    fn devices() -> Result<IMMDeviceEnumerator> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED); // already-initialised threads just say so
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
        }
    }

    /// The default speakers / headphones.
    fn speakers() -> Result<IMMDevice> {
        unsafe { devices()?.GetDefaultAudioEndpoint(eRender, eConsole) }
    }

    /// Every sound session on every output device (apps can play on a device that isn't the default).
    fn all_sessions() -> Result<Vec<IAudioSessionControl2>> {
        let list = unsafe { devices()?.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)? };
        let mut out = vec![];
        for d in 0..unsafe { list.GetCount()? } {
            let Ok(mgr) = (unsafe { list.Item(d).and_then(|dev| dev.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)) }) else { continue };
            let Ok(e) = (unsafe { mgr.GetSessionEnumerator() }) else { continue };
            for i in 0..unsafe { e.GetCount().unwrap_or(0) } {
                if let Ok(s) = unsafe { e.GetSession(i) }.and_then(|s| s.cast::<IAudioSessionControl2>()) {
                    out.push(s);
                }
            }
        }
        Ok(out)
    }

    /// process id -> parent process id
    fn parents() -> HashMap<u32, u32> {
        let mut map = HashMap::new();
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return map };
            let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
            let mut ok = Process32FirstW(snap, &mut e).is_ok();
            while ok {
                map.insert(e.th32ProcessID, e.th32ParentProcessID);
                ok = Process32NextW(snap, &mut e).is_ok();
            }
            let _ = CloseHandle(snap);
        }
        map
    }

    /// The sound sessions of Lyre (its WebView2 helper processes are started by this one) or of Spotify.
    fn music_sessions(src: &str) -> Result<Vec<IAudioSessionControl2>> {
        let all = all_sessions()?;
        if src == "spotify" {
            return Ok(all
                .into_iter()
                .filter(|s| {
                    let Ok(id) = (unsafe { s.GetSessionIdentifier() }) else { return false };
                    let name = unsafe { id.to_string() }.unwrap_or_default().to_lowercase();
                    unsafe { CoTaskMemFree(Some(id.0 as _)) };
                    name.contains("spotify.exe") // the id holds the program's path
                })
                .collect());
        }
        let (map, me) = (parents(), std::process::id());
        let ours = |mut p: u32| {
            for _ in 0..8 {
                if p == me {
                    return true;
                }
                match map.get(&p) {
                    Some(&q) if q != 0 && q != p => p = q,
                    _ => return false,
                }
            }
            false
        };
        Ok(all.into_iter().filter(|s| unsafe { s.GetProcessId() }.map(|p| p != 0 && ours(p)).unwrap_or(false)).collect())
    }

    pub fn set_volume(v: u32) -> Result<()> {
        let e: IAudioEndpointVolume = unsafe { speakers()?.Activate(CLSCTX_ALL, None)? };
        unsafe {
            e.SetMute(false, std::ptr::null())?;
            e.SetMasterVolumeLevelScalar(v.min(100) as f32 / 100.0, std::ptr::null())
        }
    }

    fn volume() -> Option<u32> {
        let e: IAudioEndpointVolume = unsafe { speakers().ok()?.Activate(CLSCTX_ALL, None).ok()? };
        unsafe { Some(if e.GetMute().ok()?.as_bool() { 0 } else { (e.GetMasterVolumeLevelScalar().ok()? * 100.0).round() as u32 }) }
    }

    /// The latest levels; starts the meter thread on first use.
    pub fn levels(src: &str) -> [f32; 3] {
        let mut w = WANT.lock().unwrap();
        if w.is_none() {
            std::thread::spawn(meter_thread);
        }
        *w = Some((src.to_string(), Instant::now()));
        *LEVELS.lock().unwrap()
    }

    /// One thread owns the meters (the commands run on many threads, and each one finding the
    /// sessions again cost real CPU). It reads them only while the visualizer keeps asking.
    fn meter_thread() {
        let mut cache: Option<(Instant, String, Vec<IAudioMeterInformation>)> = None;
        loop {
            let want = WANT.lock().unwrap().clone();
            let Some((src, _)) = want.filter(|(_, t)| t.elapsed() < Duration::from_secs(1)) else {
                cache = None; // nobody's watching: let go of the meters and nap
                *LEVELS.lock().unwrap() = [0.0; 3];
                std::thread::sleep(Duration::from_millis(250));
                continue;
            };
            if cache.as_ref().is_none_or(|(t, s, _)| *s != src || t.elapsed() > Duration::from_secs(3)) {
                let meters = music_sessions(&src).map(|v| v.into_iter().filter_map(|s| s.cast().ok()).collect()).unwrap_or_default();
                cache = Some((Instant::now(), src, meters));
            }
            let mut out = [0f32; 3];
            for meter in &cache.as_ref().unwrap().2 {
                unsafe {
                    let Ok(peak) = meter.GetPeakValue() else { continue };
                    let mut ch = [0f32; 2];
                    let n = meter.GetMeteringChannelCount().unwrap_or(0).min(2) as usize;
                    if n == 0 || meter.GetChannelsPeakValues(&mut ch[..n]).is_err() {
                        ch = [peak, peak];
                    } else if n == 1 {
                        ch[1] = ch[0];
                    }
                    out[0] = out[0].max(peak);
                    out[1] = out[1].max(ch[0]);
                    out[2] = out[2].max(ch[1]);
                }
            }
            *LEVELS.lock().unwrap() = out;
            std::thread::sleep(Duration::from_millis(40));
        }
    }

    fn spotify_volumes() -> Result<Vec<ISimpleAudioVolume>> {
        Ok(music_sessions("spotify")?.into_iter().filter_map(|s| s.cast().ok()).collect())
    }

    fn spotify_volume() -> Option<u32> {
        let mut c = SPOTIFY_VOL.lock().unwrap();
        if let Some((t, v)) = *c {
            if t.elapsed() < Duration::from_secs(5) {
                return v;
            }
        }
        let read = || {
            let v = spotify_volumes().ok()?.into_iter().next()?;
            unsafe { Some(if v.GetMute().ok()?.as_bool() { 0 } else { (v.GetMasterVolume().ok()? * 100.0).round() as u32 }) }
        };
        let v = read();
        *c = Some((Instant::now(), v));
        v
    }

    pub fn set_spotify_volume(v: u32) -> Result<()> {
        let all = spotify_volumes()?;
        if all.is_empty() {
            return Err(fail());
        }
        for s in all {
            unsafe {
                s.SetMute(false, std::ptr::null())?;
                s.SetMasterVolume(v.min(100) as f32 / 100.0, std::ptr::null())?;
            }
        }
        *SPOTIFY_VOL.lock().unwrap() = Some((Instant::now(), Some(v.min(100))));
        Ok(())
    }

    /// Spotify's media session: the desktop app ("Spotify.exe") or the Microsoft Store one ("SpotifyAB.SpotifyMusic_...").
    /// One media-session manager for the app's lifetime: asking Windows for a new one every second
    /// left them piling up (each one follows every app's media updates) until Lyre ate whole cores.
    static SESSIONS: Mutex<Option<Sessions>> = Mutex::new(None);

    fn session() -> Result<Option<Session>> {
        let mgr = {
            let mut m = SESSIONS.lock().unwrap();
            if m.is_none() {
                *m = Some(Sessions::RequestAsync()?.join()?);
            }
            m.clone().unwrap()
        };
        let all = mgr.GetSessions()?;
        Ok(all.into_iter().find(|s| s.SourceAppUserModelId().map(|id| id.to_string().to_lowercase().contains("spotify")).unwrap_or(false)))
    }

    fn spotify() -> Result<Option<Spotify>> {
        let Some(s) = session()? else { return Ok(None) };
        let p = s.TryGetMediaPropertiesAsync()?.join()?;
        let t = s.GetTimelineProperties()?;
        let playing = s.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing;
        let mut pos = t.Position()?.Duration as f64 / TICKS;
        // Spotify only reports its position now and then: add the time played since
        if playing {
            let at = t.LastUpdatedTime()?.UniversalTime; // 100 ns since 1601
            let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs_f64()).unwrap_or(0.0) + 11_644_473_600.0;
            let since = now - at as f64 / TICKS;
            if at > 0 && (0.0..3600.0).contains(&since) {
                pos += since;
            }
        }
        let dur = t.EndTime()?.Duration as f64 / TICKS;
        Ok(Some(Spotify {
            title: p.Title()?.to_string(),
            artist: p.Artist()?.to_string(),
            playing,
            pos: if dur > 0.0 { pos.min(dur) } else { pos },
            dur,
            volume: spotify_volume(),
        }))
    }

    pub fn art() -> Result<String> {
        let s = session()?.ok_or_else(fail)?;
        let stream = s.TryGetMediaPropertiesAsync()?.join()?.Thumbnail()?.OpenReadAsync()?.join()?;
        let n = stream.Size()? as u32;
        let r = DataReader::CreateDataReader(&stream)?;
        r.LoadAsync(n)?.join()?;
        let mut buf = vec![0u8; n as usize];
        r.ReadBytes(&mut buf)?;
        let mime = stream.ContentType().map(|t| t.to_string()).ok().filter(|t| t.starts_with("image/")).unwrap_or("image/png".into());
        Ok(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(buf)))
    }

    pub fn control(action: &str, pos: f64) -> Result<()> {
        let s = session()?.ok_or_else(fail)?;
        match action {
            "toggle" => s.TryTogglePlayPauseAsync()?.join()?,
            "next" => s.TrySkipNextAsync()?.join()?,
            "prev" => s.TrySkipPreviousAsync()?.join()?,
            "seek" => s.TryChangePlaybackPositionAsync((pos * TICKS) as i64)?.join()?,
            _ => false,
        };
        Ok(())
    }

    pub fn stats() -> Stats {
        let mut m = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
        let ram = unsafe { GlobalMemoryStatusEx(&mut m) }.ok().map(|_| m.dwMemoryLoad);
        let mut p = SYSTEM_POWER_STATUS::default();
        let power = unsafe { GetSystemPowerStatus(&mut p) }.ok();
        let (mut free, mut total) = (0u64, 0u64);
        let disk = unsafe { GetDiskFreeSpaceExW(windows::core::w!("C:\\"), None, Some(&mut total), Some(&mut free)) }
            .ok()
            .filter(|_| total > 0)
            .map(|_| (100 - free * 100 / total) as u32);
        Stats {
            cpu: cpu(),
            ram,
            disk,
            // 128 = no battery, 255 = unknown
            battery: power.filter(|_| p.BatteryFlag & 128 == 0 && p.BatteryLifePercent <= 100).map(|_| p.BatteryLifePercent as u32),
            charging: power.is_some() && p.ACLineStatus == 1,
            volume: volume(),
            spotify: spotify().ok().flatten(),
        }
    }
}
