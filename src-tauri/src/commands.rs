use serde::{Deserialize, Serialize};
use tauri::Manager;

#[tauri::command]
pub fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrusherState {
    pub running: bool,
    pub latency: Option<u64>,
    pub ping_count: u64,
}

impl Default for CrusherState {
    fn default() -> Self {
        Self {
            running: false,
            latency: None,
            ping_count: 0,
        }
    }
}

#[tauri::command]
pub fn start_crusher(app: tauri::AppHandle, urls: Vec<String>, interval_ms: u64) -> Result<(), String> {
    {
        let state = app.state::<std::sync::Mutex<CrusherState>>();
        let mut s = state.lock().map_err(|e| e.to_string())?;
        s.running = true;
    }
    crusher_android::start_crusher(&app, urls, interval_ms)
}

#[tauri::command]
pub fn stop_crusher(app: tauri::AppHandle) -> Result<(), String> {
    {
        let state = app.state::<std::sync::Mutex<CrusherState>>();
        let mut s = state.lock().map_err(|e| e.to_string())?;
        s.running = false;
    }
    crusher_android::stop_crusher(&app)
}

#[tauri::command]
pub fn get_crusher_state(app: tauri::AppHandle) -> Result<CrusherState, String> {
    let state = app.state::<std::sync::Mutex<CrusherState>>();
    let s = state.lock().map_err(|e| e.to_string())?;
    Ok(s.clone())
}

#[tauri::command]
pub fn update_notification(app: tauri::AppHandle, latency: String, ping_count: String) -> Result<(), String> {
    crusher_android::update_notification(&app, latency, ping_count)
}

#[tauri::command]
pub fn get_crusher_stats(app: tauri::AppHandle) -> Result<crusher_android::CrusherStats, String> {
    crusher_android::get_crusher_stats(&app)
}

#[tauri::command]
pub fn open_battery_settings(app: tauri::AppHandle) -> Result<(), String> {
    crusher_android::open_battery_settings(&app)
}

#[tauri::command]
pub fn open_app_details(app: tauri::AppHandle) -> Result<(), String> {
    crusher_android::open_app_details(&app)
}
