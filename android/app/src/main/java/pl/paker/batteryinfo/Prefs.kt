package pl.paker.batteryinfo

import android.content.Context

/** Ustawienia alarmów i dziennika (SharedPreferences). */
class Prefs(ctx: Context) {
    private val sp = ctx.applicationContext.getSharedPreferences("paker_battery", Context.MODE_PRIVATE)

    /** Kod języka; pusty = język telefonu. */
    var lang: String
        get() = sp.getString("lang", "") ?: ""
        set(v) { sp.edit().putString("lang", v).apply() }

    /** "auto" (jak system), "light" albo "dark". */
    var theme: String
        get() = sp.getString("theme", "auto")?.takeIf { it == "light" || it == "dark" } ?: "auto"
        set(v) { sp.edit().putString("theme", v).apply() }

    var askedBluetooth: Boolean
        get() = sp.getBoolean("bt_asked", false)
        set(v) { sp.edit().putBoolean("bt_asked", v).apply() }

    var alertsEnabled: Boolean
        get() = sp.getBoolean("al_on", false)
        set(v) { sp.edit().putBoolean("al_on", v).apply() }

    var highPct: Int
        get() = sp.getInt("al_high", 80)
        set(v) { sp.edit().putInt("al_high", v.coerceIn(50, 100)).apply() }

    var lowPct: Int
        get() = sp.getInt("al_low", 20)
        set(v) { sp.edit().putInt("al_low", v.coerceIn(3, 50)).apply() }

    var logEnabled: Boolean
        get() = sp.getBoolean("log_on", false)
        set(v) { sp.edit().putBoolean("log_on", v).apply() }

    var logIntervalSec: Int
        get() = sp.getInt("log_int", 60)
        set(v) { sp.edit().putInt("log_int", v.coerceIn(10, 3600)).apply() }
}
