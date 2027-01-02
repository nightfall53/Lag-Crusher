package com.lagcrusher.android

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONArray
import org.json.JSONObject

@InvokeArg
internal class StartCrusherArgs {
    @JvmField
    var urls: Array<String>? = null

    @JvmField
    var intervalMs: Long = 20_000L
}

@InvokeArg
internal class UpdateNotificationArgs {
    @JvmField
    var latency: String = ""

    @JvmField
    var pingCount: String = "0"
}

@TauriPlugin
class CrusherPlugin(private val activity: Activity): Plugin(activity) {

    @Command
    fun startCrusher(invoke: Invoke) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ActivityCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1337)
        }
        val args = invoke.parseArgs(StartCrusherArgs::class.java)
        val intent = Intent(activity, CrusherService::class.java).apply {
            action = CrusherService.ACTION_START
            putExtra(CrusherService.EXTRA_URLS, args.urls ?: emptyArray())
            putExtra(CrusherService.EXTRA_INTERVAL_MS, args.intervalMs)
        }
        ContextCompat.startForegroundService(activity, intent)
        invoke.resolve()
    }

    @Command
    fun stopCrusher(invoke: Invoke) {
        val intent = Intent(activity, CrusherService::class.java).apply {
            action = CrusherService.ACTION_STOP
        }
        // Plain startService: the service is already running in the foreground,
        // and startForegroundService here could trip the did-not-start-in-time crash.
        activity.startService(intent)
        invoke.resolve()
    }

    @Command
    fun updateNotification(invoke: Invoke) {
        val args = invoke.parseArgs(UpdateNotificationArgs::class.java)
        CrusherService.updateNotification(activity, args.latency, args.pingCount)
        invoke.resolve()
    }

    @Command
    fun getCrusherStats(invoke: Invoke) {
        val stats = CrusherService.getStats(activity)
        val beats = JSONArray()
        for (beat in stats.beats) {
            beats.put(JSONObject().apply {
                put("ms", beat.ms)
                put("at", beat.at)
            })
        }
        val powerManager = activity.getSystemService(PowerManager::class.java)
        val batteryExempt = powerManager?.isIgnoringBatteryOptimizations(activity.packageName) ?: false
        val ret = JSObject().apply {
            put("running", stats.running)
            put("pingCount", stats.pingCount)
            put("intervalMs", stats.intervalMs)
            put("batteryExempt", batteryExempt)
            put("desiredRunning", stats.desiredRunning)
            put("urls", JSONArray(stats.urls))
            put("beats", beats)
        }
        invoke.resolve(ret)
    }

    @Command
    fun openBatterySettings(invoke: Invoke) {
        try {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${activity.packageName}")
            }
            activity.startActivity(intent)
        } catch (e: Exception) {
            try {
                activity.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } catch (ignored: Exception) {
                openAppDetailsFallback()
            }
        }
        invoke.resolve()
    }

    @Command
    fun openAppDetails(invoke: Invoke) {
        // Xiaomi/HyperOS autostart management, with a generic fallback
        val autostartIntents = listOf(
            Intent().setClassName(
                "com.miui.securitycenter",
                "com.miui.permcenter.autostart.AutoStartManagementActivity"
            ),
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:${activity.packageName}")
            }
        )
        for (intent in autostartIntents) {
            try {
                activity.startActivity(intent)
                break
            } catch (e: Exception) {
                continue
            }
        }
        invoke.resolve()
    }

    private fun openAppDetailsFallback() {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:${activity.packageName}")
            }
            activity.startActivity(intent)
        } catch (ignored: Exception) {
        }
    }
}
