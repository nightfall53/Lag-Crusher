package com.lagcrusher.android

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import java.net.HttpURLConnection
import java.net.URL
import java.util.ArrayDeque

class CrusherService : Service() {

    companion object {
        const val CHANNEL_ID = "crusher_channel"
        const val NOTIFICATION_ID = 1337
        const val ACTION_START = "com.lagcrusher.START"
        const val ACTION_STOP = "com.lagcrusher.STOP"
        const val ACTION_UPDATE = "com.lagcrusher.UPDATE"
        const val EXTRA_LATENCY = "latency"
        const val EXTRA_PING_COUNT = "ping_count"
        const val EXTRA_URLS = "urls"
        const val EXTRA_INTERVAL_MS = "interval_ms"

        private const val PREFS_NAME = "crusher_service"
        private const val PREF_URLS = "urls"
        private const val PREF_INTERVAL_MS = "interval_ms"
        private const val PREF_DESIRED_RUNNING = "desired_running"
        private const val MAX_BEATS = 25

        data class Beat(val ms: Long, val at: Long) // ms = -1 means lost/timeout

        data class Stats(
            val running: Boolean,
            val pingCount: Long,
            val intervalMs: Long,
            val beats: List<Beat>,
            val urls: List<String>,
            val desiredRunning: Boolean,
        )

        @Volatile private var isRunning = false
        @Volatile private var pingCount: Long = 0
        @Volatile private var intervalMs: Long = 20_000L
        @Volatile private var urls: Array<String> = emptyArray()
        @Volatile private var worker: Thread? = null
        private var wakeLock: PowerManager.WakeLock? = null

        private val beatsLock = Object()
        private val beats = ArrayDeque<Beat>()

        fun isServiceRunning(): Boolean = isRunning

        fun getStats(context: Context): Stats = synchronized(beatsLock) {
            val desired = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getBoolean(PREF_DESIRED_RUNNING, false)
            Stats(isRunning, pingCount, intervalMs, beats.toList(), urls.toList(), desired)
        }

        fun saveDesiredRunning(context: Context, desired: Boolean) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putBoolean(PREF_DESIRED_RUNNING, desired)
                .commit()
        }

        fun saveConfig(context: Context, urls: Array<String>, intervalMs: Long) {
            // commit() (synchronous): these must survive an immediate SIGKILL
            // from HyperOS recents-clean, which can lose pending apply() writes.
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putString(PREF_URLS, urls.joinToString("\n"))
                .putLong(PREF_INTERVAL_MS, intervalMs)
                .commit()
            this.urls = urls
            this.intervalMs = intervalMs
        }

