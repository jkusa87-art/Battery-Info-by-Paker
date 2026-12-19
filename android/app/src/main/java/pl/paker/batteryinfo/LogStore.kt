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

    @Synchronized
    fun append(ctx: Context, d: BatteryData) {
        try {
            val file = file(ctx)
            if (file.exists() && file.length() >= MAX_BYTES) {
                val old = File(file.parentFile, "battery-log.old.csv")
                // renameTo can fail on some filesystems when the destination exists.
                if (old.exists() && !old.delete()) return
                if (!file.renameTo(old)) return
            }
            val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
            fmt.timeZone = TimeZone.getTimeZone("UTC")
            val line = listOf(
                fmt.format(Date()), d.status, d.levelPct?.toString() ?: "", f(d.currentMa, 0),
                f(d.powerW, 2), f(d.voltageV, 3), f(d.tempC?.toDouble(), 1)
            ).joinToString(",") + "\n"
            val fresh = !file.exists() || file.length() == 0L
            file.appendText((if (fresh) HEADER else "") + line)
        } catch (e: Exception) {
            // brak miejsca lub uprawnień – pomijamy wpis
        }
    }

    /** Ostatnie ~100 KB dziennika (z nagłówkiem), do schowka. */
    @Synchronized
    fun readTail(ctx: Context): String? = try {
        val file = file(ctx)
        if (!file.exists()) null else {
            java.io.RandomAccessFile(file, "r").use { input ->
                val from = (input.length() - 100_000).coerceAtLeast(0)
                input.seek(from)
                val bytes = ByteArray((input.length() - from).toInt())
                input.readFully(bytes)
                val text = bytes.toString(Charsets.UTF_8)
                if (from == 0L) text else HEADER + text.substringAfter('\n', "")
            }
        }
    } catch (e: Exception) {
        null
    }

    @Synchronized
    fun clear(ctx: Context) {
        try { val current = file(ctx); current.delete(); File(current.parentFile, "battery-log.old.csv").delete() } catch (e: Exception) { /* ignoruj */ }
    }
}
