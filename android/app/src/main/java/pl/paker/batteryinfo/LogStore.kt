package pl.paker.batteryinfo

import android.content.Context
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** Dziennik baterii w pliku CSV (czas w UTC, kropka jako separator dziesiętny). */
object LogStore {
    private const val HEADER = "czas,status,poziom_proc,prad_mA,moc_W,napiecie_V,temperatura_C\n"
    private const val MAX_BYTES = 2_000_000L

    fun file(ctx: Context): File = File(ctx.getExternalFilesDir(null) ?: ctx.filesDir, "battery-log.csv")

    private fun f(v: Double?, digits: Int): String =
        if (v == null) "" else String.format(Locale.US, "%.${digits}f", v)

    fun append(ctx: Context, d: BatteryData) {
        try {
            val file = file(ctx)
            if (file.exists() && file.length() > MAX_BYTES) file.renameTo(File(file.parentFile, "battery-log.old.csv"))
            val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
            fmt.timeZone = TimeZone.getTimeZone("UTC")
            val line = listOf(
                fmt.format(Date()), d.statusText, d.levelPct.toString(), f(d.currentMa, 0),
                f(d.powerW, 2), f(d.voltageV, 3), f(d.tempC?.toDouble(), 1)
            ).joinToString(",") + "\n"
            val fresh = !file.exists() || file.length() == 0L
            file.appendText((if (fresh) HEADER else "") + line)
        } catch (e: Exception) {
            // brak miejsca lub uprawnień – pomijamy wpis
        }
    }

    /** Ostatnie ~100 KB dziennika (z nagłówkiem), do schowka. */
    fun readTail(ctx: Context): String? = try {
        val file = file(ctx)
        if (!file.exists()) null else {
            val text = file.readText()
            if (text.length <= 100_000) text else HEADER + text.substring(text.length - 100_000).substringAfter('\n')
        }
    } catch (e: Exception) {
        null
    }

    fun clear(ctx: Context) {
        try { file(ctx).delete() } catch (e: Exception) { /* ignoruj */ }
    }
}
