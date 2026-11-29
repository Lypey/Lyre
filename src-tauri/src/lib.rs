mod discord;
mod island;
mod oauth;
mod tags;

use tauri::ipc::{InvokeBody, Request};
use tauri::Manager;
use tags::{parse, Tags};

/// The UI sends the raw file bytes (works the same on desktop and mobile, no file paths needed).
#[tauri::command]
fn read_tags(request: Request<'_>) -> Result<Tags, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => parse(bytes),
        _ => Err("expected raw file bytes".into()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build()).plugin(tauri_plugin_process::init());
    builder
        .manage(discord::Discord::default())
        .setup(|app| {
            // the island is Windows-only (Spotify is read through Windows' media controls)
            #[cfg(windows)]
            island::create(app.handle())?;
            let _ = app;
            Ok(())
        })
        // closing Lyre also closes the island and its settings
        .on_window_event(|w, e| {
            if w.label() == "main" && matches!(e, tauri::WindowEvent::Destroyed) {
                w.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![
            read_tags,
            discord::discord_activity,
            oauth::oauth,
            oauth::oauth_cancel,
            oauth::open_url,
            island::island_hit,
            island::island_reopen,
            island::audio_levels,
            island::set_spotify_volume,
            island::island_settings,
            island::island_open_lyre,
            island::island_open_spotify,
            island::island_stats,
            island::spotify_art,
            island::spotify_control,
            island::set_volume
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lyre");
}
