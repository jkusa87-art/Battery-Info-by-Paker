package pl.paker.batteryinfo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper

/** Działa w tle (z ikoną w powiadomieniach), gdy włączone są alarmy lub dziennik. */
class MonitorService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var prefs: Prefs
    private val alerts = AlertLogic()
    private var lastLog = 0L

    private val tick = object : Runnable {
        override fun run() {
            if (poll()) handler.postDelayed(this, 5000)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        prefs = Prefs(this)
        createChannels()
    }

    // ponowne utworzenie kanału zmienia jego nazwę po zmianie języka
    private fun createChannels() {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(NotificationChannel("monitor", I18n.t(this, "monitor"), NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel("alerts", I18n.t(this, "alarms"), NotificationManager.IMPORTANCE_HIGH))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            createChannels()
            val n = Notification.Builder(this, "monitor")
                .setSmallIcon(android.R.drawable.ic_lock_idle_low_battery)
                .setContentTitle("Battery & Power Info by Paker")
                .setContentText(I18n.t(this, "monitor"))
                .setOngoing(true)
                .setContentIntent(openApp())
                .build()
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(1, n, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(1, n)
            }
        } catch (e: Exception) {
            stopSelf()
            return START_NOT_STICKY
        }
        handler.removeCallbacks(tick)
        handler.post(tick)
        return START_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacks(tick)
        super.onDestroy()
    }

    private fun openApp(): PendingIntent =
        PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)

    /** Zwraca false, gdy usługa nie ma już nic do roboty. */
    private fun poll(): Boolean {
        if (!prefs.alertsEnabled && !prefs.logEnabled) {
            stopSelf()
            return false
        }
        val d = BatteryReader.read(this) ?: return true

        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        for ((id, title, body) in alerts.check(d, prefs.alertsEnabled, prefs.highPct, prefs.lowPct) { key, v -> I18n.t(this, key, v) }) {
            val n = Notification.Builder(this, "alerts")
                .setSmallIcon(android.R.drawable.ic_lock_idle_low_battery)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setContentIntent(openApp())
                .build()
            nm.notify(id, n)
        }

        val now = System.currentTimeMillis()
        if (prefs.logEnabled && now - lastLog >= prefs.logIntervalSec * 1000L) {
            lastLog = now
            LogStore.append(this, d)
        }
        return true
    }
}
