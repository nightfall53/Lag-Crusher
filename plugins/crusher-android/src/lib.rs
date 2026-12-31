use serde::Serialize;
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    Manager, Runtime,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateNotificationArgs {
    latency: String,
    ping_count: String,
}

/// Handle to the Kotlin `CrusherPlugin` class (Android only).
pub struct CrusherHandle<R: Runtime>(PluginHandle<R>);

pub fn start_crusher<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<CrusherHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<()>("startCrusher", ())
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