        private fun loadConfig(context: Context) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val stored = prefs.getString(PREF_URLS, null)
            if (!stored.isNullOrEmpty()) {
                urls = stored.split("\n").toTypedArray()
            } else if (urls.isEmpty()) {
                // Tile-first start (no in-app config yet): Hutch defaults,
                // matching Hutch-Kick's login-page kick every 20s.
                urls = arrayOf(
                    "https://selfcare.hutch.lk/selfcare/login.html",
                    "https://hutch.lk/favicon.ico"
                )
            }
            intervalMs = prefs.getLong(PREF_INTERVAL_MS, 20_000L)
        }

        private fun recordBeat(ms: Long) {
            synchronized(beatsLock) {
                beats.addFirst(Beat(ms, System.currentTimeMillis()))
                while (beats.size > MAX_BEATS) beats.removeLast()
            }
            pingCount++
        }

        fun updateNotification(context: Context, latency: String, pingCount: String) {
            if (!isRunning) return
            val notification = buildNotification(context, latency, pingCount)
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.notify(NOTIFICATION_ID, notification)
            acquireWakeLock(context)
        }

        private fun buildNotification(context: Context, latency: String, pingCount: String): Notification {
            createNotificationChannel(context)

            val stopIntent = Intent(context, CrusherService::class.java).apply {
                action = ACTION_STOP
            }
            val stopPendingIntent = PendingIntent.getService(
                context, 2, stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val latencyText = when (latency) {
                "LOST" -> "Lost"
                "..." -> "Starting…"
                else -> "$latency ms"
            }

            // Tapping the notification opens the app
            val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            val contentPendingIntent = launchIntent?.let {
                PendingIntent.getActivity(
                    context, 1, it,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            }

            return NotificationCompat.Builder(context, CHANNEL_ID)
                .setContentTitle("Lag Crusher Active")
                .setContentText("Latency: $latencyText · Pings: $pingCount")
                .setSmallIcon(android.R.drawable.ic_menu_send)
                .setContentIntent(contentPendingIntent)
                .setOngoing(true)
                .setSilent(true)
                .addAction(android.R.drawable.ic_media_pause, "Stop", stopPendingIntent)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .build()
        }

        private fun createNotificationChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Lag Crusher",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = "Shows Lag Crusher is running"
                    setShowBadge(false)
                }
                val manager = context.getSystemService(NotificationManager::class.java)
                manager.createNotificationChannel(channel)
            }
        }

        private fun acquireWakeLock(context: Context) {
            releaseWakeLock()
            val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = powerManager.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "LagCrusher::PingWakeLock"
            ).apply {
                // 15-minute timeout, refreshed by every kick
                acquire(15 * 60 * 1000L)
            }
        }

        private fun releaseWakeLock() {
            wakeLock?.let {
                if (it.isHeld) it.release()
            }
            wakeLock = null
        }
    }

    private val connectivityCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onLost(network: Network) {
            // The worker loop checks validated connectivity before each kick
            // and stops cleanly if the network is gone.
        }
    }

    override fun onBind(intent: Intent): IBinder? = null

    override fun onTaskRemoved(rootIntent: Intent?) {
        Log.i("CrusherService", "onTaskRemoved (service intended to continue)")
        super.onTaskRemoved(rootIntent)
    }

    override fun onCreate() {
        super.onCreate()
        Log.i("CrusherService", "onCreate")
        createNotificationChannel(this)
        val cm = getSystemService(ConnectivityManager::class.java)
        try {
            cm?.registerDefaultNetworkCallback(connectivityCallback)
        } catch (e: Exception) {
            // Registration is best-effort; the loop also checks before kicking.
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Log.i("CrusherService", "onStartCommand action=${intent?.action}")
        when (intent?.action) {
            ACTION_STOP -> {
                stopCrusherInternal()
                return START_NOT_STICKY
            }
            ACTION_UPDATE -> {
                val latency = intent.getStringExtra(EXTRA_LATENCY) ?: "..."
                val pingCountExtra = intent.getStringExtra(EXTRA_PING_COUNT) ?: "0"
                updateNotification(this, latency, pingCountExtra)
                return START_REDELIVER_INTENT
            }
            else -> {
                // START (null intent = sticky restart: reload saved config)
                val intentUrls = intent?.getStringArrayExtra(EXTRA_URLS)
                val intentInterval = intent?.getLongExtra(EXTRA_INTERVAL_MS, -1L) ?: -1L
                if (!intentUrls.isNullOrEmpty() && intentInterval > 0) {
                    saveConfig(this, intentUrls, intentInterval)
                } else {
                    loadConfig(this)
                }
                if (urls.isEmpty()) {
                    stopSelf()
                    return START_NOT_STICKY
                }
                saveDesiredRunning(this, true)
                isRunning = true
                acquireWakeLock(this)
                val notification = buildNotification(this, "...", "0")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    startForeground(
                        NOTIFICATION_ID, notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                    )
                } else {
                    startForeground(NOTIFICATION_ID, notification)
                }
                startWorkerIfNeeded()
                return START_REDELIVER_INTENT
            }
        }
    }

    private fun startWorkerIfNeeded() {
        if (worker?.isAlive == true) return
        worker = Thread({ workerLoop() }, "CrusherKickLoop").apply {
            isDaemon = true
            start()
        }
    }

    private fun isNetworkOk(): Boolean {
        return try {
            val cm = getSystemService(ConnectivityManager::class.java) ?: return false
            val network = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(network) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        } catch (e: Exception) {
            // Never let a connectivity-check failure crash the process.
            false
        }
    }

    private fun kickOnce(): Long {
        // Returns latency in ms, or -1 when every URL failed.
        for (url in urls) {
            var connection: HttpURLConnection? = null
            try {
                val startedAt = System.nanoTime()
                connection = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 3000
                    readTimeout = 5000
                    instanceFollowRedirects = true
                    setRequestProperty("User-Agent", "LagCrusher/1.3 Android")
                }
                // Reading the response code waits for response headers (TTFB),
                // matching Hutch-Kick's reqwest send() timing semantics.
                connection.responseCode
                return (System.nanoTime() - startedAt) / 1_000_000
            } catch (e: Exception) {
                // Try the next fallback URL
            } finally {
                connection?.disconnect()
            }
        }
        return -1L
    }

    private fun workerLoop() {
        Log.i("CrusherService", "workerLoop started urls=${urls.size} intervalMs=$intervalMs")
        while (isRunning) {
            if (!isNetworkOk()) {
                Log.i("CrusherService", "workerLoop: no validated network, auto-stopping")
                // No validated network (data off / Wi-Fi off / airplane mode):
                // stop cleanly instead of spinning retries.
                stopCrusherInternal()
                break
            }
            val ms = try {
                kickOnce()
            } catch (e: Exception) {
                -1L
            }
            recordBeat(ms)
            try {
                updateNotification(this, if (ms < 0) "LOST" else ms.toString(), pingCount.toString())
            } catch (e: Exception) {
                // Notification update failure must not kill the loop or process.
            }
            try {
                Thread.sleep(intervalMs)
            } catch (e: InterruptedException) {
                break
            }
        }
    }

    private fun stopCrusherInternal() {
        Log.i("CrusherService", "stopCrusherInternal")
        // Real stops (button, tile, notification action, network loss) clear
        // the desire flag. Process death (recents kill) never reaches here,
        // so the flag survives and the next launch can auto-resume.
        saveDesiredRunning(this, false)
        isRunning = false
        worker?.interrupt()
        worker = null
        releaseWakeLock()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        Log.i("CrusherService", "onDestroy")
        isRunning = false
        worker?.interrupt()
        worker = null
        releaseWakeLock()
        try {
            getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(connectivityCallback)
        } catch (e: Exception) {
            // Not registered (or already unregistered) — nothing to clean up.
        }
        super.onDestroy()
    }
}
