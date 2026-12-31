package com.lagcrusher.android

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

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
        val intent = Intent(activity, CrusherService::class.java).apply {
            action = CrusherService.ACTION_START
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
}
