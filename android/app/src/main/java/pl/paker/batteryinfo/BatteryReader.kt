package pl.paker.batteryinfo

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import java.io.File
import kotlin.math.abs

/** Wszystkie odczyty baterii w jednym obiekcie. Prąd/moc: plus = ładowanie, minus = rozładowanie. */
data class BatteryData(
    val levelPct: Int,
    val status: String, // klucz tłumaczenia: charging, discharging, charged, notcharging, unknown
    val charging: Boolean,
    val plugged: String?, // klucz tłumaczenia albo "USB"; null = zasilacz odłączony
    val health: String,
    val stateOfHealthPct: Int?,
    val cycles: Int?,
    val technology: String?,
    val tempC: Float?,
    val voltageV: Double?,
    val currentMa: Double?,
    val avgCurrentMa: Double?,
    val powerW: Double?,
    val chargeNowMah: Double?,
    val fullMah: Double?,
    val fullIsEstimate: Boolean,
    val designMah: Double?,
    val energyWh: Double?,
    val timeToFullMin: Long?
)

object BatteryReader {

    private const val SYSFS = "/sys/class/power_supply/battery/"

    fun read(ctx: Context): BatteryData? {
        val i: Intent = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) ?: return null
        val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager

        val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
        val levelPct = if (level >= 0 && scale > 0) level * 100 / scale else bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)

        val status = i.getIntExtra(BatteryManager.EXTRA_STATUS, BatteryManager.BATTERY_STATUS_UNKNOWN)
        val plugged = i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING

        val statusKey = when (status) {
            BatteryManager.BATTERY_STATUS_CHARGING -> "charging"
            BatteryManager.BATTERY_STATUS_DISCHARGING -> "discharging"
            BatteryManager.BATTERY_STATUS_FULL -> "charged"
            BatteryManager.BATTERY_STATUS_NOT_CHARGING -> "notcharging"
            else -> "unknown"
        }

        val pluggedKey = when {
            plugged and BatteryManager.BATTERY_PLUGGED_AC != 0 -> "mains"
            plugged and BatteryManager.BATTERY_PLUGGED_USB != 0 -> "USB"
            plugged and BatteryManager.BATTERY_PLUGGED_WIRELESS != 0 -> "wireless"
            plugged and 8 != 0 -> "dock"
            else -> null
        }

        val healthKey = when (i.getIntExtra(BatteryManager.EXTRA_HEALTH, BatteryManager.BATTERY_HEALTH_UNKNOWN)) {
            BatteryManager.BATTERY_HEALTH_GOOD -> "good"
            BatteryManager.BATTERY_HEALTH_OVERHEAT -> "overheat"
            BatteryManager.BATTERY_HEALTH_DEAD -> "dead"
            BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE -> "overvolt"
            BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE -> "failure"
            BatteryManager.BATTERY_HEALTH_COLD -> "cold"
            else -> "unknown"
        }

        val tempRaw = i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE)
        val tempC = if (tempRaw != Int.MIN_VALUE) tempRaw / 10f else null

        val mv = i.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0)
        val voltageV = if (mv > 0) mv / 1000.0 else null

        var cycles: Int? = null
        if (Build.VERSION.SDK_INT >= 34) {
            val c = i.getIntExtra(BatteryManager.EXTRA_CYCLE_COUNT, -1)
            if (c >= 0) cycles = c
        }
        if (cycles == null) cycles = readLong(SYSFS + "cycle_count")?.toInt()?.takeIf { it >= 0 }

        var soh: Int? = null
        if (Build.VERSION.SDK_INT >= 34) {
            // BATTERY_PROPERTY_STATE_OF_HEALTH (=10) – stała nie jest w publicznym SDK, więc podajemy wartość
            val v = try { bm.getIntProperty(10) } catch (e: Exception) { Int.MIN_VALUE }
            if (v in 1..100) soh = v
        }

        val currentMa = signedMa(bm.getLongProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW), status, plugged != 0)
        val avgMa = signedMa(bm.getLongProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_AVERAGE), status, plugged != 0)
        val powerW = if (voltageV != null && currentMa != null) voltageV * currentMa / 1000.0 else null

        val counter = bm.getLongProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER)
        val chargeNowMah = if (counter != Long.MIN_VALUE && counter > 0) counter / 1000.0 else null

        val energy = bm.getLongProperty(BatteryManager.BATTERY_PROPERTY_ENERGY_COUNTER)
        val energyWh = if (energy != Long.MIN_VALUE && energy > 0) energy / 1.0e9 else null

        // Pojemność: najpierw sysfs (jeśli system pozwala), potem szacunek z licznika ładunku i poziomu
        val fullSys = readLong(SYSFS + "charge_full")?.takeIf { it > 0 }?.let { it / 1000.0 }
        val designSys = readLong(SYSFS + "charge_full_design")?.takeIf { it > 0 }?.let { it / 1000.0 }
        var fullMah = fullSys
        var estimate = false
        if (fullMah == null && chargeNowMah != null && levelPct >= 5) {
            fullMah = chargeNowMah * 100.0 / levelPct
            estimate = true
        }

        var timeToFull: Long? = null
        if (Build.VERSION.SDK_INT >= 28 && charging) {
            val ms = bm.computeChargeTimeRemaining()
            if (ms > 0) timeToFull = ms / 60000
        }

        return BatteryData(
            levelPct = levelPct,
            status = statusKey,
            charging = charging,
            plugged = pluggedKey,
            health = healthKey,
            stateOfHealthPct = soh,
            cycles = cycles,
            technology = i.getStringExtra(BatteryManager.EXTRA_TECHNOLOGY),
            tempC = tempC,
            voltageV = voltageV,
            currentMa = currentMa,
            avgCurrentMa = avgMa,
            powerW = powerW,
            chargeNowMah = chargeNowMah,
            fullMah = fullMah,
            fullIsEstimate = estimate,
            designMah = designSys,
            energyWh = energyWh,
            timeToFullMin = timeToFull
        )
    }

    /** Producenci raportują prąd z różnym znakiem (a czasem w mA zamiast µA) – ujednolicamy. */
    private fun signedMa(raw: Long, status: Int, plugged: Boolean): Double? {
        if (raw == Long.MIN_VALUE) return null
        val a = abs(raw)
        val ma = if (a in 1..999) a.toDouble() else a / 1000.0
        return when {
            status == BatteryManager.BATTERY_STATUS_CHARGING -> ma
            status == BatteryManager.BATTERY_STATUS_DISCHARGING -> -ma
            plugged -> ma
            else -> -ma
        }
    }

    private fun readLong(path: String): Long? = try {
        File(path).readText().trim().toLongOrNull()
    } catch (e: Exception) {
        null
    }
}
