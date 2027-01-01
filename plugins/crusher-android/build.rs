const COMMANDS: &[&str] = &[
    "start_crusher",
    "stop_crusher",
    "update_notification",
    "get_crusher_stats",
    "open_battery_settings",
    "open_app_details",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
