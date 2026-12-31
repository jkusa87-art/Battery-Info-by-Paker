package pl.paker.batteryinfo

/** Ocena baterii jak w wersji na komputer (renderer/rows.js): poniżej 80% pojemności zużyta, poniżej 50% do wymiany. */
object Condition {
    /** Pojemność w % fabrycznej; szacunek z licznika ładunku jest za mało dokładny, żeby na jego podstawie ostrzegać. */
    fun healthPct(d: BatteryData): Double? = d.stateOfHealthPct?.toDouble()
        ?: if (!d.fullIsEstimate && d.fullMah != null && d.designMah != null && d.designMah > 0) (d.fullMah * 100 / d.designMah).coerceAtMost(100.0) else null

    fun faulty(d: BatteryData): Boolean = d.health == "dead" || d.health == "failure"
    fun bad(d: BatteryData): Boolean = faulty(d) || healthPct(d).let { it != null && it < 50 }
    fun worn(d: BatteryData): Boolean = !bad(d) && healthPct(d).let { it != null && it < 79.95 }

    fun short(d: BatteryData, t: (String) -> String): String? = if (bad(d)) t("cReplace") else if (worn(d)) t("cWorn") else null

    fun text(d: BatteryData, t: (String, String) -> String): String? {
        val pct = healthPct(d)?.let { Math.round(it).toString() }
        return when {
            pct != null && healthPct(d)!! < 50 -> t("cReplaceT", pct)
            faulty(d) -> t("cond", "") + ": " + t(d.health, "") + " · " + t("cReplace", "")
            worn(d) && pct != null -> t("cWornT", pct)
            else -> null
        }
    }
}
