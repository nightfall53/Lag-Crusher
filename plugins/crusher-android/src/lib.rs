use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    Manager, Runtime,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StartCrusherArgs {
    urls: Vec<String>,
    interval_ms: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateNotificationArgs {
    latency: String,
    ping_count: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Beat {
    pub ms: i64,
    pub at: u64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CrusherStats {
    pub running: bool,
    pub ping_count: u64,
    pub interval_ms: u64,
    pub battery_exempt: bool,
    pub desired_running: bool,
    pub urls: Vec<String>,
    pub beats: Vec<Beat>,
}

/// Handle to the Kotlin `CrusherPlugin` class (Android only).
pub struct CrusherHandle<R: Runtime>(PluginHandle<R>);

pub fn start_crusher<R: Runtime>(
    app: &tauri::AppHandle<R>,
    urls: Vec<String>,
    interval_ms: u64,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<CrusherHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<()>("startCrusher", StartCrusherArgs { urls, interval_ms })
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn stop_crusher<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<CrusherHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<()>("stopCrusher", ())
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn update_notification<R: Runtime>(
    app: &tauri::AppHandle<R>,
    latency: String,
    ping_count: String,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<CrusherHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<()>(
                "updateNotification",
                UpdateNotificationArgs { latency, ping_count },
            )
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn get_crusher_stats<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<CrusherStats, String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<CrusherHandle<R>>();
        return handle
            .0
            .run_mobile_plugin::<CrusherStats>("getCrusherStats", ())
            .map_err(|e| e.to_string());
    }
    #[allow(unreachable_code)]
    Ok(CrusherStats {
        running: false,
        ping_count: 0,
        interval_ms: 0,
        battery_exempt: false,
        desired_running: false,
        urls: Vec::new(),
        beats: Vec::new(),
    })
}

pub fn open_battery_settings<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<CrusherHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<()>("openBatterySettings", ())
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn open_app_details<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<CrusherHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<()>("openAppDetails", ())
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[allow(unused_variables)]
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("crusher-android")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle = api
                    .register_android_plugin("com.lagcrusher.android", "CrusherPlugin")
                    .map_err(|e| e.to_string())?;
                app.manage(CrusherHandle(handle));
            }
            Ok(())
        })
        .build()
}
