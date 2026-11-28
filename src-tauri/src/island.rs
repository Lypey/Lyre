//! The island: a small always-on-top window at the top of the screen (ui/island.html).
//! Lyre's own song comes from the main window as events; Spotify is read through Windows' media controls.
use serde::Serialize;
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// Creates the island window without taking the focus from Lyre; the page hides it if the island is switched off.
pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let w = WebviewWindowBuilder::new(app, "island", WebviewUrl::App("island.html".into()))
        .title("Lyre island")
        .inner_size(220.0, 34.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .maximizable(false)
        .focused(false)
        .build()?;
    let _ = place(&w, 220.0, 32.0);
    Ok(())
}

fn place(window: &WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    let m = window.current_monitor().ok().flatten().or_else(|| window.primary_monitor().ok().flatten()).ok_or("no screen")?;
    let k = m.scale_factor();
    window.set_size(LogicalSize::new(width, height)).map_err(|e| e.to_string())?;
    let x = m.position().x + ((m.size().width as f64 - width * k) / 2.0).round() as i32;
    window.set_position(PhysicalPosition::new(x, m.position().y)).map_err(|e| e.to_string())
}

/// Sizes the island window and pins it to the top centre of its screen (sizes in CSS pixels).
#[tauri::command]
pub fn island_fit(window: WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    place(&window, width, height)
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
    #[cfg(windows)]
    return win::stats();
    #[cfg(not(windows))]
    Stats::default()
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

#[cfg(windows)]
mod win {
    use super::*;
    use base64::Engine;
    use std::sync::Mutex;
    use windows::core::Result;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Sessions,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::DataReader;
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    use windows::Win32::System::Threading::GetSystemTimes;

    /// (idle, total) at the last reading; CPU use is the change since then.
    static CPU_LAST: Mutex<(u64, u64)> = Mutex::new((0, 0));
    const TICKS: f64 = 10_000_000.0; // TimeSpan / FILETIME units per second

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

    fn endpoint() -> Result<IAudioEndpointVolume> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED); // already-initialised threads just say so
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            devices.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)
        }
    }

    pub fn set_volume(v: u32) -> Result<()> {
        let e = endpoint()?;
        unsafe {
            e.SetMute(false, std::ptr::null())?;
            e.SetMasterVolumeLevelScalar(v.min(100) as f32 / 100.0, std::ptr::null())
        }
    }

    fn volume() -> Option<u32> {
        let e = endpoint().ok()?;
        unsafe { Some(if e.GetMute().ok()?.as_bool() { 0 } else { (e.GetMasterVolumeLevelScalar().ok()? * 100.0).round() as u32 }) }
    }

    /// Spotify's media session: the desktop app ("Spotify.exe") or the Microsoft Store one ("SpotifyAB.SpotifyMusic_...").
    fn session() -> Result<Option<Session>> {
        let all = Sessions::RequestAsync()?.join()?.GetSessions()?;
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
        Ok(Some(Spotify { title: p.Title()?.to_string(), artist: p.Artist()?.to_string(), playing, pos: pos.min(dur.max(pos)), dur }))
    }

    pub fn art() -> Result<String> {
        let s = session()?.ok_or_else(|| windows::core::Error::from_hresult(windows::Win32::Foundation::E_FAIL))?;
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
        let Some(s) = session()? else { return Err(windows::core::Error::from_hresult(windows::Win32::Foundation::E_FAIL)) };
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
